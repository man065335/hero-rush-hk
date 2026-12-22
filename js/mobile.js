'use strict';
// App 版面（手機）：底部導航、「我的」頁、篩選彈出、返回鍵。主頁（index.html）同遊戲頁（app.html）共用。
(() => {
  const inGame = typeof GAME_ID !== 'undefined';
  const mq = matchMedia('(max-width: 860px)');
  const tr = (s) => (typeof T === 'function' ? T(s) : s);
  const q = (s) => document.querySelector(s);
  // 主頁撳「比價／交易／牌組」就去返上次睇嗰款遊戲
  if (inGame) localStorage.setItem('hr_last_game', GAME_ID);
  const saved = localStorage.getItem('hr_last_game');
  const game = ['hero-rush', 'one-piece', 'gundam', 'pokemon'].includes(saved) ? saved : 'hero-rush';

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
  if (!inGame) return;

  nav.addEventListener('click', (e) => {
    const a = e.target.closest('[data-view]');
    if (!a || a.dataset.view === 'home') return;
    e.preventDefault();
    switchView(a.dataset.view);
  });
  // #view=…：由主頁撳入嚟；history.state：重新整理之後返去原本嗰頁
  const link = (location.hash.match(/^#view=(market|trade|deck|own|me)$/) || [])[1], want = link || history.state?.view;
  if (want) {
    if (link) history.replaceState(null, '', location.pathname + location.search);
    else if (history.state.tab) Market.setTab(history.state.tab);
    switchView(want === 'me' && !mq.matches ? 'market' : want);
  }

  // 「我的」頁只係手機版有：拉闊視窗就返去比價
  mq.addEventListener('change', () => { if (!mq.matches && q('#view-me').classList.contains('active')) switchView('market'); });
  // 牌組張數、登入名：跟住原本嗰兩個元件更新
  const follow = (el, fn) => { fn(); new MutationObserver(fn).observe(el, { childList: true, characterData: true, subtree: true, attributes: true }); };
  follow(q('#deckCountBadge'), () => { const n = q('#deckCountBadge').textContent.trim(); nav.querySelector('[data-view=deck] .n').textContent = n === '0' ? '' : n; });
  follow(q('#msgN'), () => { nav.querySelector('[data-view=me] .n').textContent = q('#meMsgN').textContent = q('#msgN').textContent; });
  follow(q('#authBtn'), () => {
    const b = q('#authBtn'), on = b.classList.contains('on');
    q('#meAuth').hidden = b.hidden;
    q('#meAv').textContent = on ? b.textContent.trim().slice(0, 1).toUpperCase() : '?';
    q('#meName').textContent = on ? b.title : tr('登入／註冊');
    q('#meSub').textContent = tr(on ? '會員資料、更改密碼、登出' : '登入之後先可以放帖');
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
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
