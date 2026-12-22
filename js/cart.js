'use strict';
// 跟帳號同步嘅清單（購物車、我的卡冊共用）。未登入存喺呢部機；登入咗跟帳號，網站同 App 用同一份。
// 一行 = { g: 遊戲, c: 卡, q: 數量, p: 價錢, l: … }；key = 點樣分辨唔同嘅行；full = [資料庫嘅錯誤, 顯示嘅字]
function SyncList({ KEY, rpc, key, del, full }) {
  const cfg = window.HR_CONFIG || {};
  const BASE = KEY + '_base'; // { uid, rows }：上次同步完，資料庫入面嘅樣
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const load = () => get(KEY, []);
  const listeners = [];
  const changed = () => listeners.forEach((f) => f());

  // a 相對 b 改過／加咗（set）同刪咗（del）嘅行
  function diff(a, b) {
    const m = new Map(b.map((r) => [key(r), r])), now = new Set(a.map(key));
    return {
      set: a.filter((r) => { const o = m.get(key(r)); return !o || o.q !== r.q || (o.p ?? null) !== (r.p ?? null); }),
      del: b.filter((r) => !now.has(key(r))).map(del),
    };
  }

  let running = null, again = false, epoch = 0; // epoch：登出後，未完嘅同步要作廢
  async function run() {
    const uid = Auth.user()?.id;
    if (!uid || !cfg.supabaseUrl) return;
    let base = get(BASE, null);
    if (base && base.uid !== uid) { put(KEY, []); base = null; } // 上一個帳號嘅，唔好撈亂
    const at = epoch, sent = load(), d = diff(sent, base?.rows || []), tok = await Auth.token();
    if (!tok) return;
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${rpc}`, {
      method: 'POST', headers: { apikey: cfg.supabaseAnonKey, Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_set: d.set, p_del: d.del, p_merge: !base }),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) { if (j?.message === full[0]) toast(full[1]); return; }
    if (at !== epoch || Auth.user()?.id !== uid) return;
    // 同步期間喺呢部機再改過嘅，照留低，下次再傳
    const late = diff(load(), sent), rows = new Map(j.map((r) => [key(r), r]));
    late.del.forEach((r) => rows.delete(key(r)));
    late.set.forEach((r) => rows.set(key(r), r));
    put(BASE, { uid, rows: j });
    put(KEY, [...rows.values()]);
    if (late.set.length || late.del.length) again = true;
    changed();
  }
  // 冇網絡就算數，改動留喺部機，下次再傳
  function sync() {
    again = true;
    running ||= (async () => { while (again) { again = false; await run().catch(() => {}); } })().finally(() => { running = null; });
    return running;
  }
  let timer = 0;
  function save(l) { put(KEY, l); changed(); clearTimeout(timer); timer = setTimeout(sync, 400); }
  // 登出：先傳埋未傳嘅改動，再清走呢部機嗰份（帳號度仲有）
  async function leave() {
    clearTimeout(timer);
    await Promise.race([sync(), new Promise((r) => setTimeout(r, 4000))]);
    epoch++; localStorage.removeItem(BASE); put(KEY, []); changed();
  }

  function init() {
    let uid = Auth.user()?.id;
    Auth.onChange((u) => { if (u?.id !== uid) { uid = u?.id; if (uid) sync(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); }); // 喺另一部機改過，返嚟就更新
    addEventListener('online', sync);
    addEventListener('storage', (e) => { if (e.key === KEY) changed(); });
    sync();
  }
  return { init, load, save, key, sync, leave, onChange: (f) => listeners.push(f) };
}

// 購物車（資料庫：supabase/cart.sql）：p = 自訂單價，l = 賣家帖子 id（冇就係未揀賣家）
const Cart = SyncList({
  KEY: 'hr_cart', rpc: 'cart_sync', key: (r) => `${r.g}|${r.c}|${r.l || ''}`,
  del: ({ g, c, l }) => ({ g, c, l: l || null }), full: ['cart full', T('購物車最多 300 款卡')],
});
// 舊版每隻遊戲各有一架：搬晒入嚟
for (const g of Object.keys(GAMES)) {
  const old = localStorage.getItem('hr_selllist_' + g);
  if (!old) continue;
  try {
    const l = Cart.load(), has = new Set(l.map(Cart.key));
    localStorage.setItem('hr_cart', JSON.stringify([...l, ...JSON.parse(old).map((r) => ({ ...r, g })).filter((r) => !has.has(Cart.key(r)))]));
  } catch {}
  localStorage.removeItem('hr_selllist_' + g);
}

// 我的卡冊（資料庫：supabase/collection.sql）：p = 每張買入價（冇填 = null），l = 語言，t = 加入時間
const Owned = SyncList({
  KEY: 'hr_owned', rpc: 'collection_sync', key: (r) => `${r.g}|${r.c}|${r.l}`,
  del: ({ g, c, l }) => ({ g, c, l }), full: ['collection full', T('卡冊最多 2,000 款卡')],
});
