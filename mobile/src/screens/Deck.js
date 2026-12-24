import { useEffect, useState } from 'react';
import { FlatList, Pressable, Share, useWindowDimensions, View } from 'react-native';
import { C } from '../config';
import { clearPrices, deck, deckLink, deckRows, deckText, deleteDeck, game, importDeck, money, nameOf, newDeck, offers, pickDeck, renameDeck, S, setMyPrice, setQty, shopName, switchGame, useS } from '../store';
import { deckMatches } from '../market';
import { Btn, CardImg, Empty, Field, Hint, Qty, Rar, Select, Sheet, st, T } from '../ui';
import { toast } from '../toast';
import Header from './Header';
import { confirm } from './Listing';

// 匯入文字清單
function Import() {
  const [v, setV] = useState('');
  const go = () => {
    if (!v.trim()) return toast('請先貼上牌組清單');
    const { n, bad } = importDeck(v);
    toast(`已匯入 ${n} 行${bad.length ? `，${bad.length} 行無法辨認` : ''}`); setV(bad.join('\n'));
  };
  return <View style={st.panel}><T b s={16}>匯入</T><Field accessibilityLabel="匯入牌組清單" value={v} onChangeText={setV} multiline placeholder={'每行一張：數量 卡號\n例如：4 BP01-001_UR'} autoCorrect={false} autoCapitalize="none" /><Btn t="匯入到目前牌組" onPress={go} /></View>;
}

export default function Deck({ navigation }) {
  useS();
  const { width } = useWindowDimensions();
  const [name, setName] = useState(null);
  useEffect(() => { setName(null); }, [S.activeId, S.gameId]);
  if (!S.g) return <View style={{ flex: 1, backgroundColor: C.bg }}><Header /><Empty busy={S.loading} t={S.loading ? '載入緊…' : S.error} retry={S.error ? () => switchGame(S.gameId, true) : null} /></View>;
  const rows = deckRows(), count = rows.reduce((a, r) => a + r.q, 0), total = rows.reduce((a, r) => a + (r.p ?? 0) * r.q, 0), missing = rows.filter((r) => r.p == null).length;
  // 每間舖有幾多款有貨、合共幾錢
  const per = {};
  rows.forEach((r) => {
    const low = {};
    offers(r.c.id, true).forEach((o) => { low[o.shop] = Math.min(low[o.shop] ?? 1e9, o.price); });
    Object.entries(low).forEach(([s, p]) => { per[s] ||= { have: 0, total: 0 }; per[s].have++; per[s].total += p * r.q; });
  });
  const shops = Object.entries(per).sort((a, b) => b[1].have - a[1].have || a[1].total - b[1].total);
  const m = deckMatches();
  const bulk = (type) => (rows.length ? navigation.navigate('Post', { from: 'deck', type }) : toast('牌組未有卡牌'));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header />
      <FlatList data={rows} keyExtractor={(r) => r.c.id} contentContainerStyle={{ padding: 12, paddingTop: 10, gap: 8, paddingBottom: 30 }} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 10, marginBottom: 4 }}>
            <Select value={S.activeId} onChange={pickDeck} opts={S.decks.map((d) => [d.id, d.name])} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn t="新增" style={{ flex: 1 }} onPress={() => newDeck()} /><Btn t="改名" style={{ flex: 1 }} onPress={() => setName(deck().name)} />
              <Btn t="複製" style={{ flex: 1 }} onPress={() => newDeck(deck().name + ' 副本', deck().cards, deck().prices)} /><Btn t="刪除" style={{ flex: 1 }} onPress={() => confirm(`刪除牌組「${deck().name}」？`, '刪除', deleteDeck)} />
            </View>
            {game().battle ? <Btn kind="primary" icon="game-controller" t="同電腦打（試用）" onPress={() => navigation.navigate('Battle')} /> : null}
            <View style={[st.panel, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
              <View style={{ flexShrink: 1 }}><T b>共 {count} 張／{rows.length} 款</T>{missing ? <Hint>{missing} 款未有價錢</Hint> : null}</View><T s={22} b c={C.price}>{money(total)}</T>
            </View>
            {rows.length ? (
              <>
                <T s={16} b style={{ marginTop: 2 }}>牌組預覽</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {rows.map((r) => (
                    <Pressable key={r.c.id} onPress={() => navigation.navigate('Card', { id: r.c.id })} accessibilityRole="button" accessibilityLabel={`${nameOf(r.c)} ${r.q} 張`} style={{ width: Math.floor((width - 48) / 4) }}>
                      <CardImg c={r.c} style={{ width: '100%' }} />
                      <View style={{ position: 'absolute', right: 4, bottom: 4, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 1, backgroundColor: '#000c' }}><T b c="#fff">×{r.q}</T></View>
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}><T s={16} b>卡牌清單</T>{rows.some((r) => r.custom != null) ? <T s={13} c={C.muted} onPress={() => confirm('將所有自訂單價重設為參考最平價？', '重設', clearPrices)} accessibilityRole="button" style={{ paddingVertical: 6 }}>全部重設為參考價</T> : null}</View>
              </>) : null}
          </View>}
        ListEmptyComponent={<Empty t="牌組未有卡牌。喺比價撳卡圖上面嘅「＋」就會加入嚟。" />}
        renderItem={({ item: r }) => (
          <View style={[st.panel, { flexDirection: 'row', alignItems: 'center' }]}>
            <Pressable onPress={() => navigation.navigate('Card', { id: r.c.id })} accessibilityRole="button" accessibilityLabel={nameOf(r.c)}><CardImg c={r.c} style={{ width: 58 }} /></Pressable>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{r.c.number}</Hint><Rar r={r.c.rarity} /><T b c={C.price} style={{ flex: 1, textAlign: 'right' }}>{money(r.p == null ? null : r.p * r.q)}</T></View>
              <T b s={13} numberOfLines={1}>{nameOf(r.c)}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Qty q={r.q} onChange={(q) => setQty(r.c.id, q)} />
                <Field style={{ flex: 1, maxWidth: 110 }} accessibilityLabel="你的單價 HK$" keyboardType="decimal-pad" defaultValue={r.custom != null ? String(r.custom) : ''} placeholder={r.b ? String(r.b.price) : '自訂'} onEndEditing={(e) => setMyPrice(r.c.id, Number(e.nativeEvent.text))} />
              </View>
            </View>
          </View>
        )}
        ListFooterComponent={rows.length ? (
          <View style={{ gap: 12, marginTop: 8 }}>
            <Hint style={{ lineHeight: 18 }}>右邊係你嘅單價（港幣），留空就用參考最平價。一鍵放帖同分享都會用呢個價。</Hint>
            <View style={st.panel}><T b s={16}>交易區</T>
              <Hint>{m.sell || m.want ? `有 ${m.sell} 個出售帖、${m.want} 個徵求帖涉及你牌組嘅卡` : '暫時未有涉及你牌組嘅帖子'}</Hint>
              <View style={{ flexDirection: 'row', gap: 8 }}><Btn kind="primary" t="一鍵徵求" style={{ flex: 1 }} onPress={() => bulk('want')} /><Btn t="一鍵出售" style={{ flex: 1 }} onPress={() => bulk('sell')} /></View>
            </View>
            {shops.length ? <View style={st.panel}><T b s={16}>邊間舖最齊</T>{shops.map(([s, x]) => <View key={s} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}><T numberOfLines={1} style={{ flex: 1 }}>{shopName(s)}</T><T c={C.muted}>{x.have}/{rows.length} 款 · {money(x.total)}</T></View>)}</View> : null}
            <View style={st.panel}><T b s={16}>分享</T>
              <View style={{ flexDirection: 'row', gap: 8 }}><Btn icon="share-social" t="牌組文字" style={{ flex: 1 }} onPress={() => Share.share({ message: deckText() }).catch(() => {})} /><Btn icon="share-social" t="分享連結" style={{ flex: 1 }} onPress={() => Share.share({ message: deckLink() }).catch(() => {})} /></View>
            </View>
            <Import />
          </View>) : <Import />} />
      <Sheet visible={name != null} onClose={() => setName(null)} title="牌組改名" footer={<Btn kind="primary" t="儲存" onPress={() => { if (name.trim()) renameDeck(name.trim()); setName(null); }} />}>
        <Field value={name ?? ''} onChangeText={setName} maxLength={40} autoFocus accessibilityLabel="牌組名" />
      </Sheet>
    </View>
  );
}
