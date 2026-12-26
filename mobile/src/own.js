// 我的卡冊（規則同網站 js/own.js 一致；資料庫：supabase/collection.sql）同放售建議價
// 一行 = { g: 遊戲, c: 卡, l: 語言, q: 張數, p: 每張買入價（冇填 = null）, t: 加入時間 }
import { GAMES } from './config';
import { buys, gameData, loadHistory, money, S } from './store';
import { COND, isMine, itemsOf } from './market';
import { follows } from './me';
import { syncList } from './sync';
import { toast } from './toast';

const MAX = 2000;
export const ownKey = (r) => `${r.g}|${r.c}|${r.l}`;
const { set } = syncList({ name: 'owned', rpc: 'collection_sync', key: ownKey, del: ({ g, c, l }) => ({ g, c, l }), full: ['collection full', '卡冊最多 2,000 款卡'] });
export const ownRows = () => S.owned.filter((r) => GAMES[r.g]?.langs[r.l]);
export const findOwn = (g, c, l) => S.owned.find((r) => r.g === g && r.c === c && r.l === l);
export function saveOwn(r) {
  const i = S.owned.findIndex((x) => ownKey(x) === ownKey(r));
  if (i < 0 && S.owned.length >= MAX) { toast('卡冊最多 2,000 款卡'); return false; }
  set(i < 0 ? [...S.owned, { ...r, t: Date.now() }] : S.owned.map((x, k) => (k === i ? { ...x, ...r } : x)));
  return true;
}
export const delOwn = (r) => set(S.owned.filter((x) => ownKey(x) !== ownKey(r)));
// 一次過加幾張（影相認卡）：本身有嘅加張數，買入價唔郁。list = [{ g, c, l, q }]（同網站 js/own.js 嘅 add 一致）
export function addOwn(list) {
  const l = S.owned.map((r) => ({ ...r })), at = new Map(l.map((r) => [ownKey(r), r]));
  for (const r of list) { const had = at.get(ownKey(r)); if (had) had.q = Math.min(999, had.q + r.q); else { const x = { ...r, p: null, t: Date.now() }; l.push(x); at.set(ownKey(x), x); } }
  if (l.length > MAX) { toast('卡冊最多 2,000 款卡'); return false; }
  set(l); return true;
}

// 估值：香港卡舖有貨最低價 → 全部冇貨就用標價 → 寶可夢冇香港價就用海外參考價（os）。唔計玩家放售價
export function quote(g, id, lang) {
  const all = (gameData(g)?.prices[id] || []).filter((o) => (o.lang || 'en') === lang);
  const hk = all.filter((o) => o.region !== 'overseas'), l = hk.length ? hk : GAMES[g].overseasFallback ? all : [];
  const use = l.some((o) => o.inStock) ? l.filter((o) => o.inStock) : l;
  return use.length ? { p: Math.min(...use.map((o) => o.price)), os: !hk.length } : null;
}
export const value = (g, id, lang) => quote(g, id, lang)?.p ?? null;

// 總值走勢：用而家有嘅卡乘每日價錢。某日冇價就用前一個價，記錄開始之前用第一個價，免得假升假跌
export async function totals(rows) {
  const hs = await Promise.all(rows.map((r) => loadHistory(r.c, r.g)));
  const days = [...new Set([...new Set(hs)].flatMap((h) => h.days))].sort(), sum = days.map(() => 0);
  for (const [i, r] of rows.entries()) {
    const h = hs[i], ser = h.s[`${r.c}|${r.l}`];
    const src = !ser ? [] : ser[0].some((v) => v != null) ? ser[0] : ser[2];
    const at = new Map(h.days.map((d, i) => [d, src[i]]));
    let v = src.find((x) => x != null) ?? value(r.g, r.c, r.l);
    days.forEach((d, i) => { v = at.get(d) ?? v; sum[i] += v * r.q; });
  }
  return { days, sum };
}

// 平過卡舖幾多（%）；冇香港卡舖價或者平少過 5% 就係 0（同網站 js/market.js 一致）
export function dealOf(l, it) {
  const q = l.type === 'sell' && it.p && quote(l.game, it.c, l.lang);
  return q && !q.os && it.p <= q.p * 0.95 ? Math.round((1 - it.p / q.p) * 100) : 0;
}
// 配對：有人徵求我卡冊有嘅卡；有人放售我收藏咗嘅卡；追蹤緊嘅賣家
export const MATCH = {
  want: ['有 # 個帖徵求你卡冊入面嘅卡', (l) => l.type === 'want' && !isMine(l) && itemsOf(l).some((it) => findOwn(l.game, it.c, l.lang))],
  fav: ['你收藏嘅卡有 # 個放售帖', (l) => l.type === 'sell' && !isMine(l) && itemsOf(l).some((it) => S.watch[`${it.c}|${l.lang}`])],
  follow: ['你追蹤嘅賣家有 # 個放售帖', (l) => l.type === 'sell' && follows(l.seller)],
};

// 放售建議價：卡舖最低價同其他玩家最低價，揀平嗰個；有大細邊再減一成，美品同入簿品唔減（同網站 js/market.js 一致）
const COND_RATE = { offcenter: 0.9, near: 0.9, played: 0.7 };
export function suggest(id, lang, cond) {
  const q = quote(S.gameId, id, lang), shop = q?.p;
  const ps = S.g.listings.filter((l) => l.type === 'sell' && l.lang === lang && !isMine(l)).flatMap(itemsOf).filter((it) => it.c === id && it.p && !(shop && it.p < shop / 2)).map((it) => it.p); // 平過卡舖一半：當佢亂開價
  const player = ps.length ? Math.min(...ps) : null;
  if (!shop && !player) return null;
  const v = Math.min(shop || Infinity, player || Infinity) * (COND_RATE[cond] || 1), p = Math.max(1, v >= 20 ? Math.round(v) : Math.round(v * 2) / 2), buy = buys(id, lang)[0]?.p;
  return {
    p, os: q?.os && !player,
    why: [shop && `${q.os ? '海外參考價' : '卡舖最低'} HK$${shop}`, player && `其他玩家最低 HK$${player}`, buy && (buy > p && (!cond || cond === 'mint') ? `卡舖收 HK$${buy}，高過建議價，可以考慮直接賣俾卡舖` : `卡舖收 HK$${buy}`), COND_RATE[cond] && `${COND[cond]}減 ${Math.round((1 - COND_RATE[cond]) * 100)}%`].filter(Boolean).join(' · '),
  };
}

// 賣俾卡舖定賣俾玩家：卡舖最高收價，對放售建議價同其他玩家嘅徵求價（同網站 js/market.js 一致）→ [邊邊着數, 一句講晒]
export function sellAdvice(shop, player, want) {
  const p = Math.max(player || 0, want || 0), d = p - shop, n = Math.round((d / shop) * 100);
  if (want > shop) return ['player', `有玩家出 ${money(want)} 徵求緊，高過卡舖 ${money(want - shop)}，可以直接搵佢。`];
  if (!p) return ['shop', '未有售價可以比較，暫時知道賣俾卡舖有呢個價。'];
  if (d <= 0) return ['shop', '卡舖收得唔低過市面售價，賣俾卡舖着數。'];
  if (d < 5) return ['shop', `只係差 ${money(d)}，夾埋幾張一齊賣俾卡舖會慳時間。`];
  if (n <= 20) return ['', `放俾玩家大約多收 ${money(d)}（多 ${n}%）。想即刻收錢就賣俾卡舖，唔急就放售。`];
  return ['player', `放俾玩家大約多收 ${money(d)}${n > 200 ? '' : `（多 ${n}%）`}，不過要等到買家先收到錢。`];
}
