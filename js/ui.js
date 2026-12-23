'use strict';
// 主頁同遊戲頁共用：轉走 HTML 特別字、底部提示（toast）、出錯視窗（oops）。視窗嘅 HTML 喺 app.html。
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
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
  if (!$('#msgDlg').open) $('#msgDlg').showModal();
}
