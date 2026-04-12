#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
政府電子採購網 — 法律服務標案自動搜尋與 Email 通知
使用方式：python scripts/tender_alert.py

必要環境變數：
  RECIPIENT_EMAIL     收件人 Email（必填）
  GMAIL_USER          Gmail 帳號，例如 yourname@gmail.com（必填）
  GMAIL_APP_PASSWORD  Gmail 應用程式密碼（16 碼，必填）
                      申請方式：Google 帳戶 > 安全性 > 兩步驟驗證 > 應用程式密碼

選填環境變數：
  SEARCH_KEYWORDS     搜尋關鍵字（預設：法律服務）
  DAYS_BACK           往回搜尋幾天（預設：1，即只搜今天）
  MAX_PAGES           最多搜幾頁（預設：5）
"""

import os
import re
import smtplib
import sys
import time
from datetime import datetime, timezone, timedelta
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from urllib.parse import urlencode

# ── 依賴套件（自動安裝） ──────────────────────────────────────
def ensure_deps():
    try:
        import requests
        from bs4 import BeautifulSoup
    except ImportError:
        print("安裝依賴套件：requests, beautifulsoup4 ...")
        import subprocess
        subprocess.check_call([sys.executable, "-m", "pip", "install",
                               "requests", "beautifulsoup4", "-q"])

ensure_deps()
import requests
from bs4 import BeautifulSoup


# ── 設定 ─────────────────────────────────────────────────────
TAIPEI_TZ   = timezone(timedelta(hours=8))
BASE_URL    = "https://web.pcc.gov.tw"
SEARCH_URL  = "https://web.pcc.gov.tw/tps/atm/AtmMeasureSelfDeclList.do"

KEYWORDS    = os.environ.get("SEARCH_KEYWORDS",  "法律服務")
DAYS_BACK   = int(os.environ.get("DAYS_BACK",    "1"))
MAX_PAGES   = int(os.environ.get("MAX_PAGES",    "5"))
RECIPIENT   = os.environ.get("RECIPIENT_EMAIL",  "")
GMAIL_USER  = os.environ.get("GMAIL_USER",       "")
GMAIL_PASS  = os.environ.get("GMAIL_APP_PASSWORD","")


# ── 日期工具 ──────────────────────────────────────────────────
def now_taipei():
    return datetime.now(TAIPEI_TZ)

def date_str(dt):
    return dt.strftime("%Y/%m/%d")

def get_date_range():
    today = now_taipei()
    start = today - timedelta(days=DAYS_BACK - 1)
    return date_str(start), date_str(today)


# ── 搜尋 & 抓取 ───────────────────────────────────────────────
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept":          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.5",
    "Referer":         SEARCH_URL,
}

def build_payload(start_date, end_date, page):
    return {
        "newEdit":                "false",
        "searchMode":             "common",
        "tenderStatus":           "",
        "abstractTitle":          KEYWORDS,
        "isSelf":                 "",
        "tenderType":             "",
        "tenderWay":              "",
        "tenderClassification":   "",
        "orgName":                "",
        "orgId":                  "",
        "awardType":              "",
        "abstatus":               "",
        "tenderAmt":              "",
        "pmsrpActualPriceStatus": "",
        "contractType":           "",
        "abstractDate":           "",
        "dateType":               "isDate",
        "abstractStartDate":      start_date,
        "abstractEndDate":        end_date,
        "orderCol":               "DATE",
        "orderType":              "DESC",
        "displayPer":             "50",
        "pageIndex":              str(page),
    }

def fetch_page(start_date, end_date, page):
    """向政府電子採購網送出 POST 搜尋，回傳 HTML 字串"""
    try:
        resp = requests.post(
            SEARCH_URL,
            data=build_payload(start_date, end_date, page),
            headers=HEADERS,
            timeout=30,
        )
        resp.encoding = "UTF-8"
        if resp.status_code != 200:
            print(f"  HTTP {resp.status_code}，跳過第 {page} 頁")
            return None
        return resp.text
    except Exception as e:
        print(f"  網路請求失敗（第 {page} 頁）：{e}")
        return None


# ── HTML 解析 ─────────────────────────────────────────────────
def parse_page(html):
    """從搜尋結果 HTML 解析標案列表"""
    if not html:
        return []

    soup = BeautifulSoup(html, "html.parser")
    tenders = []

    # 方法 1：找 class=odd/even 的 <tr>（政府電子採購網標準格式）
    rows = soup.find_all("tr", class_=re.compile(r"^(odd|even)$"))

    # 方法 2：找結果清單表格的所有列
    if not rows:
        for tbl in soup.find_all("table"):
            candidate = tbl.find_all("tr")
            if len(candidate) > 2:
                rows = candidate[1:]   # 略過表頭
                break

    for row in rows:
        cells = row.find_all("td")
        if len(cells) < 3:
            continue

        texts = [c.get_text(" ", strip=True) for c in cells]

        # 找詳細連結
        link = row.find("a", href=True)
        detail_url = ""
        if link:
            href = link["href"]
            detail_url = href if href.startswith("http") else BASE_URL + href

        # 欄位順序：序號 | 機關代碼 | 機關名稱 | 標案名稱 | 採購性質 | 招標方式 | 截止日 | 公告日
        name = texts[3] if len(texts) > 3 else (texts[2] if len(texts) > 2 else "")
        if not name or name == "標案名稱" or len(name) < 2:
            continue

        tenders.append({
            "機關名稱": texts[2] if len(texts) > 2 else "",
            "標案名稱": name,
            "採購性質": texts[4] if len(texts) > 4 else "",
            "招標方式": texts[5] if len(texts) > 5 else "",
            "截止日期": texts[6] if len(texts) > 6 else "",
            "公告日期": texts[7] if len(texts) > 7 else "",
            "詳細網址": detail_url,
        })

    return tenders

def has_next_page(html, current_page):
    return bool(
        re.search(rf"pageIndex={current_page + 1}", html) or
        re.search(r"class=\"[^\"]*next[^\"]*\"", html) or
        re.search(r">下一頁<", html)
    )


# ── 主搜尋流程 ────────────────────────────────────────────────
def search_tenders():
    start_date, end_date = get_date_range()
    print(f"搜尋關鍵字：{KEYWORDS}　搜尋範圍：{start_date} ~ {end_date}")

    all_tenders = []
    for page in range(1, MAX_PAGES + 1):
        print(f"  抓取第 {page} 頁...")
        html = fetch_page(start_date, end_date, page)
        rows = parse_page(html)
        print(f"  第 {page} 頁取得 {len(rows)} 筆")

        if not rows:
            break
        all_tenders.extend(rows)
        if not has_next_page(html or "", page):
            break
        time.sleep(1.5)     # 禮貌性延遲

    return all_tenders, start_date, end_date


# ── URL 建立 ──────────────────────────────────────────────────
def build_search_url(start_date, end_date):
    params = urlencode({
        "newEdit": "false", "searchMode": "common",
        "abstractTitle": KEYWORDS,
        "dateType": "isDate",
        "abstractStartDate": start_date, "abstractEndDate": end_date,
        "orderCol": "DATE", "orderType": "DESC",
        "displayPer": "50", "pageIndex": "1",
    }, encoding="utf-8")
    return f"{SEARCH_URL}?{params}"

def build_download_url(start_date, end_date):
    params = urlencode({
        "newEdit": "false", "searchMode": "common",
        "abstractTitle": KEYWORDS,
        "dateType": "isDate",
        "abstractStartDate": start_date, "abstractEndDate": end_date,
        "orderCol": "DATE", "orderType": "DESC",
        "displayPer": "100", "pageIndex": "1",
        "action": "download",
    }, encoding="utf-8")
    return f"{SEARCH_URL}?{params}"


# ── Email 內容 ────────────────────────────────────────────────
def esc(s):
    return (str(s or "")
            .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;").replace("'", "&#39;"))

def build_html(tenders, today_str, search_url, download_url):
    count = len(tenders)

    if tenders:
        rows_html = ""
        for i, t in enumerate(tenders, 1):
            name = (
                f'<a href="{t["詳細網址"]}" target="_blank" '
                f'style="color:#1a5276;text-decoration:none;font-weight:500;">'
                f'{esc(t["標案名稱"])}</a>'
                if t["詳細網址"] else esc(t["標案名稱"])
            )
            bg = "#fafcff" if i % 2 == 0 else "#ffffff"
            rows_html += (
                f'<tr style="background:{bg};border-bottom:1px solid #eee;">'
                f'<td style="padding:10px 14px;color:#aaa;text-align:center;">{i}</td>'
                f'<td style="padding:10px 14px;">{esc(t["機關名稱"])}</td>'
                f'<td style="padding:10px 14px;">{name}</td>'
                f'<td style="padding:10px 14px;text-align:center;">'
                f'<span style="background:#dbeafe;color:#1e40af;padding:2px 9px;'
                f'border-radius:10px;font-size:11px;font-weight:600;">{esc(t["採購性質"])}</span></td>'
                f'<td style="padding:10px 14px;text-align:center;white-space:nowrap;">{esc(t["公告日期"])}</td>'
                f'<td style="padding:10px 14px;text-align:center;white-space:nowrap;">{esc(t["截止日期"])}</td>'
                f'</tr>'
            )
    else:
        rows_html = (
            f'<tr><td colspan="6" style="padding:48px;text-align:center;color:#888;font-size:15px;">'
            f'今日（{today_str}）無符合「{esc(KEYWORDS)}」關鍵字的標案公告。</td></tr>'
        )

    return f"""<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
</head>
<body style="margin:0;padding:20px;background:#f0f4f8;
             font-family:'Microsoft JhengHei','PingFang TC',sans-serif;color:#333;">
<div style="max-width:980px;margin:0 auto;background:#fff;border-radius:12px;
            overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,.12);">

  <!-- Header -->
  <div style="background:linear-gradient(135deg,#1a3a5c 0%,#2471a3 100%);
              color:#fff;padding:28px 36px;">
    <h1 style="margin:0 0 8px;font-size:20px;letter-spacing:.5px;">
      政府電子採購網・法律服務標案日報</h1>
    <p style="margin:0;font-size:13px;opacity:.85;">
      搜尋日期：{today_str}&nbsp;&nbsp;&nbsp;關鍵字：{esc(KEYWORDS)}</p>
  </div>

  <!-- 統計 -->
  <div style="display:flex;gap:16px;padding:18px 36px;
              background:#eaf2fb;border-bottom:1px solid #d0e6f5;flex-wrap:wrap;">
    <div style="background:#fff;border-radius:8px;padding:12px 26px;
                box-shadow:0 1px 4px rgba(0,0,0,.08);">
      <div style="font-size:36px;font-weight:700;color:#1a3a5c;line-height:1;">{count}</div>
      <div style="font-size:12px;color:#666;margin-top:4px;">今日標案總數</div>
    </div>
  </div>

  <!-- 按鈕 -->
  <div style="padding:14px 36px;background:#f8f9fa;border-bottom:1px solid #e0e0e0;">
    <a href="{search_url}" target="_blank"
       style="display:inline-block;padding:9px 22px;background:#2471a3;color:#fff;
              border-radius:6px;text-decoration:none;font-size:13px;
              font-weight:600;margin-right:10px;">
      前往政府電子採購網查看</a>
    <a href="{download_url}" target="_blank"
       style="display:inline-block;padding:9px 22px;background:#1e8449;color:#fff;
              border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;">
      下載標案列表（Excel）</a>
  </div>

  <!-- 表格 -->
  <div style="padding:28px 36px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead>
        <tr style="background:#1a3a5c;color:#fff;">
          <th style="padding:11px 14px;width:36px;text-align:center;">#</th>
          <th style="padding:11px 14px;min-width:140px;text-align:left;">機關名稱</th>
          <th style="padding:11px 14px;text-align:left;">標案名稱</th>
          <th style="padding:11px 14px;width:80px;text-align:center;">採購性質</th>
          <th style="padding:11px 14px;width:88px;text-align:center;">公告日期</th>
          <th style="padding:11px 14px;width:88px;text-align:center;">截止日期</th>
        </tr>
      </thead>
      <tbody>{rows_html}</tbody>
    </table>
  </div>

  <!-- Footer -->
  <div style="padding:14px 36px;background:#f8f9fa;border-top:1px solid #e0e0e0;
              font-size:11px;color:#999;text-align:center;">
    此報表由 Jerry's Simply Accounting 自動系統產生&nbsp;|&nbsp;
    資料來源：<a href="https://web.pcc.gov.tw" style="color:#2471a3;">政府電子採購網</a>
  </div>

</div>
</body>
</html>"""


# ── Email 寄送（Gmail SMTP） ───────────────────────────────────
def send_email(subject, html_body):
    if not all([RECIPIENT, GMAIL_USER, GMAIL_PASS]):
        print("❌ 請設定環境變數：RECIPIENT_EMAIL、GMAIL_USER、GMAIL_APP_PASSWORD")
        sys.exit(1)

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"]    = f"政府採購標案通知 <{GMAIL_USER}>"
    msg["To"]      = RECIPIENT
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    print(f"寄送 Email 至 {RECIPIENT} ...")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
        server.login(GMAIL_USER, GMAIL_PASS)
        server.sendmail(GMAIL_USER, RECIPIENT, msg.as_bytes())
    print("✅ Email 寄送成功！")


# ── 主程式 ────────────────────────────────────────────────────
def main():
    today_str = date_str(now_taipei())
    print(f"[{today_str}] 法律服務標案日報開始執行")
    print("-" * 50)

    tenders, start_date, end_date = search_tenders()
    print(f"\n共找到 {len(tenders)} 筆標案")

    search_url   = build_search_url(start_date, end_date)
    download_url = build_download_url(start_date, end_date)

    html_body = build_html(tenders, today_str, search_url, download_url)
    subject   = f"【政府採購日報】法律服務標案 {today_str}（共 {len(tenders)} 筆）"

    send_email(subject, html_body)
    print("-" * 50)
    print("完成！")


if __name__ == "__main__":
    main()
