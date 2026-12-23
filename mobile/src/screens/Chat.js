// 私訊：對話列表（Chats）同一個對話（Chat）
import { useEffect, useState } from 'react';
import { AppState, FlatList, KeyboardAvoidingView, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../config';
import { useS } from '../store';
import { user } from '../auth';
import { blockChat, CH, loadChats, readChat, sendChat } from '../chat';
import { afterSheet, Btn, Empty, Hint, Icon, NO_OUTLINE, Sheet, st, T } from '../ui';
import { oops, toast } from '../toast';
import { ChatDeals } from '../deals';
import { ME } from '../me';
import { confirm } from './Listing';

const p2 = (n) => String(n).padStart(2, '0');
const when = (t) => { const d = new Date(t), hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`; return d.toDateString() === new Date().toDateString() ? hm : `${d.getDate()}/${d.getMonth() + 1} ${hm}`; };

export default function Chats({ navigation }) {
  useS();
  const [busy, setBusy] = useState(true), [err, setErr] = useState('');
  const load = () => { setBusy(true); setErr(''); loadChats().catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  useEffect(load, [user()?.id]);
  if (!user()) return <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, gap: 14, justifyContent: 'center' }}><T s={18} b style={{ textAlign: 'center' }}>登入之後先可以睇訊息</T><Btn kind="primary" t="登入／註冊" onPress={() => navigation.navigate('Login')} /></View>;
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={CH.list} keyExtractor={(c) => c.id} refreshing={busy} onRefresh={load}
      ListHeaderComponent={
        <Pressable onPress={() => navigation.navigate('Follows')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderColor: C.line, backgroundColor: C.panel }}>
          <Icon n="people-outline" /><T style={{ flex: 1 }}>追蹤緊 {ME.todo.follow.length} 個賣家</T>
          {ME.todo.news ? <View style={{ backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 8 }}><T s={12} b c="#fff">{ME.todo.news} 個新帖</T></View> : null}<Icon n="chevron-forward" s={15} c={C.muted} />
        </Pressable>}
      ListEmptyComponent={busy ? null : err ? <Empty t={`載入唔到訊息：${err}`} retry={load} /> : <Empty t="未有訊息。喺交易帖撳「私訊賣家」就可以開始傾。" />}
      renderItem={({ item: c }) => (
        <Pressable onPress={() => navigation.navigate('Chat', { id: c.id, name: c.name })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderColor: C.line }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center' }}><T s={17} b>{c.name[0].toUpperCase()}</T></View>
          <View style={{ flex: 1, gap: 2 }}><T s={15} b numberOfLines={1}>{c.name}</T><T s={13} c={C.muted} numberOfLines={1}>{c.blocked ? '已封鎖' : (c.mine ? '你：' : '') + c.last}</T></View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}><Hint>{when(c.at)}</Hint>{c.n && !c.blocked ? <View style={{ backgroundColor: C.accent, borderRadius: 10, minWidth: 20, paddingHorizontal: 6, alignItems: 'center' }}><T s={12} b c="#fff">{c.n}</T></View> : null}</View>
        </Pressable>
      )} />
  );
}

// params：id（未傳過訊息就冇）、listing（由邊個帖開始）、name、draft
export function Chat({ route, navigation }) {
  useS();
  const ins = useSafeAreaInsets();
  const [id, setId] = useState(route.params.id), [name, setName] = useState(route.params.name), [no, setNo] = useState(route.params.no), [msgs, setMsgs] = useState(route.params.id ? null : []), [blocked, setBlocked] = useState(false);
  const [text, setText] = useState(route.params.draft || ''), [busy, setBusy] = useState(false), [menu, setMenu] = useState(false), [err, setErr] = useState('');
  const load = async (c = id) => { const r = await readChat(c); setMsgs(r.msgs); setBlocked(r.blocked); setName(r.name); setNo(r.no); setErr(''); };
  // 開住就每 5 秒更新
  useEffect(() => {
    if (!id) return;
    load().then(loadChats).catch((e) => setErr(e.message));
    const t = setInterval(() => { if (AppState.currentState === 'active') load().catch(() => {}); }, 5000);
    return () => { clearInterval(t); loadChats().catch(() => {}); };
  }, [id]);
  useEffect(() => { navigation.setOptions({ title: no && name !== `M${no}` ? `${name} · M${no}` : name, headerRight: () => (id ? <Btn kind="ghost" icon="ellipsis-vertical" label="更多" onPress={() => setMenu(true)} /> : null) }); }, [name, no, id, C.bg]);
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const c = await sendChat(id, route.params.listing, body);
      setText('');
      if (id) await load(c); else setId(c);
    } catch (e) { oops('傳唔到訊息', e); } finally { setBusy(false); }
  };
  const block = (on, report) => {
    setMenu(false);
    const go = async () => { try { await blockChat(id, on, report); toast(report ? '多謝檢舉' : on ? '已封鎖' : '已解除封鎖'); await load(); } catch (e) { oops('操作唔成功', e); } };
    if (!on) return go();
    afterSheet(() => confirm(report ? '檢舉並封鎖對方？我哋會睇返呢個對話。' : '封鎖對方？之後大家都傳唔到訊息，你可以隨時解除。', report ? '檢舉' : '封鎖', go));
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <ChatDeals chat={id} tick={msgs?.at(-1)?.id} />
      {!msgs ? <View style={{ flex: 1 }}><Empty busy={!err} t={err ? `載入唔到訊息：${err}` : '載入緊…'} retry={err ? () => load().catch((e) => setErr(e.message)) : null} /></View>
        : !msgs.length ? <View style={{ flex: 1 }}><Empty t="傳第一個訊息，問下對方仲有冇貨、點樣交收。" /></View>
          : <FlatList inverted style={{ flex: 1 }} data={[...msgs].reverse()} keyExtractor={(m) => String(m.id)} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled"
            renderItem={({ item: m }) => (
              <View style={{ alignSelf: m.me ? 'flex-end' : 'flex-start', maxWidth: '82%', alignItems: m.me ? 'flex-end' : 'flex-start', gap: 3 }}>
                <View style={{ backgroundColor: m.me ? '#c22a2a' : C.panel2, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9 }}><T s={15} c={m.me ? '#fff' : C.text} style={{ lineHeight: 21 }} selectable>{m.t}</T></View>
                <Hint s={11}>{when(m.at)}</Hint>
              </View>
            )} />}
      <View style={{ padding: 10, paddingBottom: ins.bottom + 10, gap: 6, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bar }}>
        {blocked ? <Btn t="解除封鎖" onPress={() => block(false)} /> : (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextInput value={text} onChangeText={setText} multiline maxLength={1000} placeholder="輸入訊息" placeholderTextColor={C.muted} accessibilityLabel="輸入訊息" style={[st.input, NO_OUTLINE, { flex: 1, maxHeight: 150, paddingTop: 11, paddingBottom: 11 }]} />
            <Btn kind="primary" t="傳送" busy={busy} disabled={!text.trim()} onPress={send} />
          </View>
        )}
        <Hint s={11}>本 App 唔會代收錢。唔好喺私訊俾人密碼、驗證碼或者信用卡資料。</Hint>
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)} title={name}>
        <Btn t={blocked ? '解除封鎖' : '封鎖'} onPress={() => block(!blocked)} />
        <Btn t="檢舉並封鎖" onPress={() => block(true, true)} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}
