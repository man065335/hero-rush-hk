'use strict';
// 主頁、行情頁同遊戲頁共用：顯示貨幣、轉走 HTML 特別字、底部提示（toast）、出錯視窗（oops）。視窗嘅 HTML 喺 app.html。
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// 圖示：同 App 用同一套（img/icons.svg，scripts/icons.mjs）
const ico = (n) => `<svg class="i" aria-hidden="true"><use href="/img/icons.svg#${n}"/></svg>`;
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg;
  // 彈出視窗（dialog）喺瀏覽器最上層，提示都要跟住上去，唔係會俾佢遮住，用戶以為冇反應
  if (t.showPopover) { t.popover = 'manual'; if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
  else (document.activeElement?.closest('dialog[open]') || document.body).append(t);
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), Math.max(2200, msg.length * 130));
}
// 出錯就彈視窗講清楚，要撳「知道」先會收，唔會好似 toast 咁兩秒就走咗
function oops(title, err) {
  const raw = String(err?.message ?? err), code = $('#msgCode');
  const known = UI === 'en' || /[\u3400-\u9fff]/.test(raw); // 我哋自己寫嘅訊息係中文；其他係瀏覽器或者資料庫嘅英文原文
  const net = /failed to fetch|networkerror|load failed|network request failed/i.test(raw), old = /jwt|not authenticated/i.test(raw);
  $('#msgTitle').textContent = title;
  $('#msgText').textContent = net ? T('連唔到網絡，請檢查網絡之後再試。') : old ? T('登入已經過期，請重新登入再試。') : known ? T(raw) : T('系統暫時出咗問題，請過一陣再試。如果仲係唔得，請影低呢個畫面俾我哋跟進。');
  code.hidden = known || net || old; code.textContent = code.hidden ? '' : T('錯誤資料：') + raw.slice(0, 160);
  $('#msgOk').onclick = () => $('#msgDlg').close();
  $('#msgReport').onclick = () => { $('#msgDlg').close(); Settings.report(`${title}：${raw.slice(0, 200)}\n`); };
  if (!$('#msgDlg').open) $('#msgDlg').showModal();
}
// 顯示貨幣（跟部機記住）。存低嘅價錢全部係港幣；fx[貨幣] = 1 單位值幾多港幣，未有匯率就照顯示港幣
const CURRENCIES = { HKD: 'HK$', SGD: 'S$', MYR: 'RM', TWD: 'NT$', PHP: '₱', USD: 'US$', JPY: 'JP¥', CNY: '¥' };
const Cur = (() => {
  // 第一次嚟：瀏覽器語言有香港／澳門就用港幣，否則按時區估貨幣
  const guess = () => {
    if ((navigator.languages || [navigator.language]).some((l) => /-(HK|MO)\b/i.test(l))) return 'HKD';
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    return { 'Asia/Singapore': 'SGD', 'Asia/Kuala_Lumpur': 'MYR', 'Asia/Kuching': 'MYR', 'Asia/Taipei': 'TWD', 'Asia/Manila': 'PHP', 'Asia/Shanghai': 'CNY', 'Asia/Tokyo': 'JPY' }[tz]
      || (/^America\//.test(tz) ? 'USD' : 'HKD');
  };
  return {
    get: () => { const c = localStorage.getItem('hr_cur'); return CURRENCIES[c] ? c : guess(); },
    set: (c) => { localStorage.setItem('hr_cur', c); dispatchEvent(new Event('hr-cur')); },
    fmt: (n, cur, fx) => {
      const c = fx?.[cur] ? cur : 'HKD', v = c === 'HKD' ? n : n / fx[c], r = Math.round(v * 10) / 10;
      return CURRENCIES[c] + (c === 'TWD' || c === 'PHP' || c === 'JPY' || v >= 1000 ? Math.round(v).toLocaleString('en-US') : Number.isInteger(r) ? r : r.toFixed(1));
    },
  };
})();
