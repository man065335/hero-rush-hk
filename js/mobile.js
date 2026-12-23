'use strict';
// App 版面（手機）：底部導航、右上角選單、篩選彈出、返回鍵；「我的」頁（電腦都有）。主頁（index.html）同遊戲頁（app.html）共用。
(() => {
  const inGame = typeof S !== 'undefined';
  const mq = matchMedia('(max-width: 860px)');
  const tr = (s) => (typeof T === 'function' ? T(s) : s);
  const q = (s) => document.querySelector(s);
  // 主頁撳「比價／交易／牌組」就去返上次睇嗰款遊戲
  if (inGame) localStorage.setItem('hr_last_game', GAME_ID);
  const saved = localStorage.getItem('hr_last_game');
  const game = Object.hasOwn(GAMES, saved || '') ? saved : MY_GAMES[0] || 'hero-rush';

  const ICON = {
    home: '<path d="M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5"/>',
    market: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    trade: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
    deck: '<rect x="8" y="3" width="12" height="16" rx="2"/><path d="M5 7l-1.6.6a1.5 1.5 0 0 0-.8 2L7 20.5"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4.5-7 8-7s7 2 8 7"/>',
  };
  const TABS = [['home', '主頁'], ['market', '比價'], ['trade', '交易'], ['deck', '牌組'], ['me', '我的']];
  const nav = document.createElement('nav');
  nav.className = 'appNav';
  nav.innerHTML = TABS.map(([v, label]) => `<a href="${v === 'home' ? '/' : `/${game}/#view=${v}`}" data-view="${v}"${v === (inGame ? 'market' : 'home') ? ' class="active"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[v]}</svg><span>${tr(label)}</span>${v === 'deck' || v === 'me' ? '<span class="n"></span>' : ''}</a>`).join('');
  document.body.append(nav);
  // 去「我的」：設定視窗入面嗰行、主頁右上角
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#setMe, #meBtn')) return;
    if (!inGame) { location.href = `/${game}/#view=me`; return; }
    q('#setDlg').close(); switchView('me');
  });
  if (!inGame) return;

  nav.addEventListener('click', (e) => {
    const a = e.target.closest('[data-view]');
    if (!a || a.dataset.view === 'home') return;
    e.preventDefault();
    switchView(a.dataset.view);
  });
  // #view=…：由主頁撳入嚟；history.state：重新整理之後返去原本嗰頁
  const link = (location.hash.match(/^#view=(market|trade|mine|deck|own|me)$/) || [])[1], want = link === 'mine' ? 'trade' : link || history.state?.view;
  if (want) {
    if (link) history.replaceState(null, '', location.pathname + location.search);
    const tab = link === 'mine' ? 'mine' : history.state?.tab; // mine：其他遊戲嘅「帖子快過期」提示
    if (tab) Market.setTab(tab);
    switchView(want);
  }

  // 牌組張數、登入名：跟住原本嗰兩個元件更新
  const follow = (el, fn) => { fn(); new MutationObserver(fn).observe(el, { childList: true, characterData: true, subtree: true, attributes: true }); };
  follow(q('#deckCountBadge'), () => { const n = q('#deckCountBadge').textContent.trim(); nav.querySelector('[data-view=deck] .n').textContent = n === '0' ? '' : n; });
  follow(q('#msgN'), () => { nav.querySelector('[data-view=me] .n').textContent = q('#meMsgN').textContent = q('#msgN').textContent; });
  follow(q('#authBtn'), () => {
    const b = q('#authBtn'), on = b.classList.contains('on');
    q('#meAuth').hidden = b.hidden;
    q('#meAv').textContent = on ? b.textContent.trim().slice(0, 1).toUpperCase() : '?';
    q('#meName').textContent = on ? b.title : tr('登入／註冊');
    q('#meSub').textContent = on ? Me.line() : tr('登入之後先可以放帖');
  });
  follow(q('#updated'), () => { q('#meUpdated').textContent = q('#updated').textContent; });

  // ---------- 我的 ----------
  q('#meAuth').addEventListener('click', () => q('#authBtn').click());
  q('#meMsg').addEventListener('click', () => q('#msgBtn').click());
  q('#meSet').addEventListener('click', () => q('#setBtn').click());
  q('#meLang').addEventListener('click', () => q('#uiLang').click());
  q('#meDeck').addEventListener('click', () => switchView('deck'));
  document.querySelectorAll('[data-me-post]').forEach((b) => b.addEventListener('click', () => Market.openPost(null, b.dataset.mePost)));
  document.querySelectorAll('[data-me-trade]').forEach((b) => b.addEventListener('click', () => { switchView('trade'); q(`[data-mk-tab="${b.dataset.meTrade}"]`).click(); }));
  addEventListener('DOMContentLoaded', () => { q('#meGames').innerHTML = [...document.querySelectorAll('#gameMenu .gmItem')].map((a) => a.outerHTML).join(''); });

  // ---------- 篩選：撳外面或「完成」就收起 ----------
  document.addEventListener('click', (e) => {
    const f = q('#filters');
    if (!mq.matches || !f.classList.contains('open')) return;
    if (e.target.closest('#filterDone') || !e.target.closest('#filters')) { f.classList.remove('open'); e.preventDefault(); e.stopPropagation(); }
  }, true);
  q('#dlgBack').addEventListener('click', () => q('#cardDlg').close());

  // ---------- 返回鍵：有視窗開住就先關視窗，唔會離開網頁 ----------
  const stack = []; // 開住嘅視窗，最後開嗰個喺尾
  let pushed = false, ignore = false;
  const sync = () => {
    if (stack.length && !pushed && mq.matches) { history.pushState({ ...history.state, dlg: 1 }, ''); pushed = true; }
    else if (!stack.length && pushed) { pushed = false; ignore = true; history.back(); }
  };
  const ob = new MutationObserver((ms) => {
    for (const { target: d } of ms) {
      const i = stack.indexOf(d);
      if (d.open && i < 0) stack.push(d);
      else if (!d.open && i >= 0) stack.splice(i, 1);
    }
    sync();
  });
  document.querySelectorAll('dialog').forEach((d) => ob.observe(d, { attributes: true, attributeFilter: ['open'] }));
  addEventListener('popstate', () => {
    if (ignore) { ignore = false; return; }
    if (!pushed) return;
    pushed = false;
    stack.at(-1)?.close();
  });
})();
// 右上角「☰」選單：撳一項 = 撳電腦版嗰個掣。撳外面 = 撳中個掣嘅透明底層（css/app.css），所以會收起
(() => {
  if (typeof $ === 'undefined') return; // 私隱頁冇選單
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
  const info = () => link('/info/#movers', 'up', '升跌榜') + link('/info/#calendar', 'cal', '發售日曆') + link('/info/#shops', 'shop', '香港卡舖');
  const nav = document.querySelector('.appNav');
  const show = (on) => {
    // 電腦版：登入、信箱、設定已經喺旁邊，呢度放手機底部嗰五個掣
    if (on && matchMedia('(min-width: 861px)').matches) box.innerHTML = nav.innerHTML + '<hr>' + info() + '<hr>' + ($('#setBtn').hidden ? '' : item('button', 'type="button" data-report', 'fb', T('回報問題')));
    else if (on) box.innerHTML = click('#authBtn', 'me', $('#authBtn').classList.contains('on') ? $('#authBtn').title : T('登入／註冊'))
      + click('#msgBtn', 'msg', T('信箱'), $('#msgN').textContent) + click('#setBtn', 'set', T('設定')) + click('#uiLang', 'lang', UI === 'en' ? '中文' : 'English')
      + '<hr>' + info()
      + '<hr>' + ($('#setBtn').hidden ? '' : item('button', 'type="button" data-report', 'fb', T('回報問題'))) + link('/privacy/', 'lock', '私隱政策');
    box.hidden = !on; btn.setAttribute('aria-expanded', on);
  };
  btn.addEventListener('click', () => show(box.hidden));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { show(false); btn.focus(); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'), v = e.target.closest('[data-view]');
    if (v) { e.preventDefault(); show(false); nav.querySelector(`[data-view=${v.dataset.view}]`).click(); return; }
    if (b || e.target.closest('a')) show(false);
    if (b) b.dataset.click ? $(b.dataset.click).click() : Settings.report('');
  });
})();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
