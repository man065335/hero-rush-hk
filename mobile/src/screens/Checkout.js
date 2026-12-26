// 結算：按賣家分開，逐個聯絡；未揀賣家嘅卡按遊戲放帖（一個帖只可以屬於一隻遊戲）。mode = want（結算）／sell（放售）
import { useEffect, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { money, S, switchGame, useS } from '../store';
import { CONTACT, contactLink, revealContact } from '../market';
import { needUser } from './Listing';
import { cardOf, cartRows, cartSum, delCart, marketOk, needGames, plain, priceOf, sellerOf, titleOf } from '../cart';
import { startChat } from '../chat';
import { Btn, Empty, Hint, open, Rar, st, T, Tag } from '../ui';
import { toast } from '../toast';

export default function Checkout({ route, navigation }) {
  useS();
  const ins = useSafeAreaInsets(), [busy, setBusy] = useState('');
  useEffect(needGames, [S.cart, S.gameId]);
  const mode = route.params?.mode || 'want', sell = mode === 'sell', l = cartRows(), rest = plain(l);
  if (!l.length) return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty t="購物車係空嘅" /></View>;
  if (!sell && l.some((r) => r.l && !marketOk(r.g))) return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty busy t="載入緊賣家資料…" /></View>;
  const by = new Map(), gone = [];
  if (!sell) l.filter((r) => r.l).forEach((r) => {
    const s = sellerOf(r);
    if (!s) return gone.push(r);
    const k = s.post.seller || s.post.id;
    if (!by.has(k)) by.set(k, { k, post: s.post, rows: [] });
    by.get(k).rows.push(r);
  });
  const ver = (r) => GAMES[r.g].langs[sellerOf(r)?.post.lang];
  const msg = (rows) => ['你好，我喺「TCG單卡格價網」見到你放售，想買：',
    ...rows.map((r) => { const c = cardOf(r), p = priceOf(r); return `${r.q}× ${GAMES[r.g].short} ${c?.number || r.c} ${c?.rarity || ''} ${titleOf(r)}（${ver(r)}）${p ? ' ' + money(p * r.q) : ''}`; }),
    `合共 ${money(cartSum(rows))}`, '請問仲有冇貨？點樣交收？'].join('\n');
  const talk = (g) => {
    const link = contactLink(g.post.contactType, g.post.contact);
    open(link.startsWith('https://wa.me/') ? `${link.split('?')[0]}?text=${encodeURIComponent(msg(g.rows))}` : link);
  };
  const post = async (g) => {
    setBusy(g);
    if (g !== S.gameId) await switchGame(g);
    setBusy('');
    if (!S.g) return toast('載入唔到資料，請檢查網絡再試');
    navigation.navigate('Post', { from: 'list', type: mode });
  };
  const line = (r) => {
    const p = priceOf(r), c = cardOf(r);
    return (
      <View key={r.g + r.c + (r.l || '')} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderColor: C.line }}>
        <View style={{ flex: 1, gap: 3 }}>
          <T s={13} numberOfLines={2}>{r.q}× {titleOf(r)}</T>
          <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{c?.number || r.c}</Hint><Rar r={c?.rarity} /><Tag t={GAMES[r.g].short} />{ver(r) ? <Tag t={ver(r)} /> : null}</View>
        </View>
        <T b c={C.price}>{p ? money(p * r.q) : '暫無報價'}</T>
      </View>
    );
  };
  const head = (t, sub, rows) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><T s={16} b style={{ flex: 1 }}>{t}{sub ? <Hint>  {sub}</Hint> : null}</T><T s={16} b c={C.price}>{money(cartSum(rows))}</T></View>
  );
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: ins.bottom + 24 }}>
      <Hint style={{ lineHeight: 19 }}>{sell ? '一個帖只可以放一隻遊戲嘅卡，請逐隻遊戲放。' : '逐個賣家聯絡，確認有貨同交收方式。本 App 唔會代收錢，賣家要收到你嘅訊息先知。'}</Hint>
      {[...by.values()].map((g) => {
        const link = contactLink(g.post.contactType, g.post.contact);
        return (
          <View key={g.k} style={st.panel}>
            {head(`賣家：${g.post.nickname || '匿名'}`, g.post.area && `📍${g.post.area}`, g.rows)}
            <View>{g.rows.map(line)}</View>
            {link || g.post.contactType === 'dm' || !g.post.contact ? null : <T s={13} selectable>{CONTACT[g.post.contactType]}：{g.post.contact}</T>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {g.post.seller ? <Btn kind="primary" icon="chatbubble-ellipses" t="私訊賣家" onPress={() => startChat(navigation, g.post, msg(g.rows).slice(0, 1000))} /> : null}
              {link ? <Btn kind={g.post.seller ? undefined : 'primary'} t={`聯絡 ${CONTACT[g.post.contactType]}`} onPress={() => talk(g)} /> : g.post.contactType !== 'dm' && !g.post.contact ? <Btn t={`顯示 ${CONTACT[g.post.contactType]}`} onPress={() => needUser('睇聯絡方法要先登入', navigation, () => revealContact(g.post).catch((e) => toast(e.message)))} /> : null}
              <Btn icon="share-outline" t="分享訊息" onPress={() => Share.share({ message: msg(g.rows) }).catch(() => {})} />
              <Btn kind="ghost" t="已聯絡，移出購物車" onPress={() => delCart(g.rows)} />
            </View>
          </View>
        );
      })}
      {gone.length ? <View style={st.panel}><T s={16} b>賣家已落架</T><View>{gone.map(line)}</View><Btn t="移除" onPress={() => delCart(gone)} /></View> : null}
      {[...new Set(rest.map((r) => r.g))].map((g) => {
        const rows = rest.filter((r) => r.g === g);
        return <View key={g} style={st.panel}>{head(sell ? GAMES[g].short : '未揀賣家', sell ? '' : GAMES[g].short, rows)}<View>{rows.map(line)}</View><Btn kind="primary" busy={busy === g} t={sell ? '放售' : '放帖徵求'} onPress={() => post(g)} /></View>;
      })}
      <T s={16} b style={{ textAlign: 'right' }}>合共 <T s={18} b c={C.price}>{money(cartSum(sell ? rest : l))}</T></T>
    </ScrollView>
  );
}
