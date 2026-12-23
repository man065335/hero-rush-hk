// 放帖：單張（由卡牌詳情／「放帖」）、或者由牌組、購物車一次過放多張
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { best, card, deckRows, ensureGame, game, money, nameOf, read, S, save, setCode, switchGame, useS } from '../store';
import { setCart } from '../cart';
import { suggest } from '../own';
import { COND, CONTACT, createListing, NEED_PHOTO, refreshMarket, uploadPhotos } from '../market';
import { user } from '../auth';
import { CH, loadInfo } from '../chat';
import { afterSheet, Btn, CardImg, Check, Empty, Field, Hint, Qty, Rar, Seg, Select, Sheet, st, T } from '../ui';
import { oops, toast } from '../toast';
import { confirm } from './Listing';

const start = ({ card: id, from, qty, ids }) => (from === 'list' ? S.cart.filter((r) => r.g === S.gameId && !r.l && card(r.c)).map((r) => ({ ...r }))
  : from === 'deck' ? deckRows().map((r) => ({ c: r.c.id, q: r.q, p: r.custom ?? null }))
    : ids ? ids.filter(card).map((c) => ({ c, q: 1, p: null })) : id ? [{ c: id, q: Math.min(99, qty || 1), p: null }] : []).map((r) => ({ ...r, p: r.p ? String(r.p) : '' }));

// 同一編號有幾個版本：寫埋稀有度同異畫／再版
const optLabel = (c) => {
  const v = /_([pr])(\d+)$/.exec(c.id);
  return [c.number, c.rarity, v ? `${v[1] === 'p' ? '異畫' : '再版'}${v[2]}` : c.variant > 1 ? `版本${c.variant}` : '', nameOf(c)].filter(Boolean).join(' ');
};
// 揀卡：遊戲 → 系列 → 卡，或者直接搜尋
function PickCard({ visible, onClose, onPick, onGame }) {
  const [q, setQ] = useState(''), [set, setSet] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setQ(''); }, [visible]);
  const k = q.trim().toLowerCase(), hits = k ? S.g.cards.filter((c) => (!c.lang || c.lang === S.lang) && c._q.includes(k)).slice(0, 30) : [];
  const change = async (g) => { if (g === S.gameId) return; setBusy(true); if (await onGame(g)) { setSet(''); setQ(''); } setBusy(false); };
  return (
    <Sheet visible={visible} onClose={onClose} title="揀卡牌">
      <Select label="遊戲" value={S.gameId} onChange={change} disabled={busy} opts={Object.entries(GAMES).map(([g, x]) => [g, `${x.short}（${x.zh}）`])} />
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
  const saved = read('contact', {}), me = CH.info;
  const [items, setItems] = useState(() => (S.g ? start(route.params) : []));
  const [f, setF] = useState({ type: route.params.type || 'sell', lang: route.params.lang || S.lang, cond: '', area: saved.area || me.area || '', ct: saved.type || 'dm', contact: saved.type === 'dm' ? '' : saved.contact || '', nick: saved.nickname || me.nickname || '', note: '' });
  const [split, setSplit] = useState(route.params.type !== 'want'), [photos, setPhotos] = useState([]), [pick, setPick] = useState(false), [busy, setBusy] = useState(false);
  const gameId = useRef(S.gameId);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  // 揀 WhatsApp 而未填，就用會員資料嘅手機號碼
  const setCt = (ct) => setF((x) => ({ ...x, ct, contact: x.contact || (ct === 'whatsapp' && me.phone) || '' }));
  const upd = (id, p) => setItems((l) => l.map((r) => (r.c === id ? { ...r, ...p } : r)));
  if (!user()) {
    return <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, gap: 14, justifyContent: 'center' }}><T s={18} b style={{ textAlign: 'center' }}>放帖要先登入</T><T c={C.muted} style={{ textAlign: 'center' }}>登入之後，喺任何裝置都可以改價同落架。</T><Btn kind="primary" t="登入／註冊" onPress={() => navigation.navigate('Login')} /></View>;
  }
  if (!S.g || S.gameId !== gameId.current) return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty t="已經轉咗遊戲，請返去重新放帖" /></View>;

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
  const addPhoto = async (camera) => {
    if (photos.length >= 4) return toast('每個帖最多 4 張相');
    if (!CH.info.no) { await loadInfo().catch(() => {}); if (!CH.info.no) return toast('攞唔到你嘅會員編號，請檢查網絡再試'); } // 冇編號就印唔到水印
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return toast('未有相機權限，可以喺手機設定開返');
    const opt = { mediaTypes: ['images'], quality: 1, exif: false };
    const r = camera ? await ImagePicker.launchCameraAsync(opt) : await ImagePicker.launchImageLibraryAsync({ ...opt, allowsMultipleSelection: true, selectionLimit: 4 - photos.length });
    if (!r.canceled) setPhotos((p) => [...p, ...r.assets].slice(0, 4));
  };
  const submit = async () => {
    const its = items.map((r) => ({ c: r.c, q: r.q, p: r.p === '' ? null : Number(r.p) }));
    const contact = f.ct === 'dm' ? 'dm' : f.contact.trim(), many = its.length > 1, each = many && split;
    if (!its.length) return oops('放唔到帖', '請至少揀一張卡');
    if (its.some((r) => r.p !== null && !(r.p >= 1 && r.p <= 100000))) return oops('放唔到帖', '價錢要係 1 至 100000');
    if (sell && its.some((r) => !r.p)) return oops('放唔到帖', '出售請為每張卡填售價');
    if (sell && !f.cond) return oops('放唔到帖', '出售請揀卡況');
    if (needPhoto && !photos.length) return oops('放唔到帖', `「${COND[f.cond]}」一定要放相，請加最少一張卡牌相片`);
    if (its.length > 60) return oops('放唔到帖', '一個帖最多 60 款卡');
    if (each && its.length > 10) return oops('放唔到帖', '逐張分開放帖一次最多 10 款，請合併或者分批放');
    if (contact.length < 2) return oops('放唔到帖', '請填寫聯絡方法');
    save('contact', { type: f.ct, contact, nickname: f.nick.trim(), area: f.area.trim() });
    setBusy(true);
    try {
      const base = { type: f.type, lang: f.lang, condition: sell ? f.cond : null, area: f.area.trim(), contactType: f.ct, contact, nickname: f.nick.trim(), note: f.note.trim(), photos: await uploadPhotos(photos, CH.info.no) };
      if (each || !many) for (const it of its) await createListing({ ...base, card: it.c, qty: it.q, price: it.p });
      else await createListing({ ...base, card: its[0].c, qty: Math.min(99, its.reduce((a, r) => a + r.q, 0)), price: null, items: its });
      if (route.params.from === 'list') { const done = new Set(its.map((r) => r.c)); setCart(S.cart.filter((r) => r.l || r.g !== S.gameId || !done.has(r.c))); }
      toast(each ? `已放 ${its.length} 個帖` : '已放帖！可以喺「我的帖子」改價或落架');
      navigation.popToTop();
      navigation.navigate('Tabs', { screen: 'Trade', params: { tab: 'mine' } });
      refreshMarket();
    } catch (e) { oops('放唔到帖', e); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 14, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <Seg value={f.type} onChange={(t) => { set('type')(t); setSplit(t === 'sell'); }} opts={[['sell', '出售'], ['want', '徵求']]} />
        {items.map((r) => {
          const c = card(r.c), b = best(r.c), sg = sell ? suggest(r.c, f.lang, f.cond) : null;
          if (!c) return null;
          return (
            <View key={r.c} style={[st.panel, { flexDirection: 'row', alignItems: 'center' }]}>
              <CardImg c={c} lang={f.lang} style={{ width: 58 }} />
              <View style={{ flex: 1, gap: 7 }}>
                <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{c.number}</Hint><Rar r={c.rarity} /></View><T b s={13} numberOfLines={1} style={{ marginRight: 30 }}>{nameOf(c)}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Qty q={r.q} min={1} onChange={(q) => upd(r.c, { q })} />
                  <Field style={{ flex: 1 }} accessibilityLabel={sell ? '售價 HK$' : '預算 HK$'} value={r.p} onChangeText={(p) => upd(r.c, { p })} keyboardType="decimal-pad" placeholder={b ? `參考 ${b.price}` : sell ? 'HK$' : '可議'} />
                </View>
                {sg ? (
                  <Pressable onPress={() => upd(r.c, { p: String(sg.p) })} accessibilityRole="button" accessibilityLabel={`用建議價 HK$${sg.p}`} style={{ minHeight: 40, justifyContent: 'center' }}>
                    <T s={13} b c={C.price}>建議 HK${sg.p}{r.p === String(sg.p) ? '（已填）' : '，撳一下填入'}</T><Hint s={11}>{sg.why}</Hint>
                  </Pressable>
                ) : null}
              </View>
              <Btn icon="close" kind="ghost" label="移除" style={{ position: 'absolute', top: 2, right: 0 }} onPress={() => setItems((l) => l.filter((x) => x.c !== r.c))} />
            </View>
          );
        })}
        <Btn icon="add" t={items.length ? '加多張卡' : '揀卡牌'} onPress={() => setPick(true)} />
        {sell && items.length > 1 && items.some((r) => !r.p) ? <Btn t="全部填建議價" onPress={fillAll} /> : null}
        {total ? <T c={C.muted}>合共 {money(total)}（單價以港幣計）</T> : null}
        {items.length > 1 ? <Check t="逐張分開放帖（唔剔就合併做一個帖）" value={split} onChange={setSplit} /> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Select style={{ flex: 1 }} label="版本" value={f.lang} onChange={set('lang')} opts={Object.entries(game().langs)} />
          {sell ? <Select style={{ flex: 1 }} label="卡況" value={f.cond} onChange={set('cond')} opts={[['', '請揀卡況'], ...['mint', 'offcenter', 'binder'].map((k) => [k, `${COND[k]}（${NEED_PHOTO.includes(k) ? '要放相' : '相片隨意'}）`])]} /> : null}
        </View>
        <View style={{ gap: 8 }}>
          <Hint>卡牌相片（{needPhoto ? '一定要放' : '可留空'}，最多 4 張）</Hint>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {photos.map((p, i) => (
              <Pressable key={p.uri} onPress={() => setPhotos((l) => l.filter((_, k) => k !== i))} accessibilityRole="button" accessibilityLabel={`移除相片 ${i + 1}`}>
                <Image source={p.uri} style={{ width: 74, height: 74, borderRadius: 8 }} contentFit="cover" />
                <View style={{ position: 'absolute', top: 3, right: 3, backgroundColor: '#000c', borderRadius: 11, width: 22, height: 22, alignItems: 'center' }}><T s={13} b c="#fff">×</T></View>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Btn icon="camera" t="影相" style={{ flex: 1 }} onPress={() => addPhoto(true)} /><Btn icon="images" t="揀相" style={{ flex: 1 }} onPress={() => addPhoto(false)} /></View>
          <Hint style={{ lineHeight: 18 }}>會自動縮細、清走位置資料，並且印上你嘅會員編號做水印，防止俾人偷相。請只影卡牌，唔好影到人樣、地址等私人資料。</Hint>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Select style={{ flex: 1 }} label="聯絡方式" value={f.ct} onChange={setCt} opts={[['dm', CONTACT.dm], ...Object.entries(CONTACT).filter(([k]) => k !== 'dm')]} />
          {f.ct === 'dm' ? null : <Field style={{ flex: 1.3 }} label="聯絡資料" value={f.contact} onChangeText={set('contact')} maxLength={120} placeholder="電話／帳號名" autoCapitalize="none" />}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label="交收地區（可留空）" value={f.area} onChangeText={set('area')} maxLength={30} placeholder="例如 旺角" />
          <Field style={{ flex: 1 }} label="暱稱（可留空）" value={f.nick} onChangeText={set('nick')} maxLength={30} />
        </View>
        <Field label="備註（可留空）" value={f.note} onChangeText={set('note')} maxLength={200} multiline placeholder="例如 可換卡、多買有優惠" />
        <Hint style={{ lineHeight: 18 }}>買家可以喺站內私訊你。如果揀其他聯絡方式，登入咗嘅會員先可以睇到。帖子 30 日後自動過期。</Hint>
      </ScrollView>
      <View style={{ padding: 12, paddingBottom: ins.bottom + 12, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bar }}><Btn kind="primary" t="放帖" busy={busy} onPress={submit} /></View>
      <PickCard onGame={onGame} visible={pick} onClose={() => setPick(false)} onPick={(id) => (items.some((r) => r.c === id) ? toast('呢張卡已經揀咗') : setItems((l) => [...l, { c: id, q: 1, p: '' }]))} />
    </KeyboardAvoidingView>
  );
}
