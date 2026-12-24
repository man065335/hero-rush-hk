import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { C } from '../config';
import { boxUnit, buyPrice, cheapestBox, emit, filterCards, fs, game, langLabel, money, nameOf, qtyOf, S, sealedSets, setListMode, setCode, setQty, setTitle, switchGame, useS } from '../store';
import { addCart } from '../cart';
import { Btn, CardImg, Check, Empty, Hint, Icon, NO_OUTLINE, Pic, Price, Rar, Select, Sheet, st, T, Tag } from '../ui';
import { toast } from '../toast';
import Header from './Header';

const F0 = { q: '', set: '', rar: '', shop: '', sort: 'num', buy: '', priced: false, watch: false };
const addDeck = (c) => { setQty(c.id, qtyOf(c.id) + 1); toast(`已加入牌組：${nameOf(c)}`); };

// v（狀態版本）只係用嚟令價錢、收藏改咗之後重畫
const Buy = ({ p }) => (p ? <T s={12} b c={C.ok}>卡舖收 {money(p)}</T> : null);
// 同一卡號同罕貴度但係異圖版（官方冇用 ★ 分開）
const Alt = ({ c }) => (/_p\d+$/i.test(c.id) && !/★/.test(c.rarity) ? <Tag t="異畫" /> : null);
const GridCard = memo(function GridCard({ c, w, nav, q, buy }) {
  const round = { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' };
  return (
    <View style={{ width: w, backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: q ? C.gold : C.line, overflow: 'hidden' }}>
      <Pressable onPress={() => nav.navigate('Card', { id: c.id })} accessibilityRole="button" accessibilityLabel={`${c.number} ${nameOf(c)}`}>
        <CardImg c={c} style={{ width: '100%', borderRadius: 0 }} />
        <View style={{ padding: 9, gap: 3, minHeight: 104 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Hint>{c.number}</Hint><Rar r={c.rarity} /><Alt c={c} /></View>
          <T s={13} b numberOfLines={2}>{nameOf(c)}</T>
          <Price id={c.id} /><Buy p={buy} />
        </View>
      </Pressable>
      <View style={{ position: 'absolute', top: 6, right: 6, gap: 6 }}>
        <Pressable onPress={() => addDeck(c)} accessibilityRole="button" accessibilityLabel="加入牌組" style={[round, { backgroundColor: C.accent }]}><Icon n="add" s={22} c="#fff" /></Pressable>
        <Pressable onPress={() => addCart(c.id)} accessibilityRole="button" accessibilityLabel="加入購物車" style={[round, { backgroundColor: '#1f7a48' }]}><Icon n="cart-outline" s={20} c="#fff" /></Pressable>
      </View>
      {q ? <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: C.gold, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2 }}><T s={12} b c="#000">×{q}</T></View> : null}
    </View>
  );
});
const ListCard = memo(function ListCard({ c, nav, q, buy }) {
  return (
    <Pressable onPress={() => nav.navigate('Card', { id: c.id })} accessibilityRole="button" accessibilityLabel={`${c.number} ${nameOf(c)}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }}>
      <CardImg c={c} style={{ width: 52 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{c.number}</Hint><Rar r={c.rarity} /><Alt c={c} />{q ? <T s={12} b c={C.price}>×{q}</T> : null}</View>
        <T s={13} b numberOfLines={1}>{nameOf(c)}</T><Price id={c.id} s={15} /><Buy p={buy} />
      </View>
      <Btn icon="add" kind="primary" label="加入牌組" onPress={() => addDeck(c)} />
    </Pressable>
  );
});

function Boxes({ nav }) {
  const list = sealedSets();
  if (!list.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9, paddingBottom: 10 }}>
      {list.map(([id, s]) => {
        const b = cheapestBox(s);
        return (
          <Pressable key={id} onPress={() => nav.navigate('Box', { set: id })} accessibilityRole="button" accessibilityLabel={`${id} 盒價`} style={{ width: 188, flexDirection: 'row', gap: 9, backgroundColor: C.panel, borderRadius: 11, borderWidth: 1, borderColor: C.line, padding: 8 }}>
            {s.img ? <Pic u={s.img} style={{ width: 50, height: 54, borderRadius: 5, backgroundColor: '#fff' }} contentFit="contain" /> : <Icon n="cube" s={40} c={C.muted} />}
            <View style={{ flex: 1 }}>
              <T s={13} b>{setCode(id)}{b.region === 'overseas' ? <Hint s={11}>  海外</Hint> : b.inStock ? null : <Hint s={11}>  缺貨</Hint>}</T><Hint s={11} numberOfLines={1}>{setTitle(id)}</Hint>
              <T s={12} b c={C.price} numberOfLines={1}>{boxUnit(s)} {money(b.price)}</T>
              {s.packsPerBox ? <Hint s={11} numberOfLines={1}>每包約 {money(b.price / s.packsPerBox)}</Hint> : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default function Market({ navigation }) {
  const v = useS();
  const { width } = useWindowDimensions();
  const [f, setF] = useState(F0), [sheet, setSheet] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  useEffect(() => { setF(F0); }, [S.gameId]);
  const df = useDeferredValue(f);
  const res = useMemo(() => (S.g ? filterCards(df) : { list: [], priced: 0 }), [df, v]);
  const rows = S.mode === 'list';
  const cols = rows ? 1 : Math.max(2, Math.floor((width - 14) / 200));
  const w = (width - 24 - (cols - 1) * 10) / cols;
  const showBuy = (id) => (df.buy || df.sort === 'buy' ? buyPrice(id, df.buy) : 0), buyers = S.g?.buy?.shops || [];
  const on = [f.set, f.rar, f.shop, f.buy, f.sort !== 'num', f.priced, f.watch, S.stock, S.overseas].filter(Boolean).length;
  const reset = () => { setF({ ...F0, q: f.q }); S.stock = S.overseas = false; emit(); };
  const shops = S.g ? Object.values(S.g.shops) : [];
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header />
      <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 10, paddingHorizontal: 12 }}>
        <View style={[st.input, { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 23 }]}>
          <Icon n="search" s={17} c={C.muted} />
          <TextInput value={f.q} onChangeText={(q) => set({ q })} placeholder="搜尋卡名、編號或系列" placeholderTextColor={C.muted} accessibilityLabel="搜尋卡名、編號或系列" returnKeyType="search" autoCorrect={false} style={[{ flex: 1, color: C.text, fontSize: 15 * fs(), padding: 0, minWidth: 0 }, NO_OUTLINE]} />
          {f.q ? <Pressable onPress={() => set({ q: '' })} hitSlop={10} accessibilityRole="button" accessibilityLabel="清除搜尋"><Icon n="close-circle" s={18} c={C.muted} /></Pressable> : null}
          {game().scan ? <Pressable onPress={() => navigation.navigate('Scan')} hitSlop={10} accessibilityRole="button" accessibilityLabel="影相加卡"><Icon n="camera-outline" s={23} /></Pressable> : null}
        </View>
        <Btn icon={rows ? 'grid' : 'list'} label={rows ? '格仔顯示' : '列表顯示'} onPress={() => setListMode(rows ? 'grid' : 'list')} />
        <Btn icon="options" label="篩選" t={on ? String(on) : ''} kind={on ? 'primary' : ''} onPress={() => { Keyboard.dismiss(); setSheet(true); }} />
      </View>
      {!S.g ? <Empty busy={S.loading} t={S.loading ? '載入緊卡表同價錢…' : S.error} retry={S.error ? () => switchGame(S.gameId, true) : null} /> : (
        <FlatList key={cols + S.mode + S.gameId} data={res.list} extraData={v} numColumns={cols} keyExtractor={(c) => c.id} columnWrapperStyle={cols > 1 ? { gap: 10 } : undefined}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 20, gap: rows ? 0 : 10 }}
          renderItem={({ item }) => (rows ? <ListCard c={item} nav={navigation} q={qtyOf(item.id)} buy={showBuy(item.id)} v={v} /> : <GridCard c={item} w={w} nav={navigation} q={qtyOf(item.id)} buy={showBuy(item.id)} v={v} />)}
          initialNumToRender={6} maxToRenderPerBatch={8} windowSize={7} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          ListHeaderComponent={<View><Boxes nav={navigation} /><Hint style={{ marginBottom: 2 }}>{res.list.length} 張卡（{res.priced} 張有{langLabel(S.lang)}報價）{game().noShops && !res.priced ? '香港暫時未見有卡舖喺網上賣呢隻遊戲嘅單卡，可以參考原盒價同玩家放售。' : ''}</Hint></View>}
          ListEmptyComponent={<Empty t="搵唔到符合條件嘅卡" />} />
      )}
      <Sheet visible={sheet} onClose={() => setSheet(false)} title="篩選"
        footer={<View style={{ flexDirection: 'row', gap: 10 }}><Btn t="重設" onPress={reset} style={{ flex: 1 }} /><Btn t={`睇 ${res.list.length} 張卡`} kind="primary" onPress={() => setSheet(false)} style={{ flex: 2 }} /></View>}>
        <Select label="系列" value={f.set} onChange={(x) => set({ set: x })} opts={[['', '全部系列'], ...(S.g?.sets || []).map(([s, n]) => [s, n && n !== s ? `${setCode(s)} ${n}` : s])]} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Select style={{ flex: 1 }} label="稀有度" value={f.rar} onChange={(x) => set({ rar: x })} opts={[['', '全部稀有度'], ...(S.g?.rars || []).map((r) => [r, r])]} />
          <Select style={{ flex: 1 }} label="排序" value={f.sort} onChange={(x) => set({ sort: x })} opts={[['num', '按編號'], ['low', '價錢：平至貴'], ['high', '價錢：貴至平'], ['sources', '最多報價'], ...(buyers.length ? [['buy', '卡舖收價：貴至平']] : [])]} />
        </View>
        <Select label="卡店" value={f.shop} onChange={(x) => { if (S.g.shops[x]?.region === 'overseas') S.overseas = true; set({ shop: x }); emit(); }} opts={[['', '全部卡店'], ...shops.map((s) => [s.id, s.region === 'overseas' ? `${s.name}（${s.country || '海外'}）` : s.name])]} />
        {buyers.length ? <Select label="卡舖收卡價" value={f.buy} onChange={(x) => set({ buy: x, sort: x ? 'buy' : f.sort === 'buy' ? 'num' : f.sort })} opts={[['', '唔理有冇舖收'], ['*', '有卡舖收'], ...buyers.map((s) => [s.id, `${s.name} 收緊`])]} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <Check t="只顯示有報價" value={f.priced} onChange={(x) => set({ priced: x })} />
          <Check t="只計有貨" value={S.stock} onChange={(x) => { S.stock = x; emit(); }} />
          <Check t="只顯示收藏" value={f.watch} onChange={(x) => set({ watch: x })} />
          <Check t="計埋海外報價" value={S.overseas} onChange={(x) => { S.overseas = x; emit(); }} />
        </View>
      </Sheet>
    </View>
  );
}
