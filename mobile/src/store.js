// App 狀態同計價邏輯（規則同網站 js/app.js 一致）。S 係唯一狀態，改完 call emit()，用 useS() 嘅畫面會重畫。
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GAMES, IMG_BASE, SITE, THEME_NAME } from './config';
import { getJson } from './files';
import { shardOf, unpackCards, unpackHist, unpackPrices } from './pack';

export const CURRENCIES = { HKD: 'HK$', SGD: 'S$', MYR: 'RM', TWD: 'NT$', PHP: '₱', USD: 'US$', JPY: 'JP¥', CNY: '¥' };
export const S = {
  ready: false, gameId: 'hero-rush', g: null, loading: true, error: '', cur: 'HKD', theme: 'auto', size: '', games: [],
  lang: 'en', stock: false, overseas: false, decks: [], activeId: null, watch: {}, cart: [], owned: [], mode: 'grid',
};
// 字體大細（同網站 js/theme.js、css/theme.css 一致）：fs() = 每個字級要乘幾多
export const SIZES = { '': '標準', lg: '大', xl: '特大' };
export const fs = () => (S.size === 'xl' ? 1.3 : S.size === 'lg' ? 1.15 : 1);
// 我玩開嘅遊戲（跟部機，同網站一樣）：排先
export const gameList = () => Object.entries(GAMES).sort(([a], [b]) => S.games.includes(b) - S.games.includes(a));
let version = 0;
const subs = new Set();
export const emit = () => { version++; subs.forEach((f) => f()); };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export function useS() { useSyncExternalStore(subscribe, () => version, () => version); return version; }

// ---------- 存落手機嘅設定 ----------
let mem = {};
export const read = (k, d = null) => (k in mem ? mem[k] : d);
export function save(k, v) { mem[k] = v; AsyncStorage.setItem(k, JSON.stringify(v)).catch(() => {}); }
const K = (k) => `${S.gameId}:${k}`;
const touched = {}; // 收藏、牌組改咗：叫 mine.js 傳上帳號
export const onTouch = (name, f) => { touched[name] = f; };

export const game = () => GAMES[S.gameId];
export const langLabel = (l) => game().langs[l] || l;
export const abs = (u) => (u && u.startsWith('/') ? SITE + u : u);
// 圖喺 R2 嘅網址：同網站 js/config.js、scripts/build-image-list.mjs 嘅檔名一定要一樣
export const r2 = (u) => {
  if (!u) return u;
  if (/^\/img\/(one-piece|gundam)\//.test(u)) return IMG_BASE + u.slice(4);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `${IMG_BASE}/x/${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
};
// R2 未有嗰張圖：先用縮圖服務嘅細圖（有啲官網唔准直接嵌圖），再唔得先用原本網址（同網站 js/config.js 一致）
export const imgSources = (u) => [...new Set([r2(u), /^https?:/.test(u || '') ? `https://wsrv.nl/?url=${encodeURIComponent(u.replace(/^https?:\/\//, ''))}&w=400&output=webp&q=70` : abs(u), abs(u)])];
export const imgOf = (c, lang = S.lang) => (lang === 'zh' ? c.imageUrlZh || c.imageUrl : c.imageUrl);
export const nameOf = (c) => (S.lang === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id;
export const card = (id) => S.g?.byId.get(id);

// ---------- 載入遊戲 ----------
const cache = {};
function setCards(g, id, data) {
  const cards = unpackCards(data);
  const { setOrder, rarOrder, byLang, sorted } = GAMES[id];
  const setRank = (s) => { const i = setOrder.findIndex((p) => s.startsWith(p)); return i < 0 ? 99 : i; };
  const rarRank = (r) => { const b = r.replace(/★+$/, ''), i = rarOrder.indexOf(b); return (i < 0 ? 99 : i) + (r.length - b.length) / 10; }; // R★、SR★★ 跟住 R、SR 排
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  if (!byLang && !sorted) cards.sort((a, b) => setRank(a.set) - setRank(b.set) || cmp(a.set, b.set) || cmp(a.number, b.number) || rarRank(a.rarity) - rarRank(b.rarity) || (a.variant || 0) - (b.variant || 0));
  g.cards = cards;
  g.byId = new Map(cards.map((c, i) => { c._i = i; c._q = `${c.id} ${c.number} ${c.nameEn || ''} ${c.nameZh || ''} ${c.nameJa && c.nameJa !== c.nameZh ? c.nameJa : ''} ${c.zh || ''}`.toLowerCase(); return [c.id, c]; }));
  g.sets = [...new Map(cards.map((c) => [c.set, c.setNameZh || c.setName])).entries()];
  if (byLang) { // 系列清單跟住而家揀嘅語言
    const by = {};
    for (const c of cards) (by[c.lang] ||= new Map()).set(c.set, c.setName);
    Object.defineProperty(g, 'sets', { get: () => [...(by[S.lang] || [])] });
  }
  g.rars = [...new Set(cards.map((c) => c.rarity).filter(Boolean))].sort((a, b) => rarRank(a) - rarRank(b));
}
function setPrices(g, data) {
  const p = unpackPrices(data);
  g.prices = p.prices || {};
  g.shops = Object.fromEntries((p.shops || []).map((s) => [s.id, s]));
  g.shops.market = { id: 'market', name: '本站交易區' };
  g.buy = p.buy; g.chg = p.chg || {}; g.fx = p.fx || { HKD: 1 }; g.updatedAt = p.updatedAt;
}
async function loadGame(id) {
  const base = GAMES[id].data;
  const g = { market: {}, sealed: { sets: {} }, listings: [] };
  const [cards, prices] = await Promise.all([
    getJson(base + 'cards.json', (d) => { setCards(g, id, d); emit(); }),
    getJson(base + 'prices.json', (d) => { setPrices(g, d); emit(); }),
  ]);
  setCards(g, id, cards); setPrices(g, prices);
  getJson(base + 'sealed.json', (d) => { g.sealed = d; emit(); }).then((d) => { g.sealed = d; emit(); }).catch(() => {});
  return g;
}
// 購物車用：其他遊戲嘅資料（唔轉去嗰隻遊戲）
export const gameData = (id) => cache[id];
export async function ensureGame(id) { if (!cache[id]) { const g = await loadGame(id); cache[id] ||= g; emit(); } }
export const langOf = (id) => (id === S.gameId ? S.lang : GAMES[id].langs[read(`${id}:lang`)] ? read(`${id}:lang`) : Object.keys(GAMES[id].langs)[0]);
const ready = [];
export const onReady = (f) => ready.push(f); // 手機入面嘅設定讀完
const onGame = [];
export const onGameLoaded = (f) => onGame.push(f);
export async function switchGame(id, fresh = false) {
  S.gameId = id;
  save('game', id);
  S.lang = GAMES[id].langs[read(K('lang'))] ? read(K('lang')) : Object.keys(GAMES[id].langs)[0];
  S.watch = read(K('watch'), {});
  S.decks = read(K('decks'), []); S.activeId = read(K('active'));
  if (!S.decks.length) newDeck(BLANK);
  if (!S.decks.some((d) => d.id === S.activeId)) S.activeId = S.decks[0].id;
  if (fresh) delete cache[id];
  for (const k of Object.keys(cache)) if (k !== id && cache[k].cards.length > 15000) delete cache[k]; // 幾萬張卡嘅遊戲唔好一齊留喺記憶體，購物車要用會再載入
  S.g = cache[id] || S.g; S.loading = !cache[id]; S.error = '';
  if (!cache[id]) S.g = null;
  emit();
  if (!cache[id]) {
    try { cache[id] = await loadGame(id); } catch { if (S.gameId === id) { S.loading = false; S.error = '載入唔到資料，請檢查網絡再試'; emit(); } return; }
  }
  if (S.gameId !== id) return; // 載入期間用戶轉咗另一款
  S.g = cache[id]; S.loading = false; emit();
  onGame.forEach((f) => f());
}
export async function boot() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k !== 'session');
  for (const [k, v] of await AsyncStorage.multiGet(keys)) { try { mem[k] = JSON.parse(v); } catch {} }
  S.cur = CURRENCIES[read('cur')] ? read('cur') : 'HKD';
  S.mode = read('mode', 'grid');
  S.theme = THEME_NAME[read('theme')] ? read('theme') : 'auto';
  S.size = SIZES[read('size')] ? read('size') : '';
  S.games = read('games', []).filter((g) => GAMES[g]);
  S.ready = true;
  ready.forEach((f) => f());
  await switchGame(GAMES[read('game')] ? read('game') : 'hero-rush');
}
export function setLang(l) { S.lang = l; save(K('lang'), l); emit(); }
export function setCur(c) { S.cur = c; save('cur', c); emit(); }
export function setTheme(t) { S.theme = t; save('theme', t); emit(); }
export function setSize(v) { S.size = v; save('size', v); emit(); }
export function pickGame(g) { S.games = S.games.includes(g) ? S.games.filter((x) => x !== g) : [...S.games, g]; save('games', S.games); emit(); }
export function setListMode(m) { S.mode = m; save('mode', m); emit(); }

// ---------- 價錢（內部全部係港幣，顯示時先換算）----------
export const conv = (n) => (S.cur === 'HKD' || !S.g?.fx?.[S.cur] ? n : n / S.g.fx[S.cur]);
const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export function money(n) {
  if (n == null) return '—';
  const v = conv(n), r = Math.round(v * 10) / 10;
  return CURRENCIES[S.cur] + (S.cur === 'TWD' || S.cur === 'PHP' || S.cur === 'JPY' || v >= 1000 ? comma(Math.round(v)) : Number.isInteger(r) ? r : r.toFixed(1));
}
export const shopName = (id) => S.g.shops[id]?.name || S.g.sealed.shops?.[id]?.name || id;
export function offers(id, stockOnly = S.stock, includeOverseas = S.overseas, game = S.gameId) {
  const g = game === S.gameId ? S.g : cache[game];
  if (!g?.prices[id] && !g?.market[id]) return []; // 幾萬張卡入面好多都冇報價，行快啲
  const lang = langOf(game);
  const all = (g.prices[id] || []).concat(g.market[id] || []).filter((o) => (o.lang || 'en') === lang && (!stockOnly || o.inStock));
  const hk = all.filter((o) => o.region !== 'overseas');
  // 寶可夢（overseasFallback）：張卡冇香港報價就顯示海外參考價
  return (includeOverseas || (GAMES[game].overseasFallback && !hk.length) ? all : hk).sort((a, b) => a.price - b.price);
}
// 卡舖收卡價（scripts/buy-prices.mjs），由高至低。left = 仲收幾多張，null = 冇講（同網站 js/own.js 一致）
export function buys(id, lang = S.lang, game = S.gameId) {
  const b = (game === S.gameId ? S.g : cache[game])?.buy;
  return (b?.p[`${id}|${lang}`] || []).map(([i, p, left, ref]) => { const s = b.shops[i]; return { id: s.id, name: s.name, p, left, url: ref && s.item ? s.item.replace('{id}', ref) : s.url }; });
}
// 揀咗邊間收卡店就用嗰間嘅收價，否則用最高嗰個
export const buyPrice = (id, shop) => buys(id).find((x) => !shop || shop === '*' || x.id === shop)?.p;
export function range(id) {
  const o = offers(id);
  return o.length ? { min: o[0].price, max: o[o.length - 1].price, n: o.length, shop: o[0].shop, shops: new Set(o.map((x) => x.shop)).size } : null;
}
export const bestIn = (g, id) => offers(id, true, S.overseas, g)[0] || offers(id, false, S.overseas, g)[0] || null;
export const best = (id) => bestIn(S.gameId, id);
export function change(id) {
  const c = S.g.chg[`${id}|${S.lang}`];
  return !c || c[0] === c[1] ? null : ((c[1] - c[0]) / c[0]) * 100;
}
export function filterCards(f) {
  const q = f.q.trim().toLowerCase(), named = (c) => c._q.includes(q);
  const hit = !q || S.g.cards.some((c) => (!c.lang || c.lang === S.lang) && named(c)) ? named : (c) => (c.setName || '').toLowerCase().includes(q); // 冇卡叫呢個名：當係搵系列
  let list = S.g.cards.filter((c) => (!c.lang || c.lang === S.lang) && (!f.set || c.set === f.set) && (!f.rar || c.rarity === f.rar) && (!q || hit(c)) && (!f.watch || S.watch[wKey(c.id)]));
  const r = new Map(list.map((c) => [c.id, range(c.id)]));
  if (f.shop) list = list.filter((c) => offers(c.id).some((o) => o.shop === f.shop));
  if (f.priced) list = list.filter((c) => r.get(c.id));
  if (f.buy) list = list.filter((c) => buyPrice(c.id, f.buy));
  if (f.sort === 'low') list.sort((a, b) => (r.get(a.id)?.min ?? 1e9) - (r.get(b.id)?.min ?? 1e9));
  if (f.sort === 'high') list.sort((a, b) => (r.get(b.id)?.min ?? -1) - (r.get(a.id)?.min ?? -1));
  if (f.sort === 'buy') list.sort((a, b) => (buyPrice(b.id, f.buy) ?? -1) - (buyPrice(a.id, f.buy) ?? -1));
  if (f.sort === 'sources') list.sort((a, b) => (r.get(b.id)?.n ?? 0) - (r.get(a.id)?.n ?? 0));
  return { list, priced: list.filter((c) => r.get(c.id)).length };
}

// ---------- 原盒 ----------
// 有啲系列官方冇出原盒，用「一包」價
export const boxUnit = (s) => (s.box.length ? '一盒' : s.deck?.length ? '一副' : '一包');
export const cheapestBox = (s) => {
  const list = s.box.length ? s.box : s.deck?.length ? s.deck : s.pack;
  return list.find((o) => o.inStock && o.region !== 'overseas') || list.find((o) => o.inStock) || list[0];
};
// 有 byLang 嘅（寶可夢、One Piece）：盒價跟住揀咗嘅語言轉
export const boxSets = () => (S.g?.sealed?.byLang ? S.g.sealed.byLang[S.lang] : S.g?.sealed?.sets) || {};
export function sealedSets() {
  const sets = boxSets(), order = game().setOrder;
  if (game().byLang || game().sorted) return S.g.sets.filter(([id]) => sets[id] && cheapestBox(sets[id])) // 跟卡表次序：新彈排先
    .map(([id]) => [id, sets[id]]);
  const rank = (x) => { const i = order.findIndex((p) => x.startsWith(p)); return i < 0 ? 99 : i; };
  return Object.keys(sets).filter((id) => sets[id].box.length || sets[id].deck?.length).sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : 1)).map((id) => [id, sets[id]]);
}
export const setCode = (s) => s.replace(/~\d+$/, ''); // 遊戲王有同代號嘅系列，內部用 ~2 分開，唔使俾人見到
export const setTitle = (id) => (S.g.sets.find(([s]) => s === id)?.[1] || '').replace(/^.*「(.+)」$/, '$1'); // 「拡張パック「…」」淨係要入面個名

// ---------- 瀏覽紀錄（只存喺手機）同收藏（登入咗跟帳號，見 mine.js）：全部遊戲一齊 ----------
export const seen = () => read('seen', []);
export function markSeen(c) { save('seen', [{ g: S.gameId, c, l: S.lang, t: Date.now() }, ...seen().filter((r) => !(r.g === S.gameId && r.c === c && r.l === S.lang))].slice(0, 100)); emit(); }
export function clearSeen() { save('seen', []); emit(); }
export const watchOf = (g) => read(`${g}:watch`, {});
export function setWatch(g, w) { if (g === S.gameId) S.watch = w; save(`${g}:watch`, w); }
export const favs = () => Object.keys(GAMES).flatMap((g) => Object.entries(watchOf(g)).map(([k, w]) => { const [c, l] = k.split('|'); return { g, c, l, t: w.t || 0, p: w.p, a: w.a }; })).sort((a, b) => b.t - a.t);
export function unfav({ g, c, l }) {
  const w = { ...watchOf(g) };
  delete w[`${c}|${l}`];
  setWatch(g, w); emit(); touched.watch?.();
}
export const wKey = (id) => `${id}|${S.lang}`;
export function toggleWatch(id) {
  const k = wKey(id), w = { ...S.watch };
  if (w[k]) delete w[k]; else w[k] = { p: best(id)?.price ?? null, t: Date.now(), a: null };
  setWatch(S.gameId, w); emit(); touched.watch?.();
  return !!w[k];
}
// 目標價（減價通知）：未收藏就順手收藏。a = null 取消。n = 通知上面顯示嘅卡名
export function setWatchAlert(id, a) {
  const k = wKey(id), w = { ...S.watch }, c = card(id);
  w[k] = { ...(w[k] || { p: best(id)?.price ?? null, t: Date.now() }), a, n: `${c.number} ${nameOf(c)}` };
  setWatch(S.gameId, w); emit(); touched.watch?.();
}
export function watchDrop(id) {
  const w = S.watch[wKey(id)], now = best(id)?.price;
  return w && w.p != null && now != null && now < w.p ? { was: w.p, now } : null;
}

// ---------- 牌組 ----------
const BLANK = '我的第一副牌';
const saveDecks = () => { save(K('decks'), S.decks); save(K('active'), S.activeId); emit(); touched.decks?.(); };
export const decksOf = (g) => read(`${g}:decks`, []);
// 同步完：自動開嘅吉牌組，有其他牌組就唔要
export function setDecks(g, l) {
  const use = l.filter((d) => d.name !== BLANK || Object.keys(d.cards).length), next = use.length ? use : l;
  save(`${g}:decks`, next);
  if (g !== S.gameId) return;
  S.decks = next;
  if (!next.length) newDeck(BLANK);
  else if (!deck()) { S.activeId = next[0].id; save(K('active'), S.activeId); }
}
export const deck = () => S.decks.find((d) => d.id === S.activeId);
export function clearPrices() { deck().prices = {}; saveDecks(); }
export function newDeck(name = '新牌組', cards = {}, prices = {}) {
  const d = { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, cards: { ...cards }, prices: { ...prices } };
  S.decks = [...S.decks, d]; S.activeId = d.id;
  saveDecks();
}
export function pickDeck(id) { S.activeId = id; saveDecks(); }
export function renameDeck(name) { deck().name = name; saveDecks(); }
export function deleteDeck() {
  S.decks = S.decks.filter((d) => d.id !== S.activeId);
  if (!S.decks.length) return newDeck(BLANK);
  S.activeId = S.decks[0].id; saveDecks();
}
export const qtyOf = (id) => deck()?.cards[id] || 0;
export function setQty(id, q) {
  const d = deck();
  q = Math.max(0, Math.min(99, q));
  if (q) d.cards[id] = q; else delete d.cards[id];
  saveDecks();
}
export function setMyPrice(id, v) {
  const d = deck(); d.prices ||= {};
  if (v > 0) d.prices[id] = Math.round(v * 10) / 10; else delete d.prices[id];
  saveDecks();
}
export function deckRows() {
  return Object.entries(deck()?.cards || {}).filter(([id]) => card(id)).map(([id, q]) => {
    const b = best(id), custom = deck().prices?.[id];
    return { c: card(id), q, b, custom, p: custom ?? b?.price ?? null };
  }).sort((a, b) => a.c._i - b.c._i);
}
export const deckText = () => [`# ${deck().name}（${langLabel(S.lang)}）— 共 ${deckRows().reduce((a, r) => a + r.q, 0)} 張`,
  ...deckRows().map((r) => `${r.q} ${r.c.id} ${nameOf(r.c)}`)].join('\n');
// 分享連結：網站打開就會匯入呢副牌（base64url 嘅 JSON，同網站 deckCode 一樣）
export function deckLink() {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', d = deck(), b = [];
  for (const m of encodeURIComponent(JSON.stringify({ n: d.name, c: Object.entries(d.cards), p: d.prices || {} })).matchAll(/%(..)|./g)) b.push(m[1] ? parseInt(m[1], 16) : m[0].charCodeAt(0));
  let s = '';
  for (let i = 0; i < b.length; i += 3) { const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0); s += A[n >> 18] + A[(n >> 12) & 63] + (i + 1 < b.length ? A[(n >> 6) & 63] : '') + (i + 2 < b.length ? A[n & 63] : ''); }
  return `${SITE}/${S.gameId}/#deck=${s}`;
}
// 每行一張：「4 BP01-001_UR」或者「BP01-001 x4」。回傳認唔到嘅行
export function importDeck(text) {
  const d = deck(), bad = []; let n = 0;
  const find = (t) => { const up = t.toUpperCase(), l = S.g.cards.filter((c) => !c.lang || c.lang === S.lang); return card(t) || l.find((c) => c.id.toUpperCase() === up) || l.find((c) => c.number.toUpperCase() === up); };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    const a = line.match(/^(\d+)\s*[x×]?\s+(\S+)/i), b = !a && line.match(/^(\S+)\s+[x×]?\s*(\d+)$/i), c = a ? find(a[2]) : b ? find(b[1]) : null;
    if (!c) { bad.push(line); continue; }
    d.cards[c.id] = Math.min(99, (d.cards[c.id] || 0) + Number(a ? a[1] : b[2])); n++;
  }
  saveDecks();
  return { n, bad };
}

// ---------- 效果、走勢 ----------
export async function loadEffect(c) {
  if (!game().effectsFile) return S.lang === 'en' ? c.effectEn || c.effectZh : c.effectZh || c.effectEn;
  const g = S.g;
  g.effects ||= getJson(game().data + 'effects.json').catch(() => { g.effects = null; return {}; });
  const e = (await g.effects)[c.id];
  return e && (S.lang === 'en' ? e[1] || e[0] : e[0] || e[1]);
}
// 大遊戲嘅走勢分 64 份（GAMES 嘅 shards），開一張卡只攞一份
export function loadHistory(cardId, id = S.gameId) {
  const h = (cache[id].history ||= {}), f = GAMES[id].shards ? `history/${shardOf(cardId)}.json` : 'history.json';
  return (h[f] ||= getJson(GAMES[id].data + f, (d) => { h[f] = Promise.resolve(unpackHist(d)); }).then(unpackHist).catch(() => { delete h[f]; return { days: [], s: {} }; }));
}
