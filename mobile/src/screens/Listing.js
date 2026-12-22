import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { C } from '../config';
import { card, langLabel, money, nameOf } from '../store';
import { ago, closeListing, COND, CONTACT, contactLink, isMine, itemsOf, photoUrls, refreshMarket, reportListing, revealContact, updatePrice } from '../market';
import { picked, pickSeller } from '../cart';
import { dmDraft, startChat } from '../chat';
import { Btn, CardImg, Field, Hint, open, Rar, Sheet, st, T, Tag } from '../ui';
import { toast } from '../toast';
import { DealSheet, Rep } from '../deals';
import { user } from '../auth';

export const confirm = (msg, yes, onYes, onNo) => (Platform.OS === 'web' ? (window.confirm(msg) ? onYes() : onNo?.())
  : Alert.alert('', msg, [{ text: '取消', style: 'cancel', onPress: onNo }, { text: yes, style: 'destructive', onPress: onYes }], { cancelable: false }));

const REASONS = [['fake', '假帖或者騙案'], ['price', '價錢明顯唔真實'], ['spam', '洗版、重複放帖'], ['bad', '內容或者相片不當'], ['other', '其他']];
export const needUser = (msg, nav, go) => { if (user()) return go(); toast(msg); nav.navigate('Login'); return null; };

// 一個交易帖。focus：喺卡牌詳情入面，只顯示嗰張卡嘅價錢
export default function Listing({ l, focus, nav }) {
  const [all, setAll] = useState(false), [edit, setEdit] = useState(null), [busy, setBusy] = useState(false), [deal, setDeal] = useState(false), [why, setWhy] = useState(false);
  const its = itemsOf(l);
  if (!its.length) return null;
  const sell = l.type === 'sell', multi = its.length > 1, own = isMine(l), dm = l.seller && !own, link = contactLink(l.contactType, l.contact), photos = photoUrls(l);
  const one = focus ? its.find((x) => x.c === focus) : multi ? null : its[0];
  const c = card(its[0].c), total = its.reduce((a, it) => a + (it.p || 0) * it.q, 0);
  const act = async (fn, msg) => {
    setBusy(true);
    try { await fn(); toast(msg); setEdit(null); await refreshMarket(); } catch (e) { toast('操作失敗：' + e.message); } finally { setBusy(false); }
  };
  const savePrice = () => {
    const p = edit.trim() === '' ? null : Number(edit);
    if (p !== null && !(p >= 1 && p <= 100000)) return toast('價錢要係 1 至 100000');
    if (p === null && sell) return toast('請填售價');
    act(() => updatePrice(l, p), '已更新，有效期重新計 30 日');
  };
  // 揀呢個賣家嘅卡入購物車
  const pick = (ids, small) => {
    if (!sell || own) return null;
    const on = picked(l, ids), t = on ? '✓ 已喺購物車' : ids.length > 1 ? '全部加入購物車' : '加入購物車';
    return small ? <Btn icon={on ? 'checkmark' : 'cart-outline'} label={t} disabled={on} onPress={() => pickSeller(l, ids)} style={{ width: 44, paddingHorizontal: 0 }} /> : <Btn icon={on ? undefined : 'cart-outline'} t={t} disabled={on} onPress={() => pickSeller(l, ids)} />;
  };
  const line = (it) => {
    const x = card(it.c);
    return (
      <View key={it.c} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Pressable onPress={() => nav.push('Card', { id: it.c })} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 }}>
        <CardImg c={x} lang={l.lang} style={{ width: 34, borderRadius: 3 }} />
        <T s={13} numberOfLines={1} style={{ flex: 1 }}>{it.q}× {x.number} {nameOf(x)}</T><T s={13} b c={C.price}>{it.p ? money(it.p) : '可議'}</T>
      </Pressable>{pick([it.c], true)}
      </View>
    );
  };
  return (
    <View style={[st.panel, { borderLeftWidth: 4, borderLeftColor: sell ? C.accent : '#338ced' }, focus && { backgroundColor: C.panel2 }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {!focus && !multi ? <Pressable onPress={() => nav.push('Card', { id: c.id })} accessibilityRole="button" accessibilityLabel={nameOf(c)}><CardImg c={c} lang={l.lang} style={{ width: 72 }} /></Pressable> : null}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            <View style={[st.tag, { backgroundColor: sell ? C.accent : '#2468b0' }]}><T s={11} b c="#fff">{sell ? '出售' : '徵求'}</T></View>
            {!focus && !multi ? <><Hint>{c.number}</Hint><Rar r={c.rarity} /></> : null}
            <Tag t={langLabel(l.lang)} />{multi ? <Tag t={`多卡帖（${its.length} 款）`} /> : null}
          </View>
          {!focus && !multi ? <T b numberOfLines={1}>{nameOf(c)}</T> : null}
          {one ? <T s={18} b c={C.price}>{one.p ? money(one.p) : '價錢可議'} <Hint>× {one.q} 張</Hint></T> : <T s={18} b c={C.price}>{total ? `合共 ${money(total)}` : '價錢可議'}</T>}
          <Hint style={{ lineHeight: 18 }}>{[l.condition && COND[l.condition], l.area && `📍${l.area}`, l.nickname || '匿名', ago(l.createdAt)].filter(Boolean).join(' · ')}</Hint>
          <Rep l={l} />
          {l.note ? <T s={13}>{l.note}</T> : null}
        </View>
      </View>
      {multi && !focus ? <View>{(all ? its : its.slice(0, 3)).map(line)}{its.length > 3 ? <Btn kind="ghost" t={all ? '收起' : `睇晒 ${its.length} 款`} onPress={() => setAll(!all)} /> : null}</View> : null}
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {photos.map((u, i) => <Pressable key={u} onPress={() => open(u)} accessibilityRole="imagebutton" accessibilityLabel={`賣家相片 ${i + 1}`}><Image source={u} style={{ width: 84, height: 84, borderRadius: 8, backgroundColor: C.panel2 }} contentFit="cover" /></Pressable>)}
        </ScrollView>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {dm ? <Btn kind="primary" icon="chatbubble-ellipses" t={sell ? '私訊賣家' : '私訊買家'} onPress={() => startChat(nav, l, dmDraft(l, focus))} /> : null}
        {link ? <Btn kind={dm ? undefined : 'primary'} t={`聯絡 ${CONTACT[l.contactType]}`} onPress={() => open(link)} /> : l.contactType === 'dm' ? null : !l.contact ? <Btn t={`顯示 ${CONTACT[l.contactType]}`} onPress={() => needUser('睇聯絡方法要先登入', nav, () => revealContact(l).catch((e) => toast(e.message)))} /> : <T s={13} selectable>{CONTACT[l.contactType]}：{l.contact}</T>}
        {pick(focus ? [focus] : its.map((it) => it.c))}
        {own && !multi ? <Btn t="改價" onPress={() => setEdit(l.price == null ? '' : String(l.price))} /> : null}
        {own ? <Btn t="已成交／落架" busy={busy} onPress={() => (user() && l.mine ? setDeal(true) : confirm('確定將呢個帖標為已成交／落架？', '落架', () => act(() => closeListing(l), '已落架')))} />
          : <Btn kind="ghost" t="檢舉" busy={busy} onPress={() => needUser('檢舉要先登入', nav, () => setWhy(true))} />}
      </View>
      <Sheet visible={why} onClose={() => setWhy(false)} title="檢舉呢個帖">
        <Hint style={{ lineHeight: 18 }}>揀返原因。有 3 個唔同嘅會員檢舉，個帖就會自動隱藏。</Hint>
        {REASONS.map(([k, t]) => <Btn key={k} t={t} onPress={() => { setWhy(false); act(() => reportListing(l, k), '多謝檢舉'); }} />)}
      </Sheet>
      {own ? <DealSheet l={l} visible={deal} onClose={() => setDeal(false)} /> : null}
      <Sheet visible={edit != null} onClose={() => setEdit(null)} title="改價" footer={<Btn kind="primary" t="儲存" busy={busy} onPress={savePrice} />}>
        <Field label={sell ? '新售價（HK$）' : '新預算（HK$，留空即可議）'} value={edit ?? ''} onChangeText={setEdit} keyboardType="decimal-pad" autoFocus />
      </Sheet>
    </View>
  );
}
