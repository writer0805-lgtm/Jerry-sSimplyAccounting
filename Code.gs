// ============================================================
// 智慧記帳本 - Google Apps Script 後端
// 使用方式：貼到 Google Apps Script，部署為 Web 應用程式
// ============================================================

const SHEET_NAME = '記帳';

function doGet(e) {
  return handleRequest(e);
}

function doPost(e) {
  return handleRequest(e);
}

function handleRequest(e) {
  try {
    const sheet = getOrCreateSheet();

    // GET: 取得所有記錄
    if (!e.postData) {
      return respond(getAllRows(sheet));
    }

    // POST: 新增 / 刪除
    const payload = JSON.parse(e.postData.contents);

    if (payload.action === 'add') {
      sheet.appendRow([
        payload.id,
        payload.desc,
        payload.amount,
        payload.date,
        payload.type,
        payload.main,
        payload.sub,
        new Date().toISOString()  // 建立時間
      ]);
      return respond({ success: true });
    }

    if (payload.action === 'delete') {
      const data = sheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]) === String(payload.id)) {
          sheet.deleteRow(i + 1);
          return respond({ success: true });
        }
      }
      return respond({ error: '找不到該筆記錄' });
    }

    return respond({ error: '未知的 action' });

  } catch (err) {
    return respond({ error: err.message });
  }
}

// ── 工具函式 ─────────────────────────────────────────────────

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    // 建立欄位標題
    sheet.appendRow(['id', '名目', '金額', '日期', '類型', '大類別', '子類別', '建立時間']);
    // 凍結標題列
    sheet.setFrozenRows(1);
    // 欄位寬度
    sheet.setColumnWidth(1, 160);  // id
    sheet.setColumnWidth(2, 120);  // 名目
    sheet.setColumnWidth(3, 80);   // 金額
    sheet.setColumnWidth(4, 100);  // 日期
    sheet.setColumnWidth(5, 60);   // 類型
    sheet.setColumnWidth(6, 60);   // 大類別
    sheet.setColumnWidth(7, 80);   // 子類別
    sheet.setColumnWidth(8, 160);  // 建立時間
  }

  return sheet;
}

function getAllRows(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  const headers = data[0];
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

function respond(data) {
  const output = ContentService.createTextOutput(JSON.stringify(data));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}
