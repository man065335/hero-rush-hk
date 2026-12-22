// 我的卡冊（規則同網站 js/own.js 一致；資料庫：supabase/collection.sql）同放售建議價
// 一行 = { g: 遊戲, c: 卡, l: 語言, q: 張數, p: 每張買入價（冇填 = null）, t: 加入時間 }
import { GAMES } from './config';
import { gameData, loadHistory, S } from './store';
import { COND, isMine, itemsOf } from './market';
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
  const hs = Object.fromEntries(await Promise.all([...new Set(rows.map((r) => r.g))].map(async (g) => [g, await loadHistory(g)])));
  const days = [...new Set(Object.values(hs).flatMap((h) => h.days))].sort(), sum = days.map(() => 0);
  for (const r of rows) {
    const h = hs[r.g], ser = h.s[`${r.c}|${r.l}`];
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
// 配對：有人徵求我卡冊有嘅卡；有人放售我收藏咗嘅卡
export const MATCH = {
  want: ['有 # 個帖徵求你卡冊入面嘅卡', (l) => l.type === 'want' && !isMine(l) && itemsOf(l).some((it) => findOwn(l.game, it.c, l.lang))],
  fav: ['你收藏嘅卡有 # 個放售帖', (l) => l.type === 'sell' && !isMine(l) && itemsOf(l).some((it) => S.watch[`${it.c}|${l.lang}`])],
};

// 放售建議價：卡舖最低價同其他玩家最低價，揀平嗰個；唔係全新就再減（同網站 js/market.js 一致）
const COND_RATE = { near: 0.9, played: 0.7 };
export function suggest(id, lang, cond) {
  const q = quote(S.gameId, id, lang), shop = q?.p;
  const ps = S.g.listings.filter((l) => l.type === 'sell' && l.lang === lang && !isMine(l)).flatMap(itemsOf).filter((it) => it.c === id && it.p && !(shop && it.p < shop / 2)).map((it) => it.p); // 平過卡舖一半：當佢亂開價
  const player = ps.length ? Math.min(...ps) : null;
  if (!shop && !player) return null;
  const p = Math.min(shop || Infinity, player || Infinity) * (COND_RATE[cond] || 1);
  return {
    p: Math.max(1, p >= 20 ? Math.round(p) : Math.round(p * 2) / 2),
    why: [shop && `${q.os ? '海外參考價' : '卡舖最低'} HK$${shop}`, player && `其他玩家最低 HK$${player}`, COND_RATE[cond] && `${COND[cond]}減 ${Math.round((1 - COND_RATE[cond]) * 100)}%`].filter(Boolean).join(' · '),
  };
}
