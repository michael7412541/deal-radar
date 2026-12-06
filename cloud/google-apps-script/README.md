# Google Apps Script 每小時雲端排程設定指南（3 分鐘上線）

利用 Google 帳號內建的免費 **Google Apps Script**（純雲端 24/7 執行、免信用卡），每小時準點呼叫 GitHub `workflow_dispatch` API，徹底避開 GitHub Actions 免費版 `schedule` 被限流成每 7–9 小時跑一次的問題。

## 步驟 1：產生最小權限 GitHub Token（1 分鐘）
1. 開啟 [GitHub Fine-grained personal access tokens](https://github.com/settings/personal-access-tokens/new)
2. **Token name**：填 `deal-radar-hourly-trigger`
3. **Expiration**：選 `No expiration` 或 `1 year`
4. **Repository access**：選 `Only select repositories` → 勾選 `michael7412541/deal-radar`
5. **Permissions → Repository permissions**：
   - **Actions**：選 **`Read and write`**（其餘全部保持 No access）
6. 按下 **Generate token**，複製產生的 `github_pat_...` 字串。

## 步驟 2：建立 Google Apps Script（1 分鐘）
1. 開啟 [script.google.com](https://script.google.com/) → 按左上角 **「新專案」**，將專案改名為 `Deal Radar 每小時排程`。
2. 把編輯器內預設的 `function myFunction() {}` 全部刪掉，貼上 [trigger.gs](./trigger.gs) 的完整程式碼，按 `Ctrl+S` 儲存。
3. 點左側齒輪 **「專案設定」** → 滑到底部 **「指令碼屬性」** → 按 **「新增指令碼屬性」**：
   - **屬性**：`GITHUB_TOKEN`
   - **值**：貼上步驟 1 複製的 `github_pat_...`
   - 按 **「儲存指令碼屬性」**。

## 步驟 3：一鍵啟動每小時排程並實測（1 分鐘）
1. 回到左側 **`<>` 編輯器**。
2. 上方函式下拉選單選 **`setupHourlyTrigger`** → 按 **「執行」**（首次執行會跳出 Google 授權視窗，點「審查權限 → 進階 → 前往 Deal Radar 每小時排程 → 允許」即可）。
3. 接著上方函式下拉選單選 **`testRunNow`** → 按 **「執行」**：
   - 下方執行紀錄出現 `成功觸發 Hourly Deal Radar Refresh！(HTTP 204)` 與最新 Actions 執行網址即完成！
4. 之後 Google 雲端就會 **24 小時全年無休、每 1 小時準點觸發**，並自動累積時間點快照到你的 Deal Radar 網頁右上角選單。
