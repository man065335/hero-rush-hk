'use strict';
// 手機版面（同 App 一樣）：底部導航、右上角選單、篩選彈出、返回鍵；「我的」頁（電腦都有）。主頁、行情頁同遊戲頁共用。
(() => {
  const inGame = typeof S !== 'undefined';
  const mq = matchMedia('(max-width: 860px)');
  const tr = (s) => (typeof T === 'function' ? T(s) : s);
  const q = (s) => document.querySelector(s);
  // 主頁撳「比價／交易／牌組」就去返上次睇嗰款遊戲
  if (inGame) localStorage.setItem('hr_last_game', GAME_ID);
  const saved = localStorage.getItem('hr_last_game');
  const game = Object.hasOwn(GAMES, saved || '') ? saved : MY_GAMES[0] || 'hero-rush';

  const TABS = [['home', '主頁', 'home'], ['market', '比價', 'bar-chart'], ['trade', '交易', 'swap-horizontal'], ['deck', '牌組', 'albums'], ['me', '我的', 'person']];
  const nav = document.createElement('nav');
  nav.className = 'appNav';
  nav.innerHTML = TABS.map(([v, label, icon]) => `<a href="${v === 'home' ? '/' : `/${game}/#view=${v}`}" data-view="${v}"${v === (inGame ? 'market' : 'home') ? ' class="active"' : ''}>${ico(icon + '-outline')}${ico(icon)}<span>${tr(label)}</span>${v === 'deck' || v === 'me' ? '<span class="n"></span>' : ''}</a>`).join('');
  document.body.append(nav);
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

  document.body.dataset.view ||= 'market';
  // 牌組張數、登入名：跟住原本嗰兩個元件更新
  const follow = (el, fn) => { fn(); new MutationObserver(fn).observe(el, { childList: true, characterData: true, subtree: true, attributes: true }); };
  follow(q('#deckCountBadge'), () => { const n = q('#deckCountBadge').textContent.trim(); nav.querySelector('[data-view=deck] .n').textContent = n === '0' ? '' : n; });
  follow(q('#msgN'), () => { nav.querySelector('[data-view=me] .n').textContent = q('#meMsgN').textContent = q('#msgN').textContent; });
  follow(q('#authBtn'), () => {
    const b = q('#authBtn'), on = b.classList.contains('on');
    q('#meAuth').hidden = b.hidden;
    q('#meAv').textContent = on ? b.textContent.trim().slice(0, 1).toUpperCase() : ''; // 未登入就顯示人像圖示
    q('#meName').textContent = on ? b.title : tr('登入／註冊');
    q('#meSub').textContent = on ? Me.line() : tr('登入之後先可以放帖同私訊');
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

  // ---------- 篩選：撳外面、× 或「睇 N 張卡」就收起 ----------
  document.addEventListener('click', (e) => {
    const f = q('.filters.open'); // 比價同交易區各有一個
    if (!mq.matches || !f) return;
    if (e.target.closest('[data-sheet-x]') || !e.target.closest('.filters')) { f.classList.remove('open'); e.preventDefault(); e.stopPropagation(); }
  }, true);
  q('#dlgBack').addEventListener('click', () => q('#cardDlg').close());

  // ---------- 返回鍵：有視窗開住就先關視窗，唔會離開網頁 ----------
  const stack = []; // 開住嘅視窗，最後開嗰個喺尾
  let pushed = false, ignore = false, due = 0;
  const sync = () => { clearTimeout(due); due = setTimeout(settle, 0); }; // 等埋同一下撳掣嘅所有變化：關咗視窗跟住轉頁，就唔使郁瀏覽紀錄
  const settle = () => {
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
  // 「我的卡冊」喺手機係「我的」入面一頁：撳返回就返去「我的」
  const own = { close: () => switchView('me') };
  const ownPage = () => { const on = q('#view-own').classList.contains('active') && mq.matches, i = stack.indexOf(own); if (on && i < 0) stack.unshift(own); else if (!on && i >= 0) stack.splice(i, 1); sync(); };
  new MutationObserver(ownPage).observe(q('#view-own'), { attributes: true, attributeFilter: ['class'] }); ownPage();
  addEventListener('popstate', () => {
    if (ignore) { ignore = false; history.replaceState({ ...history.state, view: document.body.dataset.view }, ''); return; } // 重新整理之後要留喺而家呢頁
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
  const item = (tag, attr, icon, text, n = '') => `<${tag} ${attr}>${ico(icon)}<span>${esc(text)}</span>${n ? `<b class="cnt">${esc(n)}</b>` : ''}</${tag}>`;
  const click = (id, icon, text, n) => ($(id).hidden ? '' : item('button', `type="button" data-click="${id}"`, icon, text, n));
  const link = (href, icon, text) => item('a', `href="${href}"`, icon, T(text));
  const show = (on) => {
    if (on) box.innerHTML = click('#authBtn', 'person-outline', $('#authBtn').classList.contains('on') ? $('#authBtn').title : T('登入／註冊'))
      + click('#msgBtn', 'mail-outline', T('信箱'), $('#msgN').textContent) + click('#setBtn', 'settings-outline', T('設定')) + click('#uiLang', 'globe-outline', UI === 'en' ? '中文' : 'English')
      + '<hr>' + link('/info/#movers', 'trending-up', '升跌榜') + link('/info/#calendar', 'calendar-outline', '發售日曆') + link('/info/#shops', 'location-outline', '香港卡舖')
      + '<hr>' + ($('#setBtn').hidden ? '' : item('button', 'type="button" data-report', 'chatbox-ellipses-outline', T('回報問題'))) + link('/privacy/', 'shield-checkmark-outline', '私隱政策');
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
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
