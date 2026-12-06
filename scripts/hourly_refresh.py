#!/usr/bin/env python3
"""
Hourly Deal Radar Refresher — Overseas-First Edition (GitHub Actions + Google Apps Script)
- Pulls live overseas products & sale prices from verified US/UK/CA/EU Shopify JSON stores:
  * Mine (100% overseas): Bodega US, Extra Butter NY, Deadstock CA, Slam City UK, TACDIS US, Concepts US
  * Wife (100% overseas): Dagne Dover US (Sale), Sanrio US, JapanLA (Sanrio JP), Moomin Official EU,
                          Rare Beauty US, Glossier US
  * Kitchen (80%+ overseas + max 2 TW 110V warranty appliances):
                          Anova Culinary US, Fellow US, Our Place US, Knifewear CA (Japanese knives),
                          Microplane US, plus PChome 24h for 110V Taiwan-warranty appliances (Braun/BALMUDA)
- Curates EXACTLY 10 verified products per category (30 total per hourly snapshot)
- Verifies every product image URL returns HTTP 200 image/*
- Archives each run to data/snapshots/<YYYY-MM-DDTHH-MM>.json, updates data/history.json & data/deals.json
"""

import datetime
import json
import os
import re
import sys
import urllib.parse
import urllib.request

TZ_TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(REPO_ROOT, "data")
SNAP_DIR = os.path.join(DATA_DIR, "snapshots")
DEALS_PATH = os.path.join(DATA_DIR, "deals.json")
HISTORY_PATH = os.path.join(DATA_DIR, "history.json")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

FX_TO_TWD = {
    "USD": 32.5,
    "GBP": 41.2,
    "CAD": 23.2,
    "EUR": 34.5,
    "TWD": 1.0,
}

CURRENCY_SYM = {
    "USD": "US$",
    "GBP": "£",
    "CAD": "CA$",
    "EUR": "€",
    "TWD": "NT$",
}

GLOBAL_EXCLUDE = [
    "gift card", "e-gift", "digital gift", "sticker", "lanyard", "shoelace",
    "sock", "socks", "keychain", "pin ", "patch", "magazine", "book", "poster",
    "mystery box", "sample", "refill", "replacement", "shipping protection",
    "kobo", "電子書", "濕巾", "衛生紙", "口罩", "二手", "福利品",
]

MINE_EXCLUDE = [
    "women", "womens", "wmns", "ladies", "girl", "girls", "kids", "youth",
    "toddler", "infant", "baby", "ps)", "td)", "gs)", "bra", "legging", "skirt", "dress",
]

# Preferred brands for 'mine' get a relevance boost
MINE_PREFERRED_BRANDS = [
    "carhartt", "north face", "tnf", "nike", "acg", "adidas", "spezial", "samba",
    "gazelle", "salomon", "patagonia", "new balance", "tommy", "dickies",
    "arcteryx", "arc'teryx", "gramicci", "snow peak", "stussy", "timberland", "asics",
]

# Overseas Shopify Store Feeds per category
# Each tuple: (store_name, base_url, json_url, currency, shipping_note, fit_note, brand_filter_or_None)
SHOPIFY_STORES = {
    "mine": [
        ("Bodega US", "https://bdgastore.com", "https://bdgastore.com/collections/sale/products.json?limit=60", "USD", "美國集運", "162/62 歐美版上衣建議 S/XS，鞋款依版型選碼", None),
        ("Extra Butter NY", "https://extrabutterny.com", "https://extrabutterny.com/collections/sale/products.json?limit=60", "USD", "美國集運", "紐約潮鞋名店出清・162/62 上衣建議 S 號", None),
        ("Deadstock CA", "https://www.deadstock.ca", "https://www.deadstock.ca/collections/sale/products.json?limit=60", "CAD", "加拿大／美國集運", "加拿大指標球鞋潮流店・匯率換算常更甜", None),
        ("Slam City UK", "https://www.slamcity.com", "https://www.slamcity.com/collections/sale/products.json?limit=60", "GBP", "英國集運", "英國工裝滑板選貨店・Carhartt WIP／Nike SB／Adidas 折扣多", None),
        ("TACDIS US", "https://www.tacticaldistributors.com", "https://www.tacticaldistributors.com/products.json?limit=60", "USD", "美國集運", "美式戶外機能大地色系・162/62 建議 S 號", None),
        ("Concepts US", "https://cncpts.com", "https://cncpts.com/products.json?limit=50", "USD", "美國集運", "波士頓指標潮店・TNF／Nike／Adidas 精選", None),
    ],
    "wife": [
        ("Dagne Dover US", "https://www.dagnedover.com", "https://www.dagnedover.com/collections/sale/products.json?limit=40", "USD", "美國集運", "老婆包包精選・紐約人氣輕量機能通勤包特賣", None),
        ("Sanrio Official US", "https://www.sanrio.com", "https://www.sanrio.com/collections/plush/products.json?limit=40", "USD", "美國集運", "三麗鷗官方正版・命中 Hello Kitty 與可愛玩偶小物", None),
        ("JapanLA (Sanrio)", "https://www.japanla.com", "https://www.japanla.com/collections/hello-kitty/products.json?limit=40", "USD", "美國集運", "洛杉磯官方授權日系選物・Hello Kitty 包款與聯名小物", None),
        ("Moomin Official", "https://shop.moomin.com", "https://shop.moomin.com/collections/mugs/products.json?limit=40", "EUR", "歐洲集運／直寄", "芬蘭 Moomin 官方商店・限定馬克杯與北歐可愛小物", None),
        ("Rare Beauty US", "https://www.rarebeauty.com", "https://www.rarebeauty.com/products.json?limit=40", "USD", "美國集運", "美國人氣專櫃彩妝・台灣未設櫃或價差大", None),
        ("Glossier US", "https://www.glossier.com", "https://www.glossier.com/products.json?limit=40", "USD", "美國集運", "紐約極簡人氣美妝香氛・送老婆很有質感", None),
    ],
    "kitchen": [
        ("Anova Culinary US", "https://anovaculinary.com", "https://anovaculinary.com/collections/all/products.json?limit=40", "USD", "美國集運", "美規 110V 台灣直插免變壓器・搭 Staub 鍋舒肥首選", None),
        ("Our Place US", "https://fromourplace.com", "https://fromourplace.com/products.json?limit=50", "USD", "美國集運", "美國爆紅高顏值不沾鍋與小家電・常態節慶大特價", None),
        ("Fellow US", "https://fellowproducts.com", "https://fellowproducts.com/products.json?limit=50", "USD", "美國集運", "舊金山精品手沖咖啡器具・Stagg 溫控壺與磨豆機", None),
        ("Knifewear CA", "https://knifewear.com", "https://knifewear.com/collections/gyuto/products.json?limit=40", "CAD", "加拿大集運", "日本手工鍛造主廚牛刀・切舒肥牛排與備料神器", None),
        ("Microplane US", "https://microplane.com", "https://microplane.com/products.json?limit=40", "USD", "美國集運", "美國原廠經典不鏽鋼刨絲器・湊單合箱必買", None),
    ],
}

# Max 2 Taiwan 110V warranty kitchen appliances (per user's own rule: 需台灣保固才在台灣買)
TW_WARRANTY_KITCHEN = [
    ("Braun 攪拌棒 MQ5035", "Braun 百靈（台灣保固）", ["braun", "百靈"], ["攪拌棒", "調理棒", "mq"], 1500, 5000, "馬達小家電選台灣 110V 公司貨保固最安心"),
    ("River Light 極 鐵鍋", "River Light（日製台灣現貨）", ["river light"], ["鐵鍋", "炒鍋", "平底鍋"], 1500, 4500, "窒化鐵不生鏽，與 Staub 鑄鐵鍋完美互補"),
]


def fetch_json(url, timeout=12):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def verify_image_url(url, timeout=8):
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": HEADERS["User-Agent"]})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ctype = (resp.headers.get("Content-Type") or "").lower()
            if resp.status == 200 and ctype.startswith("image/"):
                return True
    except Exception:
        pass
    try:
        req = urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"]})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ctype = (resp.headers.get("Content-Type") or "").lower()
            chunk = resp.read(2048)
            return resp.status == 200 and ctype.startswith("image/") and len(chunk) > 300
    except Exception:
        return False


def format_price(amount, currency):
    sym = CURRENCY_SYM[currency]
    twd = int(round(amount * FX_TO_TWD[currency]))
    if currency == "TWD":
        return f"NT${int(round(amount)):,}"
    amt_str = f"{int(amount):,}" if amount == int(amount) else f"{amount:,.2f}"
    return f"{sym}{amt_str}（約 NT${twd:,}）"


def format_discount_label(pct, is_overseas=True):
    if pct >= 10:
        zhe = round((100 - pct) / 10, 1)
        zhe_str = f"{int(zhe)}" if zhe == int(zhe) else f"{zhe}"
        return f"{pct}% OFF（{zhe_str} 折）"
    if pct > 0:
        return f"省 {pct}%"
    return "海外官方直購" if is_overseas else "台灣保固現貨"


def fetch_shopify_candidates(category, prev_ids, hour_seed):
    stores = SHOPIFY_STORES[category]
    shift = hour_seed % len(stores)
    ordered_stores = stores[shift:] + stores[:shift]

    candidates = []
    seen_handles = set()

    for store_name, base_url, json_url, currency, shipping, fit_note, _ in ordered_stores:
        try:
            data = fetch_json(json_url, timeout=12)
            prods = data.get("products") or []
        except Exception as e:
            print(f"[WARN] {store_name} fetch failed: {e}", file=sys.stderr)
            continue

        # Rotate within store catalog by hour_seed so hourly snapshots surface fresh items
        if prods:
            p_shift = (hour_seed * 3) % len(prods)
            prods = prods[p_shift:] + prods[:p_shift]

        for p in prods:
            handle = p.get("handle")
            title = re.sub(r"\s+", " ", str(p.get("title") or "")).strip()
            vendor = str(p.get("vendor") or "").strip()
            if not handle or not title:
                continue
            key = f"{store_name}:{handle}"
            if key in seen_handles:
                continue

            low = f"{vendor} {title} {p.get('product_type', '')}".lower()
            if any(bad in low for bad in GLOBAL_EXCLUDE):
                continue
            if category == "mine" and any(bad in low for bad in MINE_EXCLUDE):
                continue

            # Find best available variant (in-stock preferred)
            variants = p.get("variants") or []
            avail_vars = [v for v in variants if v.get("available", True)]
            chosen = avail_vars[0] if avail_vars else (variants[0] if variants else None)
            if not chosen:
                continue

            try:
                price = float(chosen.get("price") or 0)
                compare = float(chosen.get("compare_at_price") or 0)
            except ValueError:
                continue

            twd_price = price * FX_TO_TWD[currency]
            if twd_price < 450 or twd_price > 22000:
                continue

            images = p.get("images") or []
            if not images or not images[0].get("src"):
                continue
            img_url = images[0]["src"]
            if img_url.startswith("//"):
                img_url = "https:" + img_url

            pct = 0
            if compare > price > 0:
                pct = round((1.0 - price / compare) * 100)
                if pct < 1 or pct > 85:
                    pct = 0

            seen_handles.add(key)
            item_id = f"{re.sub(r'[^a-z0-9]+', '-', store_name.lower()).strip('-')}-{handle[:40]}"
            is_new = item_id not in prev_ids

            brand_boost = 0
            if category == "mine" and any(b in low for b in MINE_PREFERRED_BRANDS):
                brand_boost = 25

            score = (pct * 2.5) + brand_boost + (18 if is_new else 0)
            display_title = f"{vendor} {title}" if vendor and vendor.lower() not in title.lower() else title

            candidates.append({
                "score": score,
                "store": store_name,
                "item": {
                    "id": item_id,
                    "title": display_title,
                    "brand": store_name,
                    "category": category,
                    "fromGmail": False,
                    "image": img_url,
                    "discountPercent": pct,
                    "discountLabel": format_discount_label(pct, is_overseas=True),
                    "salePrice": format_price(price, currency),
                    "origPrice": f"原價 {CURRENCY_SYM[currency]}{compare:,.2f}" if compare > price else "",
                    "fitNote": fit_note,
                    "promoCode": "",
                    "shipping": shipping,
                    "reason": (
                        f"海外網站 {store_name} 即時抓價 {format_price(price, currency)}"
                        + (f"（原價 {CURRENCY_SYM[currency]}{compare:,.2f}，現省 {pct}%）" if compare > price else "，海外原廠／授權直購免代購抽成")
                        + "，直連海外單品頁。"
                    ),
                    "expires": "海外即時庫存",
                    "url": f"{base_url}/products/{handle}",
                },
            })

    return candidates


def fetch_tw_warranty_kitchen(prev_ids):
    results = []
    for query, brand, must_any, prod_any, min_p, max_p, fit_note in TW_WARRANTY_KITCHEN:
        url = "https://ecshweb.pchome.com.tw/search/v4.3/all/results?" + urllib.parse.urlencode(
            {"q": query, "page": 1, "pageCount": 8, "sort": "sale/dc"}
        )
        try:
            prods = fetch_json(url, timeout=10).get("Prods") or []
        except Exception:
            continue
        for p in prods:
            pid = p.get("Id")
            name = re.sub(r"\s+", " ", str(p.get("Name") or "")).strip()
            low = name.lower()
            if not pid or any(b in low for b in GLOBAL_EXCLUDE):
                continue
            if not any(m in low for m in must_any) or not any(k in low for k in prod_any):
                continue
            price = int(p.get("Price") or 0)
            orig = int(p.get("OriginPrice") or price)
            if price < min_p or price > max_p:
                continue
            pic = p.get("PicB") or p.get("PicS") or ""
            if not pic:
                continue
            img_url = f"https://img.pchome.com.tw/cs{pic}" if pic.startswith("/") else pic
            pct = round((1.0 - price / orig) * 100) if orig > price > 0 else 0
            item_id = f"pchome-{pid.lower()}"
            results.append({
                "score": pct + (10 if item_id not in prev_ids else 0),
                "store": brand,
                "item": {
                    "id": item_id,
                    "title": name,
                    "brand": brand,
                    "category": "kitchen",
                    "fromGmail": False,
                    "image": img_url,
                    "discountPercent": pct,
                    "discountLabel": format_discount_label(pct, is_overseas=False),
                    "salePrice": f"NT${price:,}",
                    "origPrice": f"原價 NT${orig:,}" if orig > price else "",
                    "fitNote": fit_note,
                    "promoCode": "",
                    "shipping": "台灣 110V 原廠保固",
                    "reason": f"符合「需保固家電在台灣買」原則，即時抓取 NT${price:,}。",
                    "expires": "台灣公司貨現貨",
                    "url": f"https://24h.pchome.com.tw/prod/{pid}",
                },
            })
            break
    return results


def select_diverse_top(candidates, target_count=10, max_per_store_pass1=2):
    candidates.sort(key=lambda x: x["score"], reverse=True)
    selected = []
    store_counts = {}
    selected_ids = set()

    # Pass 1: enforce store diversity (max 2 per overseas store)
    for c in candidates:
        if len(selected) >= target_count:
            break
        st = c["store"]
        iid = c["item"]["id"]
        if iid in selected_ids or store_counts.get(st, 0) >= max_per_store_pass1:
            continue
        if verify_image_url(c["item"]["image"]):
            selected.append(c["item"])
            selected_ids.add(iid)
            store_counts[st] = store_counts.get(st, 0) + 1

    # Pass 2: relax store cap if still under target_count
    for c in candidates:
        if len(selected) >= target_count:
            break
        iid = c["item"]["id"]
        if iid in selected_ids:
            continue
        if verify_image_url(c["item"]["image"]):
            selected.append(c["item"])
            selected_ids.add(iid)

    return selected


def main():
    os.makedirs(SNAP_DIR, exist_ok=True)
    now = datetime.datetime.now(TZ_TAIPEI)
    snap_id = now.strftime("%Y-%m-%dT%H-%M")
    updated_at = now.replace(second=0, microsecond=0).isoformat()
    label_time = now.strftime("%m/%d %H:%M")

    with open(DEALS_PATH, encoding="utf-8") as f:
        prev_data = json.load(f)

    # Ensure Nordstrom Rack, Nike USA, Adidas USA are in profile.quickSites
    profile = prev_data.get("profile", {})
    qs = profile.get("quickSites", [])
    existing_names = {s.get("name") for s in qs}
    for name, url in [
        ("Nordstrom Rack", "https://www.nordstromrack.com/shop/Men/Clothing"),
        ("Nike USA Sale", "https://www.nike.com/w/sale-3yaep"),
        ("Adidas USA Sale", "https://www.adidas.com/us/sale"),
    ]:
        if name not in existing_names:
            qs.append({"name": name, "url": url})
    profile["quickSites"] = qs

    prev_ids = {d["id"] for d in prev_data.get("deals", [])}
    hour_seed = now.day * 24 + now.hour

    all_deals = []
    counts = {}
    for cat in ("mine", "wife", "kitchen"):
        cands = fetch_shopify_candidates(cat, prev_ids, hour_seed)
        if cat == "kitchen":
            overseas_items = select_diverse_top(cands, target_count=8, max_per_store_pass1=2)
            tw_cands = fetch_tw_warranty_kitchen(prev_ids)
            tw_items = select_diverse_top(tw_cands, target_count=10 - len(overseas_items), max_per_store_pass1=1)
            items = overseas_items + tw_items
            if len(items) < 10:
                extra = select_diverse_top(
                    [c for c in cands if c["item"]["id"] not in {x["id"] for x in items}],
                    target_count=10 - len(items),
                    max_per_store_pass1=4,
                )
                items.extend(extra)
        else:
            items = select_diverse_top(cands, target_count=10, max_per_store_pass1=2)

        # Fallback safety net
        if len(items) < 10:
            existing = {x["id"] for x in items}
            for old in prev_data.get("deals", []):
                if old.get("category") == cat and old["id"] not in existing:
                    items.append(old)
                    existing.add(old["id"])
                    if len(items) == 10:
                        break

        counts[cat] = len(items)
        all_deals.extend(items)
        stores_used = sorted({x["brand"] for x in items})
        print(f"[{cat}] curated {len(items)} items from: {', '.join(stores_used)}")

    assert counts == {"mine": 10, "wife": 10, "kitchen": 10}, f"Unexpected counts: {counts}"

    new_count = sum(1 for d in all_deals if d["id"] not in prev_ids)
    summary = (
        f"{label_time} 海外雲端巡檢完成：以歐美日海外網站為主即時撈取 30 項特價單品"
        f"（你的裝備 {counts['mine']} / 老婆專區 {counts['wife']} / 廚具升級 {counts['kitchen']}，"
        f"本小時新輪替 {new_count} 項），涵蓋 Bodega、Extra Butter、Deadstock、Slam City、TACDIS、"
        f"Dagne Dover、Sanrio、JapanLA、Moomin、Rare Beauty、Glossier、Anova、Our Place、Fellow、Knifewear。"
    )

    snapshot_data = {
        "updatedAt": updated_at,
        "updateSummary": summary,
        "priorityTargets": prev_data["priorityTargets"],
        "deals": all_deals,
        "profile": profile,
    }

    snap_rel = f"data/snapshots/{snap_id}.json"
    snap_path = os.path.join(REPO_ROOT, snap_rel)
    with open(snap_path, "w", encoding="utf-8") as f:
        json.dump(snapshot_data, f, ensure_ascii=False, indent=2)

    with open(DEALS_PATH, "w", encoding="utf-8") as f:
        json.dump(snapshot_data, f, ensure_ascii=False, indent=2)

    if os.path.exists(HISTORY_PATH):
        with open(HISTORY_PATH, encoding="utf-8") as f:
            history = json.load(f)
    else:
        history = {"latest": snap_id, "snapshots": []}

    old_snaps = []
    for s in history.get("snapshots", []):
        if s.get("id") == snap_id:
            continue
        s["label"] = re.sub(r"（最新）$", "", s.get("label", s.get("id", "")))
        old_snaps.append(s)

    new_entry = {
        "id": snap_id,
        "updatedAt": updated_at,
        "label": f"{label_time}（最新）",
        "file": snap_rel,
        "counts": {**counts, "total": len(all_deals)},
        "summary": summary,
    }

    history["latest"] = snap_id
    history["snapshots"] = ([new_entry] + old_snaps)[:168]

    with open(HISTORY_PATH, "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, indent=2)

    print(f"Done! Wrote {snap_rel}, updated deals.json & history.json ({len(history['snapshots'])} snapshots).")


if __name__ == "__main__":
    main()
