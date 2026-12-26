'use strict';
// 齊卡進度：由「我的卡冊」計每個系列有幾多、仲欠邊啲，一鍵放帖徵求。
// 預設每個編號有任何一個版本就當有（異畫、再版唔使分開儲）；剔「每個版本都要」就逐個版本計。
const Sets = (() => {
  const FULL = 'hr_setfull', MAX = 60; // 一個帖最多 60 款卡
  const isFull = () => localStorage.getItem(FULL) === '1';
  const cache = new Map(); // 遊戲|語言 → Map(系列 → 卡)
  function setsOf(g, l) {
    const x = Market.gameInfo(g), k = `${g}|${l}`;
    if (x && !cache.has(k)) {
      const m = new Map();
      for (const c of x.byId.values()) if (!GAMES[g].byLang || c.lang === l) { if (!m.has(c.set)) m.set(c.set, []); m.get(c.set).push(c); }
      cache.set(k, m);
    }
    return cache.get(k);
  }
  const rows = () => Owned.load().filter((r) => GAMES[r.g]?.langs[r.l]);
  // 一個系列要儲嘅嘢：每項係可以互相代替嘅卡
  function units(cards) {
    if (isFull()) return cards.map((c) => [c]);
    const m = new Map();
    for (const c of cards) { if (!m.has(c.number)) m.set(c.number, []); m.get(c.number).push(c); }
    return [...m.values()];
  }
  function progress(g, l, set) {
    const have = new Set(rows().filter((r) => r.g === g && r.l === l).map((r) => r.c)), all = units(setsOf(g, l)?.get(set) || []);
    const miss = all.filter((u) => !u.some((c) => have.has(c.id)));
    return { all: all.length, got: all.length - miss.length, miss };
  }
  const title = (c) => { const n = (UI === 'zh' ? c.setNameZh || c.setName : c.setName) || '', m = n.match(/「(.+)」$/); return [setCode(c.set), m ? m[1] : n].filter((x, i, a) => x && a.indexOf(x) === i).join(' '); };
  const pct = (p) => (p.got === p.all ? 100 : Math.min(99, Math.max(p.got ? 1 : 0, Math.floor((p.got / p.all) * 100))));

  let one = null; // 開住嘅系列：{ g, l, set }
  function show(o) {
    one = o;
    $('#setsMain').hidden = !!o; $('#setsOne').hidden = $('#setsBack').hidden = !o; $('#setsClose').classList.toggle('sub', !!o);
    $('#setsTitle').textContent = T(o ? '仲欠嘅卡' : '齊卡進度');
    (o ? renderOne : renderList)();
    if (!$('#setsDlg').open) $('#setsDlg').showModal();
  }
  function renderList() {
    const own = rows(), games = [...new Set(own.map((r) => r.g))], wait = games.filter((g) => !Market.gameInfo(g));
    wait.forEach((g) => Market.needGame(g).then((ok) => { if (ok && $('#setsDlg').open && !one) renderList(); }));
    const seen = new Map();
    for (const r of own) { const c = Market.gameInfo(r.g)?.byId.get(r.c); if (c) seen.set(`${r.g}|${r.l}|${c.set}`, { g: r.g, l: r.l, set: c.set, c }); }
    const l = [...seen.values()].map((s) => ({ ...s, ...progress(s.g, s.l, s.set) })).sort((a, b) => b.got / b.all - a.got / a.all || b.got - a.got);
    $('#setsFull').checked = isFull(); $('#setsFullBox').hidden = !own.length;
    $('#setsList').innerHTML = l.map((s) => `<li><button type="button" class="box" data-set-go="${esc(`${s.g}|${s.l}|${s.set}`)}"><span class="n"><b data-noi18n>${esc(title(s.c))}</b><small data-noi18n>${esc(T(GAMES[s.g].short))} · ${esc(T(GAMES[s.g].langs[s.l]))}</small></span>
      <span class="r"><b${s.got === s.all ? ' class="ok"' : ''}>${s.got === s.all ? T('✓ 齊晒') : pct(s) + '%'}</b><small>${s.got} / ${s.all}</small></span><span class="bar" aria-hidden="true"><i style="width:${pct(s)}%"></i></span></button></li>`).join('')
      || `<li class="empty">${T(wait.length ? '載入緊…' : own.length ? '卡冊入面嘅卡搵唔到系列。' : '卡冊未有卡。打開任何一張卡撳「我有呢張」，就會計到每個系列儲咗幾多。')}</li>`;
  }
  // 欠嘅卡：有幾個版本就揀最平嗰個
  const cheapest = (u) => u.map((c) => ({ c, p: Own.value(one.g, c.id, one.l) })).sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity))[0];
  function renderOne() {
    const cards = setsOf(one.g, one.l)?.get(one.set) || [], p = progress(one.g, one.l, one.set);
    one.miss = p.miss.map(cheapest);
    const priced = one.miss.filter((x) => x.p), none = one.miss.length - priced.length;
    $('#setsSum').innerHTML = `<h4 data-noi18n>${esc(cards[0] ? title(cards[0]) : one.set)}</h4><p><b>${p.got} / ${p.all}</b>（${pct(p)}%）${one.miss.length ? ` · ${T('仲欠 {n} 款', { n: one.miss.length })}` : ''}</p><span class="bar" aria-hidden="true"><i style="width:${pct(p)}%"></i></span>
      ${priced.length ? `<p class="hint">${T('補齊大約要 {p}', { p: money(priced.reduce((a, x) => a + x.p, 0)) })}${none ? T('（{n} 款未有價，冇計入）', { n: none }) : ''}</p>` : ''}
      ${one.miss.length ? `<button type="button" class="primary wide" id="setsWant">${T('一鍵徵求欠嘅卡')}</button>` : `<p>${T('恭喜，呢個系列齊晒！')}</p>`}`;
    $('#setsMiss').innerHTML = one.miss.map(({ c, p: v }) => `<li><button type="button" data-mine="${esc(`${one.g}|${c.id}|${one.l}`)}"><img loading="lazy" src="${esc(HR_IMG((one.l === 'zh' && c.imageUrlZh) || c.imageUrl || '') || '/img/no-card.svg')}" alt="">
      <span class="n" data-noi18n><small>${esc(c.number)} ${rarTag(c.rarity)}</small><b>${esc((one.l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id)}</b></span><span class="r">${v ? `<b>${money(v)}</b>` : `<small>${T('未有價')}</small>`}</span></button></li>`).join('');
    $('#setsOne').scrollTop = 0;
  }
  function want() {
    const { g, l, set, miss } = one;
    if (g !== GAME_ID) { location.href = `/${g}/#set=${encodeURIComponent(set)}&lang=${l}`; return; } // 一個帖只可以屬於一隻遊戲，要去嗰邊放
    if (!Auth.user()) return Auth.open(T('放帖要先登入。登入之後喺任何裝置都可以改價同落架。'));
    if (l !== S.lang) setLang(l);
    $('#setsDlg').close();
    Market.openWant(miss.slice(0, MAX).map((x) => x.c.id));
    if (miss.length > MAX) toast(T('一個帖最多 {n} 款卡，今次先放頭 {n} 款', { n: MAX }));
  }

  function init() {
    $('#ownSets').addEventListener('click', () => show(null));
    $('#meSets').addEventListener('click', () => show(null));
    $('#setsClose').addEventListener('click', () => $('#setsDlg').close());
    $('#setsBack').addEventListener('click', () => show(null));
    $('#setsFull').addEventListener('change', (e) => { localStorage.setItem(FULL, e.target.checked ? '1' : ''); renderList(); });
    $('#setsList').addEventListener('click', (e) => { const b = e.target.closest('[data-set-go]'); if (b) { const [g, l, ...s] = b.dataset.setGo.split('|'); show({ g, l, set: s.join('|') }); } });
    $('#setsOne').addEventListener('click', (e) => {
      if (e.target.closest('#setsWant')) return want();
      const b = e.target.closest('[data-mine]'); if (b) Mine.go(...b.dataset.mine.split('|'));
    });
    Owned.onChange(() => { if ($('#setsDlg').open) show(one); });
    // 由另一隻遊戲撳「一鍵徵求」轉過嚟
    const m = location.hash.match(/^#set=([^&]+)&lang=([a-z]{2})$/);
    if (m) { history.replaceState(null, '', location.pathname + location.search); const set = decodeURIComponent(m[1]); if (GAME.langs[m[2]] && setsOf(GAME_ID, m[2])?.has(set)) show({ g: GAME_ID, l: m[2], set }); }
  }
  return { init };
})();
