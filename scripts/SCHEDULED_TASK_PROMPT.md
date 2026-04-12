# Claude Code 雲端排程任務設定

## 排程任務名稱
政府電子採購網・法律服務標案日報

## 執行頻率
每天 09:00（台北時間）

## 任務 Prompt（貼入 claude.ai/code/scheduled 的指令欄）

```
請執行以下步驟，搜尋政府電子採購網的法律服務標案並寄送日報：

1. 進入專案根目錄，執行腳本：
   python scripts/tender_alert.py

2. 若腳本執行成功，Email 將自動寄出至環境變數 RECIPIENT_EMAIL 所設定的地址。

3. 若發生任何錯誤，請在執行記錄中顯示錯誤原因，並嘗試直接用 Python 
   重新搜尋 https://web.pcc.gov.tw/tps/atm/AtmMeasureSelfDeclList.do，
   關鍵字為「法律服務」，再將結果整理後寄出 Email。
```

## 必填環境變數

在 claude.ai/code/scheduled 的「Environment」設定中加入：

| 變數名稱              | 說明                                    | 範例                      |
|-----------------------|-----------------------------------------|---------------------------|
| `RECIPIENT_EMAIL`     | 收件人 Email（你的信箱）                | `jerry@example.com`       |
| `GMAIL_USER`          | 用來寄信的 Gmail 帳號                   | `sender@gmail.com`        |
| `GMAIL_APP_PASSWORD`  | Gmail 應用程式密碼（16 碼，非登入密碼） | `abcd efgh ijkl mnop`     |

## Gmail 應用程式密碼申請步驟

1. 前往 https://myaccount.google.com/security
2. 確認已開啟「兩步驟驗證」
3. 搜尋「應用程式密碼」並建立一組新密碼
4. 選擇「郵件」＋「Windows 電腦」（或其他）
5. 複製產生的 16 碼密碼（中間空格可去除）→ 填入 `GMAIL_APP_PASSWORD`

## 網路存取設定

在 claude.ai/code/scheduled 的「Network access」選擇 **Full**  
（因為需要連到 web.pcc.gov.tw）

## 設定步驟

1. 前往 https://claude.ai/code/scheduled
2. 點擊「New scheduled task」
3. 填入任務名稱：`政府電子採購網・法律服務標案日報`
4. Repositories：選擇 `writer0805-lgtm/Jerry-sSimplyAccounting`
5. Schedule：Daily，09:00，Timezone: Asia/Taipei
6. Prompt：貼入上方「任務 Prompt」內容
7. Environment variables：填入上方三個環境變數
8. Network access：選 Full
9. 儲存並啟用
