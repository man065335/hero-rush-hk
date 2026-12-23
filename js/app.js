'use strict';

const $ = (s) => document.querySelector(s);
const PAGE = 120;
const KIND = { shop: T('卡店售價'), listing: T('玩家掛牌') };
const LANG_LABEL = Object.fromEntries(Object.entries(GAME.langs).map(([k, v]) => [k, T(v)]));
const K = (k) => GAME.store + k; // localStorage key（每款遊戲分開）

const S = {
  cards: [], byId: new Map(), prices: {}, market: {}, shops: {}, updatedAt: null,
  lang: GAME.langs[localStorage.getItem(K('lang'))] ? localStorage.getItem(K('lang')) : Object.keys(GAME.langs)[0],
  decks: [], activeId: null, shown: PAGE, dlgCard: null,
  mode: localStorage.getItem(K('mode')) || 'grid',
};

// ---------- data ----------
async function load() {
  const [cards, prices] = await Promise.all([
    fetch(GAME.data + 'cards.json').then((r) => r.json()).then(Pack.cards),
    fetch(GAME.data + 'prices.json').then((r) => (r.ok ? r.json() : { prices: {}, shops: [] })).then(Pack.prices).catch(() => ({ prices: {}, shops: [] })),
  ]);
  S.sealed = await fetch(GAME.data + 'sealed.json').then((r) => (r.ok ? r.json() : { sets: {} })).catch(() => ({ sets: {} }));
  // order: boosters first, then starters, then promos; within a set by number then rarity
  const setRank = (s) => { const i = SET_ORDER.findIndex((p) => s.startsWith(p)); return i < 0 ? 99 : i; };
  if (!GAME.byLang && !GAME.sorted) cards.sort((a, b) => setRank(a.set) - setRank(b.set) || a.set.localeCompare(b.set) || a.number.localeCompare(b.number) || rarRank(a.rarity) - rarRank(b.rarity) || (a.variant || 0) - (b.variant || 0));
  // 寶可夢：日文同英文係兩套唔同嘅卡，S.all 係全部，S.cards 淨係而家揀咗嘅語言
  S.all = cards;
  S.cards = GAME.byLang ? cards.filter((c) => c.lang === S.lang) : cards;
  cards.forEach((c, i) => { c._i = i; S.byId.set(c.id, c); });
  S.prices = prices.prices || {};
  (prices.shops || []).forEach((s) => { S.shops[s.id] = s; });
  S.updatedAt = prices.updatedAt;
  S.chg = prices.chg || {};
  S.buy = prices.buy;
  S.fx = prices.fx || { HKD: 1 };
}

const SET_ORDER = GAME.setOrder;
const RAR_ORDER = GAME.rarOrder;
// R★、SR★★ 跟住 R、SR 排
const rarRank = (r) => { const b = r.replace(/★+$/, ''), i = RAR_ORDER.indexOf(b); return (i < 0 ? 99 : i) + (r.length - b.length) / 10; };
const img = (c) => { const u = S.lang === 'zh' ? c.imageUrlZh || c.imageUrl : c.imageUrl; return u ? HR_IMG(u) : '/img/no-card.svg'; };
// 英文版顯示英文名，其他版本（簡中／日文）顯示中文名
const name = (c) => (S.lang === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id;
const shopName = (id) => T(S.shops[id]?.name || id);
// 顯示貨幣：所有價錢內部都係港幣，顯示時先換算。輸入（你的單價、放帖價錢）仍然係港幣。
const CURRENCIES = { HKD: 'HK$', SGD: 'S$', MYR: 'RM', TWD: 'NT$', PHP: '₱', USD: 'US$', CNY: '¥' };
// 第一次嚟：瀏覽器語言有香港／澳門就用港幣，否則按時區估貨幣
const curGuess = () => {
  if ((navigator.languages || [navigator.language]).some((l) => /-(HK|MO)\b/i.test(l))) return 'HKD';
  const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '');
  return { 'Asia/Singapore': 'SGD', 'Asia/Kuala_Lumpur': 'MYR', 'Asia/Kuching': 'MYR', 'Asia/Taipei': 'TWD', 'Asia/Manila': 'PHP', 'Asia/Shanghai': 'CNY' }[tz]
    || (/^America\//.test(tz) ? 'USD' : 'HKD');
};
S.cur = CURRENCIES[localStorage.getItem('hr_cur')] ? localStorage.getItem('hr_cur') : curGuess();
const conv = (n) => (S.cur === 'HKD' || !S.fx?.[S.cur] ? n : n / S.fx[S.cur]);
const money = (n) => {
  if (n == null) return '—';
  const v = conv(n), r = Math.round(v * 10) / 10;
  return CURRENCIES[S.cur] + (S.cur === 'TWD' || S.cur === 'PHP' || v >= 1000 ? Math.round(v).toLocaleString('en-US') : Number.isInteger(r) ? r : r.toFixed(1));
};

// 海外報價（未計運費）預設唔計入最平價；剔「計埋海外報價」先計。卡牌詳情（includeOverseas）永遠顯示。
// 寶可夢（overseasFallback）：張卡冇香港報價就顯示海外參考價，唔係成版「暫無公開報價」
function offers(id, stockOnly = opt.stock, includeOverseas = opt.overseas) {
  const all = (S.prices[id] || []).concat(S.market[id] || []).filter((o) => (o.lang || 'en') === S.lang && (!stockOnly || o.inStock));
  const hk = all.filter((o) => o.region !== 'overseas');
  return (includeOverseas || (GAME.overseasFallback && !hk.length) ? all : hk).sort((a, b) => a.price - b.price);
}
// 篩選掣嘅狀態（讀一次就夠，幾萬張卡逐張問 DOM 會好慢）
const opt = { get stock() { return $('#fStock').checked; }, get overseas() { return $('#fOverseas').checked; } };
function range(id) {
  const o = offers(id);
  if (!o.length) return null;
  return { min: o[0].price, max: o[o.length - 1].price, n: o.length, shops: new Set(o.map((x) => x.shop)).size };
}
// cheapest offer used for deck costing: in-stock first, otherwise any
function best(id) {
  const inStock = offers(id, true);
  return inStock[0] || offers(id, false)[0] || null;
}

// ---------- 收藏（只存喺本機瀏覽器）：記低收藏時嘅最平價，之後減價會提示 ----------
const wKey = (id) => `${id}|${S.lang}`;
const loadWatch = () => { try { return JSON.parse(localStorage.getItem(K('watch'))) || {}; } catch { return {}; } };
S.watch = loadWatch();
const saveWatch = () => localStorage.setItem(K('watch'), JSON.stringify(S.watch));
const isWatched = (id) => !!S.watch[wKey(id)];
function toggleWatch(id) {
  const k = wKey(id);
  if (S.watch[k]) delete S.watch[k];
  else S.watch[k] = { p: best(id)?.price ?? null, t: Date.now() };
  saveWatch(); Mine.count();
  toast(S.watch[k] ? T('已收藏：{c}。減價會提你', { c: name(S.byId.get(id)) }) : T('已取消收藏'));
}
// 收藏之後減咗幾多（冇減就 null）
function watchDrop(id) {
  const w = S.watch[wKey(id)], now = best(id)?.price;
  return w && w.p != null && now != null && now < w.p ? { was: w.p, now } : null;
}
function watchTag(id) {
  if (!isWatched(id)) return '';
  const d = watchDrop(id);
  return d ? `<span class="watchTag drop" title="${T('收藏時 {p}', { p: money(d.was) })}">★ ▼${Math.round((1 - d.now / d.was) * 100)}%</span>`
    : `<span class="watchTag" title="${T('已收藏')}">★</span>`;
}

// ---------- decks ----------
function saveDecks() {
  localStorage.setItem(K('decks'), JSON.stringify(S.decks));
  localStorage.setItem(K('active'), S.activeId);
}
function newDeck(n = T('新牌組'), cards = {}) {
  const d = { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: n, cards };
  S.decks.push(d);
  S.activeId = d.id;
  saveDecks();
  return d;
}
function initDecks() {
  try { S.decks = JSON.parse(localStorage.getItem(K('decks'))) || []; } catch { S.decks = []; }
  S.activeId = localStorage.getItem(K('active'));
  if (!S.decks.length) newDeck(T('我的第一副牌'));
  if (!deck()) S.activeId = S.decks[0].id;
}
const deck = () => S.decks.find((d) => d.id === S.activeId);
const qtyOf = (id) => deck().cards[id] || 0;
const deckTotalCount = () => Object.values(deck().cards).reduce((a, b) => a + b, 0);
function setPrice(id, v) {
  const d = deck();
  d.prices ||= {};
  if (v > 0) d.prices[id] = Math.round(v * 10) / 10; else delete d.prices[id];
  saveDecks();
  renderDeckAll();
}
function setQty(id, q) {
  q = Math.max(0, Math.min(99, q));
  if (q) deck().cards[id] = q; else delete deck().cards[id];
  saveDecks();
  renderDeckAll();
  refreshCardBadge(id);
}
function deckRows() {
  return Object.entries(deck().cards)
    .filter(([id]) => S.byId.has(id))
    .map(([id, q]) => {
      // p = 玩家自訂單價（如有），否則用參考最平價
      const b = best(id), custom = deck().prices?.[id];
      return { c: S.byId.get(id), q, b, custom: custom != null, p: custom ?? b?.price ?? null };
    })
    .sort((a, b) => a.c._i - b.c._i);
}

// ---------- market view ----------
const setCode = (s) => s.replace(/~\d+$/, ''); // 遊戲王有同代號嘅系列，內部用 ~2 分開，唔使俾人見到
function fillFilters() {
  for (const id of ['#fSet', '#fRarity', '#fShop']) $(id).innerHTML = $(id).options[0].outerHTML;
  const sets = [...new Map(S.cards.map((c) => [c.set, c.setName])).entries()];
  $('#fSet').innerHTML += sets.map(([s, n]) => `<option value="${esc(s)}">${esc(setCode(s))}${n ? ' ' + esc(n) : ''}</option>`).join('');
  const rars = [...new Set(S.cards.map((c) => c.rarity).filter(Boolean))].sort((a, b) => rarRank(a) - rarRank(b));
  $('#fRarity').innerHTML += rars.map((r) => `<option>${esc(r)}</option>`).join('');
  const group = (label, list) => (list.length ? `<optgroup label="${label}">${list.map((s) => `<option value="${esc(s.id)}">${esc(T(s.name))}${s.country && s.region === 'overseas' ? T('（{c}）', { c: esc(T(s.country)) }) : ''}</option>`).join('')}</optgroup>` : '');
  const shopsAll = Object.values(S.shops);
  $('#fShop').innerHTML += group(T('香港卡店'), shopsAll.filter((s) => s.region === 'hk'))
    + group(T('海外'), shopsAll.filter((s) => s.region === 'overseas'))
    + group(T('玩家報價'), shopsAll.filter((s) => !s.region));
  const buyers = S.buy?.shops || [];
  $('#fBuy').hidden = !buyers.length;
  $('#fBuy').innerHTML = `<option value="">${T('卡舖收卡價')}</option><option value="*">${T('有卡舖收')}</option>` + buyers.map((s) => `<option value="${esc(s.id)}">${T('{s} 收緊', { s: esc(s.name) })}</option>`).join('');
}
// 收卡店篩選：揀咗邊間就用嗰間嘅收價，否則用最高嗰個
const buyOf = (id) => { const b = $('#fBuy').value; return Own.buys(GAME_ID, id, S.lang).find((x) => !b || b === '*' || x.id === b)?.p ?? null; };

const cardText = (c) => (c._q ||= `${c.id} ${c.number} ${c.nameEn || ''} ${c.nameZh || ''} ${c.nameJa && c.nameJa !== c.nameZh ? c.nameJa : ''} ${c.zh || ''}`.toLowerCase());
function filtered() {
  const q = $('#q').value.trim().toLowerCase();
  const set = $('#fSet').value, rar = $('#fRarity').value, shop = $('#fShop').value;
  const priced = $('#fPriced').checked;
  const watch = $('#fWatch').checked, buy = $('#fBuy').value, st = opt.stock, os = opt.overseas;
  const named = (c) => cardText(c).includes(q);
  const hit = !q || S.cards.some(named) ? named : (c) => (c.setName || '').toLowerCase().includes(q); // 冇卡叫呢個名：當係搵系列
  const list = S.cards.filter((c) => {
    if (set && c.set !== set) return false;
    if (rar && c.rarity !== rar) return false;
    if (q && !hit(c)) return false;
    if (shop && !offers(c.id, st, os).some((o) => o.shop === shop)) return false;
    if (priced && !offers(c.id, st, os).length) return false;
    if (watch && !isWatched(c.id)) return false;
    if (buy && buyOf(c.id) == null) return false;
    return true;
  });
  // 排序用嘅數每張卡只計一次
  const by = { low: (id) => -(offers(id, st, os)[0]?.price ?? 1e9), high: (id) => offers(id, st, os)[0]?.price ?? -1, buy: (id) => buyOf(id) ?? -1, sources: (id) => offers(id, st, os).length }[$('#sort').value];
  if (!by) return list;
  const v = new Map(list.map((c) => [c, by(c.id)]));
  return list.sort((a, b) => v.get(b) - v.get(a));
}

// 同上一個記錄日比較香港最低價（▲ 升／▼ 跌，唔淨係靠顏色）
function chgTag(id) {
  const c = S.chg?.[`${id}|${S.lang}`];
  if (!c || c[0] === c[1]) return '';
  const p = ((c[1] - c[0]) / c[0]) * 100;
  return `<span class="chg ${p > 0 ? 'up' : 'down'}" title="${T('較上次記錄 {p}', { p: money(c[0]) })}">${p > 0 ? '▲' : '▼'}${Math.abs(p).toFixed(0)}%</span>`;
}
const rarTag = (r) => `<span class="rar r-${esc((r || 'x').replace(/★+$/, ''))}">${esc(r || '')}</span>`;
// 同一卡號同罕貴度但係異圖版（官方冇用 ★ 分開）：加個標記，唔使估點解貴咁多
const altTag = (c) => (/_p\d+$/i.test(c.id) && !/★/.test(c.rarity) ? ` <span class="tag">${T('異畫')}</span>` : '');
const diversity = (n) => T(n > 2 ? '多源' : n === 2 ? '雙源' : '單一來源');

const buyTag = (id) => { const p = ($('#fBuy').value || $('#sort').value === 'buy') && buyOf(id); return p ? `<span class="buyTag">${T('卡舖收 {p}', { p: money(p) })}</span>` : ''; };

function cardHTML(c) {
  const r = range(c.id);
  const q = qtyOf(c.id);
  const cheap = r && offers(c.id)[0];
  const price = r
    ? `<span class="price">${r.min === r.max ? money(r.min) : `${money(r.min)} <small>~ ${money(r.max)}</small>`} ${chgTag(c.id)} ${watchTag(c.id)}</span>
       <span class="cheap">${T('最平：{s}', { s: esc(shopName(cheap.shop)) })}</span>
       <span class="src">${T('{n} 個報價 · {d}', { n: r.n, d: diversity(r.shops) })}</span>`
    : '<span class="price none">暫無公開報價</span>';
  return `<div class="card ${q ? 'has' : ''}" data-id="${esc(c.id)}">
    ${q ? `<span class="inDeck">×${q}</span>` : ''}
    <button class="add" title="加入牌組" data-add="${esc(c.id)}">＋</button>
    ${typeof Market !== 'undefined' ? `<button class="slAddBtn" title="${T('加入購物車')}" aria-label="${T('加入購物車')}" data-sl-add="${esc(c.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.2l2.3 11h10.3l2.2-8H6.3"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="16.5" cy="19.5" r="1.4"/></svg></button>` : ''}
    <div class="imgWrap" data-open="${esc(c.id)}"><img loading="lazy" src="${esc(img(c))}" alt="${esc(name(c))}"></div>
    <div class="body">
      <span class="num">${esc(c.number)}${rarTag(c.rarity)}${altTag(c)}</span>
      <span class="name">${esc(name(c))}</span>
      ${price}${buyTag(c.id)}
    </div></div>`;
}

// list mode: one row per card, one column per shop
let shopCols = [];
function rowHTML(c) {
  const all = offers(c.id);
  const min = all[0]?.price;
  const q = qtyOf(c.id);
  const cells = shopCols.map((s) => {
    const mine = all.filter((o) => o.shop === s.id);
    if (!mine.length) return '<td class="pc none">—</td>';
    const o = mine.find((x) => x.inStock) || mine[0];
    return `<td class="pc ${o.price === min ? 'best' : ''} ${o.inStock ? '' : 'oos'}" title="${o.inStock ? '有貨' : '缺貨'}">${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">${money(o.price)}</a>` : money(o.price)}</td>`;
  }).join('');
  return `<tr class="row ${q ? 'has' : ''}" data-id="${esc(c.id)}">
    <td><img loading="lazy" src="${esc(img(c))}" alt="" data-open="${esc(c.id)}"></td>
    <td class="nm" data-open="${esc(c.id)}"><span class="num">${esc(c.number)}${rarTag(c.rarity)}${altTag(c)}</span><br>${esc(name(c))} ${chgTag(c.id)} ${watchTag(c.id)} ${buyTag(c.id)}</td>
    ${cells}
    <td class="addc"><button class="addS" data-add="${esc(c.id)}" title="加入牌組">＋</button>${q ? `<span class="inDeckS">×${q}</span>` : ''}</td></tr>`;
}

let lastList = [];
function renderGrid(reset = true) {
  if (reset) { S.shown = PAGE; lastList = filtered(); }
  const page = lastList.slice(0, S.shown);
  const grid = $('#grid');
  grid.className = S.mode === 'list' ? 'listWrap' : 'grid';
  if (S.mode === 'list') {
    const used = new Set();
    lastList.forEach((c) => offers(c.id).forEach((o) => used.add(o.shop)));
    shopCols = Object.values(S.shops).filter((s) => used.has(s.id));
    grid.innerHTML = `<table class="cmpTable"><thead><tr><th></th><th>卡牌</th>${shopCols.map((s) => `<th>${esc(s.name)}</th>`).join('')}<th></th></tr></thead>
      <tbody>${page.map(rowHTML).join('')}</tbody></table>`;
  } else {
    grid.innerHTML = page.map(cardHTML).join('');
  }
  const withPrice = lastList.filter((c) => range(c.id)).length;
  $('#resultInfo').textContent = T('{n} 張卡（{w} 張有{l}報價）', { n: lastList.length, w: withPrice, l: LANG_LABEL[S.lang] }) + (GAME.noShops && !withPrice ? ' · ' + T('香港暫時未見有卡舖喺網上賣呢隻遊戲嘅單卡，可以參考原盒價同玩家放售。') : '');
  $('#more').hidden = S.shown >= lastList.length;
}
function refreshCardBadge(id) {
  const el = document.querySelector(`[data-id="${CSS.escape(id)}"]:is(.card,.row)`);
  if (el) el.outerHTML = el.classList.contains('row') ? rowHTML(S.byId.get(id)) : cardHTML(S.byId.get(id));
}
function setMode(m) {
  S.mode = m; localStorage.setItem(K('mode'), m);
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  renderGrid(false);
}

// ---------- card dialog ----------
function openCard(id) {
  const c = S.byId.get(id);
  S.dlgCard = id;
  Mine.seen(id);
  $('#dlgImg').src = img(c);
  $('#dlgTitle').textContent = name(c);
  $('#dlgMeta').textContent = [c.number, c.rarity, c.setName || c.set, ...(S.lang === 'zh' ? [c.nameEn] : [c.zh, c.nameZh, c.nameJa, c.nameEn])].filter((n, i, l) => n && n !== name(c) && l.indexOf(n) === i).join(' · ');
  if (c.unofficial) $('#dlgMeta').textContent += ' · ' + T('官方卡表未收錄此版本，圖片暫用普通版');
  $('#dlgPage').parentElement.hidden = !GAME.cardPages;
  $('#dlgPage').href = `/${GAME_ID}/card/` + encodeURIComponent(id);
  const showEffect = (e) => { if (S.dlgCard === id) $('#dlgEffect').textContent = (S.lang === 'en' ? e.en || e.zh : e.zh || e.en) || ''; };
  if (GAME.effectsFile) { $('#dlgEffect').textContent = ''; loadEffects().then((m) => showEffect({ zh: m[id]?.[0], en: m[id]?.[1] })); }
  else showEffect({ zh: c.effectZh, en: c.effectEn });
  $('#dlgQty').textContent = qtyOf(id);
  const wd = watchDrop(id), wv = S.watch[wKey(id)];
  $('#dlgWatch').textContent = isWatched(id) ? T('★ 已收藏') : T('☆ 收藏此卡');
  $('#dlgWatch').classList.toggle('on', isWatched(id));
  $('#dlgWatchInfo').textContent = wd ? T('收藏時 {p}，而家平咗 {d}', { p: money(wd.was), d: money(wd.was - wd.now) })
    : wv && wv.p != null ? T('收藏時 {p}', { p: money(wv.p) }) : '';
  const all = offers(id, false, true);
  const b = best(id);
  $('#dlgBest').innerHTML = b ? `<b>${money(b.price)}</b> <span class="hint">${T('最平')}：${esc(shopName(b.shop))}${b.inStock ? '' : ' (' + T('缺貨') + ')'}</span>` : `<b>—</b> <span class="hint">${T('暫無{l}公開報價', { l: LANG_LABEL[S.lang] })}</span>`;
  // 同卡號其他版本（異畫、SP、再版、唔同稀有度）
  const vers = S.cards.filter((v) => v.number === c.number);
  $('#dlgVers').innerHTML = vers.length > 1 ? `<h4>${T('全部 {n} 個版本', { n: vers.length })}</h4><div class="verList">${vers.map((v) => {
    const vb = best(v.id);
    return `<button type="button" class="ver${v.id === id ? ' on' : ''}" data-ver="${esc(v.id)}"><img loading="lazy" src="${esc(img(v))}" alt="">
      <span>${esc(verLabel(v, vers[0]))}</span><b>${vb ? money(vb.price) : '—'}</b></button>`;
  }).join('')}</div>` : '';
  $('#dlgPrices').innerHTML = all.length
    ? all.map((o) => `<tr class="${o === b ? 'best' : ''}">
        <td>${o.region === 'overseas' ? `<span class="tag os">${esc(T(S.shops[o.shop]?.country || '海外'))}</span> ` : ''}${esc(shopName(o.shop))}${o.seller ? `<br><span class="hint">${esc(o.seller)}</span>` : ''}</td>
        <td class="p">${o.region === 'overseas' ? '≈' : ''}${money(o.price)}${o.cur && o.cur !== 'HKD' ? `<br><span class="hint">${esc(o.cur)} ${o.orig}</span>` : ''}</td>
        <td class="${o.inStock ? 'ok' : 'no'}">${o.inStock ? '有貨' : '缺貨'}</td>
        <td><span class="tag">${KIND[o.kind] || T('卡店售價')}</span></td>
        <td>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">連結</a>` : ''}</td></tr>`).join('')
    : `<tr><td colspan="5" class="no">${T('暫無{l}公開報價', { l: LANG_LABEL[S.lang] })}</td></tr>`;
  // 遊遊亭：條款唔准轉載，所以唔抄佢啲價，只係直接連過去嗰張卡嘅搜尋頁
  const yy = GAME.yuyu && S.lang === 'ja' && encodeURIComponent(GAME_ID === 'pokemon' ? `${c.localId}/${c.total}` : c.number), yen = S.fx?.JPY;
  $('#dlgYuyu').innerHTML = yy ? `<b>${T('日本遊遊亭')}</b> ${[['sell', '睇售價'], ['buy', '睇買取價']].map(([k, t]) => `<a href="https://yuyu-tei.jp/${k}/${GAME.yuyu}/s/search?search_word=${yy}" target="_blank" rel="noopener">${T(t)} ↗</a>`).join('')}<span class="hint">${T('喺佢網站直接睇今日價')}${yen ? T('（¥1,000 ≈ {p}）', { p: money(1000 * yen) }) : ''}</span>` : '';
  if (typeof Market !== 'undefined') Market.renderCard(id); else $('#dlgPM').hidden = true;
  Own.button(id); Deals.card(id);
  History.render(id, $('#dlgHist'));
  $('#cardDlg').showModal();
}

// 版本標籤：稀有度 + 唔同彈就寫彈號 + 異畫／再版
function verLabel(v, first) {
  return [v.rarity, v.set !== first.set ? v.set : '', /_p\d+$/i.test(v.id) ? T('異畫') : /_r\d+$/.test(v.id) ? T('再版') : ''].filter(Boolean).join(' ');
}

// 效果文字另外一個檔，第一次撳開卡先載入
let effectsP = null;
const loadEffects = () => (effectsP ||= fetch(GAME.data + 'effects.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

// ---------- deck view ----------
function renderDeckAll() {
  const d = deck();
  const rows = deckRows();
  const count = deckTotalCount();
  $('#deckCountBadge').textContent = count;
  // sidebar
  $('#sideDeckName').textContent = d.name;
  const total = rows.reduce((s, r) => s + (r.p ?? 0) * r.q, 0);
  $('#sideDeckTotal').textContent = T('{n} 張 · {m}', { n: count, m: money(total) });
  $('#sideList').innerHTML = rows.map((r) => `<li><span class="n" title="${esc(name(r.c))}">${r.q}× ${esc(r.c.number)} ${rarTag(r.c.rarity)} ${esc(name(r.c))}</span>
      <button data-dec="${esc(r.c.id)}">−</button><button data-inc="${esc(r.c.id)}">＋</button></li>`).join('') || '<li class="hint">未有卡牌</li>';
  // deck page
  $('#deckSelect').innerHTML = S.decks.map((x) => `<option value="${x.id}" ${x.id === d.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  if (document.activeElement !== $('#deckName')) $('#deckName').value = d.name;
  $('#deckCount').textContent = T('共 {n} 張 / {k} 款', { n: count, k: rows.length });
  $('#deckEmpty').hidden = rows.length > 0;
  $('#deckPreviewHead').hidden = $('#deckPreview').hidden = !rows.length;
  $('#deckBody').innerHTML = rows.map((r) => `<tr>
      <td><img src="${esc(img(r.c))}" alt="" data-open="${esc(r.c.id)}"></td>
      <td>${esc(r.c.number)}${rarTag(r.c.rarity)}</td>
      <td>${esc(name(r.c))}</td>
      <td><span class="qty"><button data-dec="${esc(r.c.id)}">−</button>${r.q}<button data-inc="${esc(r.c.id)}">＋</button></span></td>
      <td>${r.b ? money(r.b.price) + (r.b.inStock ? '' : ' <span class="hint">(缺貨)</span>') + `<br><span class="hint">${esc(shopName(r.b.shop))}</span>` : '<span class="no">暫無報價</span>'}</td>
      <td><input type="number" class="myPrice${r.custom ? ' set' : ''}" data-price="${esc(r.c.id)}" min="0" max="100000" step="0.5"
        value="${r.custom ? r.p : ''}" placeholder="${r.b ? r.b.price : T('自訂')}" aria-label="你的單價"></td>
      <td>${r.p != null ? money(r.p * r.q) : '—'}</td></tr>`).join('');
  $('#deckTotal').textContent = money(total);
  const missing = rows.filter((r) => r.p == null).length;
  $('#deckMissing').textContent = missing ? T('（{n} 款未有價錢）', { n: missing }) : '';
  $('#deckResetPrices').hidden = !rows.some((r) => r.custom);
  // one-stop shop totals
  const per = {};
  rows.forEach((r) => {
    const byShop = {};
    offers(r.c.id, true).forEach((o) => { if (!byShop[o.shop] || o.price < byShop[o.shop]) byShop[o.shop] = o.price; });
    Object.entries(byShop).forEach(([s, p]) => {
      per[s] = per[s] || { have: 0, total: 0 };
      per[s].have += 1; per[s].total += p * r.q;
    });
  });
  const st = Object.entries(per).sort((a, b) => b[1].have - a[1].have || a[1].total - b[1].total);
  $('#shopTotals').innerHTML = st.map(([s, v]) => `<li><span>${esc(shopName(s))}</span><span>${T('{h}/{n} 款 · {m}', { h: v.have, n: rows.length, m: money(v.total) })}</span></li>`).join('')
    || '<li class="hint">未有資料</li>';
  if (typeof Market !== 'undefined') {
    const m = Market.deckMatches();
    $('#deckMatch').innerHTML = m.sell || m.want
      ? T('交易區有 <b>{s}</b> 個出售帖、<b>{w}</b> 個徵求帖涉及你牌組嘅卡。<a href="#" id="deckMatchGo">去睇</a>', { s: m.sell, w: m.want })
      : '交易區暫時未有涉及你牌組嘅帖子。';
  }
  $('#deckPreview').innerHTML =rows.map((r) => `<div class="pv"><img loading="lazy" src="${esc(img(r.c))}" alt="${esc(name(r.c))}" data-open="${esc(r.c.id)}"><span class="q">×${r.q}</span></div>`).join('');
}

// ---------- export ----------
function deckText() {
  const rows = deckRows();
  const lines = [T('# {d}（{l}）— 共 {n} 張', { d: deck().name, l: LANG_LABEL[S.lang], n: deckTotalCount() })];
  rows.forEach((r) => lines.push(`${r.q} ${r.c.id} ${name(r.c)}`));
  return lines.join('\n');
}
function download(filename, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const fileBase = () => (deck().name || 'deck').replace(/[\\/:*?"<>|]/g, '_');

function exportCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['卡號', '編號', '稀有度', '卡名', '數量', '單價', '小計'].map((h) => T(h));
  const lines = [head.map(q).join(',')];
  deckRows().forEach((r) => lines.push([r.c.id, r.c.number, r.c.rarity, name(r.c), r.q, r.p, r.p != null ? r.p * r.q : ''].map(q).join(',')));
  download(fileBase() + '.csv', new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
}

function loadImg(src) {
  return new Promise((res) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => { const o = HR_IMG.from.get(im.src); if (o && im.src !== new URL(o, location).href) im.src = o; else res(null); };
    im.src = src;
  });
}

const RAR_COLOR = { C: '#8b93a7', UC: '#6fa86f', L: '#e23636', 'SP卡': '#ffd700', P: '#33c4d4', R: '#4a90e2', SR: '#a463f2', UR: '#f5c518', GR: '#3ccf7a', ER: '#ff8c42', CR: '#ff6fb5', PR: '#33c4d4', TR: '#e8b04a', MR: '#e23636', SEC: '#ff4fd8', HR: '#ffd700' };
const FONT = 'system-ui, "Microsoft JhengHei", "PingFang TC", sans-serif';

async function exportImage() {
  const rows = deckRows();
  if (!rows.length) return toast(T('牌組未有卡牌'));
  toast(T('正在生成圖片…'));
  const style = $('#exStyle').value;
  const withPrice = $('#exWithPrice').checked;
  const W = 1600, pad = 36, headH = 170;
  const imgs = await Promise.all(rows.map((r) => loadImg(img(r.c))));
  const total = rows.reduce((s, r) => s + (r.p ?? 0) * r.q, 0);

  // QR code：手機掃描即可開網站匯入（圖片被 WhatsApp／IG 壓縮都讀到）
  const qr = await deckQr();
  const qrCell = qr ? Math.max(4, Math.ceil(300 / (qr.n + 8))) : 0, qrSize = qr ? qrCell * (qr.n + 8) : 0;
  let H, draw;
  if (style === 'list') {
    const rowH = 104, colsN = rows.length > 14 ? 2 : 1, colW = (W - pad * 2 - (colsN - 1) * 24) / colsN;
    const perCol = Math.ceil(rows.length / colsN);
    H = headH + perCol * rowH + 70;
    draw = (g) => rows.forEach((r, i) => {
      const x = pad + Math.floor(i / perCol) * (colW + 24), y = headH + (i % perCol) * rowH;
      g.fillStyle = i % 2 ? '#181b24' : '#1d2130'; roundRect(g, x, y, colW, rowH - 8, 10); g.fill();
      if (imgs[i]) g.drawImage(imgs[i], x + 8, y + 6, 61, 84); else { g.fillStyle = '#2c3140'; g.fillRect(x + 8, y + 6, 61, 84); }
      g.fillStyle = '#fff'; g.font = `bold 30px ${FONT}`; g.fillText('×' + r.q, x + 84, y + 58);
      const tx = x + 160;
      g.fillStyle = '#8b93a7'; g.font = `18px ${FONT}`; g.fillText(r.c.number, tx, y + 32);
      const rw = g.measureText(r.c.number).width;
      rarBadge(g, r.c.rarity, tx + rw + 10, y + 14);
      g.fillStyle = '#e8eaf0'; g.font = `bold 22px ${FONT}`;
      fitText(g, name(r.c), tx, y + 66, colW - 160 - (withPrice ? 220 : 16));
      if (withPrice) {
        g.textAlign = 'right';
        g.fillStyle = '#f5c518'; g.font = `bold 26px ${FONT}`;
        g.fillText(r.p != null ? money(r.p * r.q) : T('未定價'), x + colW - 16, y + 44);
        g.fillStyle = '#8b93a7'; g.font = `16px ${FONT}`;
        if (r.p != null) g.fillText(T('{p} / 張', { p: money(r.p) }), x + colW - 16, y + 74);
        g.textAlign = 'left';
      }
    });
  } else {
    const gap = 16, cols = rows.length > 24 ? 10 : 8;
    const cw = (W - pad * 2 - gap * (cols - 1)) / cols, ch = cw * 7 / 5;
    const extra = withPrice ? 30 : 6;
    H = headH + Math.ceil(rows.length / cols) * (ch + extra + gap) + 60;
    draw = (g) => rows.forEach((r, i) => {
      const x = pad + (i % cols) * (cw + gap), y = headH + Math.floor(i / cols) * (ch + extra + gap);
      if (imgs[i]) g.drawImage(imgs[i], x, y, cw, ch);
      else {
        g.fillStyle = '#20242f'; g.fillRect(x, y, cw, ch);
        g.fillStyle = '#e8eaf0'; g.font = `bold 16px ${FONT}`; g.fillText(r.c.number, x + 8, y + 26);
        wrap(g, name(r.c), x + 8, y + 50, cw - 16, 18, `14px ${FONT}`);
      }
      g.fillStyle = '#e23636'; roundRect(g, x + cw - 60, y + ch - 42, 54, 36, 18); g.fill();
      g.fillStyle = '#fff'; g.font = `bold 22px ${FONT}`; g.textAlign = 'center';
      g.fillText('×' + r.q, x + cw - 33, y + ch - 16); g.textAlign = 'left';
      if (withPrice) {
        g.fillStyle = '#f5c518'; g.font = `bold 19px ${FONT}`;
        g.fillText(r.p != null ? money(r.p) : T('未定價'), x + 2, y + ch + 24);
      }
    });
  }

  const cv = document.createElement('canvas');
  const bodyH = H;
  if (qr) H += qrSize + 20;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#0f1117'; g.fillRect(0, 0, W, H);
  // header banner
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#b31217'); grad.addColorStop(1, '#e23636');
  g.fillStyle = grad; g.fillRect(0, 0, W, 130);
  g.fillStyle = '#f5c518'; g.fillRect(0, 130, W, 6);
  g.fillStyle = '#fff'; g.font = `900 22px ${FONT}`; g.fillText(GAME.logo, pad, 40);
  g.font = `bold 46px ${FONT}`; fitText(g, deck().name, pad, 96, W - pad * 2 - 420);
  g.textAlign = 'right';
  g.font = `bold 34px ${FONT}`; g.fillText(T('{n} 張', { n: deckTotalCount() }), W - pad, 62);
  g.font = `20px ${FONT}`;
  g.fillText(T('{l} · {k} 款', { l: LANG_LABEL[S.lang], k: rows.length }) + (withPrice ? T(' · 合共 {m}', { m: money(total) }) : ''), W - pad, 98);
  g.textAlign = 'left';
  draw(g);
  g.fillStyle = '#8b93a7'; g.font = `16px ${FONT}`;
  g.fillText(new Date().toLocaleDateString(UI === 'en' ? 'en-GB' : 'zh-HK'), pad, H - 22);
  if (qr) {
    const qx = W - pad - qrSize, qy = bodyH - 30;
    g.fillStyle = '#fff'; roundRect(g, qx, qy, qrSize, qrSize, 12); g.fill();
    g.fillStyle = '#000';
    for (let r = 0; r < qr.n; r++) for (let c = 0; c < qr.n; c++)
      if (qr.isDark(r, c)) g.fillRect(qx + (c + 4) * qrCell, qy + (r + 4) * qrCell, qrCell, qrCell);
    g.textAlign = 'right'; g.fillStyle = '#e8eaf0'; g.font = `bold 22px ${FONT}`;
    g.fillText(T('用手機掃描，即可匯入呢副牌組'), qx - 24, qy + qrSize / 2);
    g.fillStyle = '#8b93a7'; g.font = `16px ${FONT}`;
    g.fillText(T('或者喺網站「匯入」揀返呢張圖'), qx - 24, qy + qrSize / 2 + 30);
    g.textAlign = 'left';
  }
  // 將牌組資料藏入 PNG（tEXt chunk），之後可以喺「匯入」揀返呢張圖還原
  cv.toBlob(async (b) => download(fileBase() + '.png', await pngWithText(b, PNG_KEY, deckCode())), 'image/png');
}
function rarBadge(g, r, x, y) {
  if (!r) return;
  g.font = `bold 14px ${FONT}`;
  const w = g.measureText(r).width + 12;
  g.fillStyle = RAR_COLOR[r] || '#2f3547'; roundRect(g, x, y, w, 22, 4); g.fill();
  g.fillStyle = ['UR', 'HR', 'TR'].includes(r) ? '#000' : '#fff'; g.fillText(r, x + 6, y + 16);
}
function fitText(g, text, x, y, maxW) {
  let t = String(text);
  if (g.measureText(t).width > maxW) { while (t.length && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; }
  g.fillText(t, x, y);
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
function wrap(g, text, x, y, maxW, lh, font) {
  g.font = font; let line = '';
  for (const ch of text) {
    if (g.measureText(line + ch).width > maxW) { g.fillText(line, x, y); y += lh; line = ch; } else line += ch;
  }
  g.fillText(line, x, y);
}

// share link: #deck=<base64url json>
// 牌組編碼（分享連結同匯出圖片共用）：base64url(JSON { n: 名, c: [[卡號, 數量]], p: { 卡號: 自訂單價 } })
function deckCode() {
  const data = { n: deck().name, c: Object.entries(deck().cards), p: deck().prices || {} };
  return btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 壓縮版編碼（QR code／分享連結用，短好多）：base64url(deflate-raw(JSON))
const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function packDeck() {
  const data = { n: deck().name, c: Object.entries(deck().cards), p: deck().prices || {} };
  const stream = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return b64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}
async function unpackDeck(code) {
  const stream = new Blob([unb64url(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(stream).text());
}
const SITE = `${location.origin}/${GAME_ID}/`;
async function shortLink() { return SITE + '#d=' + await packDeck(); }
// 由網址抽出牌組資料（#d= 壓縮版／#deck= 舊版）
function linkCode(text) {
  const m = String(text).match(/#(d|deck)=([\w-]+)/);
  return m ? { z: m[1] === 'd', code: m[2] } : null;
}
let qrLib = null;
const loadScript = (src) => new Promise((res, rej) => {
  const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('load ' + src));
  document.head.appendChild(sc);
});
async function deckQr() {
  try {
    if (!window.qrcode) await (qrLib ||= loadScript('/js/vendor/qrcode.js'));
    const q = window.qrcode(0, 'M');
    q.addData(await shortLink(), 'Byte'); q.make();
    return { n: q.getModuleCount(), isDark: (r, c) => q.isDark(r, c) };
  } catch { return null; } // 牌組太大放唔落 QR code 就唔加
}
// 由編碼建立一副新牌組；成功回傳 true
async function loadDeckCode(code, from, z = false) {
  try {
    const data = z ? await unpackDeck(code) : JSON.parse(decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/')))));
    const cards = {};
    (data.c || []).forEach(([id, q]) => { if (S.byId.has(id) && q > 0) cards[id] = Math.min(99, Number(q)); });
    if (!Object.keys(cards).length) throw new Error('empty');
    const d = newDeck((data.n || T('分享牌組')) + T('（匯入）'), cards);
    for (const [id, v] of Object.entries(data.p || {})) if (cards[id] && v > 0) (d.prices ||= {})[id] = Number(v);
    saveDecks();
    toast(T('已從{f}匯入牌組「{d}」', { f: T(from), d: d.name }));
    setTimeout(() => { switchView('deck'); renderDeckAll(); renderGrid(false); }, 0);
    return true;
  } catch { return false; }
}
async function readShareLink() {
  // 由卡牌專頁跳返嚟：#card=卡號 → 直接打開嗰張卡
  const cm = location.hash.match(/^#card=([^&]+)/);
  if (cm) { history.replaceState(null, '', location.pathname + location.search); let id = cm[1]; try { id = decodeURIComponent(id); } catch {} if (S.byId.has(id)) setTimeout(() => openCard(id), 0); return; }
  const l = linkCode(location.hash);
  if (!l) return;
  history.replaceState(null, '', location.pathname);
  if (!(await loadDeckCode(l.code, '分享連結', l.z))) toast(T('分享連結無效'));
}

// ---------- PNG 隱藏資料（tEXt chunk）----------
const PNG_KEY = GAME.pngKey;
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// 喺 IEND 之前加一個 tEXt chunk（keyword\0text，只用 ASCII）
async function pngWithText(blob, keyword, text) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const body = new TextEncoder().encode(keyword + '\0' + text);
  const chunk = new Uint8Array(12 + body.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, body.length);
  chunk.set([0x74, 0x45, 0x58, 0x74], 4); // "tEXt"
  chunk.set(body, 8);
  dv.setUint32(8 + body.length, crc32(chunk.subarray(4, 8 + body.length)));
  const iend = src.length - 12; // IEND chunk 一定喺最尾，長 12 bytes
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, iend)); out.set(chunk, iend); out.set(src.subarray(iend), iend + chunk.length);
  return new Blob([out], { type: 'image/png' });
}
function readPngText(buf, keyword) {
  const u = new Uint8Array(buf), dv = new DataView(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (u.length < 8 || sig.some((v, i) => u[i] !== v)) return null; // 唔係 PNG（例如被轉咗做 JPG）
  for (let p = 8; p + 12 <= u.length;) {
    const len = dv.getUint32(p), type = String.fromCharCode(...u.subarray(p + 4, p + 8));
    if (type === 'tEXt') {
      const t = new TextDecoder('latin1').decode(u.subarray(p + 8, p + 8 + len));
      const z = t.indexOf('\0');
      if (t.slice(0, z) === keyword) return t.slice(z + 1);
    }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return null;
}
let jsqrLib = null;
// 讀圖入面嘅 QR code（圖片被壓縮咗都得）
async function scanQr(file) {
  try {
    if (!window.jsQR) await (jsqrLib ||= loadScript('/js/vendor/jsQR.js'));
    const bmp = await createImageBitmap(file);
    const W = bmp.width, H = bmp.height;
    // 先試右下角（匯出圖嘅 QR code 位置）原尺寸，再試成張圖縮細
    const tries = [[W * 0.4, Math.max(0, H - W * 0.45), W * 0.6, Math.min(H, W * 0.45)], [0, 0, W, H]];
    for (const [sx, sy, sw, sh] of tries) {
      const k = Math.min(1, 2000 / Math.max(sw, sh));
      const w = Math.round(sw * k), h = Math.round(sh * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
      const res = window.jsQR(g.getImageData(0, 0, w, h).data, w, h);
      const l = res && linkCode(res.data);
      if (l) return l;
    }
    return null;
  } catch { return null; }
}
async function importImage(file) {
  if (!file) return;
  $('#importImage').value = '';
  const code = readPngText(await file.arrayBuffer(), PNG_KEY);
  if (code && (await loadDeckCode(code, '圖片'))) return;
  toast(T('讀取緊 QR code…'));
  const l = await scanQr(file);
  if (l && (await loadDeckCode(l.code, '圖片 QR code', l.z))) return;
  toast(T('呢張圖讀唔到牌組：要用本網站匯出、有 QR code 嘅牌組圖片'));
}

function resolveId(token) {
  if (S.byId.has(token)) return token;
  const up = token.toUpperCase();
  const exact = S.cards.find((c) => c.id.toUpperCase() === up);
  if (exact) return exact.id;
  const byNum = S.cards.find((c) => c.number.toUpperCase() === up);
  return byNum ? byNum.id : null;
}
function importText() {
  const bad = [];
  let n = 0;
  $('#importText').value.split(/\r?\n/).forEach((line) => {
    line = line.trim();
    if (!line || line.startsWith('#')) return;
    // "4 BP01-001_UR ..." or "BP01-001_UR x4"
    let qty, token;
    const a = line.match(/^(\d+)\s*[x×]?\s+(\S+)/i);
    const b = !a && line.match(/^(\S+)\s+[x×]?\s*(\d+)$/i);
    if (a) [, qty, token] = a; else if (b) [, token, qty] = b;
    const id = token && resolveId(token);
    if (!id) { bad.push(line); return; }
    deck().cards[id] = Math.min(99, (deck().cards[id] || 0) + parseInt(qty, 10));
    n++;
  });
  saveDecks(); renderDeckAll(); renderGrid(false);
  toast(T('已匯入 {n} 行', { n }) + (bad.length ? T('，{n} 行無法辨認', { n: bad.length }) : ''));
  if (bad.length) $('#importText').value = T('# 無法辨認：') + '\n' + bad.join('\n');
}

// ---------- misc ----------
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtTime(t) { return new Date(t).toLocaleString(UI === 'en' ? 'en-GB' : 'zh-HK', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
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
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { prompt(T('請手動複製：'), text); }
}
// ---------- 原盒／單包 ----------
// 比價頁頂一列盒圖：最平有貨原盒（香港舖優先）同每包平均價；撳落去睇各舖詳細
// 有 byLang 嘅（寶可夢、One Piece）：盒價跟住揀咗嘅語言轉
const boxSets = () => (S.sealed?.byLang ? S.sealed.byLang[S.lang] : S.sealed?.sets) || {};
function sealedSets() {
  const sets = boxSets();
  if (GAME.byLang || GAME.sorted) return [...new Set(S.cards.map((c) => c.set))].filter((id) => sets[id] && cheapestBox(sets[id])) // 跟卡表次序：新彈排先
    .map((id) => [id, sets[id]]);
  const rank = (x) => { const i = SET_ORDER.findIndex((p) => x.startsWith(p)); return i < 0 ? 99 : i; };
  return Object.keys(sets).filter((id) => sets[id].box.length || sets[id].deck?.length).sort((x, y) => rank(x) - rank(y) || x.localeCompare(y)).map((id) => [id, sets[id]]);
}
// 預組（SD）冇原盒，用「一副」價；有啲系列官方冇出原盒，用「一包」價
const boxUnit = (s) => (s.box.length ? '一盒' : s.deck?.length ? '一副' : '一包');
const cheapestBox = (s) => {
  const list = s.box.length ? s.box : s.deck?.length ? s.deck : s.pack;
  return list.find((o) => o.inStock && o.region !== 'overseas') || list.find((o) => o.inStock) || list[0];
};
function setTitle(id) {
  const c = S.cards.find((x) => x.set === id);
  return c ? (UI === 'zh' ? c.setNameZh || c.setName : c.setName).replace(/^.*「(.+)」$/, '$1') : ''; // 「拡張パック「…」」淨係要入面個名
}
function renderBoxStrip() {
  const list = sealedSets();
  $('#boxStrip').hidden = !list.length;
  $('#boxStrip').innerHTML = list.map(([id, s]) => {
    const b = cheapestBox(s);
    const per = s.packsPerBox ? `<span class="bsPer">${T('每包約 {p}', { p: money(b.price / s.packsPerBox) })}</span>` : '';
    return `<button class="boxTile" data-set="${esc(id)}" title="${esc(T('撳入去睇各舖原盒／單包價'))}">
      ${s.img ? `<img src="${esc(HR_IMG(s.img))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="bsNoImg">📦</span>'}
      <span class="bsTxt"><b>${esc(setCode(id))}</b> <span data-noi18n>${esc(setTitle(id))}</span>
      <span class="bsBox">${T(boxUnit(s))} ${money(b.price)}${b.region === 'overseas' ? ` <small>${T('海外')}</small>` : b.inStock ? '' : ` <small>${T('缺貨')}</small>`}</span>${per}</span>
    </button>`;
  }).join('');
}
function openBox(id) {
  const s = boxSets()[id];
  const row = (o) => `<tr${o.inStock ? '' : ' class="oos"'}>
    <td>${o.region === 'overseas' ? `<span class="tag os">${esc(T((S.shops[o.shop] || S.sealed.shops?.[o.shop])?.country || '海外'))}</span> ` : ''}<a href="${esc((S.sealed.shops?.[o.shop] || S.shops[o.shop])?.url || '#')}" target="_blank" rel="noopener">${esc(T(S.sealed.shops?.[o.shop]?.name || shopName(o.shop)))}</a>
      ${o.lang ? `<span class="tag">${LANG_LABEL[o.lang] || T('英文版')}</span>` : ''}</td>
    <td class="p">${money(o.price)}${o.region === 'overseas' ? `<br><span class="hint">${o.cur} ${o.orig}</span>` : ''}</td>
    <td>${o.inStock ? T('有貨') : T('缺貨')}</td></tr>`;
  const table = (title, list) => list.length ? `<h4>${title}</h4><table class="priceTable"><tbody>${list.map(row).join('')}</tbody></table>` : '';
  const b = cheapestBox(s);
  const per = s.packsPerBox ? `<p class="bsSum">${T('每盒 {n} 包，最平有貨原盒每包約 {p}', { n: s.packsPerBox, p: money(b.price / s.packsPerBox) })}</p>` : '';
  $('#sealedList').innerHTML = `<div class="bsHead">${s.img ? `<img src="${esc(HR_IMG(s.img))}" alt="" referrerpolicy="no-referrer">` : ''}
    <div><h3>${esc(setCode(id))} <span data-noi18n>${esc(setTitle(id))}</span></h3>${per}</div></div>
    ${table(T('原盒'), s.box)}${table(T('預組（一副）'), s.deck || [])}${table(T('單包'), s.pack)}${!GAME.byLang && [...s.box, ...(s.deck || []), ...s.pack].some((o) => !o.lang && o.region !== 'overseas') ? `<p class="hint">${T('有啲卡店冇寫明係邊個語言版本，買之前記得問清楚。')}</p>` : ''}`;
  $('#boxDlg').showModal();
}
function switchView(v) {
  document.querySelectorAll('.tab, .appNav a').forEach((t) => t.classList.toggle('active', t.dataset.view === v || (v === 'own' && t.dataset.view === 'me')));
  document.querySelectorAll('.view').forEach((x) => x.classList.toggle('active', x.id === 'view-' + v));
  history.replaceState({ ...history.state, view: v }, ''); // 重新整理之後留喺呢頁（mobile.js 讀返）
  window.scrollTo(0, 0);
  if (v === 'own') Own.render();
}
function showUpdated() {
  $('#updated').textContent = S.updatedAt ? T('價格更新於 {t} · {n} 張卡', { t: fmtTime(S.updatedAt), n: S.cards.length }) : T('{n} 張卡 · 未有價格資料', { n: S.cards.length });
}

function setLang(l) {
  S.lang = l; localStorage.setItem(K('lang'), l);
  if (GAME.byLang) { S.cards = S.all.filter((c) => c.lang === l); fillFilters(); showUpdated(); }
  document.querySelectorAll('.edition button').forEach((b) => b.classList.toggle('active', b.dataset.lang === l));
  renderGrid(); renderDeckAll(); renderBoxStrip(); Own.render();
  if (typeof Market !== 'undefined') Market.render();
}

function bind() {
  // 自訂單價：撳 Enter 或離開輸入格就儲存，清空 = 用返參考最平價
  $('#deckBody').addEventListener('change', (e) => {
    const t = e.target.closest('[data-price]');
    if (t) setPrice(t.dataset.price, Number(t.value));
  });
  $('#deckResetPrices').addEventListener('click', () => {
    if (!confirm(T('將所有自訂單價重設為參考最平價？'))) return;
    deck().prices = {}; saveDecks(); renderDeckAll();
  });
  // 版本掣、標題、版權字眼按遊戲設定
  $('.edition').innerHTML = Object.keys(GAME.langs).map((k) => `<button data-lang="${k}" data-short="${{ ja: 'JP', zh: 'SC', en: 'EN' }[k]}">${esc(LANG_LABEL[k]).replace(/版$/, '<span class="edX">版</span>')}</button>`).join('');
  $('#gameLogo').src = `/img/games/${GAME_ID}-bar.webp`; $('#gameLogo').alt = GAME.title;
  document.documentElement.dataset.game = GAME_ID;
  // 撳 logo 切換遊戲
  $('#gameMenu').innerHTML = `<div class="gmHead">${T('切換遊戲')}</div>`
    + Object.entries(GAMES).map(([k, g]) => `<a href="/${k}/" class="gmItem g-${k}${k === GAME_ID ? ' on' : ''}"><img class="gameLogo" src="/img/games/${k}-bar.webp" alt="${esc(g.title)}" height="40"><span class="hint">${T(g.zh)}</span>${k === GAME_ID ? '<span class="gmNow">✓</span>' : ''}</a>`).join('')
    + `<a href="/" class="gmHome">🏠 ${T('主頁：熱門單卡')}</a>`;
  const gm = (open) => { $('#gameMenu').hidden = !open; $('#gamePick').setAttribute('aria-expanded', open); };
  $('#gamePick').addEventListener('click', (e) => { e.stopPropagation(); gm($('#gameMenu').hidden); });
  document.addEventListener('click', (e) => { if (!e.target.closest('#gameMenu')) gm(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') gm(false); });
  document.title = T('{g} 單卡格價網 & 組牌工具', { g: GAME.title });
  $('#copyright').textContent = GAME.copyright;
  document.querySelector('.tab[data-view="trade"]').hidden = !GAME.trade;
  document.querySelectorAll('.cardPagesLink').forEach((a) => { a.hidden = !GAME.cardPages; a.href = `/${GAME_ID}/card/`; });
  document.querySelectorAll('.tab, [data-goto]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view || b.dataset.goto)));
  document.querySelectorAll('.edition button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  let qt;
  $('#q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(renderGrid, 150); });
  $('#fCur').innerHTML = Object.entries(CURRENCIES).map(([k, c]) => `<option value="${k}">${k} ${c}</option>`).join('');
  $('#fCur').value = S.cur;
  $('#boxStrip').addEventListener('click', (e) => { const t = e.target.closest('[data-set]'); if (t) openBox(t.dataset.set); });
  $('#boxDlgClose').addEventListener('click', () => $('#boxDlg').close());
  $('#boxDlg').addEventListener('click', (e) => { if (e.target.id === 'boxDlg') $('#boxDlg').close(); });
  $('#fCur').addEventListener('change', (e) => {
    S.cur = e.target.value; localStorage.setItem('hr_cur', S.cur);
    $('#curNote').hidden = S.cur === 'HKD';
    renderGrid(); renderDeckAll(); renderBoxStrip(); Own.render(); if (S.dlgCard && $('#cardDlg').open) openCard(S.dlgCard);
    if (typeof Market !== 'undefined') Market.render();
  });
  $('#curNote').hidden = S.cur === 'HKD';
  $('#dlgWatch').addEventListener('click', () => { toggleWatch(S.dlgCard); openCard(S.dlgCard); renderGrid(false); });
  // 揀咗海外舖：自動計埋海外報價，唔係就一張卡都冇
  $('#fShop').addEventListener('change', (e) => { if (S.shops[e.target.value]?.region === 'overseas') $('#fOverseas').checked = true; });
  $('#fBuy').addEventListener('change', (e) => { if (e.target.value) $('#sort').value = 'buy'; else if ($('#sort').value === 'buy') $('#sort').selectedIndex = 0; });
  ['#fSet', '#fRarity', '#fShop', '#fBuy', '#sort', '#fPriced', '#fStock', '#fOverseas', '#fWatch'].forEach((s) => $(s).addEventListener('change', () => { renderGrid(); renderDeckAll(); }));
  $('#more').addEventListener('click', () => { S.shown += PAGE; renderGrid(false); });
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#filterToggle').addEventListener('click', () => $('#filters').classList.toggle('open'));
  $('#deckSideHead').addEventListener('click', () => $('#deckSide').classList.toggle('open'));

  document.body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-add],[data-open],[data-inc],[data-dec]');
    if (!t) return;
    if (t.dataset.add) { setQty(t.dataset.add, qtyOf(t.dataset.add) + 1); toast(T('已加入：{c}', { c: name(S.byId.get(t.dataset.add)) })); }
    else if (t.dataset.open) openCard(t.dataset.open);
    else if (t.dataset.inc) setQty(t.dataset.inc, qtyOf(t.dataset.inc) + 1);
    else if (t.dataset.dec) setQty(t.dataset.dec, qtyOf(t.dataset.dec) - 1);
  });

  $('#dlgClose').addEventListener('click', () => $('#cardDlg').close());
  $('#dlgVers').addEventListener('click', (e) => { const v = e.target.closest('[data-ver]'); if (v) openCard(v.dataset.ver); });
  $('#cardDlg').addEventListener('click', (e) => { if (e.target === $('#cardDlg')) $('#cardDlg').close(); });
  $('#dlgPlus').addEventListener('click', () => { setQty(S.dlgCard, qtyOf(S.dlgCard) + 1); $('#dlgQty').textContent = qtyOf(S.dlgCard); });
  $('#dlgMinus').addEventListener('click', () => { setQty(S.dlgCard, qtyOf(S.dlgCard) - 1); $('#dlgQty').textContent = qtyOf(S.dlgCard); });

  $('#deckSelect').addEventListener('change', (e) => { S.activeId = e.target.value; saveDecks(); renderDeckAll(); renderGrid(false); });
  $('#deckName').addEventListener('input', (e) => { deck().name = e.target.value || T('未命名'); saveDecks(); renderDeckAll(); });
  $('#deckNew').addEventListener('click', () => { newDeck(); renderDeckAll(); renderGrid(false); });
  $('#deckDup').addEventListener('click', () => { newDeck(deck().name + T(' (複製)'), { ...deck().cards }); renderDeckAll(); });
  $('#deckDel').addEventListener('click', () => {
    if (!confirm(T('刪除牌組「{d}」？', { d: deck().name }))) return;
    S.decks = S.decks.filter((d) => d.id !== S.activeId);
    if (!S.decks.length) newDeck(T('我的第一副牌'));
    S.activeId = S.decks[0].id; saveDecks(); renderDeckAll(); renderGrid(false);
  });


  $('#deckMatch').addEventListener('click', (e) => {
    if (e.target.id !== 'deckMatchGo') return;
    e.preventDefault();
    $('#mkDeck').checked = true;
    Market.render();
    switchView('trade');
  });

  $('#exImage').addEventListener('click', exportImage);
  $('#exText').addEventListener('click', () => copy(deckText(), T('已複製文字清單')));
  $('#exTxt').addEventListener('click', () => download(fileBase() + '.txt', new Blob([deckText()], { type: 'text/plain' })));
  $('#exCsv').addEventListener('click', exportCsv);
  $('#exLink').addEventListener('click', async () => copy(await shortLink(), T('已複製分享連結')));
  $('#importBtn').addEventListener('click', importText);
  $('#importImage').addEventListener('change', (e) => importImage(e.target.files[0]));
}

(async function main() {
  // 等晒後面嘅程式檔載入先開始：細卡表會快過佢哋載入完
  if (document.readyState === 'loading') await new Promise((ok) => document.addEventListener('DOMContentLoaded', ok, { once: true }));
  bind();
  await Auth.init(); // 要喺讀分享連結之前：登入連結返嚟會帶住 #access_token
  try { await load(); } catch (e) {
    $('#updated').textContent = T('載入資料失敗：請用網頁伺服器開啟（例如 npx serve）');
    console.error(e); return;
  }
  showUpdated();
  initDecks();
  Mine.init();
  Own.init();
  readShareLink();
  fillFilters();
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === S.mode));
  setLang(S.lang);
  if (typeof Market !== 'undefined') { await Market.init(); renderGrid(false); renderDeckAll(); }
  // 開網站時提示收藏咗嘅卡有冇減價
  const drops = S.cards.filter((c) => isWatched(c.id) && watchDrop(c.id));
  if (drops.length) setTimeout(() => toast(T('你收藏嘅卡有 {n} 張減咗價！喺「篩選」剔「只顯示收藏」睇', { n: drops.length })), 800);
})();
