'use strict';
// 「我的」頁：會員卡同待辦提示、追蹤賣家、帖子成效（資料庫：supabase/me.sql）。遊戲頁先有。
const Me = (() => {
  const cfg = window.HR_CONFIG || {};
  const ON = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const NONE = { good: 0, bad: 0, ask: 0, rate: 0, soon: {}, follow: [], news: 0 };
  let todo = NONE, no = 0, at = 0;

  // ---------- 會員卡、待辦 ----------
  const line = () => (no ? [T('會員編號 {n}', { n: 'M' + no }), todo.good ? `👍 ${todo.good}` : T('未有評價'), todo.bad && `👎 ${todo.bad}`].filter(Boolean).join(' · ') : T('會員資料、更改密碼、登出'));
  function draw() {
    const on = ON && !!Auth.user();
    if (on) $('#meSub').textContent = line();
    $('#meDealN').textContent = (on && todo.ask + todo.rate) || '';
    const chips = on ? [
      [todo.ask, 'deals', '{n} 單成交等你確認'], [todo.rate, 'deals', '{n} 單成交未評價'], [Chat.unread(), 'msg', '{n} 個未讀訊息'],
      ...Object.entries(todo.soon).filter(([g]) => GAMES[g]).map(([g, n]) => [n, 'soon:' + g, '{g}：{n} 個帖 7 日內過期', GAMES[g].short]),
      [todo.news, 'follow', '追蹤嘅賣家有 {n} 個新帖'],
    ].filter(([n]) => n) : [];
    document.querySelectorAll('.todo').forEach((el) => {
      el.hidden = !chips.length;
      el.innerHTML = chips.map(([n, go, t, g]) => `<button type="button" data-todo="${esc(go)}">${esc(T(t, { n, g }))}</button>`).join('');
    });
    $('#chatFollow').hidden = !on;
    $('#chatFollow').innerHTML = `${ico('people-outline')}<span>${T('追蹤緊 {n} 個賣家', { n: todo.follow.length })}</span>${todo.news ? `<b class="cnt">${T('{n} 個新帖', { n: todo.news })}</b>` : ''}`;
    document.querySelectorAll('[data-follow]').forEach(mark);
  }
  // 60 秒內唔會重複問（force = 啱啱改完嘢，即刻要新數）
  async function refresh(force) {
    const uid = Auth.user()?.id;
    if (!ON || !uid) { todo = NONE; no = at = 0; Chat.draw(); return; }
    if (!force && Date.now() - at < 60000) return;
    at = Date.now();
    try {
      const [t, n] = await Promise.all([Chat.rpc('my_todo'), Settings.memberNo()]);
      if (Auth.user()?.id === uid) { todo = t; no = n; }
    } catch {}
    Chat.draw();
  }
  function goTodo(to) {
    if (to === 'deals') return Deals.openList();
    if (to === 'msg') return $('#msgBtn').click();
    if (to === 'follow') return openFollows();
    const g = to.slice(5);
    if (g !== GAME_ID) { location.href = `/${g}/#view=mine`; return; }
    switchView('trade'); Market.setTab('mine');
  }

  // ---------- 追蹤賣家 ----------
  const follows = (seller) => todo.follow.includes(seller);
  function mark(b) { const on = follows(b.dataset.seller); b.textContent = T(on ? '✓ 追蹤緊' : '＋ 追蹤賣家'); b.setAttribute('aria-pressed', on); }
  const followBtn = (l) => (ON && l.type === 'sell' && l.seller ? `<button type="button" class="ghost" data-follow="${esc(l.id)}" data-seller="${esc(l.seller)}" aria-pressed="${follows(l.seller)}">${T(follows(l.seller) ? '✓ 追蹤緊' : '＋ 追蹤賣家')}</button>` : '');
  async function toggle(seller, listing) {
    if (!Auth.user()) return Auth.open(T('追蹤賣家要先登入。'));
    const on = follows(seller);
    try {
      await (on ? Chat.rpc('unfollow_seller', { p_seller: seller }) : Chat.rpc('follow_seller', { p_listing: listing }));
      todo = { ...todo, follow: on ? todo.follow.filter((x) => x !== seller) : [...todo.follow, seller] };
      toast(T(on ? '已取消追蹤' : '已追蹤。佢放新帖，信箱會提你'));
      draw(); if (on) refresh(true);
      return true;
    } catch (e) { oops(T('操作唔成功'), e); }
  }
  let list = [];
  async function openFollows() {
    if (!Auth.user()) return Auth.open(T('追蹤賣家要先登入。'));
    if ($('#chatDlg').open) $('#chatDlg').close();
    list = null; renderFollows();
    $('#followDlg').showModal();
    try { list = await Chat.rpc('my_follows'); } catch (e) { $('#followDlg').close(); return oops(T('操作唔成功'), e); }
    renderFollows();
    if (todo.news) Chat.rpc('follows_seen').then(() => { todo = { ...todo, news: 0 }; Chat.draw(); }).catch(() => {});
  }
  function renderFollows() {
    if (!list) { $('#followList').innerHTML = `<li class="empty">${T('載入緊…')}</li>`; return; }
    for (const g of new Set(list.flatMap((f) => f.posts.map((p) => p.g)))) if (GAMES[g] && !Market.gameInfo(g)) Market.needGame(g).then((ok) => { if (ok && $('#followDlg').open) renderFollows(); });
    const post = (p) => {
      const x = Market.gameInfo(p.g), c = x?.byId.get(p.c);
      if (!GAMES[p.g] || (x && !c)) return '';
      return `<button type="button" data-mine="${esc(`${p.g}|${p.c}|${p.l}`)}">${c ? `<img loading="lazy" src="${esc(HR_IMG((p.l === 'zh' && c.imageUrlZh) || c.imageUrl))}" alt="">` : '<span class="noImg"></span>'}
        <span class="n" data-noi18n><small>${esc(c?.number || p.c)} ${c ? rarTag(c.rarity) : ''}${p.new ? ` <span class="tag new">${T('新')}</span>` : ''}</small><b>${esc(c ? (p.l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || p.c : T('載入緊…'))}</b><small>${esc(T(GAMES[p.g].short))}</small></span>
        <span class="r">${p.k > 1 ? `<b>${T('共 {k} 款', { k: p.k })}</b>` : p.p ? `<b>${money(p.p)}</b>` : ''}<small>${Mine.day(p.at)}</small></span></button>`;
    };
    $('#followList').innerHTML = list.map((f) => `<li class="box fw"><div><span><b data-noi18n>${esc(f.name)}${f.no && f.name !== 'M' + f.no ? ` <small>M${esc(f.no)}</small>` : ''}</b><small>${T('{n} 個放售帖', { n: f.n })}</small></span>
      <button type="button" class="ghost" data-unfollow="${esc(f.s)}">${T('取消追蹤')}</button></div>${f.posts.map(post).join('')}</li>`).join('')
      || `<li class="empty">${T('未有追蹤賣家。喺放售帖撳「＋ 追蹤賣家」，佢放新帖就會喺信箱提你。')}</li>`;
  }

  // ---------- 帖子成效 ----------
  let stats = {}; // { 帖子編號: [瀏覽次數, 查詢人數] }
  async function loadStats() { stats = ON && Auth.user() ? await Chat.rpc('my_post_stats').catch(() => ({})) : {}; }
  const statsHTML = (l) => { const s = l.mine && stats[l.id]; return s ? `<div class="hint">${T('{v} 次瀏覽 · {n} 個人查詢', { v: s[0], n: s[1] })}</div>` : ''; };
  // 個帖喺畫面停留 1 秒先算睇過；每部機每日每個帖只報一次，唔會報係邊個
  const SEEN = 'hr_viewed', day = () => new Date().toDateString();
  const seen = () => { try { const v = JSON.parse(localStorage.getItem(SEEN)); return v?.d === day() ? v.ids : []; } catch { return []; } };
  const wait = new Map(); let queue = new Set(), timer = 0;
  function flush() {
    const ids = [...queue]; queue = new Set();
    for (let i = 0; i < ids.length; i += 60) Chat.rpc('post_seen', { p_ids: ids.slice(i, i + 60) }, true).catch(() => {});
  }
  const io = new IntersectionObserver((es) => es.forEach(({ target: el, isIntersecting }) => {
    clearTimeout(wait.get(el)); wait.delete(el);
    if (!isIntersecting) return;
    wait.set(el, setTimeout(() => {
      wait.delete(el); io.unobserve(el);
      const id = el.dataset.lid, s = seen();
      if (!el.isConnected || document.hidden || s.includes(id)) return;
      localStorage.setItem(SEEN, JSON.stringify({ d: day(), ids: [...s, id] }));
      queue.add(id); clearTimeout(timer); timer = setTimeout(flush, 3000);
    }, 1000));
  }), { threshold: 0.3 });
  // own：帖主自己睇唔計
  function watchViews(root, own) {
    if (!ON) return;
    const s = new Set(seen());
    root.querySelectorAll('.mkItem, .pmRow').forEach((el) => { if (!s.has(el.dataset.lid) && !own(el.dataset.lid)) io.observe(el); });
  }

  function init() {
    if (!ON) return;
    Auth.onChange(() => refresh(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    document.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-todo],[data-follow],[data-unfollow]'); if (!b) return;
      if (b.dataset.todo) return goTodo(b.dataset.todo);
      b.disabled = true;
      const ok = await toggle(b.dataset.seller || b.dataset.unfollow, b.dataset.follow);
      b.disabled = false;
      if (ok && b.dataset.unfollow) { list = list.filter((f) => f.s !== b.dataset.unfollow); renderFollows(); }
    });
    $('#chatFollow').addEventListener('click', openFollows);
    $('#followClose').addEventListener('click', () => $('#followDlg').close());
    $('#followList').addEventListener('click', (e) => { const b = e.target.closest('[data-mine]'); if (b) Mine.go(...b.dataset.mine.split('|')); });
    refresh(true);
  }
  return { init, draw, refresh, line, news: () => todo.news, follows, followBtn, openFollows, loadStats, statsHTML, watchViews };
})();
