'use strict';
// 主頁同行情頁右上角：登入、信箱、設定。視窗用返遊戲頁（app.html）嗰份，唔使寫多次
// 手機版收埋晒做「☰」選單，撳一項 = 撳電腦版嗰個掣。撳外面 = 撳中個掣嘅透明底層（css/app.css），所以會收起
(() => {
  const btn = $('#menuBtn'), box = document.createElement('div');
  box.id = 'topMenu'; box.className = 'topMenu'; box.hidden = true;
  btn.after(box);
  const ICON = {
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4.500-7 8-7s7 2 8 7"/>',
    msg: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.500 7l8.500 6 8.500-6"/>',
    set: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
    lang: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    up: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    cal: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 2.500v4M16 2.500v4"/>',
    shop: '<path d="M12 21.500s7-6.300 7-12a7 7 0 0 0-14 0c0 5.700 7 12 7 12z"/><circle cx="12" cy="9.500" r="2.500"/>',
    fb: '<path d="M4 5h16v11H10l-5 4v-4H4zM12 8v3.500M12 13.500v.2"/>',
    lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>',
  };
  const item = (tag, attr, icon, text, n = '') => `<${tag} ${attr}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg><span>${esc(text)}</span>${n ? `<span class="badge">${esc(n)}</span>` : ''}</${tag}>`;
  const click = (id, icon, text, n) => ($(id).hidden ? '' : item('button', `type="button" data-click="${id}"`, icon, text, n));
  const link = (href, icon, text) => item('a', `href="${href}"`, icon, T(text));
  const show = (on) => {
    if (on) box.innerHTML = click('#authBtn', 'me', $('#authBtn').classList.contains('on') ? $('#authBtn').title : T('登入／註冊'))
      + click('#msgBtn', 'msg', T('信箱'), $('#msgN').textContent) + click('#setBtn', 'set', T('設定')) + click('#uiLang', 'lang', UI === 'en' ? '中文' : 'English')
      + '<hr>' + link('/info/#movers', 'up', '升跌榜') + link('/info/#calendar', 'cal', '發售日曆') + link('/info/#shops', 'shop', '香港卡舖')
      + '<hr>' + ($('#setBtn').hidden ? '' : item('button', 'type="button" data-report', 'fb', T('回報問題'))) + link('/privacy/', 'lock', '私隱政策');
    box.hidden = !on; btn.setAttribute('aria-expanded', on);
  };
  btn.addEventListener('click', () => show(box.hidden));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { show(false); btn.focus(); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b || e.target.closest('a')) show(false);
    if (b) b.dataset.click ? $(b.dataset.click).click() : Settings.report('');
  });
})();
addEventListener('DOMContentLoaded', async () => {
  try {
    const res = await fetch('/hero-rush/');
    if (!res.ok) throw new Error(res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    for (const id of ['authDlg', 'setDlg', 'chatDlg', 'dealDlg', 'repDlg', 'msgDlg', 'toast']) document.body.append(document.importNode(doc.getElementById(id), true));
  } catch { for (const s of ['#authBtn', '#msgBtn', '#setBtn']) $(s).hidden = true; return; } // 載入唔到就唔好擺啲撳咗冇反應嘅掣
  await Auth.init();
  Settings.init(); Chat.init(); Deals.init();
});
