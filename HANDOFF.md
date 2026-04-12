# 任務交接文件

## 目標
每天早上 9 點自動搜尋「政府電子採購網」的法律服務標案，整理資訊後 Email 通知使用者。

---

## 已完成的事

### 建立的檔案（均在 branch: `claude/automate-tender-email-alerts-cBxT3`）

| 檔案 | 說明 |
|------|------|
| `TenderAlert.gs` | Google Apps Script 版本，可貼到 script.google.com 直接使用 |
| `scripts/tender_alert.py` | Python 版本，搜尋採購網並輸出 result.json + result.html |
| `scripts/SCHEDULED_TASK_PROMPT.md` | Claude Code 雲端排程的設定說明 |

---

## 兩個可用方案

### 方案 A：Google Apps Script（推薦，免費無上限）

1. 打開 https://script.google.com → 新增專案
2. 貼上 `TenderAlert.gs` 全部內容
3. 修改第 15 行：`RECIPIENT_EMAIL: 'your-email@example.com'` → 改成真實 Email
4. 執行 `setupDailyTrigger()` → 授權 Google 權限
5. 完成，每天 9:00 自動寄信

**優點**：免費、直接寄信、不佔 Claude 排程名額  
**風險**：直接爬 HTML，若政府網站改版可能失效

### 方案 B：Claude Code 雲端排程

1. 打開 https://claude.ai/code/scheduled → New scheduled task
2. 設定 Repository、每日 09:00、Network access: Full
3. 需要 Gmail Connector 授權
4. 腳本執行後建立 Gmail 草稿，使用者手動發送

**優點**：不需要 Email 密碼  
**限制**：各方案排程名額有限（Max 5x 約 3 個）

---

## 待解決問題

### 爬蟲可靠性問題
目前兩個方案都是直接爬 `web.pcc.gov.tw` 的 HTML，有以下風險：
- 政府網站可能封鎖非瀏覽器請求
- HTML 結構改版會導致解析失敗

### 更可靠的替代 API（尚未實作）
研究發現以下更穩定的資料來源：
- **g0v 社群 API**：`https://pcc.g0v.ronny.tw/` — JSON 格式、有 keyword 搜尋
- **政府開放資料平台**：`https://data.gov.tw/dataset/16370` — 官方資料，每日更新
- **官方 RSS**：`https://www.pcc.gov.tw/Rss.aspx?...`

**下一步建議**：改用 `pcc.g0v.ronny.tw` 的 API，比爬 HTML 可靠得多。

---

## 使用者需求確認
- 收件 Email：**尚未提供**（使用者被中斷，未填寫）
- 偏好方案：**尚未確認**（使用者對兩方案均有疑慮）
- 使用者目前有 591 排程佔著 Claude 排程名額
