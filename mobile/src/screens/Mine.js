// 「我的」入面嘅清單：成交紀錄、追蹤賣家，同幾個畫面共用嘅一行卡（規則同網站 js/deals.js、js/me.js 一致）
import { useCallback, useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { ensureGame, gameData, money, S, setLang, switchGame, useS } from '../store';
import { api } from '../market';
import { user } from '../auth';
import { canRate, DealBody, sumOf } from '../deals';
import { loadFollows, toggleFollow } from '../me';
import { Btn, CardImg, Empty, Hint, Rar, st, T, Tag } from '../ui';

const two = (n) => String(n).padStart(2, '0');
export const day = (t) => { const d = new Date(t); return d.toDateString() === new Date().toDateString() ? `${two(d.getHours())}:${two(d.getMinutes())}` : `${d.getDate()}/${d.getMonth() + 1}`; };
// 清單有其他遊戲嘅卡：載入嗰啲遊戲嘅卡同價錢。回傳仲未載入嘅
export function useGames(games) {
  const need = [...new Set(games)].filter((g) => GAMES[g] && !gameData(g)).join();
  useEffect(() => { if (need) need.split(',').forEach((g) => ensureGame(g).catch(() => {})); }, [need]);
  return need;
}
// 轉去嗰張卡嘅遊戲同語言，再開卡牌詳情
export function goCard(nav, g, c, l) { if (g !== S.gameId) switchGame(g); if (l !== S.lang) setLang(l); nav.navigate('Card', { id: c }); }
export function CardRow({ nav, g, id, l, tag, sub, right }) {
  const c = gameData(g)?.byId?.get(id);
  return (
    <Pressable onPress={() => goCard(nav, g, id, l)} disabled={!c} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      {c ? <CardImg c={c} lang={l} style={{ width: 54 }} /> : <View style={{ width: 54, aspectRatio: 5 / 7, borderRadius: 6, backgroundColor: C.panel2 }} />}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 5, rowGap: 2, alignItems: 'center' }}><Hint numberOfLines={1}>{c?.number || id}</Hint><Rar r={c?.rarity} />{tag}</View>
        <T b s={13} numberOfLines={1}>{c ? (l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || id : '載入緊…'}</T>{sub ? <Hint numberOfLines={2}>{sub}</Hint> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3, maxWidth: '42%' }}>{right}</View>
    </Pressable>
  );
}
const NeedLogin = ({ nav, t }) => <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, gap: 14, justifyContent: 'center' }}><T s={18} b style={{ textAlign: 'center' }}>{t}</T><Btn kind="primary" t="登入／註冊" onPress={() => nav.navigate('Login')} /></View>;
// 每次返到呢個畫面就重新載入
function useLoad(fn) {
  const [l, setL] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), uid = user()?.id;
  const load = useCallback(async () => { if (!uid) return; setBusy(true); setErr(''); try { setL(await fn()); } catch (e) { setErr(e.message); } finally { setBusy(false); } }, [uid]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return { l, setL, err, busy, load };
}
const Blank = ({ err, load, l, t }) => (err ? <Empty t={`載入唔到：${err}`} retry={load} /> : l ? <Empty t={t} /> : <Empty busy t="載入緊…" />);

// ---------- 成交紀錄：自己買過、賣過嘅全部；等我確認、未評價嘅排先 ----------
const first = (d) => (d.ask ? 0 : canRate(d) ? 1 : 2), allDeals = () => api('rpc/my_deals', {});
export function Deals({ navigation }) {
  useS();
  const ins = useSafeAreaInsets(), { l, err, busy, load } = useLoad(allDeals);
  useGames((l || []).map((d) => d.game));
  if (!user()) return <NeedLogin nav={navigation} t="登入之後先可以睇成交紀錄" />;
  const side = (sell, t) => { const x = l.filter((d) => d.status === 'ok' && d.sell === sell); return <View style={{ flex: 1, gap: 2 }}><Hint>{t} · {x.length} 單</Hint><T s={20} b c={C.price}>{money(x.reduce((a, d) => a + sumOf(d), 0))}</T></View>; };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={ins.top + 56}>
      <FlatList data={[...(l || [])].sort((a, b) => first(a) - first(b))} extraData={S.g} keyExtractor={(d) => d.id} contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: ins.bottom + 24 }} keyboardShouldPersistTaps="handled" refreshing={busy && !!l} onRefresh={load}
        ListHeaderComponent={l?.length ? <View style={[st.panel, { flexDirection: 'row' }]}>{side(false, '買入')}{side(true, '賣出')}</View> : null}
        ListEmptyComponent={<Blank err={err} load={load} l={l} t="未有成交紀錄。放帖賣咗，喺「我的帖子」撳「已成交／落架」揀返對方，雙方確認之後就會記低。" />}
        renderItem={({ item: d }) => (
          <View style={[st.panel, { gap: 8, opacity: first(d) === 2 ? 0.92 : 1, borderColor: first(d) === 2 ? C.line : C.gold }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Tag t={d.sell ? '賣出' : '買入'} /><T b numberOfLines={1} style={{ flex: 1 }}>{d.who || '已刪除嘅會員'}</T><T b c={C.price}>{money(sumOf(d))}</T></View>
            <Hint>{GAMES[d.game]?.short || d.game} · {day(d.at)}</Hint>
            <DealBody d={d} done={load} />
            {d.chat && d.who ? <Btn icon="chatbubble-ellipses-outline" t="打開私訊" onPress={() => navigation.navigate('Chat', { id: d.chat, name: d.who })} /> : null}
          </View>
        )} />
    </KeyboardAvoidingView>
  );
}

// ---------- 追蹤賣家：佢哋最近嘅放售帖 ----------
export function Follows({ navigation }) {
  useS();
  const { l, setL, err, busy, load } = useLoad(loadFollows);
  useGames((l || []).flatMap((f) => f.posts.map((p) => p.g)));
  if (!user()) return <NeedLogin nav={navigation} t="登入之後先可以追蹤賣家" />;
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={l || []} extraData={S.g} keyExtractor={(f) => f.s} contentContainerStyle={{ padding: 12, gap: 10 }} refreshing={busy && !!l} onRefresh={load}
      ListEmptyComponent={<Blank err={err} load={load} l={l} t="未有追蹤賣家。喺放售帖撳「＋ 追蹤賣家」，佢放新帖就會喺信箱提你。" />}
      renderItem={({ item: f }) => (
        <View style={[st.panel, { gap: 10 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}><T s={15} b numberOfLines={1}>{f.name}{f.no && f.name !== `M${f.no}` ? <Hint> M{f.no}</Hint> : null}</T><Hint>{f.n} 個放售帖</Hint></View>
            <Btn kind="ghost" t="取消追蹤" label={`取消追蹤 ${f.name}`} onPress={async () => { if (await toggleFollow(f.s)) setL((x) => x.filter((y) => y.s !== f.s)); }} />
          </View>
          {f.posts.filter((p) => GAMES[p.g] && (!gameData(p.g) || gameData(p.g).byId.has(p.c))).map((p, i) => (
            <CardRow key={i} nav={navigation} g={p.g} id={p.c} l={p.l} sub={GAMES[p.g].short} tag={p.new ? <View style={[st.tag, { backgroundColor: C.accent }]}><T s={10} b c="#fff">新</T></View> : null}
              right={<><T b c={C.price}>{p.k > 1 ? `共 ${p.k} 款` : p.p ? money(p.p) : ''}</T><Hint>{day(p.at)}</Hint></>} />
          ))}
        </View>
      )} />
  );
}
