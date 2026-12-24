import { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, View } from 'react-native';
import { C, GAMES } from '../config';
import { card, deckRows, ensureGame, game, langOf, money, qtyOf, S, switchGame, useS } from '../store';
import { addCart, cardOf, cartCount, cartRows, cartSum, delCart, key, marketOk, needGames, plain, refPrice, sellerCount, sellerOf, setCart, titleOf, updCart } from '../cart';
import { COND, isMine, itemsOf, refreshMarket } from '../market';
import { Btn, CardImg, Check, Empty, Field, Hint, Icon, Qty, Rar, SearchBox, Seg, Select, Sheet, st, T, Tag } from '../ui';
import { dealOf, MATCH } from '../own';
import { countViews, loadStats } from '../me';
import { user } from '../auth';
import { CH, setPaused } from '../chat';
import { toast } from '../toast';
import Header from './Header';
import Listing, { confirm } from './Listing';
import { Todo } from './Me';
import { PickCard } from './Post';

function Cart({ nav }) {
  const [pick, setPick] = useState(false);
  useEffect(needGames, [S.cart, S.gameId]);
  const onGame = async (g) => { try { await ensureGame(g); } catch { toast('載入唔到資料，請檢查網絡再試'); return false; } switchGame(g); return true; };
  const l = cartRows(), rest = plain(l);
  const fromDeck = () => { const rows = deckRows(); rows.forEach((r) => addCart(r.c.id, r.q, true)); toast(rows.length ? `已由牌組加入 ${rows.length} 款` : '牌組未有卡牌'); };
  const openCard = async (r) => { if (r.g !== S.gameId) { switchGame(r.g); } nav.navigate('Card', { id: r.c }); };
  // 淨係得一隻遊戲、又未揀賣家：直接填放帖表格；其他情況去結算頁分開處理
  const go = (mode) => {
    const list = mode === 'sell' ? rest : l;
    if (!list.length) return toast('購物車入面全部係其他賣家嘅卡，冇得放售');
    if (list.every((r) => !r.l && r.g === S.gameId)) nav.navigate('Post', { from: 'list', type: mode }); else nav.navigate('Checkout', { mode });
  };
  return (<>
    <FlatList data={l} keyExtractor={key} contentContainerStyle={{ padding: 12, paddingTop: 10, gap: 8 }} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}><Btn t="由牌組加入" onPress={fromDeck} style={{ flex: 1 }} /><Btn t="清空" disabled={!l.length} onPress={() => confirm('清空購物車？', '清空', () => setCart([]))} style={{ flex: 1 }} /></View>
          <Pressable onPress={() => setPick(true)} accessibilityRole="button" accessibilityLabel="輸入卡名或編號加入" style={[st.input, { minHeight: 44, justifyContent: 'center' }]}><T s={15} c={C.muted}>輸入卡名或編號加入</T></Pressable>
        </View>}
      ListEmptyComponent={<Empty t="購物車係空嘅。喺玩家放售帖撳「加入購物車」揀賣家，或者喺比價撳卡圖上面嘅購物車掣。" />}
      renderItem={({ item: r }) => {
        const c = cardOf(r), s = sellerOf(r), ref = refPrice(r), n = r.l ? 0 : sellerCount(r);
        return (
          <View style={[st.panel, { flexDirection: 'row', alignItems: 'center' }]}>
            <Pressable onPress={() => openCard(r)} accessibilityRole="button" accessibilityLabel={titleOf(r)}>{c ? <CardImg c={c} lang={langOf(r.g)} style={{ width: 54 }} /> : <View style={{ width: 54, aspectRatio: 5 / 7, borderRadius: 6, backgroundColor: C.panel2 }} />}</Pressable>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>{r.g === S.gameId ? null : <Tag t={GAMES[r.g].short} />}<Hint>{c?.number || r.c}</Hint><Rar r={c?.rarity} /></View><T b s={13} numberOfLines={1} style={{ marginRight: 30 }}>{titleOf(r)}</T>
              {r.l ? <T s={12} c={s ? C.ok : C.muted}>{s ? `賣家：${s.post.nickname || '匿名'}（有 ${s.max} 張）` : marketOk(r.g) ? '賣家已落架' : '載入緊賣家資料…'}</T>
                : n ? <T s={13} b c={C.ok} onPress={() => openCard(r)} accessibilityRole="button" style={{ paddingVertical: 4 }}>揀賣家（{n} 個放售）›</T> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Qty q={r.q} min={1} max={s?.max ?? 99} onChange={(q) => updCart(r, { q })} />
                {r.l ? <T s={16} b c={C.price}>{s?.p ? money(s.p) : '—'}</T>
                  : <Field key={`${key(r)}:${r.p}`} style={{ flex: 1, maxWidth: 140 }} accessibilityLabel="你的單價 HK$" keyboardType="decimal-pad" defaultValue={r.p ? String(r.p) : ''} placeholder={ref ? `參考 ${ref}` : 'HK$'} onEndEditing={(e) => updCart(r, { p: Number(e.nativeEvent.text) || null })} />}
              </View>
            </View>
            <Btn icon="trash-outline" kind="ghost" label="移除" style={{ position: 'absolute', top: 2, right: 0 }} onPress={() => delCart([r])} />
          </View>
        );
      }} />
    {l.length ? (
      <View style={{ padding: 12, gap: 10, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bar }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T>共 {l.length} 款、{cartCount(l)} 張</T><T b c={C.price}>{money(cartSum(l))}</T></View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn kind="primary" t="結算" style={{ flex: 2 }} onPress={() => go('want')} />
          <Btn t="放售" style={{ flex: 1 }} onPress={() => go('sell')} />
        </View>
      </View>) : null}
    {S.g ? <PickCard visible={pick} onClose={() => setPick(false)} onGame={onGame} onPick={(id) => addCart(id)} /> : null}
  </>);
}

const low = (l) => Math.min(...itemsOf(l).map((it) => it.p || Infinity)), best = (l) => Math.max(0, ...itemsOf(l).map((it) => dealOf(l, it))), num = (v) => (v === Infinity ? -1 : v);
const LOOK = { itemVisiblePercentThreshold: 30, minimumViewTime: 1000 }; // 停留 1 秒先算睇過
const SORT = { new: ['最新放帖'], low: ['價錢低至高', (a, b) => low(a) - low(b)], high: ['價錢高至低', (a, b) => num(low(b)) - num(low(a))], deal: ['最抵：平過卡舖最多', (a, b) => best(b) - best(a)] };
export default function Trade({ navigation, route }) {
  useS();
  const [tab, setTab] = useState('feed'), [type, setType] = useState(''), [q, setQ] = useState(''), [deckOnly, setDeckOnly] = useState(false), [busy, setBusy] = useState(false);
  const [sort, setSort] = useState('new'), [area, setArea] = useState(''), [lang, setLang] = useState(''), [cond, setCond] = useState(''), [sheet, setSheet] = useState(false), [match, setMatch] = useState('');
  useEffect(() => { setLang(''); }, [S.gameId]);
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab); }, [route.params]);
  useEffect(() => { if (tab === 'mine') loadStats(); }, [tab, S.g?.listings, user()?.id]);
  const refresh = async () => { setBusy(true); await refreshMarket(); setBusy(false); };
  const looked = useRef(({ viewableItems }) => { if (navigation.isFocused()) countViews(viewableItems.map((v) => v.item)); }).current;
  const all = (S.g?.listings || []).filter((l) => itemsOf(l).length), mine = all.filter(isMine), k = q.trim().toLowerCase();
  const areas = [...new Set(all.map((l) => l.area).filter(Boolean))].sort(), hits = Object.entries(MATCH).map(([m, [t, f]]) => [m, t, all.filter(f).length]).filter((x) => x[2]), on = hits.some((x) => x[0] === match) ? match : '';
  const list = tab === 'mine' ? mine : all.filter((l) => (!type || l.type === type) && (!area || l.area === area) && (!lang || l.lang === lang) && (!cond || l.condition === cond) && (!on || MATCH[on][1](l)) && (!deckOnly || itemsOf(l).some((it) => qtyOf(it.c)))
    && (!k || `${itemsOf(l).map((it) => card(it.c)._q).join(' ')} ${l.area || ''} ${l.nickname || ''}`.toLowerCase().includes(k)));
  if (tab !== 'mine' && SORT[sort][1]) list.sort(SORT[sort][1]);
  const langs = Object.entries(game().langs), used = [sort !== 'new', area, lang, cond, deckOnly].filter(Boolean).length;
  const reset = () => { setSort('new'); setArea(''); setLang(''); setCond(''); setDeckOnly(false); };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header />
      <Seg style={{ marginHorizontal: 12, marginTop: 10 }} value={tab} onChange={setTab} opts={[['feed', `最新帖子 ${all.length}`], ['mine', `我的帖子 ${mine.length}`], ['list', `購物車 ${cartRows().length}`]]} />
      {!S.g ? <Empty busy={S.loading} t={S.loading ? '載入緊…' : S.error} retry={S.error ? () => switchGame(S.gameId, true) : null} /> : tab === 'list' ? <Cart nav={navigation} /> : (
        <FlatList key={tab + S.gameId} data={list} keyExtractor={(l) => l.id} renderItem={({ item }) => <Listing l={item} nav={navigation} />} contentContainerStyle={{ padding: 12, paddingTop: 10, gap: 10, paddingBottom: 90 }} keyboardShouldPersistTaps="handled"
          refreshing={busy} onRefresh={refresh} viewabilityConfig={LOOK} onViewableItemsChanged={looked}
          ListHeaderComponent={tab === 'feed' ? (
            <View style={{ gap: 10 }}>
              <Seg value={type} onChange={setType} opts={[['', '全部'], ['sell', '出售'], ['want', '徵求']]} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <SearchBox value={q} onChange={setQ} placeholder="搜尋卡名、編號、地區、賣家" label="搜尋帖子" />
                <Btn icon="options" label="篩選" t={used ? String(used) : ''} kind={used ? 'primary' : ''} onPress={() => { Keyboard.dismiss(); setSheet(true); }} />
              </View>
              {hits.map(([m, t, n]) => <Btn key={m} icon={on === m ? 'checkmark' : undefined} t={t.replace('#', n)} onPress={() => setMatch(on === m ? '' : m)} style={{ borderColor: C.ok }} />)}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: -10 }}><Hint>{list.length} 個帖子</Hint><Pressable onPress={refresh} accessibilityRole="button" accessibilityLabel="重新載入" style={{ width: 44, height: 40, alignItems: 'center', justifyContent: 'center' }}><Icon n="refresh" s={20} c={C.muted} /></Pressable></View>
            </View>) : user() ? (
            <View style={{ gap: 10 }}>
              {CH.info.paused ? <View style={[st.panel, { borderColor: C.gold }]}><T style={{ lineHeight: 21 }}>你暫停緊交易，其他人而家睇唔到你嘅帖。</T><Btn kind="primary" icon="play" t="恢復交易" onPress={() => setPaused(false)} /></View> : null}
              <Todo nav={navigation} />
              <Btn icon="receipt-outline" t="成交紀錄" onPress={() => navigation.navigate('Deals')} />
            </View>) : null}
          ListEmptyComponent={S.g.marketError ? <Empty t={S.g.marketError} retry={() => refreshMarket()} /> : <Empty t={tab === 'mine' ? '你未有帖子。登入之後撳右下角「放帖」。' : k || type || used || on ? '搵唔到符合條件嘅帖子' : '暫時未有帖子。做第一個放帖嘅人啦！'} />}
          ListFooterComponent={<Hint style={{ lineHeight: 18, marginTop: 6 }}>本 App 只提供刊登及配對，交易由買賣雙方自行聯絡進行。建議面交或使用有保障的付款方式，小心騙徒。</Hint>} />
      )}
      <Sheet visible={sheet} onClose={() => setSheet(false)} title="篩選"
        footer={<View style={{ flexDirection: 'row', gap: 10 }}><Btn t="重設" onPress={reset} style={{ flex: 1 }} /><Btn t={`睇 ${list.length} 個帖子`} kind="primary" onPress={() => setSheet(false)} style={{ flex: 2 }} /></View>}>
        <View style={{ flexDirection: 'row', gap: 10 }}><Select style={{ flex: 1 }} label="排序" value={sort} onChange={setSort} opts={Object.entries(SORT).map(([k2, [t]]) => [k2, t])} /><Select style={{ flex: 1 }} label="地區" value={areas.includes(area) ? area : ''} onChange={setArea} opts={[['', '全部地區'], ...areas.map((a) => [a, a])]} /></View>
        <View style={{ flexDirection: 'row', gap: 10 }}>{langs.length > 1 ? <Select style={{ flex: 1 }} label="版本" value={lang} onChange={setLang} opts={[['', '全部版本'], ...langs]} /> : null}<Select style={{ flex: 1 }} label="卡況" value={cond} onChange={setCond} opts={[['', '全部卡況'], ...['mint', 'offcenter', 'binder'].map((x) => [x, COND[x]])]} /></View>
        <Check t="只顯示我牌組入面嘅卡" value={deckOnly} onChange={setDeckOnly} />
      </Sheet>
      {S.g && tab !== 'list' ? <Btn kind="primary" icon="add" t="放帖" onPress={() => navigation.navigate('Post', { type: 'sell' })} style={{ position: 'absolute', right: 14, bottom: 14, borderRadius: 26, minHeight: 52, paddingHorizontal: 20, elevation: 6 }} /> : null}
    </View>
  );
}
