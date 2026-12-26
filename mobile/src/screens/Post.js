// 放帖：單張（由卡牌詳情／「放帖」）、由牌組、購物車一次過放多張，或者影相認到嘅卡（from = 'scan'：價錢、相片自動填好，未登入都睇到結果）
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { best, card, deckRows, ensureGame, game, gameList, money, nameOf, read, S, save, setCode, switchGame, useS } from '../store';
import { setCart } from '../cart';
import { suggest } from '../own';
import { COND, CONTACT, createListing, NEED_PHOTO, refreshMarket, uploadPhotos } from '../market';
import { PostPic } from '../postpic';
import { cutPhotos, dropScanned } from '../scanned';
import { user } from '../auth';
import { CH, loadInfo } from '../chat';
import { afterSheet, Btn, CardImg, Check, Empty, Field, Hint, Qty, Rar, Seg, Select, Sheet, st, T, Tag } from '../ui';
import { oops, toast } from '../toast';
import { confirm } from './Listing';

// k = 呢行係邊款：影相認到嘅同一張卡可以有中英文兩行
const start = ({ card: id, from, qty, ids, rows }) => (from === 'scan' ? rows : from === 'list' ? S.cart.filter((r) => r.g === S.gameId && !r.l && card(r.c)).map((r) => ({ ...r }))
  : from === 'deck' ? deckRows().map((r) => ({ c: r.c.id, q: r.q, p: r.custom ?? null }))
    : ids ? ids.filter(card).map((c) => ({ c, q: 1, p: null })) : id ? [{ c: id, q: Math.min(99, qty || 1), p: null }] : []).map((r) => ({ ...r, k: r.k || r.c, p: r.p ? String(r.p) : '' }));
// 影相放售：建議價自動填好，轉卡況會重新計；用戶改過嘅唔郁
const autoPrice = (items, cond) => items.map((r) => { const auto = String(suggest(r.c, r.l, cond)?.p ?? ''); return { ...r, auto, p: r.p === (r.auto ?? '') ? auto : r.p }; });

// 同一編號有幾個版本：寫埋稀有度同異畫／再版
const optLabel = (c) => {
  const v = /_([pr])(\d+)$/.exec(c.id);
  return [c.number, c.rarity, v ? `${v[1] === 'p' ? '異畫' : '再版'}${v[2]}` : c.variant > 1 ? `版本${c.variant}` : '', nameOf(c)].filter(Boolean).join(' ');
};
// 揀卡：遊戲 → 系列 → 卡，或者直接搜尋
export function PickCard({ visible, onClose, onPick, onGame }) {
  const [q, setQ] = useState(''), [set, setSet] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setQ(''); }, [visible]);
  const k = q.trim().toLowerCase(), hits = k ? S.g.cards.filter((c) => (!c.lang || c.lang === S.lang) && c._q.includes(k)).slice(0, 30) : [];
  const change = async (g) => { if (g === S.gameId) return; setBusy(true); if (await onGame(g)) { setSet(''); setQ(''); } setBusy(false); };
  return (
    <Sheet visible={visible} onClose={onClose} title="揀卡牌">
      <Select label="遊戲" value={S.gameId} onChange={change} disabled={busy} opts={gameList().map(([g, x]) => [g, x.short])} />
      {busy ? <Hint>載入緊…</Hint> : null}
      <Select label="系列" value={set} onChange={setSet} disabled={busy} placeholder="揀系列" opts={S.g.sets.map(([id, n]) => [id, n && n !== id ? `${setCode(id)} ${n}` : id])} />
      <Select label="卡牌" value="" disabled={busy || !set} placeholder={set ? '揀卡' : '先揀系列'} opts={S.g.cards.filter((c) => c.set === set && (!c.lang || c.lang === S.lang)).map((c) => [c.id, optLabel(c), c])} onChange={(id) => { onPick(id); afterSheet(onClose); }} />
      <Field label="或者直接搜尋" value={q} onChangeText={setQ} placeholder="輸入卡名或編號" autoCorrect={false} />
      <View>{hits.map((c) => (
        <Pressable key={c.id} onPress={() => { onPick(c.id); onClose(); }} accessibilityRole="button" style={st.opt}>
          <CardImg c={c} style={{ width: 36, marginVertical: 5, marginRight: 10 }} /><View style={{ flex: 1 }}><T s={13} numberOfLines={1}>{nameOf(c)}</T><Hint>{c.id}</Hint></View><Rar r={c.rarity} />
        </Pressable>))}
      </View>
      {k && !hits.length ? <Hint>搵唔到「{q}」</Hint> : null}
    </Sheet>
  );
}

export default function Post({ route, navigation }) {
  useS();
  const ins = useSafeAreaInsets();
  const saved = read('contact', {}), me = CH.info, sc = route.params.from === 'scan', cond0 = sc ? saved.cond || 'binder' : '';
  const [items, setItems] = useState(() => { const l = S.g ? start(route.params) : []; return sc ? autoPrice(l, cond0) : l; });
  const [f, setF] = useState({ type: route.params.type || 'sell', lang: route.params.lang || S.lang, cond: cond0, area: saved.area || me.area || '', ct: saved.type || 'dm', contact: saved.type === 'dm' ? '' : saved.contact || '', nick: saved.nickname || me.nickname || '', note: '' });
  const [split, setSplit] = useState(route.params.type !== 'want' && !(sc && items.length > 10)), [photos, setPhotos] = useState([]), [pick, setPick] = useState(false), [busy, setBusy] = useState(false), [pic, setPic] = useState(null);
  const [cuts, setCuts] = useState([]), [cutting, setCutting] = useState(sc), [more, setMore] = useState(!sc), [at, setAt] = useState(''); // cuts = 由原相剪返出嚟嘅相 [{ k, uri, width, height }]，k = 邊款卡，'*' = 合併放帖用
  useEffect(() => { if (!sc) return undefined; let on = true; cutPhotos(route.params.rows, (k, p) => { if (on) setCuts((l) => [...l, { ...p, k }]); }).catch(() => { if (on) toast('有啲相剪唔到，可以自己加相'); }).finally(() => { if (on) setCutting(false); }); return () => { on = false; }; }, []);
  const gameId = useRef(S.gameId);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  // 揀 WhatsApp 而未填，就用會員資料嘅手機號碼
  const setCt = (ct) => setF((x) => ({ ...x, ct, contact: x.contact || (ct === 'whatsapp' && me.phone) || '' }));
  const upd = (k, p) => setItems((l) => l.map((r) => (r.k === k ? { ...r, ...p } : r)));
  const setCond = (cond) => { set('cond')(cond); if (sc) setItems((l) => autoPrice(l, cond)); };
  if (!user() && !sc) {
    return <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, gap: 14, justifyContent: 'center' }}><T s={18} b style={{ textAlign: 'center' }}>放帖要先登入</T><T c={C.muted} style={{ textAlign: 'center' }}>登入之後，喺任何裝置都可以改價同落架。</T><Btn kind="primary" t="登入／註冊" onPress={() => navigation.navigate('Login')} /></View>;
  }
  if (!S.g || S.gameId !== gameId.current) return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty t="已經轉咗遊戲，請返去重新放帖" /></View>;

  const each = items.length < 2 || split, auto = cuts.filter((p) => (each ? items.some((r) => r.k === p.k) : p.k === '*')).slice(0, each ? 99 : 4); // 而家用得着嘅剪相
  const sell = f.type === 'sell', needPhoto = sell && NEED_PHOTO.includes(f.cond), total = items.reduce((a, r) => a + (Number(r.p) || 0) * r.q, 0);
  // 一個帖只可以放一隻遊戲嘅卡，所以轉遊戲要清走已揀嘅卡。先載入好先轉，畫面唔會閃
  const onGame = async (g) => {
    if (items.length && !(await new Promise((ok) => afterSheet(() => confirm(`一個帖只可以放一隻遊戲嘅卡。轉去 ${GAMES[g].short} 會清走已經揀咗嘅卡，繼續？`, '繼續', () => ok(true), () => ok(false)))))) return false;
    try { await ensureGame(g); } catch { toast('載入唔到資料，請檢查網絡再試'); return false; }
    gameId.current = g;
    setItems([]);
    switchGame(g);
    setF((x) => ({ ...x, lang: S.lang }));
    return true;
  };
  // 未填價嘅先填
  const fillAll = () => {
    let n = 0;
    setItems(items.map((r) => { const s = !r.p && suggest(r.c, f.lang, f.cond); if (s) n++; return s ? { ...r, p: String(s.p) } : r; }));
    toast(n ? `已填 ${n} 款建議價，記得睇一次先放帖` : '暫時冇參考價可以填');
  };
  const exportPic = () => (items.length ? setPic({ type: f.type, rows: items.map((r) => ({ c: card(r.c), l: r.l || f.lang, q: r.q, p: Number(r.p) || null })).filter((r) => r.c), cond: sell && COND[f.cond], area: f.area.trim(), note: f.note.trim().replace(/\s+/g, ' '), nick: f.nick.trim(), no: me.no }) : toast('請至少揀一張卡'));
  const addPhoto = async (camera) => {
    if (photos.length >= 4) return toast('每個帖最多 4 張相');
    if (!CH.info.no) { await loadInfo().catch(() => {}); if (!CH.info.no) return toast('攞唔到你嘅會員編號，請檢查網絡再試'); } // 冇編號就印唔到水印
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return toast('未有相機權限，可以喺手機設定開返');
    const opt = { mediaTypes: ['images'], quality: 1, exif: false };
    const r = camera ? await ImagePicker.launchCameraAsync(opt) : await ImagePicker.launchImageLibraryAsync({ ...opt, allowsMultipleSelection: true, selectionLimit: 4 - photos.length });
    if (!r.canceled) setPhotos((p) => [...p, ...r.assets].slice(0, 4));
  };
  const submit = async () => {
    const its = items.map((r) => ({ c: r.c, q: r.q, p: r.p === '' ? null : Number(r.p), l: r.l || f.lang, k: r.k }));
    const contact = f.ct === 'dm' ? 'dm' : f.contact.trim();
    if (!its.length) return oops('放唔到帖', '請至少揀一張卡');
    if (its.some((r) => r.p !== null && !(r.p >= 1 && r.p <= 100000))) return oops('放唔到帖', '價錢要係 1 至 100000');
    if (sell && its.some((r) => !r.p)) return oops('放唔到帖', '出售請為每張卡填售價');
    if (sell && !f.cond) return oops('放唔到帖', '出售請揀卡況');
    if (needPhoto && !photos.length && !auto.length) return oops('放唔到帖', `「${COND[f.cond]}」一定要放相，請加最少一張卡牌相片`);
    if (its.length > 60) return oops('放唔到帖', '一個帖最多 60 款卡');
    if (each && its.length > 10) return oops('放唔到帖', '逐張分開放帖一次最多 10 款，請合併或者分批放');
    if (contact.length < 2) return oops('放唔到帖', '請填寫聯絡方法');
    if (!user()) { toast('放帖要先登入'); return navigation.navigate('Login'); }
    if (sc && !CH.info.no) { await loadInfo().catch(() => {}); if (!CH.info.no) return toast('攞唔到你嘅會員編號，請檢查網絡再試'); }
    save('contact', { type: f.ct, contact, nickname: f.nick.trim(), area: f.area.trim(), cond: f.cond || saved.cond });
    setBusy(true);
    // 分開 = 每款一個帖；合併 = 一個帖（影相放售認到中英文都有，就每個語言一個）
    const by = new Map(); its.forEach((r) => { const k = each ? r.k : r.l; by.set(k, [...(by.get(k) || []), r]); }); const posts = [...by.values()]; let n = 0;
    try {
      const base = { scan: sc, type: f.type, condition: sell ? f.cond : null, area: f.area.trim(), contactType: f.ct, contact, nickname: f.nick.trim(), note: f.note.trim() };
      for (const g of posts) {
        const pics = [...cuts.filter((p) => p.k === (each ? g[0].k : '*')), ...photos].slice(0, 4), one = g.length === 1;
        if (needPhoto && !pics.length) throw new Error(`「${COND[f.cond]}」一定要放相，請加最少一張卡牌相片`);
        if (posts.length > 1) setAt(`放緊 ${n + 1}／${posts.length}…`);
        await createListing({ ...base, lang: g[0].l, card: g[0].c, qty: Math.min(99, g.reduce((x, r) => x + r.q, 0)), price: one ? g[0].p : null, items: one ? null : g.map(({ c, q, p }) => ({ c, q, p })), photos: await uploadPhotos(pics, CH.info.no) });
        // 放咗嘅即刻剔走：中途斷網再撳，唔會放多次
        n++; const ks = g.map((r) => r.k); setItems((l) => l.filter((r) => !ks.includes(r.k))); if (sc) dropScanned(ks);
        if (route.params.from === 'list') { const done = new Set(g.map((r) => r.c)); setCart(S.cart.filter((r) => r.l || r.g !== S.gameId || !done.has(r.c))); }
      }
      toast(posts.length > 1 ? `已放 ${n} 個帖` : '已放帖！可以喺「我的帖子」改價或落架');
      navigation.popToTop();
      navigation.navigate('Tabs', { screen: 'Trade', params: { tab: 'mine' } });
      refreshMarket();
    } catch (e) { oops(n ? `放咗 ${n} 個帖，仲有 ${posts.length - n} 個未放` : '放唔到帖', e); if (n) refreshMarket(); } finally { setBusy(false); setAt(''); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 14, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {sc ? <Hint style={{ lineHeight: 18 }}>寫低喺邊度交收，改好價錢，就放得。唔放嘅卡可以撳 × 移走。</Hint> : <Seg value={f.type} onChange={(t) => { set('type')(t); setSplit(t === 'sell'); }} opts={[['sell', '出售'], ['want', '徵求']]} />}
        {sc ? <Field label="交收地區（可留空）" value={f.area} onChangeText={set('area')} maxLength={30} placeholder="例如 旺角" /> : null}
        {sell && !sc && !items.length ? <View style={{ gap: 6 }}><Btn icon="camera" t="影相認卡，一次過放（試用）" onPress={() => navigation.replace('Scan', { sell: true })} style={{ borderColor: C.accent, minHeight: 46 }} /><Hint style={{ lineHeight: 18 }}>影低想放嘅卡，自動認出係咩卡，建議價同相片都幫你填好。試用期免費。</Hint></View> : null}
        {items.map((r) => {
          const c = card(r.c), b = best(r.c), lang = r.l || f.lang, sg = sell ? suggest(r.c, lang, f.cond) : null;
          if (!c) return null;
          return (
            <View key={r.k} style={[st.panel, { flexDirection: 'row', alignItems: 'center' }]}>
              <CardImg c={c} lang={lang} style={{ width: 58 }} />
              <View style={{ flex: 1, gap: 7 }}>
                <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{c.number}</Hint><Rar r={c.rarity} />{r.l ? <Tag t={game().langs[r.l]} /> : null}</View><T b s={13} numberOfLines={1} style={{ marginRight: 30 }}>{nameOf(c)}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Qty q={r.q} min={1} onChange={(q) => upd(r.k, { q })} />
                  <Field style={{ flex: 1 }} accessibilityLabel={sell ? '售價 HK$' : '預算 HK$'} value={r.p} onChangeText={(p) => upd(r.k, { p })} keyboardType="decimal-pad" placeholder={b && !sc ? `參考 ${b.price}` : sell ? 'HK$' : '可議'} />
                </View>
                {sg ? (
                  <Pressable onPress={() => upd(r.k, { p: String(sg.p) })} accessibilityRole="button" accessibilityLabel={`用建議價 HK$${sg.p}`} style={{ minHeight: 40, justifyContent: 'center' }}>
                    <T s={13} b c={C.price}>建議 HK${sg.p}{r.p === String(sg.p) ? '（已填）' : '，撳一下填入'}</T><Hint s={11}>{sg.why}</Hint>
                  </Pressable>
                ) : sc ? <Hint s={11}>暫時未有參考價，請自己填</Hint> : null}
              </View>
              <Btn icon="close" kind="ghost" label="移除" style={{ position: 'absolute', top: 2, right: 0 }} onPress={() => setItems((l) => l.filter((x) => x.k !== r.k))} />
            </View>
          );
        })}
        {sc ? null : <Btn icon="add" t={items.length ? '加多張卡' : '揀卡牌'} onPress={() => setPick(true)} />}
        {sell && !sc && items.length > 1 && items.some((r) => !r.p) ? <Btn t="全部填建議價" onPress={fillAll} /> : null}
        {sc && items.length ? <T b c={C.price}>共 {items.length} 款、{items.reduce((a, r) => a + r.q, 0)} 張，合共 {money(total)}</T> : total ? <T c={C.muted}>合共 {money(total)}（單價以港幣計）</T> : null}
        {items.length > 1 ? <Check t="逐張分開放帖（唔剔就合併做一個帖）" value={split} onChange={setSplit} /> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {sc ? null : <Select style={{ flex: 1 }} label="版本" value={f.lang} onChange={set('lang')} opts={Object.entries(game().langs)} />}
          {sell ? <Select style={{ flex: 1 }} label="卡況" value={f.cond} onChange={setCond} opts={[['', '請揀卡況'], ...['mint', 'offcenter', 'binder'].map((k) => [k, `${COND[k]}（${NEED_PHOTO.includes(k) ? '要放相' : '相片隨意'}）`])]} /> : null}
        </View>
        <View style={{ gap: 8 }}>
          <Hint>{sc ? (each ? '卡牌相片：由你張相剪出嚟，每個帖用返自己嗰張' : '卡牌相片：由你張相剪出嚟，淨係得啲卡') : `卡牌相片（${needPhoto ? '一定要放' : '可留空'}，最多 4 張）`}</Hint>
          {cutting ? <Hint accessibilityLiveRegion="polite">由你張相剪緊每張卡出嚟…</Hint> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {auto.map((p, i) => <Thumb key={p.uri} p={p} label={`移除卡相 ${i + 1}`} onPress={() => setCuts((l) => l.filter((x) => x !== p))} />)}
            {photos.map((p, i) => <Thumb key={p.uri} p={p} label={`移除相片 ${i + 1}`} onPress={() => setPhotos((l) => l.filter((_, k) => k !== i))} />)}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Btn icon="camera" t="影相" style={{ flex: 1 }} onPress={() => addPhoto(true)} /><Btn icon="images" t="揀相" style={{ flex: 1 }} onPress={() => addPhoto(false)} /></View>
          <Hint style={{ lineHeight: 18 }}>會自動縮細、清走位置資料，並且印上你嘅會員編號做水印，防止俾人偷相。請只影卡牌，唔好影到人樣、地址等私人資料。</Hint>
        </View>
        {more ? null : <Btn kind="ghost" t="更多：聯絡方式、暱稱、備註" onPress={() => setMore(true)} />}
        {more ? <><View style={{ flexDirection: 'row', gap: 10 }}>
          <Select style={{ flex: 1 }} label="聯絡方式" value={f.ct} onChange={setCt} opts={[['dm', CONTACT.dm], ...Object.entries(CONTACT).filter(([k]) => k !== 'dm')]} />
          {f.ct === 'dm' ? null : <Field style={{ flex: 1.3 }} label="聯絡資料" value={f.contact} onChangeText={set('contact')} maxLength={120} placeholder="電話／帳號名" autoCapitalize="none" />}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {sc ? null : <Field style={{ flex: 1 }} label="交收地區（可留空）" value={f.area} onChangeText={set('area')} maxLength={30} placeholder="例如 旺角" />}
          <Field style={{ flex: 1 }} label="暱稱（可留空）" value={f.nick} onChangeText={set('nick')} maxLength={30} />
        </View>
        <Field label="備註（可留空）" value={f.note} onChangeText={set('note')} maxLength={200} multiline placeholder="例如 可換卡、多買有優惠" /></> : null}
        <Hint style={{ lineHeight: 18 }}>買家可以喺站內私訊你。如果揀其他聯絡方式，登入咗嘅會員先可以睇到。帖子 30 日後自動過期。</Hint>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, padding: 12, paddingBottom: ins.bottom + 12, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bar }}><Btn icon="download-outline" t="匯出圖片" onPress={exportPic} style={{ flex: 1, borderColor: C.accent }} /><Btn kind="primary" t={at || (cutting ? '準備緊相片…' : '放帖')} busy={busy} disabled={cutting || !items.length && sc} onPress={submit} style={{ flex: 1 }} /></View>
      <PostPic d={pic} onClose={() => setPic(null)} />
      <PickCard onGame={onGame} visible={pick} onClose={() => setPick(false)} onPick={(id) => (items.some((r) => r.c === id) ? toast('呢張卡已經揀咗') : setItems((l) => [...l, { c: id, k: id, q: 1, p: '' }]))} />
    </KeyboardAvoidingView>
  );
}
// 相片細圖，撳一下移除
function Thumb({ p, label, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Image source={p.uri} style={{ width: 74, height: 74, borderRadius: 8 }} contentFit="cover" />
      <View style={{ position: 'absolute', top: 3, right: 3, backgroundColor: '#000c', borderRadius: 11, width: 22, height: 22, alignItems: 'center' }}><T s={13} b c="#fff">×</T></View>
    </Pressable>
  );
}
