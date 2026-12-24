import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { C } from '../config';
import { card, langLabel, money, nameOf } from '../store';
import { ago, closeListing, COND, CONTACT, contactLink, isMine, itemsOf, photoUrls, refreshMarket, reportListing, revealContact, updateListing } from '../market';
import { picked, pickSeller } from '../cart';
import { dmDraft, startChat } from '../chat';
import { Btn, CardImg, confirm, Field, Hint, open, Rar, Sheet, st, T, Tag } from '../ui';
import { oops, toast } from '../toast';
import { DealSheet, Rep } from '../deals';
import { dealOf } from '../own';
import { user } from '../auth';
import { follows, ME, toggleFollow } from '../me';

export { confirm };
const REASONS = [['fake', '假帖或者騙案'], ['price', '價錢明顯唔真實'], ['spam', '洗版、重複放帖'], ['bad', '內容或者相片不當'], ['other', '其他']];
export const needUser = (msg, nav, go) => { if (user()) return go(); toast(msg); nav.navigate('Login'); return null; };

// 一個交易帖。focus：喺卡牌詳情入面，只顯示嗰張卡嘅價錢
export default function Listing({ l, focus, nav }) {
  const [all, setAll] = useState(false), [edit, setEdit] = useState(null), [busy, setBusy] = useState(false), [deal, setDeal] = useState(false), [why, setWhy] = useState(false), [bid, setBid] = useState(null);
  const its = itemsOf(l);
  if (!its.length) return null;
  const sell = l.type === 'sell', multi = its.length > 1, own = isMine(l), dm = l.seller && !own, link = contactLink(l.contactType, l.contact), photos = photoUrls(l);
  const one = focus ? its.find((x) => x.c === focus) : multi ? null : its[0];
  const c = card(its[0].c), total = its.reduce((a, it) => a + (it.p || 0) * it.q, 0);
  const act = async (fn, msg) => {
    setBusy(true);
    try { await fn(); toast(msg); setEdit(null); await refreshMarket(); } catch (e) { oops('操作唔成功', e); } finally { setBusy(false); }
  };
  const saveEdit = () => {
    const p = edit.p.trim() === '' ? null : Number(edit.p), q = Math.round(Number(edit.q));
    if (!multi && p !== null && !(p >= 1 && p <= 100000)) return toast('價錢要係 1 至 100000');
    if (!multi && p === null && sell) return toast('請填售價');
    if (!multi && !(q >= 1 && q <= 99)) return toast('張數要係 1 至 99');
    act(() => updateListing(l, { p_note: edit.n.trim() || null, ...(multi ? {} : { p_price: p, p_qty: q }) }), '已更新，有效期重新計 30 日');
  };
  const left = own && l.expiresAt ? Math.max(0, Math.ceil((new Date(l.expiresAt) - Date.now()) / 864e5)) : null; // 仲有幾多日過期
  const stat = l.mine && ME.stats[l.id];
  const follow = async () => { setBusy(true); try { await toggleFollow(l.seller, l.id); } finally { setBusy(false); } };
  const offer = () => {
    const p = Number(bid);
    if (!(p >= 1 && p <= 100000)) return toast('請填 1 至 100000');
    setBid(null); startChat(nav, l, dmDraft(l, focus, p));
  };
  const deal1 = (it) => { const d = dealOf(l, it); return d ? <View style={[st.tag, { backgroundColor: C.ok }]}><T s={11} b c={C.dark ? '#000' : '#fff'}>平過卡舖 {d}%</T></View> : null; };
  // 揀呢個賣家嘅卡入購物車
  const pick = (ids, small) => {
    if (!sell || own) return null;
    const on = picked(l, ids), t = on ? '✓ 已喺購物車' : ids.length > 1 ? '全部加入購物車' : '加入購物車';
    return small ? <Btn icon={on ? 'checkmark' : 'cart-outline'} label={t} kind={on ? undefined : 'cart'} disabled={on} onPress={() => pickSeller(l, ids)} style={{ width: 44, paddingHorizontal: 0 }} /> : <Btn icon={on ? undefined : 'cart-outline'} t={t} kind={on ? undefined : 'cart'} disabled={on} onPress={() => pickSeller(l, ids)} />;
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
    <View style={[st.panel, { borderLeftWidth: 4, borderLeftColor: sell ? C.ok : '#4a90e2' }, focus && { backgroundColor: C.panel2 }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {!focus && !multi ? <Pressable onPress={() => nav.push('Card', { id: c.id })} accessibilityRole="button" accessibilityLabel={nameOf(c)}><CardImg c={c} lang={l.lang} style={{ width: 72 }} /></Pressable> : null}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            <View style={[st.tag, { backgroundColor: sell ? C.ok : '#2468b0' }]}><T s={11} b c={sell && C.dark ? '#000' : '#fff'}>{sell ? '出售' : '徵求'}</T></View>
            {!focus && !multi ? <><Hint>{c.number}</Hint><Rar r={c.rarity} /></> : null}
            <Tag t={langLabel(l.lang)} />{multi ? <Tag t={`多卡帖（共 ${its.length} 款）`} /> : null}
          </View>
          {!focus && !multi ? <T b numberOfLines={1}>{nameOf(c)}</T> : null}
          {one ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}><T s={18} b c={C.price}>{one.p ? money(one.p) : '價錢可議'} <Hint>× {one.q} 張</Hint></T>{deal1(one)}</View> : <T s={18} b c={C.price}>{total ? `合共 ${money(total)}` : '價錢可議'}</T>}
          <Hint style={{ lineHeight: 18 }}>{[l.condition && COND[l.condition], l.area && `📍${l.area}`, l.nickname || '匿名', l.no && `M${l.no}`, ago(l.createdAt)].filter(Boolean).join(' · ')}</Hint>
          <Rep l={l} />
          {l.note ? <T s={13}>{l.note}</T> : null}
          {left != null ? <Hint>仲有 {left} 日過期</Hint> : null}
          {stat ? <Hint>{stat[0]} 次瀏覽 · {stat[1]} 個人查詢</Hint> : null}
        </View>
      </View>
      {multi && !focus ? <View>{(all ? its : its.slice(0, 3)).map(line)}{its.length > 3 ? <Btn kind="ghost" t={all ? '收起' : `睇晒 ${its.length} 款`} onPress={() => setAll(!all)} /> : null}</View> : null}
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {photos.map((u, i) => <Pressable key={u} onPress={() => open(u)} accessibilityRole="imagebutton" accessibilityLabel={`賣家相片 ${i + 1}`}><Image source={u} style={{ width: 84, height: 84, borderRadius: 8, backgroundColor: C.panel2 }} contentFit="cover" /></Pressable>)}
        </ScrollView>
      ) : null}
      {photos.length && l.no && !own ? <Hint>相片水印應該係 M{l.no}，唔同就可能係偷相</Hint> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {dm ? <Btn kind="primary" icon="chatbubble-ellipses" t={sell ? '私訊賣家' : '私訊買家'} onPress={() => startChat(nav, l, dmDraft(l, focus))} /> : null}
        {dm && sell ? <Btn t="出價" onPress={() => needUser('私訊要先登入', nav, () => setBid(''))} /> : null}
        {link ? <Btn kind={dm ? undefined : 'primary'} t={`聯絡 ${CONTACT[l.contactType]}`} onPress={() => open(link)} /> : l.contactType === 'dm' ? null : !l.contact ? <Btn t={`顯示 ${CONTACT[l.contactType]}`} onPress={() => needUser('睇聯絡方法要先登入', nav, () => revealContact(l).catch((e) => toast(e.message)))} /> : <T s={13} selectable>{CONTACT[l.contactType]}：{l.contact}</T>}
        {pick(focus ? [focus] : its.map((it) => it.c))}
        {own ? <Btn t="修改" onPress={() => setEdit({ p: l.price == null ? '' : String(l.price), q: String(l.qty), n: l.note || '' })} /> : null}
        {left != null && left <= 7 ? <Btn t="續期 30 日" busy={busy} onPress={() => act(() => updateListing(l), '已更新，有效期重新計 30 日')} /> : null}
        {own ? <Btn t="已成交／落架" busy={busy} onPress={() => (user() && l.mine ? setDeal(true) : confirm('確定將呢個帖標為已成交／落架？', '落架', () => act(() => closeListing(l), '已落架')))} />
          : <>
            {sell && l.seller ? <Btn kind="ghost" t={follows(l.seller) ? '✓ 追蹤緊' : '＋ 追蹤賣家'} disabled={busy} onPress={() => needUser('追蹤賣家要先登入', nav, follow)} /> : null}
            <Btn kind="ghost" t="檢舉" busy={busy} onPress={() => needUser('檢舉要先登入', nav, () => setWhy(true))} />
          </>}
      </View>
      <Sheet visible={why} onClose={() => setWhy(false)} title="檢舉呢個帖">
        <Hint style={{ lineHeight: 18 }}>揀返原因。有 3 個唔同嘅會員檢舉，個帖就會自動隱藏。</Hint>
        {REASONS.map(([k, t]) => <Btn key={k} t={t} onPress={() => { setWhy(false); act(() => reportListing(l, k), '多謝檢舉'); }} />)}
      </Sheet>
      {own ? <DealSheet l={l} visible={deal} onClose={() => setDeal(false)} /> : null}
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="修改帖子" footer={<Btn kind="primary" t="儲存" busy={busy} onPress={saveEdit} />}>
        {multi ? null : <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1.6 }} label={sell ? '售價 HK$' : '預算 HK$（可留空）'} value={edit?.p ?? ''} onChangeText={(p) => setEdit((x) => ({ ...x, p }))} keyboardType="decimal-pad" />
          <Field style={{ flex: 1 }} label="張數" value={edit?.q ?? ''} onChangeText={(q) => setEdit((x) => ({ ...x, q }))} keyboardType="number-pad" maxLength={2} />
        </View>}
        <Field label="備註（可留空）" value={edit?.n ?? ''} onChangeText={(n) => setEdit((x) => ({ ...x, n }))} maxLength={200} multiline />
        <Hint>儲存之後，有效期會重新計 30 日。</Hint>
      </Sheet>
      <Sheet visible={bid != null} onClose={() => setBid(null)} title="出價" footer={<Btn kind="primary" t="寫好訊息" onPress={offer} />}>
        <Field label="你想出幾錢？（HK$）" value={bid ?? ''} onChangeText={setBid} keyboardType="decimal-pad" autoFocus />
        <Hint>會幫你寫好訊息，你睇過先再撳傳送。</Hint>
      </Sheet>
    </View>
  );
}
