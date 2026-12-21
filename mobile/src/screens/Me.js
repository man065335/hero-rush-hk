import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES, SITE } from '../config';
import { card, CURRENCIES, game, langLabel, nameOf, S, setCur, setLang, useS } from '../store';
import { signIn, signOut, signUp, user } from '../auth';
import { cartRows } from '../cart';
import { isMine, itemsOf } from '../market';
import { Btn, CardImg, Empty, Field, Hint, Icon, open, Price, Rar, Seg, Select, st, T } from '../ui';
import { toast } from '../toast';
import { GameSheet } from './Header';
import { confirm } from './Listing';

const CUR_NAME = { HKD: '港幣', SGD: '新加坡元', MYR: '馬來西亞令吉', TWD: '新台幣', PHP: '菲律賓披索', USD: '美元', CNY: '人民幣' };

export default function Me({ navigation }) {
  useS();
  const ins = useSafeAreaInsets();
  const [games, setGames] = useState(false);
  const u = user(), watch = Object.keys(S.watch).length, mine = (S.g?.listings || []).filter((l) => isMine(l) && itemsOf(l).length).length;
  const row = (icon, t, right, onPress) => (
    <Pressable key={t} onPress={onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 14, borderBottomWidth: 1, borderColor: C.line }}>
      <Icon n={icon} c={C.muted} /><T s={15} style={{ flex: 1 }}>{t}</T><T c={C.muted}>{right}</T><Icon n="chevron-forward" s={16} c={C.muted} />
    </Pressable>
  );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, paddingTop: ins.top + 14, gap: 16 }}>
      <Pressable onPress={() => (u ? null : navigation.navigate('Login'))} accessibilityRole={u ? undefined : 'button'} style={{ backgroundColor: '#b31217', borderRadius: 16, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#0004', alignItems: 'center', justifyContent: 'center' }}>{u ? <T s={22} b c="#fff">{u.name[0].toUpperCase()}</T> : <Icon n="person" s={26} c="#fff" />}</View>
        <View style={{ flex: 1 }}><T s={18} b c="#fff" numberOfLines={1}>{u ? u.name : '登入／註冊'}</T><T s={13} c="#ffdcdc">{u ? '已登入' : '登入之後先可以放帖，購物車亦會跟住帳號'}</T></View>
        {u ? null : <Icon n="chevron-forward" c="#fff" />}
      </Pressable>
      <View style={[st.panel, { padding: 0, gap: 0 }]}>
        {row('star', '我關注嘅卡', watch || '', () => navigation.navigate('Watch'))}
        {row('pricetags', '我的帖子', mine || '', () => navigation.navigate('Trade', { tab: 'mine' }))}
        {row('list', '購物車', cartRows().length || '', () => navigation.navigate('Trade', { tab: 'list' }))}
        {row('swap-horizontal', '轉遊戲', GAMES[S.gameId].short, () => setGames(true))}
      </View>
      <Select label="顯示貨幣" value={S.cur} onChange={setCur} opts={Object.entries(CUR_NAME).map(([k, t]) => [k, `${t} ${CURRENCIES[k]}`])} />
      {u ? <Btn t="登出" onPress={() => confirm('登出呢部手機？', '登出', () => signOut().then(() => toast('已登出')))} /> : null}
      <Hint style={{ lineHeight: 19 }}>測試版，連去測試場資料庫。{'\n'}價格只供參考，海外價以每日匯率換算，未計運費。{'\n'}卡圖及卡名版權屬 {game().copyright}。本 App 與任何卡店或遊戲公司無關。</Hint>
      <Btn kind="ghost" t="開網站版" onPress={() => open(SITE)} />
      <GameSheet visible={games} onClose={() => setGames(false)} />
    </ScrollView>
  );
}

export function Watch({ navigation }) {
  useS();
  const list = Object.keys(S.watch).map((k) => k.split('|')).filter(([id]) => card(id));
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={list} keyExtractor={(x) => x.join('|')} contentContainerStyle={{ padding: 12 }} ListEmptyComponent={<Empty t="未有關注嘅卡。喺卡牌詳情撳「關注」，減價會標示俾你睇。" />}
      renderItem={({ item: [id, lang] }) => {
        const c = card(id);
        return (
          <Pressable onPress={() => { if (lang !== S.lang) setLang(lang); navigation.navigate('Card', { id }); }} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }}>
            <CardImg c={c} lang={lang} style={{ width: 54 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{c.number}</Hint><Rar r={c.rarity} /><Hint>{langLabel(lang)}</Hint></View>
              <T b s={13} numberOfLines={1}>{nameOf(c)}</T>{lang === S.lang ? <Price id={id} s={15} /> : <Hint>撳入去睇{langLabel(lang)}價錢</Hint>}
            </View>
          </Pressable>
        );
      }} />
  );
}

export function Login({ navigation }) {
  useS();
  const ins = useSafeAreaInsets();
  const [mode, setMode] = useState('in'), [id, setId] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [email, setEmail] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const up = mode === 'up';
  const go = async () => {
    const name = id.trim().toLowerCase();
    setErr('');
    if (!name || !pw) return setErr('請填登入 ID 同密碼');
    if (up && pw !== pw2) return setErr('兩次輸入嘅密碼唔一樣');
    if (up && !/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('請填有效嘅電郵');
    setBusy(true);
    try {
      if (up && (await signUp(name, pw, email.trim()))) {
        setMsg(`確認信已經寄咗去 ${email.trim()}。撳信入面嘅連結完成註冊（可能喺垃圾郵件），之後返嚟用登入 ID 同密碼登入。`);
        setMode('in'); setPw(''); setPw2('');
        return;
      }
      if (!up) await signIn(name, pw);
      toast(`已登入：${user().name}`);
      navigation.goBack();
    } catch (e) { setErr(e.message === 'Network request failed' ? '連唔到伺服器，請檢查網絡' : e.message); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Seg value={mode} onChange={(m) => { setMode(m); setErr(''); }} opts={[['in', '登入'], ['up', '註冊']]} />
        {msg ? <View style={[st.panel, { borderColor: C.ok }]}><T style={{ lineHeight: 21 }}>{msg}</T></View> : null}
        <Field label={up ? '登入 ID（3–20 個細楷英文、數字或 _）' : '登入 ID 或電郵'} value={id} onChangeText={setId} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
        <Field label="密碼" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete={up ? 'new-password' : 'current-password'} />
        {up ? <Field label="再輸入密碼" value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none" autoComplete="new-password" /> : null}
        {up ? <Field label="電郵（用嚟收確認信）" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" /> : null}
        {err ? <T c={C.up} accessibilityLiveRegion="polite">{err}</T> : null}
        <Btn kind="primary" t={up ? '註冊' : '登入'} busy={busy} onPress={go} />
        <Hint style={{ lineHeight: 18 }}>同網站用同一個帳戶。登入資料會加密存喺呢部手機。</Hint>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
