// 影相加卡（試用）：用手機相機影，或者揀舊相，搵晒相入面嘅卡；核對版本同張數之後加入卡冊。
// 相只係喺手機度計（src/engine.js），唔會上傳。計法同網站一模一樣（js/scan-core.js），索引係 data/<遊戲>/scan.json。
import { useEffect, useReducer, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { ensureGame, gameData, gameList, langOf, money, S, setCode, useS } from '../store';
import { getJson } from '../files';
import { listen, post, useEngine } from '../engine';
import { addOwn, value } from '../own';
import { Btn, CardImg, Hint, Qty, Rar, Seg, st, T } from '../ui';
import { toast } from '../toast';

const SIDE = 1280, RATIO = 63 / 88, GM = gameList().filter(([, x]) => x.scan).map(([g]) => g); // 手機先縮到 1280，計嗰邊再用高質素方法縮到 640（一次過縮太多會有鋸齒，認少咗）
let list = []; // [{ g, id, ids: [同圖或者同編號嘅版本], q, l: 認到嘅語言（中英文唔同圖嗰啲先有） }]，離開畫面都留低
const nm = (c, l) => (l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || c.id;

export default function Scan({ navigation }) {
  useS(); useEngine();
  const ins = useSafeAreaInsets(), [, redraw] = useReducer((n) => n + 1, 0), [g, setG] = useState(GM.includes(S.gameId) ? S.gameId : GM[0]), [lang, setLang] = useState(''), [pic, setPic] = useState(null), [say, setSay] = useState(''), [busy, setBusy] = useState(false);
  const job = useRef({ id: 0, wait: null, set: '' }).current, langs = Object.entries(GAMES[g].langs), l0 = GAMES[g].langs[lang] ? lang : langOf(g), langBy = (x) => x.l || (x.g === g ? l0 : langOf(x.g));
  useEffect(() => { ensureGame(g).catch(() => {}); }, [g]);
  useEffect(() => { const off = listen('scan', (m) => {
    const w = job.wait; if (m === 'gone') { job.set = ''; if (w) { job.wait = null; w.bad(new Error('gone')); } return; } if (!w || m.id !== w.id) return;
    if (m.p) return setSay(`${w.t} ${Math.round(m.p * 100)}%`); job.wait = null; m.bad ? w.bad(new Error(m.bad)) : w.ok(m);
  }); return () => { off(); job.id++; }; }, []);

  // 索引：第一次會落載（幾百 KB），之後存喺手機，離線都用得
  async function ready() {
    const [d] = await Promise.all([getJson(GAMES[g].data + 'scan.json'), ensureGame(g)]), ids = d.ids.map((k) => { const [id, l] = k.split('|'); return { id, l }; }), by = gameData(g).byId;
    if (job.set !== g) { const at = new Map(d.ids.map((k, i) => [k, i])); post('cards', { b: d.b, m: d.m, f: d.f, fm: d.fm, t: d.t, pair: d.t && ids.map((x) => at.get(`${x.id}|${x.l === 'en' ? 'zh' : 'en'}`) ?? -1), nums: ids.map((x) => by.get(x.id)?.number || x.id) }); job.set = g; }
    return { ids, by };
  }
  function add(r, { ids, by }) {
    const all = [...r.best, ...(r.gap < 0.2 ? r.others.slice(0, 3) : [])].map((i) => ids[i]).filter((x) => by.has(x.id)); if (!all.length) return false; // 有第二個編號都好似（例如同一幅圖再版），一齊俾人揀
    const { id } = all[0], c = by.get(id), l = all[0].l && (c.cardType === 'impact' ? l0 : all[0].l), had = list.find((x) => x.g === g && x.ids.includes(id) && x.l === l); // 衝擊卡兩個語言一模一樣，跟用戶揀嘅語言
    if (had) had.q = Math.min(999, had.q + 1); else list = [{ g, id, ids: [...new Set(all.map((x) => x.id))], q: 1, l }, ...list]; return true;
  }
  async function read(assets) {
    const run = ++job.id, stop = () => run !== job.id; let n = 0, seen = 0, d; setBusy(true);
    try {
      setSay('載入認卡資料…'); try { d = await ready(); } catch { setSay('載入唔到認卡資料，請檢查網絡再試'); return; }
      for (const [i, a] of assets.entries()) {
        if (stop()) return; const t = assets.length > 1 ? `搵緊第 ${i + 1}／${assets.length} 張相入面嘅卡…` : '搵緊相入面嘅卡…'; setSay(t); let o, r;
        try { const k = ImageManipulator.manipulate(a.uri); if (Math.max(a.width, a.height) > SIDE) k.resize(a.width > a.height ? { width: SIDE } : { height: SIDE }); o = await (await k.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.95, base64: true }); } catch { continue; }
        if (stop()) return; setPic({ uri: o.uri, w: o.width, h: o.height, found: [] });
        try { r = await new Promise((ok, bad) => { const id = `${run}-${i}`; job.wait = { id, t, ok, bad }; post('scan', { id, b64: o.base64.replace(/^data:.*?,/, '') }); }); } catch { if (!stop()) setSay('認卡出錯，請再試'); return; }
        if (stop()) return; seen++; for (const x of r.found) if (add(x, d)) n++; setPic({ uri: o.uri, w: r.w, h: r.h, found: r.found.map((x) => x.pose) });
      }
      setSay(n ? `搵到 ${n} 張卡（綠框），核對下面版本啱唔啱。` : !seen ? '張相開唔到，請試另一張。' : '喺張相搵唔到清楚嘅卡。試下影近啲、避開反光，成張卡要入晒鏡。');
    } finally { if (!stop()) setBusy(false); }
  }
  if (__DEV__) globalThis.SCAN = { read, setG, list: () => list, clear: () => { list = []; redraw(); } }; // 測試用
  async function take(camera) {
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return toast('未有相機權限，可以喺手機設定開返，或者直接揀相');
    const opt = { mediaTypes: ['images'], quality: 1, exif: false }; let r;
    try { r = camera ? await ImagePicker.launchCameraAsync(opt) : await ImagePicker.launchImageLibraryAsync({ ...opt, allowsMultipleSelection: true, selectionLimit: 10 }); } catch { return toast(camera ? '開唔到相機，可以直接揀相' : '開唔到相簿'); }
    if (!r.canceled) read(r.assets.slice(0, 10));
  }
  const total = list.reduce((a, x) => a + x.q, 0), upd = (x, p) => { list = p ? list.map((y) => (y === x ? { ...x, ...p } : y)) : list.filter((y) => y !== x); redraw(); };
  const done = () => { if (!addOwn(list.map((x) => ({ g: x.g, c: x.id, l: langBy(x), q: x.q })))) return; toast(`已加入卡冊：${total} 張`); list = []; navigation.popTo('Own'); };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 24 }}>
        <Seg value={g} onChange={(v) => { if (!busy) { setG(v); setPic(null); setSay(''); } }} opts={GM.map((k) => [k, GAMES[k].short])} />
        {langs.length > 1 && g !== 'hero-rush' ? <Seg value={l0} onChange={setLang} opts={langs} /> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}><Btn icon="camera" t="影相" kind="primary" busy={busy} style={{ flex: 1, minHeight: 52 }} onPress={() => take(true)} /><Btn icon="images" t="揀相" disabled={busy} style={{ flex: 1, minHeight: 52 }} onPress={() => take(false)} /></View>
        {pic ? <Photo p={pic} /> : null}
        {say ? <T accessibilityLiveRegion="polite" style={{ lineHeight: 20 }}>{say}</T> : <Hint style={{ lineHeight: 18 }}>一張相可以有幾張卡：影清楚、避開反光，每張卡都要入晒鏡。相只會喺你部手機度計，唔會上傳。</Hint>}
        {list.map((x) => {
          const by = gameData(x.g)?.byId, c = by?.get(x.id); if (!c) return null; const l = langBy(x), v = value(x.g, x.id, l);
          return (
            <View key={`${x.g}|${x.ids[0]}|${x.l || ''}`} style={st.panel}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><CardImg c={c} lang={l} style={{ width: 58 }} />
                <View style={{ flex: 1, gap: 4 }}><View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{c.number}</Hint><Rar r={c.rarity} /></View><T b s={13} numberOfLines={2}>{nm(c, l)}</T><T s={13} b c={C.price}>{v ? money(v) : '未有價'}</T></View>
                <Qty q={x.q} max={999} onChange={(q) => upd(x, q ? { q } : null)} /></View>
              {x.l ? <Seg value={l} onChange={(v2) => upd(x, { l: v2 })} opts={Object.entries(GAMES[x.g].langs)} /> : null}
              {x.ids.length > 1 ? <><Hint>揀返啱嘅版本</Hint><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{x.ids.map((k) => { const d = by.get(k), on = k === x.id; return (
                <Pressable key={k} onPress={() => upd(x, { id: k })} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${d.number} ${d.rarity} ${nm(d, l)}`} style={{ width: 64, borderRadius: 8, borderWidth: 2, borderColor: on ? C.price : 'transparent', padding: 2 }}><CardImg c={d} lang={l} style={{ width: '100%' }} /><T s={11} style={{ textAlign: 'center' }} numberOfLines={1}>{setCode(d.set)} {d.rarity}</T></Pressable>); })}</ScrollView></> : null}
            </View>);
        })}
      </ScrollView>
      <View style={{ padding: 12, paddingBottom: ins.bottom + 12, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bar }}><Btn kind="primary" t={total ? `加入卡冊（${total} 張）` : '加入卡冊'} disabled={!total || busy} style={{ minHeight: 50 }} onPress={done} /></View>
    </View>
  );
}
// 張相同認到嘅卡（綠框）
function Photo({ p }) {
  const [w, setW] = useState(0), k = Math.min(w / p.w, 300 / p.h), W = p.w * k, H = p.h * k;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ alignItems: 'center' }}>
      {w ? <View style={{ width: W, height: H, borderRadius: 8, overflow: 'hidden', backgroundColor: C.panel2 }}><Image source={{ uri: p.uri }} style={{ width: W, height: H }} contentFit="fill" accessibilityLabel={`相片，搵到 ${p.found.length} 張卡`} />
        {p.found.map((f, i) => { const h = f.h * k, cw = h * RATIO; return <View key={i} style={{ position: 'absolute', left: f.x * k - cw / 2, top: f.y * k - h / 2, width: cw, height: h, borderWidth: 3, borderRadius: 5, borderColor: '#3ccf7a', transform: [{ rotate: `${f.a}rad` }] }} />; })}</View> : null}
    </View>
  );
}
