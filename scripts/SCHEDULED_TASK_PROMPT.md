# Claude Code 雲端排程任務設定

## 排程任務名稱
政府電子採購網・法律服務標案日報

## 執行頻率
每天 09:00（台北時間）

---

## 任務 Prompt

> 請將下方內容完整貼入 claude.ai/code/scheduled 的 Prompt 欄位。
> **記得把 `你的Email@gmail.com` 換成你的真實 Email。**

```
請執行以下步驟：

1. 在專案根目錄執行爬蟲腳本：
   python scripts/tender_alert.py

2. 讀取輸出結果：
   - JSON 結果：tender_result/result.json
   - 取出 "subject"（主旨）和 "html_body"（HTML 內文）

3. 使用 Gmail 工具，在我的信箱建立一封草稿：
   - 收件人：你的Email@gmail.com
   - 主旨：使用 result.json 中的 "subject" 欄位
   - 內文：使用 result.json 中的 "html_body" 欄位（HTML 格式）

4. 草稿建立完成後，輸出摘要：今日找到幾筆標案、草稿主旨為何。
```

---

## 設定步驟

### 1. 前往排程設定頁面
打開：**https://claude.ai/code/scheduled**
點擊「**New scheduled task**」

### 2. 填入基本設定

| 欄位 | 填入值 |
|------|--------|
| **Name** | 政府電子採購網・法律服務標案日報 |
| **Repository** | `writer0805-lgtm/Jerry-sSimplyAccounting` |
| **Prompt** | 貼入上方 Prompt（記得換 Email） |

### 3. 設定排程時間

- **Schedule**：Daily
- **Time**：09:00
- **Timezone**：Asia/Taipei

### 4. 設定網路存取

- **Network access**：**Full**（需要連到 web.pcc.gov.tw）

### 5. 確認 Gmail Connector 已啟用

- 在「**Connectors**」區塊確認 Gmail 已連結
- 若尚未連結，點擊「Add connector」→ 選擇 Gmail → 授權

### 6. 儲存並啟用

點擊「**Create task**」，完成！

---

## 運作流程

```
每天 09:00（台北時間）
      ↓
Anthropic 雲端啟動 Claude Code 工作階段
      ↓
執行 python scripts/tender_alert.py
（搜尋政府電子採購網的法律服務標案）
      ↓
解析 tender_result/result.json
      ↓
透過 Gmail Connector 在您的信箱建立草稿
      ↓
您收到 Gmail 草稿通知 → 確認後手動發送
```

---

## 注意事項

- **不需要** App Password 或任何密碼
- **不需要** 開著電腦或 Claude Code
- 草稿建立後，Gmail 會自動通知您
- 若當天無符合標案，草稿主旨會標示「共 0 筆」
