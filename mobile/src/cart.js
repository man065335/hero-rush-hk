// 購物車：三隻遊戲共用一架，登入咗跟帳號，同網站同步（規則同網站 js/cart.js 一致；資料庫：supabase/cart.sql）。
// 一行 = { g: 遊戲, c: 卡, q: 數量, p: 自訂單價, l: 賣家帖子 id（冇就係未揀賣家）}
import { AppState } from 'react-native';
import { GAMES } from './config';
import { bestIn, card, emit, ensureGame, gameData, langOf, onReady, read, S, save } from './store';
import { cartSync, isMine, rawItems, refreshMarket } from './market';
import { onAuth, onSignOut, user } from './auth';
import { toast } from './toast';

export const key = (r) => `${r.g}|${r.c}|${r.l || ''}`;
const load = () => S.cart;
const put = (l) => { S.cart = l; save('cart', l); emit(); };

// ---------- 同步 ----------
// a 相對 b 改過／加咗（set）同刪咗（del）嘅行
function diff(a, b) {
  const m = new Map(b.map((r) => [key(r), r])), now = new Set(a.map(key));
  return {
    set: a.filter((r) => { const o = m.get(key(r)); return !o || o.q !== r.q || (o.p ?? null) !== (r.p ?? null); }),
    del: b.filter((r) => !now.has(key(r))).map(({ g, c, l }) => ({ g, c, l: l || null })),
  };
}
let running = null, again = false, epoch = 0; // epoch：登出後，未完嘅同步要作廢
async function run() {
  const uid = user()?.id;
  if (!uid) return;
  let base = read('cartBase'); // { uid, rows }：上次同步完，資料庫入面嘅樣
  if (base && base.uid !== uid) { put([]); base = null; } // 上一個帳號嘅車，唔好撈亂
  const at = epoch, sent = load(), d = diff(sent, base?.rows || []);
  const rows = await cartSync(d.set, d.del, !base);
  if (at !== epoch || user()?.id !== uid) return;
  // 同步期間喺呢部機再改過嘅，照留低，下次再傳
  const late = diff(load(), sent), m = new Map(rows.map((r) => [key(r), r]));
  late.del.forEach((r) => m.delete(key(r)));
  late.set.forEach((r) => m.set(key(r), r));
  save('cartBase', { uid, rows });
  put([...m.values()]);
  if (late.set.length || late.del.length) again = true;
}
// 冇網絡就算數，改動留喺部機，下次再傳
export function sync() {
  if (!S.ready) return Promise.resolve();
  again = true;
  running ||= (async () => { while (again) { again = false; await run().catch((e) => { if (e.message === 'cart full') toast('購物車最多 300 款卡'); }); } })().finally(() => { running = null; });
  return running;
}
let timer = 0;
export function setCart(l) { put(l); clearTimeout(timer); timer = setTimeout(sync, 400); }

onReady(() => {
  // 舊版每隻遊戲各有一架：搬晒入嚟
  let l = read('cart', []);
  for (const g of Object.keys(GAMES)) {
    const old = read(`${g}:sellList`);
    if (!old?.length) continue;
    const has = new Set(l.map(key));
    l = [...l, ...old.map((r) => ({ ...r, g })).filter((r) => !has.has(key(r)))];
    save(`${g}:sellList`, []);
  }
  put(l);
  sync();
});
onAuth(() => { if (user()) sync(); });
// 登出：先傳埋未傳嘅改動，再清走呢部機嗰份（架車仲喺帳號度）
onSignOut(async () => {
  clearTimeout(timer);
  await Promise.race([sync(), new Promise((r) => setTimeout(r, 4000))]);
  epoch++; save('cartBase', null); put([]);
});
AppState.addEventListener('change', (s) => { if (s === 'active') sync(); }); // 喺另一部機改過，返嚟就更新

// ---------- 睇同改 ----------
const loading = {};
// 購物車有其他遊戲嘅卡：載入嗰隻遊戲嘅卡、價錢同帖子
export function needGames() {
  new Set(S.cart.map((r) => r.g)).forEach((g) => {
    if (!GAMES[g] || g === S.gameId || gameData(g) || loading[g]) return;
    loading[g] = ensureGame(g).then(() => refreshMarket(g)).catch(() => {}).finally(() => { delete loading[g]; });
  });
}
const known = (r) => GAMES[r.g] && (!gameData(r.g) || cardOf(r)); // 認唔到嘅卡唔顯示，但照留低
export const cardOf = (r) => gameData(r.g)?.byId.get(r.c);
export const cartRows = () => S.cart.filter(known);
export const plain = (l) => l.filter((r) => !r.l);
export const titleOf = (r) => { const c = cardOf(r); return c ? (langOf(r.g) === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id : '載入緊…'; };
export const marketOk = (g) => !!gameData(g)?.marketOk;
// 賣家帖子入面嗰張卡（價錢、數量以帖子為準）；帖子落咗架就係 null
export function sellerOf(r) {
  const post = r.l && gameData(r.g)?.listings.find((l) => l.id === r.l && l.type === 'sell');
  const it = post && rawItems(post).find((x) => x.c === r.c);
  return it ? { post, p: it.p, max: it.q } : null;
}
export const sellerCount = (r) => (gameData(r.g)?.listings || []).filter((l) => l.type === 'sell' && !isMine(l) && rawItems(l).some((it) => it.c === r.c)).length;
export const refPrice = (r) => bestIn(r.g, r.c)?.price;
export const priceOf = (r) => (r.l ? sellerOf(r)?.p : r.p ?? refPrice(r));
export const cartSum = (l) => l.reduce((a, r) => a + (priceOf(r) || 0) * r.q, 0);
export const cartCount = (l) => l.reduce((a, r) => a + r.q, 0);
export function updCart(r, p) { setCart(S.cart.map((x) => (key(x) === key(r) ? { ...x, ...p } : x))); }
export function delCart(rows) { const k = new Set(rows.map(key)); setCart(S.cart.filter((x) => !k.has(key(x)))); }
const said = () => toast(`已放入購物車（${cartRows().length} 款），去「交易 → 購物車」結算`);
export function addCart(c, q = 1, quiet) {
  const l = S.cart.map((r) => ({ ...r })), r = l.find((x) => x.g === S.gameId && x.c === c && !x.l);
  if (r) r.q = Math.min(99, r.q + q); else l.push({ g: S.gameId, c, q, p: null });
  setCart(l);
  if (!quiet) said();
}
// 揀某個賣家嘅卡：如果購物車已經有同一張「未揀賣家」嘅卡，就將嗰啲張數轉過去
export function pickSeller(post, ids) {
  const l = S.cart.map((r) => ({ ...r }));
  for (const c of ids) {
    const it = card(c) && rawItems(post).find((x) => x.c === c);
    if (!it || l.some((r) => r.c === c && r.l === post.id)) continue;
    const g = l.find((r) => r.g === post.game && r.c === c && !r.l), q = Math.min(it.q, g ? g.q : 1);
    if (g) g.q -= q;
    l.push({ g: post.game, c, q, p: null, l: post.id });
  }
  setCart(l.filter((r) => r.q > 0));
  said();
}
export const picked = (post, ids) => ids.every((c) => S.cart.some((r) => r.c === c && r.l === post.id));
