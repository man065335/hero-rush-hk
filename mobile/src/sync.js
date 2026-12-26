// 跟帳號同步嘅清單（購物車、我的卡冊、收藏、牌組共用；規則同網站 js/cart.js 一致）。未登入存喺部機，登入咗跟帳號。
// name = S 入面嘅名；key = 點樣分辨唔同嘅行；full = [資料庫嘅錯誤, 顯示嘅字]；prepare = 讀返出嚟之後要唔要整理
// 收藏同牌組原本每隻遊戲各自儲存（own = { load, write }，見 mine.js）：照用原本嘅位置，淨係同步嗰陣夾埋做一個清單。same = 兩行係咪一樣
import { AppState } from 'react-native';
import { GAMES, SUPABASE_URL } from './config';
import { emit, onReady, read, S, save } from './store';
import { api } from './market';
import { onAuth, onSignOut, user } from './auth';
import { toast } from './toast';

const lists = [];
export const forgetAll = () => lists.forEach((f) => f()); // 刪除咗帳戶：全部清走

export function syncList({ name, rpc, key, del, full, prepare = (l) => l, own, same = (o, r) => o.q === r.q && (o.p ?? null) === (r.p ?? null) }) {
  const BASE = name + 'Base'; // { uid, rows, at }：上次同步完，資料庫入面嘅樣；at = 邊個資料庫
  // 0.25.0 或之前係同測試場同步，喺正式場唔作數：當未同步過，部機嘅清單照留，登入之後合併入新帳號
  const getBase = () => { const b = read(BASE); return b?.at === SUPABASE_URL ? b : null; };
  // 認唔到嘅遊戲（例如舊版 App 未有嘅新遊戲）跟返上次同步嘅樣，唔好當係刪咗
  const load = () => (own ? [...own.load(), ...(getBase()?.rows || []).filter((r) => !GAMES[r.g])] : S[name]);
  const put = (l, first) => { if (own) own.write(l.filter((r) => GAMES[r.g]), first); else { S[name] = l; save(name, l); } emit(); };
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
    const uid = user()?.id;
    if (!uid) return;
    let base = getBase();
    if (base && base.uid !== uid) { save(BASE, null); put([]); base = null; } // 上一個帳號嘅，唔好撈亂
    const at = epoch, sent = load(), d = diff(sent, base?.rows || []);
    const rows = await api(`rpc/${rpc}`, { p_set: d.set, p_del: d.del, p_merge: !base });
    if (at !== epoch || user()?.id !== uid) return;
    // 同步期間喺呢部機再改過嘅，照留低，下次再傳
    const late = diff(load(), sent), m = new Map(rows.map((r) => [key(r), r]));
    late.del.forEach((r) => m.delete(key(r)));
    late.set.forEach((r) => m.set(key(r), r));
    save(BASE, { uid, rows, at: SUPABASE_URL });
    put([...m.values()], base ? null : uid);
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
  const touch = () => { clearTimeout(timer); timer = setTimeout(sync, 400); }; // 改咗嘢：等一陣先傳，連續改幾下只傳一次
  function set(l) { put(l); touch(); }
  // 清走呢部機嗰份（帳號度仲有）。careful：有嘢未傳得上帳號就留低，唔可以整唔見
  function forget(careful) {
    const base = getBase(), d = diff(load(), base?.rows || []);
    if (careful && (!base || d.set.length || d.del.length)) return;
    epoch++; save(BASE, null); put([]);
  }
  lists.push(() => forget(false));

  onReady(() => { if (!own) put(prepare(read(name, []))); if (!getBase()) save(BASE, null); sync(); });
  onAuth(() => { if (user()) sync(); else forget(true); }); // 冇咗登入：過期，或者喺另一部機撳咗「登出其他裝置」
  // 登出：先傳埋未傳嘅改動再清。牌組同收藏係自己慢慢砌返嚟，傳唔到就留低
  onSignOut(async () => {
    clearTimeout(timer);
    await Promise.race([sync(), new Promise((r) => setTimeout(r, 4000))]);
    epoch++; forget(!!own);
  });
  AppState.addEventListener('change', (s) => { if (s === 'active') sync(); }); // 喺另一部機改過，返嚟就更新
  return { set, sync, touch };
}
