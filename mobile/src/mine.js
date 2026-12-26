// 收藏同牌組跟帳號（規則同網站 js/cart.js 一致；資料庫：supabase/me.sql）
import { GAMES } from './config';
import { bestIn, decksOf, gameData, langOf, onTouch, read, save, setDecks, setWatch, watchOf } from './store';
import { value } from './own';
import { syncList } from './sync';
import { alertsChanged } from './alerts';

// 收藏：p = 收藏時嘅最平價，t = 收藏時間，a = 減價通知嘅目標價。卡名（n，通知用）淨係存喺呢部機
const KEPT = 'alertsOf'; // { uid, m }：0.19 登出嗰陣留喺部機嘅目標價，再登入就搬上帳號。之後嘅版本唔會再有
const wk = (r) => `${r.c}|${r.l}`;
const alertKeys = () => Object.keys(GAMES).flatMap((g) => Object.entries(watchOf(g)).filter(([, w]) => w.a > 0).map(([k, w]) => `${g}|${k}|${w.a}`)).join();
const watched = syncList({
  name: 'watch', rpc: 'watch_sync', key: (r) => `${r.g}|${wk(r)}`, del: ({ g, c, l }) => ({ g, c, l }), full: ['watch full', '收藏最多 2,000 張卡'],
  same: (o, r) => (o.p ?? null) === (r.p ?? null) && (r.a === undefined || (o.a ?? null) === r.a), // 冇 a = 舊版存低嘅，唔知有冇目標價，唔好當係取消咗
  own: {
    load: () => Object.keys(GAMES).flatMap((g) => Object.entries(watchOf(g)).map(([k, w]) => { const [c, l] = k.split('|'); return { g, c, l, p: w.p ?? null, t: w.t || 0, a: w.a }; })),
    write: (l, uid) => {
      const back = !!uid && read(KEPT)?.uid === uid, kept = back ? read(KEPT).m : {}, had = alertKeys();
      for (const g of Object.keys(GAMES)) {
        const old = watchOf(g), next = Object.fromEntries(l.filter((r) => r.g === g).map((r) => { const o = old[wk(r)], k = kept[`${g}|${wk(r)}`], n = o?.n || k?.n; return [wk(r), { p: r.p ?? null, t: r.t, a: r.a ?? k?.a ?? null, ...(n ? { n } : {}) }]; }));
        if (JSON.stringify(next) !== JSON.stringify(old)) setWatch(g, next);
      }
      if (back) { save(KEPT, null); watched.touch(); }
      if (alertKeys() !== had) alertsChanged(!!alertKeys()); // 喺另一部機設定咗／取消咗：呢部機都要開始／停止查價
    },
  },
});
onTouch('watch', watched.touch);

// 牌組：i = 牌組 id，n = 名，c = { 卡號: 張數 }，p = { 卡號: 自訂單價 }。空牌組唔傳，留喺呢部機
// 牌組係直接改嘅，所以抄一份先比較到有冇改過
const flat = (o) => JSON.stringify(Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : 1))); // 資料庫會改次序，要排好先比較
const row = (g, d) => ({ g, i: d.id, n: d.name.trim().slice(0, 60) || '未命名', c: { ...d.cards }, p: { ...d.prices } });
const full = (d) => Object.keys(d.cards || {}).length > 0;
const same = (o, r) => o.n === r.n && flat(o.c) === flat(r.c) && flat(o.p) === flat(r.p);
const decks = syncList({
  name: 'decks', rpc: 'deck_sync', key: (r) => `${r.g}|${r.i}`, del: ({ g, i }) => ({ g, i }), full: ['decks full', '最多 200 副牌組'], same,
  own: {
    load: () => Object.keys(GAMES).flatMap((g) => decksOf(g).filter(full).map((d) => row(g, d))),
    // 跟返原本次序，冇改過嘅原封不動；其他裝置加咗嘅排最後
    write: (l) => {
      for (const g of Object.keys(GAMES)) {
        const old = decksOf(g), now = new Map(l.filter((r) => r.g === g).map((r) => [r.i, r]));
        const deck = (r) => ({ id: r.i, name: r.n, cards: { ...r.c }, prices: { ...r.p } });
        const keep = old.filter((d) => !full(d) || now.has(d.id)).map((d) => (now.has(d.id) && !same(row(g, d), now.get(d.id)) ? deck(now.get(d.id)) : d)), has = new Set(keep.map((d) => d.id));
        const next = [...keep, ...[...now.values()].filter((r) => !has.has(r.i)).map(deck)];
        if (next.length !== old.length || next.some((d, i) => d !== old[i])) setDecks(g, next);
      }
    },
  },
});
onTouch('decks', decks.touch);

// 收藏嘅卡而家幾錢：同收藏嗰陣一樣用最平價；未揀嗰個語言，或者淨係得海外參考價，就用卡冊嘅估值。平過卡舖一半嘅玩家帖當佢亂開價
export function nowOf(r) {
  if (!gameData(r.g)) return null;
  const p = langOf(r.g) === r.l && bestIn(r.g, r.c)?.price, shop = value(r.g, r.c, r.l);
  return p && !(shop && p < shop / 2) ? p : shop;
}
