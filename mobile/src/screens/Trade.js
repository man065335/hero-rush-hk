import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { C } from '../config';
import { best, card, deckRows, money, nameOf, qtyOf, S, setSellList, switchGame, useS, addSell } from '../store';
import { isMine, itemsOf, refreshMarket } from '../market';
import { Btn, CardImg, Check, Empty, Field, Hint, Qty, Seg, st, T } from '../ui';
import { toast } from '../toast';
import Header from './Header';
import Listing, { confirm } from './Listing';

function Cart({ nav }) {
  const l = S.sellList.filter((r) => card(r.c));
  const total = l.reduce((a, r) => a + (r.p || best(r.c)?.price || 0) * r.q, 0);
  const upd = (id, p) => setSellList(S.sellList.map((r) => (r.c === id ? { ...r, ...p } : r)));
  const fromDeck = () => { const rows = deckRows(); rows.forEach((r) => addSell(r.c.id, r.q)); toast(rows.length ? `已由牌組加入 ${rows.length} 款` : '牌組未有卡牌'); };
  return (<>
    <FlatList data={l} keyExtractor={(r) => r.c} contentContainerStyle={{ padding: 12, gap: 8 }} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={{ flexDirection: 'row', gap: 8 }}><Btn t="由牌組加入" onPress={fromDeck} style={{ flex: 1 }} /><Btn t="清空" disabled={!l.length} onPress={() => confirm('清空購物車？', '清空', () => setSellList([]))} style={{ flex: 1 }} /></View>}
      ListEmptyComponent={<Empty t="購物車係空嘅。喺比價撳卡圖上面嘅購物車掣，將卡放入嚟，再一次過徵求或者放售。" />}
      renderItem={({ item: r }) => {
        const c = card(r.c), b = best(r.c);
        return (
          <View style={[st.panel, { flexDirection: 'row', alignItems: 'center' }]}>
            <Pressable onPress={() => nav.navigate('Card', { id: c.id })} accessibilityRole="button" accessibilityLabel={nameOf(c)}><CardImg c={c} style={{ width: 54 }} /></Pressable>
            <View style={{ flex: 1, gap: 6 }}>
              <Hint>{c.number} {c.rarity}</Hint><T b s={13} numberOfLines={1} style={{ marginRight: 30 }}>{nameOf(c)}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Qty q={r.q} min={1} onChange={(q) => upd(r.c, { q })} />
                <Field style={{ flex: 1, maxWidth: 140 }} accessibilityLabel="你的單價 HK$" keyboardType="decimal-pad" defaultValue={r.p ? String(r.p) : ''} placeholder={b ? `參考 ${b.price}` : 'HK$'} onEndEditing={(e) => upd(r.c, { p: Number(e.nativeEvent.text) || null })} />
              </View>
            </View>
            <Btn icon="trash-outline" kind="ghost" label="移除" style={{ position: 'absolute', top: 2, right: 0 }} onPress={() => setSellList(S.sellList.filter((x) => x.c !== r.c))} />
          </View>
        );
      }} />
    {l.length ? (
      <View style={{ padding: 12, gap: 10, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bar }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T>共 {l.length} 款、{l.reduce((a, r) => a + r.q, 0)} 張</T><T b c={C.price}>{money(total)}</T></View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn kind="primary" t="結算（放帖徵求）" style={{ flex: 2 }} onPress={() => nav.navigate('Post', { from: 'list', type: 'want' })} />
          <Btn t="放售" style={{ flex: 1 }} onPress={() => nav.navigate('Post', { from: 'list', type: 'sell' })} />
        </View>
      </View>) : null}
  </>);
}

export default function Trade({ navigation, route }) {
  useS();
  const [tab, setTab] = useState('feed'), [type, setType] = useState(''), [q, setQ] = useState(''), [deckOnly, setDeckOnly] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab); }, [route.params]);
  const all = (S.g?.listings || []).filter((l) => itemsOf(l).length), mine = all.filter(isMine), k = q.trim().toLowerCase();
  const list = tab === 'mine' ? mine : all.filter((l) => (!type || l.type === type) && (!deckOnly || itemsOf(l).some((it) => qtyOf(it.c)))
    && (!k || `${itemsOf(l).map((it) => card(it.c)._q).join(' ')} ${l.area || ''} ${l.nickname || ''}`.toLowerCase().includes(k)));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header />
      <Seg style={{ margin: 12, marginBottom: 0 }} value={tab} onChange={setTab} opts={[['feed', `最新帖子 ${all.length}`], ['mine', `我的帖子 ${mine.length}`], ['list', `購物車 ${S.sellList.length}`]]} />
      {!S.g ? <Empty busy={S.loading} t={S.loading ? '載入緊…' : S.error} retry={S.error ? () => switchGame(S.gameId, true) : null} /> : tab === 'list' ? <Cart nav={navigation} /> : (
        <FlatList data={list} keyExtractor={(l) => l.id} renderItem={({ item }) => <Listing l={item} nav={navigation} />} contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 90 }} keyboardShouldPersistTaps="handled"
          refreshing={busy} onRefresh={async () => { setBusy(true); await refreshMarket(); setBusy(false); }}
          ListHeaderComponent={tab === 'feed' ? (
            <View style={{ gap: 8 }}>
              <Seg value={type} onChange={setType} opts={[['', '全部'], ['sell', '出售'], ['want', '徵求']]} />
              <Field accessibilityLabel="搜尋帖子" value={q} onChangeText={setQ} placeholder="搜尋卡名、編號、地區、賣家" />
              <Check t="只顯示我牌組入面嘅卡" value={deckOnly} onChange={setDeckOnly} />
            </View>) : null}
          ListEmptyComponent={S.g.marketError ? <Empty t={S.g.marketError} retry={refreshMarket} /> : <Empty t={tab === 'mine' ? '你未有帖子。登入之後撳右下角「放帖」。' : k || type || deckOnly ? '搵唔到符合條件嘅帖子' : '暫時未有帖子。做第一個放帖嘅人啦！'} />}
          ListFooterComponent={<Hint style={{ lineHeight: 18, marginTop: 6 }}>本 App 只提供刊登及配對，交易由買賣雙方自行聯絡進行。建議面交或使用有保障的付款方式，小心騙徒。</Hint>} />
      )}
      {S.g && tab !== 'list' ? <Btn kind="primary" icon="add" t="放帖" onPress={() => navigation.navigate('Post', { type: 'sell' })} style={{ position: 'absolute', right: 14, bottom: 14, borderRadius: 26, minHeight: 52, paddingHorizontal: 20, elevation: 6 }} /> : null}
    </View>
  );
}
