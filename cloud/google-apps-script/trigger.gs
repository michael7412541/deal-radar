/**
 * Deal Radar — Google Apps Script 每小時雲端排程觸發器
 *
 * 用途：
 *   避開 GitHub Actions 免費版 `schedule` 每 7–9 小時才跑一次的限流，
 *   透過 Google 雲端每小時準時呼叫 GitHub `workflow_dispatch` API，
 *   立即觸發 `Hourly Deal Radar Refresh` 抓取 30 項最新商品並更新 GitHub Pages。
 *
 * 初次設定（只需做一次）：
 *   1. 在專案設定（齒輪圖示）>「指令碼屬性」新增：
 *      屬性名稱：GITHUB_TOKEN
 *      屬性值：你的 GitHub Fine-grained PAT（僅需勾選 deal-radar 的 Actions: Read and write）
 *   2. 在上方函式選單選 `setupHourlyTrigger` 並按「執行」（建立每小時自動排程）
 *   3. 選 `testRunNow` 並按「執行」立即驗證雲端觸發成功（預期看到 HTTP 204）
 */

const GITHUB_OWNER = 'michael7412541';
const GITHUB_REPO = 'deal-radar';
const WORKFLOW_FILE = 'hourly-refresh.yml';
const TARGET_BRANCH = 'main';

/**
 * 每小時由 Google 雲端自動呼叫的主函式
 */
function triggerHourlyDealRadar() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) {
    throw new Error('找不到指令碼屬性 GITHUB_TOKEN，請先至「專案設定 > 指令碼屬性」新增！');
  }

  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`;
  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'deal-radar-google-apps-script',
    },
    payload: JSON.stringify({ ref: TARGET_BRANCH }),
    muteHttpExceptions: true,
  };

  const res = UrlFetchApp.fetch(url, options);
  const code = res.getResponseCode();
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');

  if (code === 204) {
    Logger.log(`[${nowStr} +08:00] 成功觸發 Hourly Deal Radar Refresh！(HTTP 204)`);
    return true;
  }

  throw new Error(`[${nowStr} +08:00] 觸發失敗 (HTTP ${code}): ${res.getContentText()}`);
}

/**
 * 一鍵建立每小時自動排程（會先清除舊的重複觸發器，避免重複跑）
 */
function setupHourlyTrigger() {
  const existing = ScriptApp.getProjectTriggers();
  for (const t of existing) {
    if (t.getHandlerFunction() === 'triggerHourlyDealRadar') {
      ScriptApp.deleteTrigger(t);
    }
  }

  ScriptApp.newTrigger('triggerHourlyDealRadar')
    .timeBased()
    .everyHours(1)
    .create();

  Logger.log('已建立每小時自動執行排程（triggerHourlyDealRadar）！');
}

/**
 * 立即測試執行一次，並查詢最新一次 GitHub Actions 狀態
 */
function testRunNow() {
  triggerHourlyDealRadar();
  Utilities.sleep(4000);

  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  const runsUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=1`;
  const res = UrlFetchApp.fetch(runsUrl, {
    method: 'get',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() === 200) {
    const data = JSON.parse(res.getContentText());
    const latest = data.workflow_runs && data.workflow_runs[0];
    if (latest) {
      Logger.log(`最新執行紀錄：#${latest.id} | 觸發方式=${latest.event} | 狀態=${latest.status} | 網址=${latest.html_url}`);
    }
  }
}
