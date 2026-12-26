import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, THEMES } from './config';
import { toast, Toast } from './toast';
import { change, fs, imgOf, imgSources, money, range, S, shopName, watchDrop, wKey } from './store';

export const NO_OUTLINE = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;
export const open = (u) => u && Linking.openURL(u).catch(() => toast('開唔到連結'));
export function T({ s, c = C.text, b, style, ...p }) {
  const k = fs(), lh = k > 1 && StyleSheet.flatten(style)?.lineHeight; // 字大咗，寫死咗嘅行距都要跟住大
  return <Text style={[{ color: c, fontSize: (s || 14) * k, fontWeight: b ? '700' : '400' }, style, lh ? { lineHeight: lh * k } : null]} {...p} />;
}
export const Icon = ({ n, s = 20, c = C.text }) => <Ionicons name={n} size={s} color={c} />;
export const Hint = (p) => <T s={12} c={C.muted} {...p} />;

export function Btn({ t, icon, onPress, kind, busy, disabled, style, label, id }) {
  const bg = kind === 'primary' ? C.accent : kind === 'cart' ? '#2a7a4a' : kind === 'ghost' ? 'transparent' : C.panel2; // cart：加入購物車，同網站一樣用綠色
  const fg = kind === 'ghost' ? C.muted : kind === 'primary' || kind === 'cart' ? '#fff' : C.text;
  return (
    <Pressable testID={id} onPress={onPress} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={label || t} android_ripple={{ color: '#80808044' }}
      style={[st.btn, { backgroundColor: bg, borderColor: kind === 'primary' || kind === 'cart' ? bg : kind === 'ghost' ? 'transparent' : C.line, opacity: disabled ? 0.45 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon n={icon} s={18} c={fg} /> : null}
      {t ? <T b c={fg} numberOfLines={1}>{t}</T> : null}
    </Pressable>
  );
}
// 成頁畫面嘅頂欄：左上角返回，右邊係標題（iPhone、Android 同網站手機版同一個位；高 56）
export function PageBar({ navigation, options, back }) {
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: ins.top, paddingLeft: 4, paddingRight: 8, backgroundColor: C.bar, borderBottomWidth: 1, borderColor: C.line }}>
      <View style={{ height: 55, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {back ? <Pressable onPress={navigation.goBack} testID="BackButton" accessibilityRole="button" accessibilityLabel="返回" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon n="chevron-back" s={25} /></Pressable> : null}
        <T s={18} b numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>{options.title}</T>
        {options.headerRight?.({}) || null}
      </View>
    </View>
  );
}
// 搜尋列（比價、交易區）：放大鏡喺左，清除同其他掣喺右
export function SearchBox({ value, onChange, placeholder, label = placeholder, children }) {
  return (
    <View style={[st.input, { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 23 }]}>
      <Icon n="search" s={17} c={C.muted} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.muted} accessibilityLabel={label} returnKeyType="search" autoCorrect={false} style={[{ flex: 1, color: C.text, fontSize: 15 * fs(), padding: 0, minWidth: 0 }, NO_OUTLINE]} />
      {value ? <Pressable onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="清除搜尋"><Icon n="close-circle" s={18} c={C.muted} /></Pressable> : null}
      {children}
    </View>
  );
}
// 分段掣：opts = [[值, 字]]
export function Seg({ opts, value, onChange, scroll, style }) {
  const many = opts.length > 6, ref = useRef(null); // 太多掣（揀遊戲）：可以左右掃，一開始掃到揀咗嗰個
  const row = (
    <View style={[st.segs, (scroll || many) && { alignSelf: 'flex-start' }, !many && style]}>
      {opts.map(([v, t]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: v === value }} onLayout={many && v === value ? (e) => ref.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 60), animated: false }) : undefined}
          style={[st.seg, !scroll && !many && { flex: 1 }, v === value && { backgroundColor: C.accent }]}>
          <T s={13} b={v === value} c={v === value ? '#fff' : C.muted} numberOfLines={1}>{t}</T>
        </Pressable>
      ))}
    </View>
  );
  return many ? <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} style={[{ flexGrow: 0 }, style]}>{row}</ScrollView> : row;
}
export const Empty = ({ t, busy, retry }) => (
  <View style={{ padding: 40, alignItems: 'center', gap: 14 }}>
    {busy ? <ActivityIndicator color={C.price} size="large" /> : null}
    <T c={C.muted} style={{ textAlign: 'center', lineHeight: 21 }}>{t}</T>
    {retry ? <Btn t="再試" icon="refresh" onPress={retry} /> : null}
  </View>
);

export const RAR = { C: '#5b6275', R: '#2f6fbf', SR: '#7d3ec9', UR: '#f5c518', GR: '#1f7d49', ER: '#b8501a', CR: '#c23a7c', PR: '#157f8a', TR: '#c9962e', MR: '#d42f2f', SEC: '#8a4be8', HR: '#ffd700', L: '#d42f2f', LR: '#c9962e', U: '#2f6fbf', UC: '#4a7a4a' };
export function Rar({ r }) {
  if (!r) return null;
  const k = r.replace(/[+★]+$/, '');
  return <View style={[st.tag, { backgroundColor: RAR[k] || '#444b5e' }]}><T s={10} b c={['UR', 'HR', 'TR', 'LR'].includes(k) ? '#000' : '#fff'}>{r}</T></View>;
}
export const Tag = ({ t, c }) => <View style={[st.tag, { borderWidth: 1, borderColor: c || C.line }]}><T s={10} c={c || C.muted}>{t}</T></View>;
// 逐個來源試（R2 → 縮圖 → 原圖）；記低邊個唔得，之後唔再試
const bad = new Map();
export function Pic({ u, ...p }) {
  const [, again] = useState(0);
  const src = imgSources(u), at = Math.min(bad.get(u) || 0, src.length - 1);
  return <Image source={src[at]} onError={() => { if (u && at < src.length - 1) { bad.set(u, at + 1); again((n) => n + 1); } }} cachePolicy="disk" {...p} />;
}
export const CardImg = ({ c, lang, style }) => (!imgOf(c, lang) ? <View style={[{ aspectRatio: 5 / 7, borderRadius: 6, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center' }, style]}><Hint s={10}>未有卡圖</Hint></View> :
  <Pic u={imgOf(c, lang)} style={[{ aspectRatio: 5 / 7, borderRadius: 6, backgroundColor: C.panel2 }, style]} contentFit="cover" recyclingKey={c.id} transition={120} accessibilityLabel={c.nameZh || c.nameEn} />
);
export function Chg({ id }) {
  const p = change(id);
  return p == null ? null : <T s={11} b c={p > 0 ? C.ok : C.up}>{p > 0 ? '▲' : '▼'}{Math.abs(p).toFixed(0)}%</T>;
}
export function WatchTag({ id }) {
  if (!S.watch[wKey(id)]) return null;
  const d = watchDrop(id);
  return <T s={11} b c={d ? C.ok : C.price}>★{d ? ` ▼${Math.round((1 - d.now / d.was) * 100)}%` : ''}</T>;
}
export function Price({ id, s = 17 }) {
  const r = range(id);
  if (!r) return <T s={13} c={C.muted}>暫無報價</T>;
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5 }}>
        <T s={s} b c={C.price}>{money(r.min)}</T>
        {r.max > r.min ? <T s={12} c={C.muted}>~ {money(r.max)}</T> : null}
        <Chg id={id} /><WatchTag id={id} />
      </View>
      <T s={11} c={C.ok} numberOfLines={1}>最平：{shopName(r.shop)}</T>
    </View>
  );
}

export const confirm = (msg, yes, onYes, onNo) => (Platform.OS === 'web' ? (window.confirm(msg) ? onYes() : onNo?.())
  : Alert.alert('', msg, [{ text: '取消', style: 'cancel', onPress: onNo }, { text: yes, style: 'destructive', onPress: onYes }], { cancelable: false }));
// iPhone 要等上一個彈出視窗收埋先可以再彈／再收，唔係會消失或者卡住
export const afterSheet = (f) => (Platform.OS === 'ios' ? setTimeout(f, 600) : f());
// 由出錯視窗轉去「回報問題」：彈出面板會遮住新一頁，要先收埋
const sheets = new Set();
export const closeSheets = () => { const n = sheets.size; [...sheets].forEach((f) => f()); return n; };
// 底部彈出
export function Sheet({ visible, onClose, title, children, footer, scroll = true }) {
  const ins = useSafeAreaInsets();
  useEffect(() => { if (!visible) return undefined; sheets.add(onClose); return () => sheets.delete(onClose); }, [visible, onClose]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={{ flex: 1, backgroundColor: '#000a' }} onPress={onClose} accessibilityLabel="關閉" />
        <View style={[st.sheet, { paddingBottom: ins.bottom + 12 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T s={17} b>{title}</T><Btn icon="close" kind="ghost" label="關閉" onPress={onClose} />
          </View>
          {scroll ? <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">{children}</ScrollView> : children}
          {footer}
        </View>
      </KeyboardAvoidingView>
      <Toast />
    </Modal>
  );
}
// 揀選欄：opts = [[值, 字, 卡（可以冇，有就顯示卡圖）]]
export function Select({ label, value, opts, onChange, style, placeholder = '', disabled }) {
  const [on, setOn] = useState(false), [q, setQ] = useState('');
  const cur = opts.find(([v]) => v === value), k = q.trim().toLowerCase(), many = opts.length > 40;
  return (
    <View style={style}>
      {label ? <Hint style={{ marginBottom: 5 }}>{label}</Hint> : null}
      <Pressable onPress={() => { setQ(''); setOn(true); }} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label || ''} ${cur?.[1] || ''}`} style={[st.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', opacity: disabled ? 0.5 : 1 }]}>
        <T numberOfLines={1} c={cur ? C.text : C.muted} style={{ flex: 1 }}>{cur?.[1] ?? placeholder}</T><Icon n="chevron-down" s={16} c={C.muted} />
      </Pressable>
      <Sheet visible={on} onClose={() => setOn(false)} title={label || '揀選'} scroll={false}>
        {many ? <TextInput value={q} onChangeText={setQ} placeholder={`搜尋（共 ${opts.length} 個）`} placeholderTextColor={C.muted} accessibilityLabel={`搜尋${label || ''}`} autoCorrect={false} style={[st.input, NO_OUTLINE, { marginBottom: 8 }]} /> : null}
        <FlatList style={{ flexGrow: 0 }} data={k ? opts.filter(([, t]) => t.toLowerCase().includes(k)) : opts} keyExtractor={([v]) => String(v)} initialNumToRender={15} keyboardShouldPersistTaps="handled"
          renderItem={({ item: [v, t, c] }) => (
            <Pressable onPress={() => { setOn(false); onChange(v); }} style={st.opt} accessibilityRole="button">
              {c ? <CardImg c={c} style={{ width: 40, marginVertical: 5, marginRight: 10 }} /> : null}
              <T c={v === value ? C.price : C.text} b={v === value} style={{ flex: 1 }}>{t}</T>
              {v === value ? <Icon n="checkmark" c={C.price} /> : null}
            </Pressable>
          )} />
      </Sheet>
    </View>
  );
}
export function Field({ label, style, multiline, big, ...p }) { // big：確認碼，大字置中
  return (
    <View style={style}>
      {label ? <Hint style={{ marginBottom: 5 }}>{label}</Hint> : null}
      <TextInput placeholderTextColor={C.muted} accessibilityLabel={label} multiline={multiline} style={[st.input, NO_OUTLINE, multiline && { minHeight: 76, textAlignVertical: 'top', paddingTop: 11 }, big && { minHeight: 52, fontSize: 24 * fs(), fontWeight: '700', letterSpacing: 3, textAlign: 'center' }]} {...p} />
    </View>
  );
}
export const Check = ({ t, value, onChange }) => (
  <Pressable onPress={() => onChange(!value)} accessibilityRole="checkbox" accessibilityState={{ checked: value }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, minWidth: '47%' }}>
    <Icon n={value ? 'checkbox' : 'square-outline'} s={22} c={value ? C.accent : C.muted} /><T>{t}</T>
  </Pressable>
);
export function Qty({ q, onChange, min = 0, max = 99 }) {
  const b = (n, d, l) => (
    <Pressable onPress={() => onChange(Math.max(min, Math.min(max, q + d)))} accessibilityLabel={l} accessibilityRole="button" style={[st.qty, d > 0 && { backgroundColor: C.accent, borderColor: C.accent }]}><Icon n={n} s={18} c={d > 0 ? '#fff' : C.text} /></Pressable>
  );
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{b('remove', -1, '減一張')}<T b s={16} style={{ minWidth: 26, textAlign: 'center' }}>{q}</T>{b('add', 1, '加一張')}</View>;
}

const styles = () => StyleSheet.create({
  btn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  segs: { flexDirection: 'row', backgroundColor: C.panel2, borderRadius: 10, padding: 3 },
  seg: { minHeight: 36, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  tag: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  panel: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 12, gap: 10 },
  sheet: { backgroundColor: C.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, gap: 8, maxHeight: '82%' },
  input: { backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 10, minHeight: 46, paddingHorizontal: 12, color: C.text, fontSize: 15 * fs() },
  opt: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: 1, borderBottomColor: C.line },
  qty: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center' },
});
export const st = styles();
let size = 1;
export function applyTheme(name) {
  const t = THEMES[name];
  if (C.bg !== t.bg || size !== fs()) { size = fs(); Object.assign(C, t); Object.assign(st, styles()); }
}
