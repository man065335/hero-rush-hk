'use strict';
// 跟帳號同步嘅清單（購物車、我的卡冊、收藏、牌組共用）。未登入存喺呢部機；登入咗跟帳號，網站同 App 用同一份。
// 一行 = { g: 遊戲, c: 卡, q: 數量, p: 價錢, l: … }；key = 點樣分辨唔同嘅行；full = [資料庫嘅錯誤, 顯示嘅字]
// 收藏同牌組原本每隻遊戲各自儲存（own = { load, write }）：照用原本嘅位置，淨係同步嗰陣夾埋做一個清單。same = 兩行係咪一樣
function SyncList({ KEY, rpc, key, del, full, own, same = (o, r) => o.q === r.q && (o.p ?? null) === (r.p ?? null) }) {
  const cfg = window.HR_CONFIG || {};
  const BASE = KEY + '_base'; // { uid, rows }：上次同步完，資料庫入面嘅樣
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  // 認唔到嘅遊戲（例如舊版頁面未有嘅新遊戲）跟返上次同步嘅樣，唔好當係刪咗
  const load = () => (own ? [...own.load(), ...(get(BASE, null)?.rows || []).filter((r) => !GAMES[r.g])] : get(KEY, []));
  const write = (l) => (own ? own.write(l.filter((r) => GAMES[r.g])) : put(KEY, l));
  const listeners = [];
  const changed = () => listeners.forEach((f) => f());

  // a 相對 b 改過／加咗（set）同刪咗（del）嘅行
  function diff(a, b) {
    const m = new Map(b.map((r) => [key(r), r])), now = new Set(a.map(key));
    return {
      set: a.filter((r) => { const o = m.get(key(r)); return !o || !same(o, r); }),
      del: b.filter((r) => !now.has(key(r))).map(del),
    };
  }

  let running = null, again = false, epoch = 0; // epoch：登出後，未完嘅同步要作廢
  async function run() {
    const uid = Auth.user()?.id;
    if (!uid || !cfg.supabaseUrl) return;
    let base = get(BASE, null);
    if (base && base.uid !== uid) { localStorage.removeItem(BASE); write([]); base = null; changed(); } // 上一個帳號嘅，唔好撈亂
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
    write([...rows.values()]);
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
  const touch = () => { clearTimeout(timer); timer = setTimeout(sync, 400); }; // 喺呢部機改咗嘢：等一陣先傳，連續改幾下只傳一次
  function save(l) { write(l); changed(); touch(); }
  // 清走呢部機嗰份（帳號度仲有）。careful：有嘢未傳得上帳號（冇網絡、資料庫未開）就留低，唔可以整唔見
  function forget(careful) {
    const base = get(BASE, null), d = diff(load(), base?.rows || []);
    if (careful && (!base || d.set.length || d.del.length)) return;
    localStorage.removeItem(BASE); write([]); changed();
  }
  // 登出：先傳埋未傳嘅改動再清。牌組同收藏係自己慢慢砌返嚟，所以要小心啲
  async function leave() {
    clearTimeout(timer);
    await Promise.race([sync(), new Promise((r) => setTimeout(r, 4000))]);
    epoch++; forget(!!own);
  }

  function init() {
    let uid = Auth.user()?.id;
    if (!uid && get(BASE, null)) forget(true); // 登入過期，或者喺另一部機撳咗「登出其他裝置」
    Auth.onChange((u) => { if (u?.id !== uid) { uid = u?.id; if (uid) sync(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); }); // 喺另一部機改過，返嚟就更新
    addEventListener('online', sync);
    addEventListener('storage', (e) => { if (e.key === (own ? BASE : KEY)) changed(); });
    sync();
  }
  return { init, load, save, key, sync, touch, leave, onChange: (f) => listeners.push(f) };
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

// 收藏、牌組：每隻遊戲原本儲存嘅位置（app.js 嘅 K('watch')、K('decks')）
const perGame = (name, d) => ({
  read: (g) => { try { return JSON.parse(localStorage.getItem(GAMES[g].store + name)) || d(); } catch { return d(); } },
  put: (g, v) => { const k = GAMES[g].store + name, s = JSON.stringify(v); if (s !== (localStorage.getItem(k) ?? JSON.stringify(d()))) localStorage.setItem(k, s); },
});
// 收藏（資料庫：supabase/me.sql）：p = 收藏時嘅最平價，t = 收藏時間，a = 減價通知目標價（喺 App 設定）
const Watched = (() => {
  const st = perGame('watch', () => ({}));
  return SyncList({
    KEY: 'hr_watch', rpc: 'watch_sync', key: (r) => `${r.g}|${r.c}|${r.l}`, del: ({ g, c, l }) => ({ g, c, l }), full: ['watch full', T('收藏最多 2,000 張卡')],
    same: (o, r) => (o.p ?? null) === (r.p ?? null) && (r.a === undefined || (o.a ?? null) === r.a), // 冇 a = 舊版存低嘅，唔知有冇目標價，唔好當係取消咗
    own: {
      load: () => Object.keys(GAMES).flatMap((g) => Object.entries(st.read(g)).map(([k, w]) => { const [c, l] = k.split('|'); return { g, c, l, p: w.p ?? null, t: w.t || 0, a: w.a }; })),
      write: (l) => { for (const g of Object.keys(GAMES)) st.put(g, Object.fromEntries(l.filter((r) => r.g === g).map((r) => [`${r.c}|${r.l}`, { p: r.p ?? null, t: r.t, a: r.a ?? null }]))); },
    },
  });
})();
// 牌組：i = 牌組 id，n = 名，c = { 卡號: 張數 }，p = { 卡號: 自訂單價 }。空牌組唔傳，留喺呢部機
const Decks = (() => {
  const st = perGame('decks', () => []);
  const flat = (o) => JSON.stringify(Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : 1))); // 資料庫會改次序，要排好先比較
  const row = (g, d) => ({ g, i: d.id, n: d.name.trim().slice(0, 60) || '未命名', c: d.cards, p: d.prices || {} });
  const full = (d) => Object.keys(d.cards || {}).length > 0;
  const same = (o, r) => o.n === r.n && flat(o.c) === flat(r.c) && flat(o.p) === flat(r.p);
  return SyncList({
    KEY: 'hr_decks', rpc: 'deck_sync', key: (r) => `${r.g}|${r.i}`, del: ({ g, i }) => ({ g, i }), full: ['decks full', T('最多 200 副牌組')],
    same,
    own: {
      load: () => Object.keys(GAMES).flatMap((g) => st.read(g).filter(full).map((d) => row(g, d))),
      // 跟返原本次序，冇改過嘅原封不動；其他裝置加咗嘅排最後
      write: (l) => {
        for (const g of Object.keys(GAMES)) {
          const old = st.read(g), now = new Map(l.filter((r) => r.g === g).map((r) => [r.i, r]));
          const deck = (r) => ({ id: r.i, name: r.n, cards: r.c, ...(Object.keys(r.p || {}).length ? { prices: r.p } : {}) });
          const keep = old.filter((d) => !full(d) || now.has(d.id)).map((d) => (now.has(d.id) && !same(row(g, d), now.get(d.id)) ? deck(now.get(d.id)) : d)), has = new Set(keep.map((d) => d.id));
          st.put(g, [...keep, ...[...now.values()].filter((r) => !has.has(r.i)).map(deck)]);
        }
      },
    },
  });
})();
