// 設定：背景色、貨幣、會員資料、改密碼、登入登出
import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, SITE, THEME_NAME, THEMES } from '../config';
import { CURRENCIES, imgOf, r2, S, save, setCur, setTheme, useS } from '../store';
import { setPassword, signOut, user } from '../auth';
import { CH, loadInfo, saveInfo } from '../chat';
import { Btn, Check, Field, Hint, open, Select, Sheet, st, T } from '../ui';
import { deleteAccount } from '../market';
import { stampPhoto } from '../stamp';
import { dmNotify, setDmNotify } from '../alerts';
import { toast } from '../toast';
import { confirm } from './Listing';

const CUR_NAME = { HKD: '港幣', SGD: '新加坡元', MYR: '馬來西亞令吉', TWD: '新台幣', PHP: '菲律賓披索', USD: '美元', CNY: '人民幣' };

function Info() {
  const [v, setV] = useState({ nickname: '', phone: '', area: '', ...CH.info }), [busy, setBusy] = useState(false);
  const set = (k) => (t) => setV((x) => ({ ...x, [k]: t }));
  const go = async () => {
    const x = { nickname: (v.nickname || '').trim(), phone: (v.phone || '').trim(), area: (v.area || '').trim() };
    if (x.phone && !(/^[0-9+ ()-]{8,20}$/.test(x.phone) && x.phone.replace(/\D/g, '').length >= 8)) return toast('手機號碼最少要 8 個數字');
    setBusy(true);
    try { await saveInfo(x); toast('已儲存會員資料'); } catch (e) { toast('儲存唔到：' + e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <Field label="暱稱（私訊時對方會見到，可留空）" value={v.nickname || ''} onChangeText={set('nickname')} maxLength={30} />
      <Field label="手機號碼（只有你自己睇到，可留空）" value={v.phone || ''} onChangeText={set('phone')} maxLength={20} keyboardType="phone-pad" autoComplete="tel" placeholder="例如 9123 4567" />
      <Field label="交收地區（可留空）" value={v.area || ''} onChangeText={set('area')} maxLength={30} placeholder="例如 旺角" />
      <Hint style={{ lineHeight: 18 }}>放帖時會自動幫你填。手機號碼只會喺你揀 WhatsApp 聯絡時先填，放帖前你可以改或者刪走。</Hint>
      <Btn kind="primary" t="儲存會員資料" busy={busy} onPress={go} />
    </>
  );
}
function Password() {
  const [on, setOn] = useState(false), [a, setA] = useState(''), [b, setB] = useState(''), [busy, setBusy] = useState(false);
  if (!on) return <Btn icon="key-outline" t="更改密碼" onPress={() => setOn(true)} />;
  const go = async () => {
    if (a.length < 8) return toast('密碼最少 8 個字');
    if (a !== b) return toast('兩次輸入嘅密碼唔一樣');
    setBusy(true);
    try { await setPassword(a); setA(''); setB(''); setOn(false); toast('密碼已更新'); } catch (e) { toast('改唔到密碼：' + e.message); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Field label="新密碼（最少 8 個字）" value={a} onChangeText={setA} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
      <Field label="再輸入一次新密碼" value={b} onChangeText={setB} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn t="取消" style={{ flex: 1 }} onPress={() => setOn(false)} /><Btn kind="primary" t="儲存密碼" style={{ flex: 1 }} busy={busy} onPress={go} /></View>
    </View>
  );
}

// 用一張卡圖示範水印會變成點
function StampDemo() {
  const [uri, setUri] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    const c = S.g?.cards.find((x) => imgOf(x)); if (!c) return;
    setBusy(true);
    try { setUri(await stampPhoto(r2(imgOf(c)), 750, 1050, CH.info.no || 1234567, 0.85)); } catch { toast('整唔到示範，請檢查網絡再試'); } finally { setBusy(false); }
  };
  return (
    <>
      <Btn icon="images-outline" t="睇下相片水印效果" busy={busy} onPress={go} />
      <Sheet visible={!!uri} onClose={() => setUri('')} title="相片水印效果">
        {uri ? <Image source={{ uri }} accessibilityLabel="水印示範圖" style={{ width: '100%', aspectRatio: 750 / 1050, borderRadius: 8 }} resizeMode="contain" /> : null}
        <Hint style={{ lineHeight: 18 }}>你放帖上載嘅相，會自動印上自己嘅會員編號。買家見到水印編號同賣家編號唔同，就知張相可能係偷返嚟。</Hint>
      </Sheet>
    </>
  );
}
function DmNotify() {
  const [on, setOn] = useState(null);
  useEffect(() => { dmNotify().then(setOn); }, []);
  if (on === null) return null;
  return <Check t="有新私訊就通知我" value={on} onChange={async (v) => { const ok = await setDmNotify(v); setOn(ok && v); if (v && !ok) toast('手機未准呢個 App 發通知，可以喺手機設定開返'); }} />;
}

// 刪除帳戶：要再輸入密碼
function DeleteAccount() {
  const [on, setOn] = useState(false), [pw, setPw] = useState(''), [busy, setBusy] = useState(false);
  if (!on) return <Btn icon="trash-outline" kind="ghost" t="刪除帳戶" onPress={() => setOn(true)} />;
  const go = () => confirm('真係要刪除帳戶？帖子、私訊、購物車、卡冊同評價會即刻冇晒，救唔返。', '永久刪除', async () => {
    setBusy(true);
    try { if (await deleteAccount(pw)) { await signOut(true); ['cart', 'cartBase', 'owned', 'ownedBase', 'contact', 'mykeys'].forEach((k) => save(k, k === 'cart' || k === 'owned' ? [] : null)); S.cart = []; S.owned = []; toast('帳戶已經刪除'); } else toast('密碼唔啱'); }
    catch (e) { toast(e.message); } finally { setBusy(false); setPw(''); }
  });
  return (
    <View style={[st.panel, { borderColor: C.up }]}>
      <T s={16} b>永久刪除帳戶</T>
      <Hint style={{ lineHeight: 18 }}>會刪走所有關於你嘅資料。已確認嘅成交價會留低做參考，但唔會再同你有任何關連。想下載自己嘅資料，可以喺網站版「設定」入面做。</Hint>
      <Field label="密碼（用電郵連結登入、冇設定密碼嘅可以留空）" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn t="取消" style={{ flex: 1 }} onPress={() => setOn(false)} /><Btn kind="primary" t="永久刪除" style={{ flex: 1 }} busy={busy} onPress={go} /></View>
    </View>
  );
}

export default function Settings({ navigation }) {
  useS();
  const ins = useSafeAreaInsets(), phone = useColorScheme() === 'dark' ? 'dark' : 'light', u = user();
  useEffect(() => { loadInfo().catch(() => {}); }, [u?.id]);
  const line = (k, v) => <View style={{ flexDirection: 'row', gap: 12 }}><T c={C.muted} style={{ width: 64 }}>{k}</T><T style={{ flex: 1 }} selectable>{v}</T></View>;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 16, paddingBottom: ins.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={st.panel}>
          <T s={16} b>背景色</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(THEME_NAME).map(([k, t]) => {
              const p = THEMES[k === 'auto' ? (S.theme === 'auto' ? phone : 'light') : k], on = S.theme === k;
              return (
                <Pressable key={k} onPress={() => setTheme(k)} accessibilityRole="button" accessibilityLabel={`背景色 ${t}`} accessibilityState={{ selected: on }} style={{ width: '31.5%', borderRadius: 10, borderWidth: 2, borderColor: on ? C.price : C.line, padding: 5, gap: 5, alignItems: 'center' }}>
                  <View style={{ alignSelf: 'stretch', height: 40, borderRadius: 6, borderWidth: 1, borderColor: p.line, backgroundColor: p.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 9 }}><T b c={p.text}>Aa</T><T b c={p.price}>$</T></View>
                  <T s={13} b={on} numberOfLines={1}>{t}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={st.panel}><Select label="顯示貨幣" value={S.cur} onChange={setCur} opts={Object.entries(CUR_NAME).map(([k, t]) => [k, `${t} ${CURRENCIES[k]}`])} /></View>
        <View style={st.panel}>
          <T s={16} b>會員</T>
          {u ? <>{line('會員編號', CH.info.no ? `M${CH.info.no}` : '…')}{line('登入 ID', u.name)}{line('電郵', u.email)}<Info key={u.id + JSON.stringify(CH.info)} /><Password /><DmNotify /></>
            : <><Hint style={{ lineHeight: 18 }}>登入之後可以放帖、私訊賣家，購物車會跟住帳號。</Hint><Btn kind="primary" t="登入／註冊" onPress={() => navigation.navigate('Login')} /></>}
        </View>
        <StampDemo />
        {u ? <Btn icon="log-out-outline" t="登出" onPress={() => confirm('登出呢部手機？', '登出', () => signOut().then(() => toast('已登出')))} /> : null}
        <Btn kind="ghost" icon="shield-checkmark-outline" t="私隱政策" onPress={() => open(`${SITE}/privacy/`)} />
        {u ? <DeleteAccount /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
