# 前端原始檔

原本的單檔 `src/web_decoded.html`（約 8,300 行）依功能拆成下列檔案，`npm run build` 會把它們組回去，再產生 `public/assets/app.js`、`app.css`。拆分只是搬移，組回的內容與原檔逐位元組相同。

| 檔案 | 內容 |
| --- | --- |
| `page.html` | 外殼，含 `/*@STYLES@*/`、`<!--@MARKUP@-->`、`/*@SCRIPT@*/` 三個位置 |
| `styles.css` | 全部樣式（主題由 `scripts/addThemes.cjs` 在建置時加入） |
| `markup.html` | App 的 HTML 結構 |
| `js/00-error-report.js` | IIFE 開頭、錯誤回報與提示條 |
| `js/01-state.js` | 全域狀態、本機資料載入 |
| `js/02-providers.js` | 供應商面板、模型管理 |
| `js/03-server-store.js` | 伺服器儲存與同步 |
| `js/04-files.js` | 檔案上傳 |
| `js/05-skills-memory.js` | 技能、Memory |
| `js/06-search-keys-backup.js` | 語意檢索、金鑰、備份 |
| `js/07-agents.js` | Agent／角色 |
| `js/08-tool-rules-settings.js` | 工具規則、embedding、金鑰輪替、備份還原 |
| `js/09-markdown-speech.js` | 外觀、Markdown 渲染、朗讀 |
| `js/10-local-store-profile.js` | 對話與個人資料存檔、暫時對話 |
| `js/11-chat-view.js` | 新對話、首頁建議、載入對話畫面 |
| `js/12-tools.js` | 工具呼叫合併、確認卡、工具迴圈 |
| `js/13-messages.js` | 訊息泡泡 |
| `js/14-artifacts.js` | Artifact 面板與發布 |
| `js/15-send.js` | 送出訊息、串流處理 |
| `js/16-model-ui.js` | 模型選單、語言、指令面板、輸入區選單 |
| `js/17-sidebar-history.js` | 側欄、歷史、已發布清單 |
| `js/18-projects-docs.js` | 專案、文件與資料夾 |
| `js/19-composer-media.js` | 附件、語音輸入 |
| `js/20-settings-modals.js` | 設定與個人資料視窗 |
| `js/21-connectors-knowledge-share.js` | 連接器、知識庫、分享 |
| `js/22-init.js` | `initApp` 與 IIFE 結尾 |

## 規則

- `js/*.js` 是**同一個 IIFE 的片段**，依檔名順序直接串接、共用同一個閉包。它們不是 ES 模組，單獨打開會語法不完整；新增片段時用兩位數前綴排好順序。
- 只改這裡，不要直接改 `public/assets/app.js`。改完跑 `npm run check`：產物與原始檔不一致時測試會失敗。
- 要看組好的完整頁面：`node scripts/web-source.mjs > /tmp/full.html`。
