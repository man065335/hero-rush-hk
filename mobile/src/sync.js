// 跟帳號同步嘅清單（購物車、我的卡冊共用；規則同網站 js/cart.js 一致）。未登入存喺部機，登入咗跟帳號。
// name = S 入面嘅名；key = 點樣分辨唔同嘅行；full = [資料庫嘅錯誤, 顯示嘅字]；prepare = 讀返出嚟之後要唔要整理
import { AppState } from 'react-native';
import { emit, onReady, read, S, save } from './store';
import { api } from './market';
import { onAuth, onSignOut, user } from './auth';
import { toast } from './toast';

export function syncList({ name, rpc, key, del, full, prepare = (l) => l }) {
  const BASE = name + 'Base'; // { uid, rows }：上次同步完，資料庫入面嘅樣
  const load = () => S[name];
  const put = (l) => { S[name] = l; save(name, l); emit(); };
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
    const uid = user()?.id;
    if (!uid) return;
    let base = read(BASE);
    if (base && base.uid !== uid) { put([]); base = null; } // 上一個帳號嘅，唔好撈亂
    const at = epoch, sent = load(), d = diff(sent, base?.rows || []);
    const rows = await api(`rpc/${rpc}`, { p_set: d.set, p_del: d.del, p_merge: !base });
    if (at !== epoch || user()?.id !== uid) return;
    // 同步期間喺呢部機再改過嘅，照留低，下次再傳
    const late = diff(load(), sent), m = new Map(rows.map((r) => [key(r), r]));
    late.del.forEach((r) => m.delete(key(r)));
    late.set.forEach((r) => m.set(key(r), r));
    save(BASE, { uid, rows });
    put([...m.values()]);
    if (late.set.length || late.del.length) again = true;
  }
  // 冇網絡就算數，改動留喺部機，下次再傳
  function sync() {
    if (!S.ready) return Promise.resolve();
    again = true;
    running ||= (async () => { while (again) { again = false; await run().catch((e) => { if (e.message === full[0]) toast(full[1]); }); } })().finally(() => { running = null; });
    return running;
  }
  let timer = 0;
  function set(l) { put(l); clearTimeout(timer); timer = setTimeout(sync, 400); }

  onReady(() => { put(prepare(read(name, []))); sync(); });
  onAuth(() => { if (user()) sync(); });
  // 登出：先傳埋未傳嘅改動，再清走呢部機嗰份（帳號度仲有）
  onSignOut(async () => {
    clearTimeout(timer);
    await Promise.race([sync(), new Promise((r) => setTimeout(r, 4000))]);
    epoch++; save(BASE, null); put([]);
  });
  AppState.addEventListener('change', (s) => { if (s === 'active') sync(); }); // 喺另一部機改過，返嚟就更新
  return { set, sync };
}
