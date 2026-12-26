'use strict';
// 我的卡冊：記低自己有咩卡、幾多張、幾錢買；計總值、賺蝕同走勢。儲存同同步喺 cart.js 嘅 Owned。
// 一行 = { g: 遊戲, c: 卡, l: 語言, q: 張數, p: 每張買入價（冇填 = null）, t: 加入時間 }
const Own = (() => {
  const MAX = 2000;
  const rows = () => Owned.load().filter((r) => GAMES[r.g]?.langs[r.l]);
  const find = (g, c, l) => Owned.load().find((r) => r.g === g && r.c === c && r.l === l);
  const cardOf = (r) => Market.gameInfo(r.g)?.byId.get(r.c);
  const nameOf = (r) => { const c = cardOf(r); return (c && (r.l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn)) || r.c; };

  // 估值：香港卡舖有貨最低價 → 全部冇貨就用標價 → 寶可夢冇香港價就用海外參考價。唔計玩家放售價，免得有人亂開價
  // os：呢個係海外參考價
  function quote(g, id, lang) {
    const all = (Market.gameInfo(g)?.shopOffers(id) || []).filter((o) => (o.lang || 'en') === lang);
    const hk = all.filter((o) => o.region !== 'overseas'), l = hk.length ? hk : GAMES[g].overseasFallback ? all : [];
    const use = l.some((o) => o.inStock) ? l.filter((o) => o.inStock) : l;
    return use.length ? { p: Math.min(...use.map((o) => o.price)), os: !hk.length } : null;
  }
  const value = (g, id, lang) => quote(g, id, lang)?.p ?? null;
  // 卡舖收卡價（scripts/buy-prices.mjs），由高至低。left = 仲收幾多張，null = 冇講
  function buys(g, id, lang) {
    const b = Market.gameInfo(g)?.buy;
    return (b?.p[`${id}|${lang}`] || []).map(([i, p, left, ref]) => { const s = b.shops[i]; return { id: s.id, name: s.name, p, left, url: ref && s.item ? s.item.replace('{id}', ref) : s.url }; });
  }

  // 總值走勢：用而家有嘅卡乘每日價錢。某日冇價就用前一個價，記錄開始之前用第一個價，免得假升假跌
  async function totals(list) {
    const hs = await Promise.all(list.map(({ r }) => Pack.history(GAMES[r.g], r.c)));
    const days = [...new Set([...new Set(hs)].flatMap((h) => h.days))].sort(), sum = days.map(() => 0);
    for (const [i, { r }] of list.entries()) {
      const h = hs[i], ser = h.s[`${r.c}|${r.l}`];
      const src = !ser ? [] : ser[0].some((v) => v != null) ? ser[0] : ser[2];
      const at = new Map(h.days.map((d, i) => [d, src[i]]));
      let v = src.find((x) => x != null) ?? value(r.g, r.c, r.l);
      days.forEach((d, i) => { v = at.get(d) ?? v; sum[i] += v * r.q; });
    }
    return { days, sum };
  }

  const gainHTML = (cost, now) => {
    const d = now - cost;
    if (Math.abs(d) < 0.05) return `<span class="chg flat">${T('打和')}</span>`;
    return `<span class="chg ${d > 0 ? 'up' : 'down'}">${T(d > 0 ? '▲ 賺' : '▼ 蝕')} ${money(Math.abs(d))}${cost ? `（${Math.abs((d / cost) * 100).toFixed(0)}%）` : ''}</span>`;
  };
  function rowHTML({ r, c, v }) {
    const k = esc(Owned.key(r)), b = buys(r.g, r.c, r.l)[0];
    return `<li data-k="${k}">
      <button type="button" class="ownCard" data-own-open>${c ? `<img loading="lazy" src="${esc(HR_IMG((r.l === 'zh' && c.imageUrlZh) || c.imageUrl))}" alt="">` : '<span class="noImg"></span>'}
        <span class="n" data-noi18n><small>${esc(c?.number || r.c)} ${c ? rarTag(c.rarity) : ''}</small>
          <b>${esc(c ? nameOf(r) : T('載入緊…'))}</b><small>${esc(T(GAMES[r.g].short))} · ${esc(T(GAMES[r.g].langs[r.l]))}</small>
          <small>${T('{n} 張', { n: r.q })}${v ? ' × ' + money(v) : ''}${r.p != null ? ' · ' + T('買入 {p}', { p: money(r.p) }) : ''}${b ? ' · ' + T('卡舖收 {p}', { p: money(b.p) }) : ''}</small></span></button>
      <span class="r"><b>${v ? money(v * r.q) : T('未有價')}</b>${v && r.p != null ? gainHTML(r.p * r.q, v * r.q) : ''}
        <span class="b"><button type="button" data-own-edit>${T('修改')}</button><button type="button" data-own-sell>${T('放售')}</button></span></span></li>`;
  }

  let drawn = '';
  function render() {
    const all = rows();
    $('#ownN').textContent = all.length;
    $('#meOwnN').textContent = all.length || '';
    if (!S.byId.size || !$('#view-own').classList.contains('active')) return;
    const games = [...new Set(all.map((r) => r.g))];
    const wait = games.filter((g) => !Market.gameInfo(g));
    wait.forEach((g) => Market.needGame(g).then((ok) => { if (ok) render(); }));
    // 遊戲選項：有多過一隻遊戲先顯示
    const pick = $('#ownGame'), was = games.includes(pick.value) ? pick.value : '';
    pick.innerHTML = `<option value="">${T('全部遊戲')}</option>` + games.map((g) => `<option value="${g}">${esc(GAMES[g].title)}</option>`).join('');
    pick.value = was; $('#ownGameBox').hidden = games.length < 2;

    const list = all.filter((r) => !was || r.g === was).map((r) => ({ r, c: cardOf(r), v: value(r.g, r.c, r.l) }));
    const priced = list.filter((x) => x.v), known = priced.filter((x) => x.r.p != null);
    const sum = (l, f) => l.reduce((a, x) => a + f(x) * x.r.q, 0);
    const total = sum(priced, (x) => x.v), cost = sum(known, (x) => x.r.p), missing = list.length - priced.length;
    $('#ownEmpty').hidden = !!all.length;
    for (const s of ['#ownBody', '#ownSets', '#ownNote']) $(s).hidden = !all.length;
    $('#ownTotal').textContent = wait.length ? T('計算緊…') : money(total);
    $('#ownGain').innerHTML = known.length ? `${gainHTML(cost, sum(known, (x) => x.v))} <span class="hint">${T('成本 {p}', { p: money(cost) })}${known.length < list.length ? T('（只計有填買入價嘅 {n} 款）', { n: known.length }) : ''}</span>` : `<span class="hint">${T('填咗買入價就會計賺蝕')}</span>`;
    $('#ownInfo').textContent = T('{k} 款 · {n} 張', { k: list.length, n: list.reduce((a, x) => a + x.r.q, 0) }) + (missing && !wait.length ? T(' · {n} 款未有價，冇計入總值', { n: missing }) : '');
    // 賣晒俾卡舖值幾多：每款用收得最高嗰間，張數唔超過佢仲收幾多張
    const sold = list.map((x) => [x, buys(x.r.g, x.r.c, x.r.l)[0]]).filter(([, b]) => b);
    $('#ownBuy').hidden = !sold.length || !!wait.length;
    $('#ownBuy').innerHTML = `${T('賣俾卡舖大約')} <b data-noi18n>${money(sold.reduce((a, [x, b]) => a + b.p * Math.min(x.r.q, b.left ?? x.r.q), 0))}</b> <span class="hint">${T('（{n} 款有卡舖收緊，每款計收價最高嗰間）', { n: sold.length })}</span>`;
    const gain = (x) => (x.v && x.r.p != null ? (x.v - x.r.p) * x.r.q : -Infinity);
    list.sort({ new: (a, b) => (b.r.t || 0) - (a.r.t || 0), high: (a, b) => (b.v || 0) * b.r.q - (a.v || 0) * a.r.q, gain: (a, b) => gain(b) - gain(a) }[$('#ownSort').value]);
    $('#ownList').innerHTML = list.map(rowHTML).join('');

    const el = $('#ownChart'), key = JSON.stringify([S.cur, was, priced.map((x) => [Owned.key(x.r), x.r.q])]);
    if (wait.length || key === drawn) return;
    drawn = key;
    if (!priced.length) { el.innerHTML = ''; return; }
    totals(priced).then(({ days, sum: y }) => {
      if (drawn !== key) return;
      if (days.length) y[y.length - 1] = total;
      if (days.length < 2) { el.innerHTML = `<p class="hint">${T('總值走勢會由今日開始逐日累積。')}</p>`; return; }
      History.line(el, days, T('總值'), y);
      el.insertAdjacentHTML('afterbegin', `<p class="hint">${T('總值走勢（撳住睇當日數字）')}</p>`);
    });
  }

  // ---------- 加入／修改 ----------
  let editing = null; // { g, c, l }
  function edit(g, c, l) {
    const r = find(g, c, l), f = $('#ownForm');
    editing = { g, c, l };
    f.reset();
    $('#ownTitle').textContent = `${cardOf(editing)?.number || c} ${nameOf(editing)}（${T(GAMES[g].langs[l])}）`;
    $('#ownQty').value = r?.q || 1;
    $('#ownCost').value = r?.p ?? '';
    $('#ownDel').hidden = !r; $('#ownHead').textContent = T(r ? '修改卡冊' : '加入卡冊');
    $('#ownDlg').showModal();
  }
  function store(r) {
    const l = Owned.load(), i = l.findIndex((x) => Owned.key(x) === Owned.key(r));
    if (i < 0 && l.length >= MAX) { toast(T('卡冊最多 2,000 款卡')); return false; }
    if (i < 0) l.push({ ...r, t: Date.now() }); else l[i] = { ...l[i], ...r };
    Owned.save(l);
    return true;
  }
  // 影相加卡（js/scan.js）：一次過加，已經有嗰款就加張數
  function add(cards) {
    const l = Owned.load(), at = new Map(l.map((r) => [Owned.key(r), r]));
    for (const r of cards) {
      const had = at.get(Owned.key(r));
      if (had) had.q = Math.min(999, had.q + r.q); else { const x = { ...r, p: null, t: Date.now() }; l.push(x); at.set(Owned.key(x), x); }
    }
    if (l.length > MAX) { toast(T('卡冊最多 2,000 款卡')); return false; }
    Owned.save(l);
    return true;
  }
  // 卡牌詳情入面個掣
  function button(id) {
    const r = find(GAME_ID, id, S.lang), b = $('#dlgOwn');
    b.innerHTML = ico(r ? 'checkmark' : 'add') + (r ? T('我有 {n} 張', { n: r.q }) : T('我有呢張'));
    b.classList.toggle('on', !!r);
  }
  function sell(r) {
    if (r.g !== GAME_ID) { localStorage.setItem(GAMES[r.g].store + 'lang', r.l); location.href = `/${r.g}/#post=sell&card=${encodeURIComponent(r.c)}&lang=${r.l}&q=${Math.min(99, r.q)}`; return; }
    if (r.l !== S.lang) setLang(r.l);
    Market.openPost(r.c, 'sell', { lang: r.l, qty: r.q });
  }

  function init() {
    Owned.onChange(() => { render(); if ($('#cardDlg').open) button(S.dlgCard); });
    Owned.init();
    $('#dlgOwn').addEventListener('click', () => edit(GAME_ID, S.dlgCard, S.lang));
    $('#ownCancel').addEventListener('click', () => $('#ownDlg').close());
    $('#ownForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = Math.min(999, Math.max(1, Math.round(Number($('#ownQty').value)) || 1)), cost = $('#ownCost').value;
      if (store({ ...editing, q, p: cost === '' ? null : Math.round(Number(cost) * 10) / 10 })) { $('#ownDlg').close(); toast(T('已記低：{c} × {n}', { c: nameOf(editing), n: q })); }
    });
    $('#ownDel').addEventListener('click', () => {
      Owned.save(Owned.load().filter((r) => Owned.key(r) !== Owned.key(editing)));
      $('#ownDlg').close(); toast(T('已由卡冊移除'));
    });
    ['#ownGame', '#ownSort'].forEach((s) => $(s).addEventListener('change', render));
    $('#meOwn').addEventListener('click', () => switchView('own'));
    $('#ownBack').addEventListener('click', () => switchView('me'));
    $('#ownList').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const [g, c, l] = b.closest('li').dataset.k.split('|');
      if ('ownEdit' in b.dataset) edit(g, c, l);
      else if ('ownSell' in b.dataset) sell(find(g, c, l));
      else Mine.go(g, c, l);
    });
    render();
  }
  return { init, render, button, value, quote, buys, add };
})();
