const STORAGE_SAVED = "dealRadar.savedIds.v1";
const STORAGE_DISMISSED = "dealRadar.dismissedIds.v1";

const state = {
  data: null,
  history: [],
  latestSnapshotId: null,
  activeSnapshotId: null,
  activeTab: "priority",
  query: "",
  deepOnly: false,
  savedIds: new Set(JSON.parse(localStorage.getItem(STORAGE_SAVED) || "[]")),
  dismissedIds: new Set(JSON.parse(localStorage.getItem(STORAGE_DISMISSED) || "[]")),
};

const els = {
  updatedTime: document.getElementById("updatedTime"),
  updateSummary: document.getElementById("updateSummary"),
  snapshotSelect: document.getElementById("snapshotSelect"),
  backToLatestBtn: document.getElementById("backToLatestBtn"),
  historyNotice: document.getElementById("historyNotice"),
  historyNoticeText: document.getElementById("historyNoticeText"),
  bannerLatestBtn: document.getElementById("bannerLatestBtn"),
  countGmail: document.getElementById("countGmail"),
  countMine: document.getElementById("countMine"),
  countWife: document.getElementById("countWife"),
  countKitchen: document.getElementById("countKitchen"),
  savedCount: document.getElementById("savedCount"),
  filterBar: document.getElementById("filterBar"),
  searchInput: document.getElementById("searchInput"),
  deepDiscountOnly: document.getElementById("deepDiscountOnly"),
  resetDismissedBtn: document.getElementById("resetDismissedBtn"),
  viewPriority: document.getElementById("viewPriority"),
  viewDeals: document.getElementById("viewDeals"),
  viewProfile: document.getElementById("viewProfile"),
  refreshBtn: document.getElementById("refreshBtn"),
  toast: document.getElementById("toast"),
};

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.remove("show"), 2000);
}

function formatTime(iso) {
  if (!iso) return "尚未更新";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }) + " 更新";
}

function persistSets() {
  localStorage.setItem(STORAGE_SAVED, JSON.stringify([...state.savedIds]));
  localStorage.setItem(STORAGE_DISMISSED, JSON.stringify([...state.dismissedIds]));
  els.savedCount.textContent = state.savedIds.size;
  els.resetDismissedBtn.hidden = state.dismissedIds.size === 0;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderPhoto(src, alt, topBadge, topTone, bottomLabel) {
  return `
    <div class="photo-box">
      <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('is-fallback'); this.replaceWith(document.createTextNode(this.alt));" />
      ${topBadge ? `<span class="photo-badge-tl ${escapeHtml(topTone || "")}">${escapeHtml(topBadge)}</span>` : ""}
      ${bottomLabel ? `<span class="photo-badge-bl">${escapeHtml(bottomLabel)}</span>` : ""}
    </div>
  `;
}

function renderPriority() {
  const { tv, table, phone } = state.data.priorityTargets;
  const pct = Math.min(100, Math.max(8, Math.round(((phone.msrp - phone.currentLow) / (phone.msrp - phone.targetPrice)) * 100)));
  const isHit = phone.currentLow <= phone.targetPrice;

  const renderPickGroup = (group) => `
    <div class="priority-block">
      <div class="priority-header">
        <h2>${escapeHtml(group.title)}</h2>
        <span class="budget-tag">預算 ${escapeHtml(group.budget)}</span>
      </div>
      <p class="criteria-note">${escapeHtml(group.criteria)}</p>
      <div class="compare-grid">
        ${group.picks.map((p, idx) => `
          <article class="compare-card ${idx === 0 ? "highlight" : ""}">
            ${renderPhoto(p.image, p.name, p.badge, idx === 0 ? "hot" : "olive", p.source)}
            <div class="card-inner">
              <h3>${escapeHtml(p.name)}</h3>
              <div class="price-row">
                <span class="price-figure">${escapeHtml(p.priceText)}</span>
                ${p.origPriceText ? `<span class="orig-note">${escapeHtml(p.origPriceText)}</span>` : ""}
              </div>
              <div class="spec-list">
                ${Object.entries(p.specs).map(([k, v]) => `
                  <div class="spec-row">
                    <span class="spec-key">${escapeHtml(k)}</span>
                    <span class="spec-val">${escapeHtml(v)}</span>
                  </div>
                `).join("")}
              </div>
              <p class="verdict">${escapeHtml(p.verdict)}</p>
              <div class="deal-actions">
                <a class="primary-link" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">查看商品（${escapeHtml(p.source)}）</a>
              </div>
            </div>
          </article>
        `).join("")}
      </div>
    </div>
  `;

  els.viewPriority.innerHTML = `
    ${renderPickGroup(tv)}
    ${renderPickGroup(table)}
    <div class="priority-block">
      <div class="priority-header">
        <h2>老婆換機雷達：${escapeHtml(phone.name)}</h2>
        <span class="budget-tag">目標 NT$${phone.targetPrice.toLocaleString()} 以內</span>
      </div>
      <div class="watch-card">
        ${renderPhoto(phone.image, phone.name, isHit ? "已達目標價" : "價格監控中", isHit ? "hot" : "olive", "台灣通訊行行情")}
        <div class="watch-body">
          <div class="watch-top">
            <strong>目前空機行情追蹤</strong>
            <span class="watch-status ${isHit ? "hit" : ""}">${escapeHtml(phone.status)}</span>
          </div>
          <div class="price-track">
            <div class="price-box"><span>台灣原價</span><strong>NT$${phone.msrp.toLocaleString()}</strong></div>
            <div class="price-box"><span>目前低價</span><strong>NT$${phone.currentLow.toLocaleString()}</strong></div>
            <div class="price-box"><span>入手目標</span><strong>NT$${phone.targetPrice.toLocaleString()}</strong></div>
          </div>
          <div class="progress-rail" aria-label="降價進度 ${pct}%">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
          <p class="verdict">${escapeHtml(phone.note)}</p>
          <div class="deal-actions" style="margin-top:12px;">
            <a class="primary-link" href="${escapeHtml(phone.url)}" target="_blank" rel="noopener noreferrer">查看地標網通即時報價</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

function getFilteredDeals() {
  const all = state.data.deals || [];
  const q = state.query.trim().toLowerCase();

  return all
    .filter((d) => {
      if (state.activeTab === "saved") return state.savedIds.has(d.id);
      if (state.dismissedIds.has(d.id)) return false;
      if (state.activeTab === "gmail" && !d.fromGmail) return false;
      if (state.activeTab === "mine" && d.category !== "mine") return false;
      if (state.activeTab === "wife" && d.category !== "wife") return false;
      if (state.activeTab === "kitchen" && d.category !== "kitchen") return false;
      if (state.deepOnly && (d.discountPercent || 0) < 40) return false;
      if (q) {
        const hay = `${d.title} ${d.brand} ${d.salePrice || ""} ${d.fitNote || ""} ${d.reason} ${d.promoCode || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));
}

function renderDeals() {
  const items = getFilteredDeals();
  if (items.length === 0) {
    els.viewDeals.innerHTML = `
      <div class="empty-state">
        <p>目前這個篩選條件下沒有符合的單品。</p>
        <p>可以取消「只看 6 折以下」開關，或切換其他分類查看。</p>
      </div>
    `;
    return;
  }

  els.viewDeals.innerHTML = `
    <div class="deal-grid">
      ${items.map((d) => {
        const isDeep = (d.discountPercent || 0) >= 40;
        const isWife = d.category === "wife";
        const isSaved = state.savedIds.has(d.id);
        const badgeTone = isDeep ? "hot" : isWife ? "wife" : "olive";
        return `
          <article class="product-card ${isDeep ? "deep-deal" : ""} ${isWife ? "wife-deal" : ""}">
            ${renderPhoto(d.image, d.title, d.discountLabel, badgeTone, `${d.brand}｜${d.shipping}`)}
            <div class="card-inner">
              <div class="deal-meta">
                ${d.fromGmail ? '<span class="tag tag-gmail">Gmail 即時特價</span>' : ""}
                ${isWife ? '<span class="tag tag-wife">老婆專區</span>' : ""}
                <span class="tag">${escapeHtml(d.expires || "限時活動")}</span>
              </div>
              <h3>${escapeHtml(d.title)}</h3>
              <div class="price-row">
                <span class="price-figure">${escapeHtml(d.salePrice || "")}</span>
                ${d.origPrice ? `<span class="orig-price">${escapeHtml(d.origPrice)}</span>` : ""}
              </div>
              ${d.fitNote ? `<p class="fit-note">${escapeHtml(d.fitNote)}</p>` : ""}
              <p class="deal-reason">${escapeHtml(d.reason)}</p>
              <div class="deal-actions">
                <a class="primary-link" href="${escapeHtml(d.url)}" target="_blank" rel="noopener noreferrer">前往查看單品</a>
                ${d.promoCode ? `<button class="code-btn" data-copy="${escapeHtml(d.promoCode)}">碼：${escapeHtml(d.promoCode)}</button>` : ""}
                <button class="ghost-btn ${isSaved ? "saved" : ""}" data-save="${escapeHtml(d.id)}">${isSaved ? "已收藏" : "收藏"}</button>
                ${state.activeTab !== "saved" ? `<button class="ghost-btn" data-dismiss="${escapeHtml(d.id)}">略過</button>` : ""}
              </div>
            </div>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function renderProfile() {
  const p = state.data.profile;
  els.viewProfile.innerHTML = `
    <div class="profile-grid">
      <section class="profile-card">
        <h2>身形與選物規則</h2>
        <ul class="plain-list">
          <li><strong>身形尺碼：</strong>${escapeHtml(p.body)}</li>
          <li><strong>穿搭風格：</strong>${escapeHtml(p.style)}</li>
          <li><strong>折扣與採購原則：</strong>${escapeHtml(p.discountRule)}</li>
        </ul>
      </section>

      <section class="profile-card">
        <h2>已有裝備清單（自動避開重複推薦）</h2>
        <ul class="plain-list">
          ${p.ownedGear.map((g) => `<li>${escapeHtml(g)}</li>`).join("")}
        </ul>
      </section>

      <section class="profile-card">
        <h2>偏好品牌與老婆關鍵字</h2>
        <div class="chip-list" style="margin-bottom:12px;">
          ${p.brands.map((b) => `<span class="tag">${escapeHtml(b)}</span>`).join("")}
        </div>
        <div class="chip-list">
          ${p.wifeLikes.map((w) => `<span class="tag tag-wife">${escapeHtml(w)}</span>`).join("")}
        </div>
      </section>

      <section class="profile-card">
        <h2>常逛國外特賣直達連結</h2>
        <div class="chip-list">
          ${p.quickSites.map((s) => `<a class="site-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.name)}</a>`).join("")}
        </div>
      </section>
    </div>
  `;
}

function updateTabCounts() {
  const deals = (state.data && state.data.deals) || [];
  const active = deals.filter((d) => !state.dismissedIds.has(d.id));
  if (els.countGmail) els.countGmail.textContent = active.filter((d) => d.fromGmail).length;
  if (els.countMine) els.countMine.textContent = active.filter((d) => d.category === "mine").length;
  if (els.countWife) els.countWife.textContent = active.filter((d) => d.category === "wife").length;
  if (els.countKitchen) els.countKitchen.textContent = active.filter((d) => d.category === "kitchen").length;
}

function updateSnapshotBanner() {
  const isHistorical =
    state.activeSnapshotId &&
    state.latestSnapshotId &&
    state.activeSnapshotId !== state.latestSnapshotId;
  if (els.backToLatestBtn) els.backToLatestBtn.hidden = !isHistorical;
  if (els.historyNotice) {
    els.historyNotice.hidden = !isHistorical;
    if (isHistorical) {
      const snap = state.history.find((s) => s.id === state.activeSnapshotId);
      const label = snap ? snap.label : state.activeSnapshotId;
      els.historyNoticeText.textContent = `目前正在檢視歷史時間點：${label}`;
    }
  }
}

function renderSnapshotPicker() {
  if (!els.snapshotSelect) return;
  if (!state.history.length) {
    els.snapshotSelect.innerHTML = `<option value="">目前版本</option>`;
    return;
  }
  els.snapshotSelect.innerHTML = state.history
    .map((s) => {
      const c = s.counts ? ` (${s.counts.mine}/${s.counts.wife}/${s.counts.kitchen})` : "";
      return `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}${escapeHtml(c)}</option>`;
    })
    .join("");
  if (state.activeSnapshotId) {
    els.snapshotSelect.value = state.activeSnapshotId;
  }
}

function render() {
  if (!state.data) return;
  els.updatedTime.textContent = formatTime(state.data.updatedAt);
  els.updateSummary.textContent = state.data.updateSummary || "";
  persistSets();
  updateTabCounts();
  updateSnapshotBanner();

  const isDealTab = ["gmail", "mine", "wife", "kitchen", "saved"].includes(state.activeTab);
  els.filterBar.hidden = !isDealTab;
  els.viewPriority.hidden = state.activeTab !== "priority";
  els.viewDeals.hidden = !isDealTab;
  els.viewProfile.hidden = state.activeTab !== "profile";

  if (state.activeTab === "priority") renderPriority();
  else if (isDealTab) renderDeals();
  else renderProfile();
}

async function loadSnapshot(snapshotId, showFeedback = false) {
  const snap = state.history.find((s) => s.id === snapshotId);
  const targetFile = snap ? snap.file : "data/deals.json";
  try {
    const res = await fetch(`${targetFile}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    state.activeSnapshotId = snap ? snap.id : state.latestSnapshotId;
    if (els.snapshotSelect && state.activeSnapshotId) {
      els.snapshotSelect.value = state.activeSnapshotId;
    }
    const url = new URL(window.location.href);
    if (state.activeSnapshotId && state.activeSnapshotId !== state.latestSnapshotId) {
      url.searchParams.set("snapshot", state.activeSnapshotId);
    } else {
      url.searchParams.delete("snapshot");
    }
    window.history.replaceState({}, "", url);
    render();
    if (showFeedback) {
      showToast(snap ? `已切換至 ${snap.label}` : "已重新載入最新清單");
    }
  } catch (err) {
    els.updatedTime.textContent = "載入失敗";
    els.viewPriority.innerHTML = `<div class="empty-state">無法讀取資料檔案（${escapeHtml(err.message)}），請稍後重整頁面。</div>`;
  }
}

async function loadData(showFeedback = false) {
  try {
    const hRes = await fetch(`data/history.json?t=${Date.now()}`, { cache: "no-store" });
    if (hRes.ok) {
      const hData = await hRes.json();
      state.history = Array.isArray(hData.snapshots) ? hData.snapshots : [];
      state.latestSnapshotId = hData.latest || (state.history[0] && state.history[0].id) || null;
      const requested = new URLSearchParams(window.location.search).get("snapshot");
      const hasRequested = requested && state.history.some((s) => s.id === requested);
      const targetId = showFeedback ? state.latestSnapshotId : (hasRequested ? requested : state.latestSnapshotId);
      state.activeSnapshotId = targetId;
      renderSnapshotPicker();
      await loadSnapshot(targetId, showFeedback);
      return;
    }
  } catch {
    // Fallback to data/deals.json if history.json is unavailable
  }

  try {
    const res = await fetch(`data/deals.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    render();
    if (showFeedback) showToast("已重新載入最新清單");
  } catch (err) {
    els.updatedTime.textContent = "載入失敗";
    els.viewPriority.innerHTML = `<div class="empty-state">無法讀取資料檔案（${escapeHtml(err.message)}），請稍後重整頁面。</div>`;
  }
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.activeTab = btn.dataset.tab;
    render();
  });
});

if (els.snapshotSelect) {
  els.snapshotSelect.addEventListener("change", (e) => {
    if (e.target.value) loadSnapshot(e.target.value, true);
  });
}

const goLatest = () => {
  if (state.latestSnapshotId) loadSnapshot(state.latestSnapshotId, true);
};
if (els.backToLatestBtn) els.backToLatestBtn.addEventListener("click", goLatest);
if (els.bannerLatestBtn) els.bannerLatestBtn.addEventListener("click", goLatest);

els.searchInput.addEventListener("input", (e) => {
  state.query = e.target.value;
  renderDeals();
});

els.deepDiscountOnly.addEventListener("change", (e) => {
  state.deepOnly = e.target.checked;
  renderDeals();
});

els.resetDismissedBtn.addEventListener("click", () => {
  state.dismissedIds.clear();
  persistSets();
  updateTabCounts();
  renderDeals();
  showToast("已還原所有略過項目");
});

els.viewDeals.addEventListener("click", async (e) => {
  const copyBtn = e.target.closest("[data-copy]");
  if (copyBtn) {
    const code = copyBtn.dataset.copy;
    try {
      await navigator.clipboard.writeText(code);
      showToast(`已複製優惠碼：${code}`);
    } catch {
      showToast(`優惠碼：${code}`);
    }
    return;
  }

  const saveBtn = e.target.closest("[data-save]");
  if (saveBtn) {
    const id = saveBtn.dataset.save;
    if (state.savedIds.has(id)) {
      state.savedIds.delete(id);
      showToast("已取消收藏");
    } else {
      state.savedIds.add(id);
      showToast("已加入收藏");
    }
    persistSets();
    renderDeals();
    return;
  }

  const dismissBtn = e.target.closest("[data-dismiss]");
  if (dismissBtn) {
    state.dismissedIds.add(dismissBtn.dataset.dismiss);
    persistSets();
    updateTabCounts();
    renderDeals();
    showToast("已略過此項目");
  }
});

els.refreshBtn.addEventListener("click", () => loadData(true));

loadData(false);
