// 設定：會員資料、暫停交易、封鎖名單、改密碼同電郵、背景色、字體大細、貨幣、玩開嘅遊戲、回報問題、下載同刪除資料（同網站 js/settings.js 一致）
import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, useColorScheme, useWindowDimensions, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import app from '../../app.json';
import { C, GAMES, SITE, TEST, THEME_NAME, THEMES } from '../config';
import { CURRENCIES, fs, imgOf, pickGame, r2, S, save, setCur, setSize, setTheme, SIZES, useS } from '../store';
import { confirmEmail, digits, setEmail, setPassword, signOut, signOutOthers, user } from '../auth';
import { blockChat, CH, loadChats, loadInfo, saveInfo, setPaused } from '../chat';
import { Btn, Check, Field, Hint, Icon, open, Seg, Select, Sheet, st, T } from '../ui';
import { api, deleteAccount } from '../market';
import { stampPhoto } from '../stamp';
import { HumanTest } from '../human';
import { forgetAll } from '../sync';
import { dmNotify, setDmNotify } from '../alerts';
import { oops, toast } from '../toast';
import { confirm } from './Listing';

const CUR_NAME = { HKD: '港幣', SGD: '新加坡元', MYR: '馬來西亞令吉', TWD: '新台幣', PHP: '菲律賓披索', USD: '美元', JPY: '日圓', CNY: '人民幣' };

function Info() {
  const [v, setV] = useState({ nickname: '', phone: '', area: '', ...CH.info }), [busy, setBusy] = useState(false);
  const set = (k) => (t) => setV((x) => ({ ...x, [k]: t }));
  const go = async () => {
    const x = { nickname: (v.nickname || '').trim(), phone: (v.phone || '').trim(), area: (v.area || '').trim() };
    if (x.phone && !(/^[0-9+ ()-]{8,20}$/.test(x.phone) && x.phone.replace(/\D/g, '').length >= 8)) return toast('手機號碼最少要 8 個數字');
    setBusy(true);
    try { await saveInfo(x); toast('已儲存會員資料'); } catch (e) { oops('儲存唔到', e); } finally { setBusy(false); }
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
    try { await setPassword(a); setA(''); setB(''); setOn(false); toast('密碼已更新'); } catch (e) { oops('改唔到密碼', e); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Field label="新密碼（最少 8 個字）" value={a} onChangeText={setA} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
      <Field label="再輸入一次新密碼" value={b} onChangeText={setB} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn t="取消" style={{ flex: 1 }} onPress={() => setOn(false)} /><Btn kind="primary" t="儲存密碼" style={{ flex: 1 }} busy={busy} onPress={go} /></View>
    </View>
  );
}
function Email() {
  const [on, setOn] = useState(false), [v, setV] = useState(''), [busy, setBusy] = useState(false);
  const [m, setM] = useState(null), [a, setA] = useState(''), [b, setB] = useState(''); // m：寄咗數字，等緊輸入 { old, to, done：舊電郵嗰串已經過咗，新嗰串打錯唔使由頭嚟過 }
  if (!on) return <Btn icon="mail-outline" t="更改電郵" onPress={() => setOn(true)} />;
  const send = async (to) => {
    setBusy(true);
    try { const old = user().email; await setEmail(to); setM({ old, to, done: false }); setA(''); setB(''); toast('已經寄咗去新舊兩個電郵，請用最新嗰封信嘅數字'); } catch (e) { oops('寄唔到信', e); } finally { setBusy(false); }
  };
  const go = () => {
    const x = v.trim();
    if (!/^\S+@\S+\.\S+$/.test(x)) return toast('請填有效嘅電郵');
    if (x.toLowerCase() === (user()?.email || '').toLowerCase()) return toast('新電郵同而家嘅一樣');
    return send(x);
  };
  const ok = async () => {
    if (digits(a).length < 6 || digits(b).length < 6) return toast('請輸入兩封信入面嘅數字');
    setBusy(true);
    try {
      if (!m.done) { await confirmEmail(m.old, digits(a)); m.done = true; }
      await confirmEmail(m.to, digits(b));
      setM(null); setV(''); setOn(false); toast(`電郵已改做 ${user().email}`);
    } catch (e) { oops(e.code === 'otp_expired' ? (m.done ? '新電郵嗰串數字唔啱' : '舊電郵嗰串數字唔啱') : '改唔到電郵', e); } finally { setBusy(false); }
  };
  if (m) {
    return (
      <View style={{ gap: 10 }}>
        <Field label={`舊電郵 ${m.old} 收到嘅數字`} value={a} onChangeText={setA} keyboardType="number-pad" maxLength={20} />
        <Field label={`新電郵 ${m.to} 收到嘅數字`} value={b} onChangeText={setB} keyboardType="number-pad" maxLength={20} />
        <Hint style={{ lineHeight: 18 }}>收唔到？先睇垃圾郵件。等兩分鐘都冇，就撳「再寄一次」。</Hint>
        <Btn kind="primary" t="確認改電郵" busy={busy} onPress={ok} />
        <View style={{ flexDirection: 'row', gap: 10 }}><Btn t="取消" style={{ flex: 1 }} onPress={() => setM(null)} /><Btn t="再寄一次" style={{ flex: 1 }} disabled={busy} onPress={() => send(m.to)} /></View>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Field label="新電郵" value={v} onChangeText={setV} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} />
      <Hint style={{ lineHeight: 18 }}>我哋會寄數字去舊電郵同新電郵，兩串都啱先會改，咁樣就算有人攞咗你部機都改唔到。</Hint>
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn t="取消" style={{ flex: 1 }} onPress={() => setOn(false)} /><Btn kind="primary" t="寄確認碼" style={{ flex: 1 }} busy={busy} onPress={go} /></View>
    </View>
  );
}
function Others() {
  const [busy, setBusy] = useState(false);
  const go = () => confirm('登出所有其他裝置？呢部機會繼續登入。', '登出其他裝置', async () => {
    setBusy(true);
    try { await signOutOthers(); toast('其他裝置已經登出，最遲一個鐘內生效'); } catch (e) { oops('操作唔成功', e); } finally { setBusy(false); }
  });
  return <Btn icon="phone-portrait-outline" t="登出其他裝置" busy={busy} onPress={go} />;
}
// 暫停交易同封鎖名單
function Trading() {
  const [busy, setBusy] = useState(false), [on, setOn] = useState(false), [err, setErr] = useState(''), [load, setLoad] = useState(false);
  const show = () => { setOn(true); setLoad(true); setErr(''); loadChats().catch((e) => setErr(e.message)).finally(() => setLoad(false)); };
  const free = async (c) => { setBusy(true); try { await blockChat(c.id, false); toast('已解除封鎖'); await loadChats(); } catch (e) { oops('操作唔成功', e); } finally { setBusy(false); } };
  const list = CH.list.filter((c) => c.blocked);
  return (
    <>
      <Check t="暫停交易" value={!!CH.info.paused} onChange={async (v) => { if (busy) return; setBusy(true); await setPaused(v); setBusy(false); }} />
      <Hint style={{ lineHeight: 18 }}>去旅行或者冇時間交收嗰陣用：其他人即刻睇唔到你所有帖，亦開唔到新私訊；已經傾緊嘅對話照用。帖子嘅到期日照計。</Hint>
      <Btn icon="ban-outline" t="封鎖名單" onPress={() => (on ? setOn(false) : show())} />
      {on ? list.map((c) => <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T numberOfLines={1} style={{ flex: 1 }}>{c.name}</T><Btn t="解除封鎖" label={`解除封鎖 ${c.name}`} disabled={busy} onPress={() => free(c)} /></View>) : null}
      {on && !list.length ? <Hint style={{ lineHeight: 18 }}>{load ? '載入緊…' : err ? `載入唔到：${err}` : '冇封鎖任何人。喺私訊入面撳「封鎖」就會加入呢度。'}</Hint> : null}
      <StampDemo />
    </>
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

// 下載我嘅資料：整一個檔，用手機嘅分享選單儲存或者傳送。下次入設定就會刪走 App 入面嗰份
const dataFile = () => new File(Paths.cache, 'my-data.json');
function MyData() {
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (Platform.OS !== 'web') try { if (dataFile().exists) dataFile().delete(); } catch {} }, []);
  const go = async () => {
    setBusy(true);
    try {
      const text = JSON.stringify(await api('rpc/my_export', {}), null, 2), f = dataFile();
      if (f.exists) f.delete();
      f.create(); await f.write(text);
      await Sharing.shareAsync(f.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: '下載我嘅資料' });
    } catch (e) { oops('下載唔到', e); } finally { setBusy(false); }
  };
  return <Btn icon="download-outline" t="下載我嘅資料" busy={busy} onPress={go} />;
}

// 刪除帳戶：要再輸入密碼
function DeleteAccount() {
  const [on, setOn] = useState(false), [pw, setPw] = useState(''), [busy, setBusy] = useState(false);
  if (!on) return <Btn icon="trash-outline" kind="ghost" t="刪除帳戶" onPress={() => setOn(true)} />;
  const go = () => confirm('真係要刪除帳戶？帖子、私訊、購物車、卡冊、收藏、牌組同評價會即刻冇晒，救唔返。', '永久刪除', async () => {
    setBusy(true);
    try { if (await deleteAccount(pw)) { await signOut(true); forgetAll(); ['contact', 'mykeys', 'alertsOf'].forEach((k) => save(k, null)); toast('帳戶已經刪除'); } else toast('密碼唔啱'); }
    catch (e) { oops('操作唔成功', e); } finally { setBusy(false); setPw(''); }
  });
  return (
    <View style={[st.panel, { borderColor: C.up }]}>
      <T s={16} b>永久刪除帳戶</T>
      <Hint style={{ lineHeight: 18 }}>會刪走所有關於你嘅資料。已確認嘅成交價會留低做參考，但唔會再同你有任何關連。想留底，可以先撳「下載我嘅資料」。</Hint>
      <Field label="密碼（用電郵連結登入、冇設定密碼嘅可以留空）" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn t="取消" style={{ flex: 1 }} onPress={() => setOn(false)} /><Btn kind="primary" t="永久刪除" style={{ flex: 1 }} busy={busy} onPress={go} /></View>
    </View>
  );
}

// 回報問題：唔使登入。由出錯視窗入嚟就幫手填埋錯誤內容（params.text）
export function Report({ navigation, route }) {
  useS();
  const ins = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const [v, setV] = useState(route.params?.text || ''), [busy, setBusy] = useState(false);
  const go = async () => {
    if (v.trim().length < 5) return toast('請寫最少 5 個字');
    setBusy(true);
    try {
      await api('rpc/send_feedback', { p_body: v.trim(), p_page: `App ${S.gameId}`, p_device: `App ${app.expo.version} ${Platform.OS} ${Platform.Version} ${Math.round(width)}×${Math.round(height)}` });
      toast('多謝回報，我哋收到喇'); navigation.goBack();
    } catch (e) { oops('傳送唔到', e); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Field label="發生咩事？" value={v} onChangeText={setV} multiline maxLength={1000} placeholder="例如：喺 One Piece 撳放帖之後冇反應" />
        <Hint style={{ lineHeight: 18 }}>會一齊傳送你嘅會員編號（有登入先有）、手機系統版本、畫面大細同 App 版本，等我哋搵到原因。唔好寫密碼或者電話。</Hint>
        <Btn kind="primary" t="傳送" busy={busy} onPress={go} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const Panel = ({ t, children }) => <View style={st.panel}><T s={16} b>{t}</T>{children}</View>;
export default function Settings({ navigation }) {
  useS();
  const ins = useSafeAreaInsets(), phone = useColorScheme() === 'dark' ? 'dark' : 'light', u = user();
  useEffect(() => { loadInfo().catch(() => {}); }, [u?.id]);
  const line = (k, v) => <View style={{ flexDirection: 'row', gap: 12 }}><T c={C.muted} style={{ width: 64 * fs() }}>{k}</T><T style={{ flex: 1 }} selectable>{v}</T></View>;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 16, paddingBottom: ins.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Panel t="會員">
          {u ? <>{line('會員編號', CH.info.no ? `M${CH.info.no}` : '…')}{line('登入 ID', u.name)}{line('電郵', u.email)}<Info key={[u.id, CH.info.nickname, CH.info.phone, CH.info.area].join('|')} /><DmNotify /></>
            : <><Hint style={{ lineHeight: 18 }}>登入之後可以放帖、私訊賣家，購物車、卡冊、收藏同牌組會跟住帳號。</Hint><Btn kind="primary" t="登入／註冊" onPress={() => navigation.navigate('Login')} /></>}
        </Panel>
        {u ? <Panel t="交易"><Trading /></Panel> : null}
        {u ? <Panel t="登入同保安"><Password /><Email /><Others /></Panel> : null}
        <Panel t="背景色">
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
        </Panel>
        <Panel t="顯示">
          <View><Hint style={{ marginBottom: 5 }}>字體大細</Hint><Seg value={S.size} onChange={setSize} opts={Object.entries(SIZES)} /></View>
          <Select label="顯示貨幣" value={S.cur} onChange={setCur} opts={Object.entries(CUR_NAME).map(([k, t]) => [k, `${t} ${CURRENCIES[k]}`])} />
        </Panel>
        <Panel t="我玩開嘅遊戲">
          <Hint style={{ lineHeight: 18 }}>揀咗嘅會排喺選單最前，主頁亦淨係顯示佢哋（其他撳一下就出返）。唔揀就全部顯示。</Hint>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(GAMES).map(([k, g]) => {
              const on = S.games.includes(k);
              return (
                <Pressable key={k} onPress={() => pickGame(k)} accessibilityRole="checkbox" accessibilityLabel={g.short} accessibilityState={{ checked: on }} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: on ? C.price : C.line, backgroundColor: on ? C.panel2 : 'transparent' }}>
                  {on ? <Icon n="checkmark" s={15} c={C.price} /> : null}<T s={13} b={on} c={on ? C.price : C.text}>{g.short}</T>
                </Pressable>
              );
            })}
          </View>
        </Panel>
        {u ? null : <StampDemo />}{/* 登入咗就喺「交易」嗰格 */}
        <Btn icon="chatbox-ellipses-outline" t="回報問題" onPress={() => navigation.navigate('Report')} />
        {u ? <MyData /> : null}
        {u ? <Btn icon="log-out-outline" t="登出" onPress={() => confirm('登出呢部手機？', '登出', () => signOut().then(() => toast('已登出')))} /> : null}
        <Btn kind="ghost" icon="shield-checkmark-outline" t="私隱政策" onPress={() => open(`${SITE}/privacy/`)} />
        {u ? <DeleteAccount /> : null}
        {TEST ? <HumanTest /> : null}
        <Hint style={{ textAlign: 'center' }}>版本 {app.expo.version}</Hint>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
