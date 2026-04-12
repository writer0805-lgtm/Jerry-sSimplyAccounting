// ============================================================
// 政府電子採購網 - 法律服務標案自動搜尋與 Email 通知系統
// TenderAlert.gs
//
// 【首次使用步驟】
// 1. 修改下方「使用者設定區」的 RECIPIENT_EMAIL 為您的 Email
// 2. 在 Google Apps Script 編輯器中，執行 setupDailyTrigger() 一次
//    以設定每天早上 9:00 自動執行
// 3. 授權必要的 Google 權限（UrlFetchApp、GmailApp）
// 4. 可執行 testManually() 立即測試是否正常運作
// ============================================================

// ======== 使用者設定區（請依需求修改） ========
var TENDER_CONFIG = {
  RECIPIENT_EMAIL:  'your-email@example.com',   // ← 請改為您的 Email 地址
  SEARCH_KEYWORDS:  '法律服務',                   // 搜尋關鍵字（可改為其他詞彙）
  DAYS_BACK:        1,                            // 搜尋最近幾天內的標案（1 = 今天）
  MAX_PAGES:        5,                            // 最多搜尋幾頁結果
  TIMEZONE:         'Asia/Taipei',
  BASE_URL:         'https://web.pcc.gov.tw',
  SEARCH_URL:       'https://web.pcc.gov.tw/tps/atm/AtmMeasureSelfDeclList.do',
  DISPLAY_PER_PAGE: '50',                         // 每頁顯示筆數
};
// ================================================


// ────────────────────────────────────────────────
// 觸發器管理
// ────────────────────────────────────────────────

/**
 * 設定每天早上 9:00（台北時間）自動執行的觸發器
 * ★ 部署後請執行此函式一次
 */
function setupDailyTrigger() {
  removeDailyTriggers_();

  ScriptApp.newTrigger('sendDailyTenderReport')
    .timeBased()
    .atHour(9)
    .everyDays(1)
    .inTimezone(TENDER_CONFIG.TIMEZONE)
    .create();

  Logger.log('✅ 每日觸發器設定完成！將於每天 09:00（台北時間）自動執行。');
  Logger.log('   執行函式：sendDailyTenderReport');
}

/**
 * 移除所有已設定的每日觸發器
 */
function removeDailyTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'sendDailyTenderReport') {
      ScriptApp.deleteTrigger(trigger);
      Logger.log('已移除舊觸發器: ' + trigger.getUniqueId());
    }
  });
}

/**
 * 查詢目前所有觸發器
 */
function listTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  if (triggers.length === 0) {
    Logger.log('目前沒有任何觸發器。');
    return;
  }
  triggers.forEach(function (t) {
    Logger.log('函式: ' + t.getHandlerFunction() +
               ' | 類型: ' + t.getEventType() +
               ' | ID: ' + t.getUniqueId());
  });
}


// ────────────────────────────────────────────────
// 主流程
// ────────────────────────────────────────────────

/**
 * 主要排程函式 — 每天 9:00 由觸發器自動呼叫
 * 也可手動執行 testManually() 來立即測試
 */
function sendDailyTenderReport() {
  var today = Utilities.formatDate(new Date(), TENDER_CONFIG.TIMEZONE, 'yyyy/MM/dd');
  Logger.log('[' + today + '] 開始執行法律服務標案日報...');

  try {
    var result     = searchLegalTenders_();
    var tenders    = result.tenders;
    var searchUrl  = result.searchUrl;
    var downloadUrl = result.downloadUrl;

    Logger.log('搜尋完成，共取得 ' + tenders.length + ' 筆標案。');

    var subject  = '【政府採購日報】法律服務標案 ' + today +
                   '（共 ' + tenders.length + ' 筆）';
    var htmlBody = buildEmailHtml_(tenders, searchUrl, downloadUrl, today);

    GmailApp.sendEmail(
      TENDER_CONFIG.RECIPIENT_EMAIL,
      subject,
      '請使用支援 HTML 格式的郵件客戶端查看此信件。',
      {
        htmlBody: htmlBody,
        name:     '政府採購標案通知系統',
      }
    );

    Logger.log('✅ Email 已寄出至：' + TENDER_CONFIG.RECIPIENT_EMAIL);

  } catch (err) {
    Logger.log('❌ 執行錯誤：' + err.toString());
    // 即使發生錯誤仍嘗試寄送錯誤通知
    try {
      GmailApp.sendEmail(
        TENDER_CONFIG.RECIPIENT_EMAIL,
        '【政府採購日報】系統執行錯誤通知 - ' + today,
        '法律服務標案搜尋系統在 ' + today + ' 執行時發生錯誤：\n\n' +
        err.toString() +
        '\n\n請前往 Google Apps Script 查看執行記錄（View > Execution log）。'
      );
    } catch (mailErr) {
      Logger.log('錯誤通知 Email 也無法寄出：' + mailErr.toString());
    }
  }
}

/**
 * 手動測試函式 — 可在 Apps Script 編輯器直接執行，立即收到測試 Email
 */
function testManually() {
  Logger.log('=== 手動測試開始 ===');
  sendDailyTenderReport();
  Logger.log('=== 手動測試完成 ===');
}


// ────────────────────────────────────────────────
// 標案搜尋
// ────────────────────────────────────────────────

/**
 * 依設定搜尋政府電子採購網，回傳所有標案資料及相關網址
 * @return {{ tenders: Object[], searchUrl: string, downloadUrl: string }}
 */
function searchLegalTenders_() {
  var now       = new Date();
  var startDate = new Date(now);
  startDate.setDate(startDate.getDate() - TENDER_CONFIG.DAYS_BACK + 1);

  var startStr = Utilities.formatDate(startDate, TENDER_CONFIG.TIMEZONE, 'yyyy/MM/dd');
  var endStr   = Utilities.formatDate(now,       TENDER_CONFIG.TIMEZONE, 'yyyy/MM/dd');

  var allTenders = [];

  for (var page = 1; page <= TENDER_CONFIG.MAX_PAGES; page++) {
    Logger.log('抓取第 ' + page + ' 頁 (' + startStr + ' ~ ' + endStr + ')...');

    var html = fetchSearchPage_(startStr, endStr, page);
    if (!html) {
      Logger.log('第 ' + page + ' 頁無法取得，停止翻頁。');
      break;
    }

    var tenders = parseTenderList_(html);
    Logger.log('第 ' + page + ' 頁取得 ' + tenders.length + ' 筆。');

    if (tenders.length === 0) break;

    allTenders = allTenders.concat(tenders);

    if (!hasNextPage_(html, page)) break;

    if (page < TENDER_CONFIG.MAX_PAGES) {
      Utilities.sleep(1500); // 禮貌性延遲，避免對伺服器造成過大負荷
    }
  }

  return {
    tenders:     allTenders,
    searchUrl:   buildSearchUrl_(startStr, endStr),
    downloadUrl: buildDownloadUrl_(startStr, endStr),
  };
}

/**
 * 向政府電子採購網送出搜尋請求，回傳 HTML 字串（失敗回傳 null）
 */
function fetchSearchPage_(startDate, endDate, pageIndex) {
  var payload = buildFormPayload_(startDate, endDate, pageIndex);

  var options = {
    method:           'post',
    contentType:      'application/x-www-form-urlencoded;charset=UTF-8',
    payload:          payload,
    headers: {
      'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0',
      'Accept':          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.5',
      'Referer':         TENDER_CONFIG.SEARCH_URL,
    },
    followRedirects:  true,
    muteHttpExceptions: true,
  };

  try {
    var response = UrlFetchApp.fetch(TENDER_CONFIG.SEARCH_URL, options);
    var code     = response.getResponseCode();

    if (code !== 200) {
      Logger.log('HTTP 回應碼：' + code);
      return null;
    }
    return response.getContentText('UTF-8');
  } catch (e) {
    Logger.log('網路請求失敗：' + e.toString());
    return null;
  }
}

/**
 * 建立 POST 表單參數字串
 */
function buildFormPayload_(startDate, endDate, pageIndex) {
  var fields = {
    newEdit:                 'false',
    searchMode:              'common',
    tenderStatus:            '',
    abstractTitle:           TENDER_CONFIG.SEARCH_KEYWORDS,
    isSelf:                  '',
    tenderType:              '',
    tenderWay:               '',
    tenderClassification:    '',
    orgName:                 '',
    orgId:                   '',
    awardType:               '',
    abstatus:                '',
    tenderAmt:               '',
    pmsrpActualPriceStatus:  '',
    contractType:            '',
    abstractDate:            '',
    dateType:                'isDate',
    abstractStartDate:       startDate,
    abstractEndDate:         endDate,
    orderCol:                'DATE',
    orderType:               'DESC',
    displayPer:              TENDER_CONFIG.DISPLAY_PER_PAGE,
    pageIndex:               String(pageIndex),
  };

  return Object.keys(fields).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(fields[k]);
  }).join('&');
}

/**
 * 建立政府電子採購網搜尋結果頁面網址（供 Email 中「前往搜尋」按鈕使用）
 */
function buildSearchUrl_(startDate, endDate) {
  return TENDER_CONFIG.SEARCH_URL +
    '?newEdit=false' +
    '&searchMode=common' +
    '&abstractTitle='      + encodeURIComponent(TENDER_CONFIG.SEARCH_KEYWORDS) +
    '&dateType=isDate' +
    '&abstractStartDate='  + encodeURIComponent(startDate) +
    '&abstractEndDate='    + encodeURIComponent(endDate) +
    '&orderCol=DATE' +
    '&orderType=DESC' +
    '&displayPer='         + TENDER_CONFIG.DISPLAY_PER_PAGE +
    '&pageIndex=1';
}

/**
 * 建立列表下載網址（政府電子採購網提供 Excel 格式下載）
 */
function buildDownloadUrl_(startDate, endDate) {
  // 政府電子採購網可透過 action=download 參數觸發 Excel 下載
  return TENDER_CONFIG.SEARCH_URL +
    '?newEdit=false' +
    '&searchMode=common' +
    '&abstractTitle='      + encodeURIComponent(TENDER_CONFIG.SEARCH_KEYWORDS) +
    '&dateType=isDate' +
    '&abstractStartDate='  + encodeURIComponent(startDate) +
    '&abstractEndDate='    + encodeURIComponent(endDate) +
    '&orderCol=DATE' +
    '&orderType=DESC' +
    '&displayPer=100' +
    '&pageIndex=1' +
    '&action=download';
}


// ────────────────────────────────────────────────
// HTML 解析
// ────────────────────────────────────────────────

/**
 * 從搜尋結果 HTML 擷取所有標案資料
 * @param  {string} html 搜尋結果頁面 HTML
 * @return {Object[]}    標案物件陣列
 */
function parseTenderList_(html) {
  var tenders = [];

  // ── 方法 1：找 class="odd" / "even" 的表格列（政府電子採購網常見格式）──
  var rowRe  = /<tr[^>]+class="(?:odd|even)"[^>]*>([\s\S]*?)<\/tr>/gi;
  var rowMatch;
  while ((rowMatch = rowRe.exec(html)) !== null) {
    var t = extractTenderFromRow_(rowMatch[1]);
    if (t) tenders.push(t);
  }

  // ── 方法 2：找標案名稱連結，逐一組合欄位 ──
  if (tenders.length === 0) {
    tenders = parseFallback_(html);
  }

  return tenders;
}

/**
 * 從單一 <tr> HTML 解析出一筆標案物件；無法解析則回傳 null
 */
function extractTenderFromRow_(rowHtml) {
  // 收集所有 <td> 內的純文字
  var cells  = [];
  var cellRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  var cm;
  while ((cm = cellRe.exec(rowHtml)) !== null) {
    cells.push(stripTags_(cm[1]));
  }

  if (cells.length < 3) return null;

  // 擷取第一個 href
  var linkRe    = /href="([^"]+)"/i;
  var linkMatch = linkRe.exec(rowHtml);
  var detailUrl = '';
  if (linkMatch) {
    var href = linkMatch[1];
    detailUrl = (href.indexOf('http') === 0)
      ? href
      : TENDER_CONFIG.BASE_URL + href;
  }

  // 政府電子採購網搜尋結果欄位（依序）：
  // 0:序號 1:機關代碼 2:機關名稱 3:標案名稱 4:採購性質 5:招標方式 6:截止投標日 7:公告日期
  var 名稱 = cells[3] || cells[2] || '';
  if (!名稱 || 名稱 === '標案名稱' || 名稱.length < 2) return null;

  return {
    序號:     cells[0] || '',
    機關名稱: cells[2] || cells[1] || '',
    標案名稱: 名稱,
    採購性質: cells[4] || '',
    招標方式: cells[5] || '',
    截止日期: cells[6] || '',
    公告日期: cells[7] || cells[3] || '',
    詳細網址: detailUrl,
  };
}

/**
 * 備用解析：透過連結及周圍文字重建標案清單
 */
function parseFallback_(html) {
  var tenders = [];

  // 尋找含有採購相關路徑的連結
  var linkRe = /<a[^>]+href="([^"]*(?:AtmDetail|atmDetail|pkAtmMain)[^"]*)"[^>]*>([^<]+)<\/a>/gi;
  var lm;

  while ((lm = linkRe.exec(html)) !== null) {
    var href  = lm[1];
    var title = lm[2].trim();
    if (!title || title.length < 2) continue;

    tenders.push({
      序號:     '',
      機關名稱: '',
      標案名稱: title,
      採購性質: '',
      招標方式: '',
      截止日期: '',
      公告日期: '',
      詳細網址: (href.indexOf('http') === 0)
                  ? href
                  : TENDER_CONFIG.BASE_URL + href,
    });
  }

  return tenders;
}

/**
 * 判斷搜尋結果是否還有下一頁
 */
function hasNextPage_(html, currentPage) {
  // 若頁面中出現下一頁的 pageIndex 數值，視為有下一頁
  var nextIndex = currentPage + 1;
  return new RegExp('pageIndex=' + nextIndex).test(html) ||
         /class="[^"]*next[^"]*"/.test(html) ||
         />下一頁</.test(html);
}

/**
 * 移除 HTML 標籤並解碼常見 HTML 實體
 */
function stripTags_(html) {
  return (html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g,  ' ')
    .replace(/&amp;/g,   '&')
    .replace(/&lt;/g,    '<')
    .replace(/&gt;/g,    '>')
    .replace(/&quot;/g,  '"')
    .replace(/&#39;/g,   "'")
    .replace(/\s+/g,     ' ')
    .trim();
}


// ────────────────────────────────────────────────
// Email 內容建立
// ────────────────────────────────────────────────

/**
 * 建立 HTML 格式的 Email 內容
 */
function buildEmailHtml_(tenders, searchUrl, downloadUrl, today) {
  var css = [
    'body{margin:0;padding:20px;background:#f0f4f8;font-family:"Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif;color:#333;}',
    '.wrap{max-width:960px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,.12);}',
    '.hdr{background:linear-gradient(135deg,#1a3a5c 0%,#2471a3 100%);color:#fff;padding:28px 36px;}',
    '.hdr h1{margin:0 0 6px;font-size:20px;letter-spacing:.5px;}',
    '.hdr p{margin:0;font-size:13px;opacity:.85;}',
    '.stat-bar{display:flex;gap:16px;padding:18px 36px;background:#eaf2fb;border-bottom:1px solid #d0e6f5;flex-wrap:wrap;}',
    '.stat{background:#fff;border-radius:8px;padding:12px 22px;box-shadow:0 1px 4px rgba(0,0,0,.08);min-width:100px;}',
    '.stat-val{font-size:32px;font-weight:700;color:#1a3a5c;line-height:1;}',
    '.stat-lbl{font-size:12px;color:#666;margin-top:4px;}',
    '.btn-bar{padding:14px 36px;background:#f8f9fa;border-bottom:1px solid #e0e0e0;}',
    '.btn{display:inline-block;padding:9px 22px;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;margin-right:10px;}',
    '.btn-blue{background:#2471a3;color:#fff;}',
    '.btn-green{background:#1e8449;color:#fff;}',
    '.body{padding:28px 36px;}',
    'table{width:100%;border-collapse:collapse;font-size:13px;}',
    'thead th{background:#1a3a5c;color:#fff;padding:11px 14px;text-align:left;white-space:nowrap;}',
    'tbody td{padding:10px 14px;border-bottom:1px solid #eee;vertical-align:top;}',
    'tbody tr:nth-child(even) td{background:#f7fafd;}',
    'tbody tr:hover td{background:#ddeeff;}',
    '.td-name a{color:#1a5276;text-decoration:none;font-weight:500;}',
    '.td-name a:hover{text-decoration:underline;}',
    '.badge{display:inline-block;padding:2px 9px;border-radius:10px;font-size:11px;font-weight:600;}',
    '.b-blue{background:#dbeafe;color:#1e40af;}',
    '.b-gray{background:#e5e7eb;color:#374151;}',
    '.empty{text-align:center;padding:48px 20px;color:#888;font-size:15px;}',
    '.ftr{padding:14px 36px;background:#f8f9fa;border-top:1px solid #e0e0e0;font-size:11px;color:#999;text-align:center;}',
    '.ftr a{color:#2471a3;}',
  ].join('');

  var rows = '';

  if (tenders.length === 0) {
    rows = '<tr><td colspan="6" class="empty">' +
           '今日（' + today + '）無符合「' + escHtml_(TENDER_CONFIG.SEARCH_KEYWORDS) +
           '」關鍵字的標案公告。</td></tr>';
  } else {
    tenders.forEach(function (t, i) {
      var nameCell = t.詳細網址
        ? '<a href="' + t.詳細網址 + '" target="_blank">' + escHtml_(t.標案名稱) + '</a>'
        : escHtml_(t.標案名稱);

      rows += '<tr>' +
        '<td style="text-align:center;color:#999;">' + (i + 1) + '</td>' +
        '<td>' + escHtml_(t.機關名稱) + '</td>' +
        '<td class="td-name">' + nameCell + '</td>' +
        '<td><span class="badge b-blue">' + escHtml_(t.採購性質) + '</span></td>' +
        '<td style="white-space:nowrap;">' + escHtml_(t.公告日期) + '</td>' +
        '<td style="white-space:nowrap;">' + escHtml_(t.截止日期) + '</td>' +
        '</tr>';
    });
  }

  return '<!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' + css + '</style></head><body>' +
    '<div class="wrap">' +

    // ── Header ──
    '<div class="hdr">' +
    '<h1>政府電子採購網・法律服務標案日報</h1>' +
    '<p>搜尋日期：' + today + '　　關鍵字：' + escHtml_(TENDER_CONFIG.SEARCH_KEYWORDS) + '</p>' +
    '</div>' +

    // ── 統計 ──
    '<div class="stat-bar">' +
    '<div class="stat"><div class="stat-val">' + tenders.length + '</div>' +
    '<div class="stat-lbl">今日標案總數</div></div>' +
    '</div>' +

    // ── 動作按鈕 ──
    '<div class="btn-bar">' +
    '<a class="btn btn-blue" href="' + searchUrl  + '" target="_blank">前往政府電子採購網查看</a>' +
    '<a class="btn btn-green" href="' + downloadUrl + '" target="_blank">下載標案列表（Excel）</a>' +
    '</div>' +

    // ── 標案表格 ──
    '<div class="body">' +
    '<table>' +
    '<thead><tr>' +
    '<th style="width:36px">#</th>' +
    '<th style="min-width:140px">機關名稱</th>' +
    '<th>標案名稱</th>' +
    '<th style="width:80px">採購性質</th>' +
    '<th style="width:88px">公告日期</th>' +
    '<th style="width:88px">截止日期</th>' +
    '</tr></thead>' +
    '<tbody>' + rows + '</tbody>' +
    '</table>' +
    '</div>' +

    // ── Footer ──
    '<div class="ftr">' +
    '此報表由 Jerry\'s Simply Accounting 自動系統產生　|　' +
    '資料來源：<a href="https://web.pcc.gov.tw" target="_blank">政府電子採購網</a>' +
    '</div>' +

    '</div></body></html>';
}

/**
 * 跳脫 HTML 特殊字元，防止 XSS
 */
function escHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
