import { useCallback, useLayoutEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES, SITE } from '../config';
import { clearSeen, favs, game, gameData, money, S, seen, switchGame, unfav, useS } from '../store';
import { signIn, signUp, user } from '../auth';
import { cartRows } from '../cart';
import { ownRows } from '../own';
import { CH } from '../chat';
import { isMine, itemsOf } from '../market';
import { nowOf } from '../mine';
import { ME, refreshMe } from '../me';
import { Btn, Empty, Field, Hint, Icon, open, Seg, st, T } from '../ui';
import { toast } from '../toast';
import Header, { GameSheet } from './Header';
import { confirm } from './Listing';
import { CardRow, day, useGames } from './Mine';

// 等你處理嘅嘢（「我的」同「交易 → 我的帖子」都有）：[數目, 字, 撳落去]，冇就唔顯示
export function Todo({ nav }) {
  if (!user()) return null;
  const { todo } = ME, go = (...a) => () => nav.navigate(...a);
  const chips = [
    [todo.ask, `${todo.ask} 單成交等你確認`, go('Deals')], [todo.rate, `${todo.rate} 單成交未評價`, go('Deals')], [CH.n, `${CH.n} 個未讀訊息`, go('Chats')],
    ...Object.entries(todo.soon).filter(([g]) => GAMES[g]).map(([g, n]) => [n, `${GAMES[g].short}：${n} 個帖 7 日內過期`, () => { if (g !== S.gameId) switchGame(g); nav.navigate('Trade', { tab: 'mine' }); }]),
    [todo.news, `追蹤嘅賣家有 ${todo.news} 個新帖`, go('Follows')],
  ].filter(([n]) => n);
  return chips.length ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {chips.map(([, t, onPress]) => <Pressable key={t} onPress={onPress} accessibilityRole="button" style={{ minHeight: 38, justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: C.gold, backgroundColor: C.panel, paddingHorizontal: 14 }}><T s={13} b>{t} ›</T></Pressable>)}
    </View>) : null;
}
export default function Me({ navigation }) {
  useS();
  const [games, setGames] = useState(false);
  const u = user(), mine = (S.g?.listings || []).filter((l) => isMine(l) && itemsOf(l).length).length;
  const go = (...a) => () => navigation.navigate(...a), todo = u ? ME.todo : { good: 0, bad: 0, ask: 0, rate: 0, news: 0 }, no = CH.info.no;
  useFocusEffect(useCallback(() => { refreshMe(); }, []));
  // 上面四格：圖示＋名＋數目
  const quad = (icon, t, n, onPress, red) => (
    <Pressable key={t} onPress={onPress} accessibilityRole="button" accessibilityLabel={n ? `${t} ${n}` : t} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingHorizontal: 12 }}>
      <Icon n={icon} s={24} /><T s={15} style={{ flex: 1 }} numberOfLines={1}>{t}</T>
      {n ? red ? <View style={{ minWidth: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: C.accent, alignItems: 'center' }}><T s={12} b c="#fff">{n}</T></View> : <T c={C.muted}>{n}</T> : null}
      <Icon n="chevron-forward" s={15} c={C.muted} />
    </Pressable>
  );
  const V = <View style={{ width: 1, marginVertical: 14, backgroundColor: C.line }} />;
  // 下面每組：一行四個圖示掣 [圖示, 名, 數目, 撳落去]
  const panel = (title, list) => (
    <View style={[st.panel, { paddingHorizontal: 6, gap: 6 }]}>
      {title ? <T s={15} b style={{ marginLeft: 8 }}>{title}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {list.map(([icon, t, n, onPress]) => (
          <Pressable key={t} onPress={onPress} accessibilityRole="button" accessibilityLabel={n ? `${t} ${n}` : t} style={{ width: '25%', minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <View><Icon n={icon} s={25} />{n ? <View style={{ position: 'absolute', top: -5, left: 17, minWidth: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.accent, alignItems: 'center' }}><T s={11} b c="#fff">{n}</T></View> : null}</View>
            <T s={12} c={C.muted} numberOfLines={1}>{t}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    <Header />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingTop: 10, gap: 14 }}>
      <Pressable onPress={go(u ? 'Settings' : 'Login')} accessibilityRole="button" style={{ backgroundColor: '#b31217', borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#0004', alignItems: 'center', justifyContent: 'center' }}>{u ? <T s={22} b c="#fff">{u.name[0].toUpperCase()}</T> : <Icon n="person" s={26} c="#fff" />}</View>
        <View style={{ flex: 1 }}><T s={18} b c="#fff" numberOfLines={1}>{u ? u.name : '登入／註冊'}</T><T s={13} c="#ffdcdc">{!u ? '登入之後先可以放帖同私訊' : no ? [`會員編號 M${no}`, todo.good ? `👍 ${todo.good}` : '未有評價', todo.bad && `👎 ${todo.bad}`].filter(Boolean).join(' · ') : '會員資料、更改密碼、登出'}</T></View>
        <Icon n="chevron-forward" c="#fff" />
      </Pressable>
      <Todo nav={navigation} />
      <View style={[st.panel, { padding: 0, gap: 0 }]}><View style={{ flexDirection: 'row' }}>{quad('book-outline', '我的卡冊', ownRows().length, go('Own'))}{V}{quad('camera-outline', '影相加卡', 0, go('Scan'))}</View></View>
      <View style={[st.panel, { padding: 0, gap: 0 }]}>
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line }}>{quad('time-outline', '瀏覽紀錄', 0, go('Seen'))}{V}{quad('albums-outline', '我的牌組', 0, go('Deck'))}</View>
        <View style={{ flexDirection: 'row' }}>{quad('star-outline', '收藏', favs().length, go('Watch'))}{V}{quad('mail-outline', '信箱', CH.n + todo.news, go('Chats'), true)}</View>
      </View>
      {panel('收卡', [['cart-outline', '購物車', cartRows().length, go('Trade', { tab: 'list' })], ['search-outline', '搵卡買', 0, go('Trade', { tab: 'feed' })], ['heart-outline', '徵求卡', 0, go('Post', { type: 'want' })], ['checkbox-outline', '齊卡進度', 0, go('Sets')]])}
      {panel('放卡', [['pricetag-outline', '放售', 0, go('Post', { type: 'sell' })], ['camera-outline', '影相放售', 0, go('Scan', { sell: true })], ['reader-outline', '我的帖子', mine, go('Trade', { tab: 'mine' })], ['receipt-outline', '成交紀錄', todo.ask + todo.rate, go('Deals')]])}
      {panel('', [['swap-horizontal', '切換遊戲', 0, () => setGames(true)], ['settings-outline', '設定', 0, go('Settings')], ['globe-outline', '開網站版', 0, () => open(SITE)]])}
      <Hint style={{ lineHeight: 19 }}>測試版，連去測試場資料庫。{'\n'}價格只供參考，海外價以每日匯率換算，未計運費。{'\n'}卡圖及卡名版權屬 {game().copyright}。本 App 與任何卡店或遊戲公司無關。</Hint>
      <GameSheet visible={games} onClose={() => setGames(false)} />
    </ScrollView>
    </View>
  );
}

// 瀏覽紀錄／收藏：全部遊戲一齊顯示
function CardList({ navigation, rows, empty, fav }) {
  useGames(rows.map((r) => r.g));
  const cut = rows.filter((r) => r.off).length;
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={rows.filter((r) => !gameData(r.g) || gameData(r.g).byId.has(r.c))} extraData={S.g} keyExtractor={(r) => `${r.g}|${r.c}|${r.l}`} contentContainerStyle={{ padding: 12 }} ListEmptyComponent={<Empty t={empty} />}
      ListHeaderComponent={cut ? <T s={13} b c={C.ok} style={{ paddingBottom: 6 }}>有 {cut} 張收藏之後平咗，排咗喺最頂</T> : null}
      renderItem={({ item: r }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }}>
          <CardRow nav={navigation} g={r.g} id={r.c} l={r.l} tag={<Hint>{GAMES[r.g].langs[r.l]}</Hint>} sub={`${GAMES[r.g].short}${fav && r.a ? ` · 跌到 HK$${r.a} 通知` : ''}`}
            right={<>
              {r.now ? <T b c={C.price}>{money(r.now)}</T> : null}
              {r.off ? <T s={12} b c={C.ok} style={{ textAlign: 'right' }}>平咗 {money(r.p - r.now)}（{Math.min(99, Math.max(1, Math.round(r.off * 100)))}%）</T> : null}
              <Hint style={{ textAlign: 'right' }}>{fav && r.p && r.now && r.p !== r.now ? `收藏時 ${money(r.p)}` : day(r.t)}</Hint>
            </>} />
          {fav ? <Pressable onPress={() => unfav(r)} accessibilityRole="button" accessibilityLabel={`取消收藏 ${gameData(r.g)?.byId.get(r.c)?.number || r.c}`} hitSlop={6} style={{ padding: 8 }}><Icon n="star" c={C.price} /></Pressable> : null}
        </View>
      )} />
  );
}
export function Watch({ navigation }) {
  useS();
  // 平得最多嘅排先，其餘照收藏先後
  const rows = favs().map((r) => { const now = nowOf(r); return { ...r, now, off: r.p && now && now < r.p ? 1 - now / r.p : 0 }; }).sort((a, b) => b.off - a.off);
  return <CardList navigation={navigation} rows={rows} fav empty="未有收藏。喺卡牌詳情撳「收藏」，減價會標示俾你睇。" />;
}
export function Seen({ navigation }) {
  useS();
  const rows = seen().filter((r) => GAMES[r.g]).map((r) => ({ ...r, now: nowOf(r) }));
  useLayoutEffect(() => { navigation.setOptions({ headerRight: rows.length ? () => <Btn kind="ghost" t="清除" onPress={() => confirm('清除全部瀏覽紀錄？', '清除', clearSeen)} /> : undefined }); }, [!!rows.length, navigation]);
  return <CardList navigation={navigation} rows={rows} empty="未有紀錄。睇過嘅卡會喺呢度出現。" />;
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
      <ScrollView contentContainerStyle={{ padding: 14, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Seg value={mode} onChange={(m) => { setMode(m); setErr(''); }} opts={[['in', '登入'], ['up', '註冊']]} />
        {msg ? <View style={[st.panel, { borderColor: C.ok }]}><T style={{ lineHeight: 21 }}>{msg}</T></View> : null}
        <Field label={up ? '登入 ID（3–20 個細楷英文、數字或 _）' : '登入 ID 或電郵'} value={id} onChangeText={setId} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
        {up ? <Hint style={{ lineHeight: 18 }}>其他人唔會見到你嘅登入 ID，只會見到暱稱或者會員編號。</Hint> : null}
        <Field label="密碼" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete={up ? 'new-password' : 'current-password'} />
        {up ? <Field label="再輸入一次密碼" value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none" autoComplete="new-password" /> : null}
        {up ? <Field label="電郵（用嚟確認註冊，唔會公開）" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" /> : null}
        {up ? <Pressable onPress={() => open(`${SITE}/privacy/`)} accessibilityRole="link"><Hint>註冊即表示你同意<Hint c={C.info}>私隱政策</Hint>。</Hint></Pressable> : null}
        {err ? <T c={C.up} accessibilityLiveRegion="polite">{err}</T> : null}
        <Btn kind="primary" t={up ? '註冊' : '登入'} busy={busy} onPress={go} />
        <Hint style={{ lineHeight: 18 }}>同網站用同一個帳戶。登入資料會加密存喺呢部手機。</Hint>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
