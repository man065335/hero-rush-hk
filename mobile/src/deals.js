// 成交紀錄同評價：帖主「已成交」視窗、私訊同成交紀錄嘅確認同互評、卡頁成交紀錄、賣家評價（規則同網站 js/deals.js 一致；資料庫：supabase/deals.sql）
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { C } from './config';
import { card, emit, gameData, langLabel, money, nameOf, onGameLoaded, S } from './store';
import { api, closeListing, COND, dropPhotos, itemsOf, refreshMarket } from './market';
import { CH, loadChats } from './chat';
import { refreshMe } from './me';
import { Btn, Check, confirm, Field, Hint, Select, Sheet, st, T } from './ui';
import { oops, toast } from './toast';

const ERR = { 'no reply yet': '你哋仲未喺私訊傾過（要雙方都傳過訊息），所以記唔到成交', 'already pending': '呢個帖已經有一單等緊對方確認', 'bad items': '請檢查張數同成交價（張數唔可以多過帖入面寫嘅）', 'too many deals': '今日記得太多，請聽日再試', 'no deal': '呢單成交已經處理咗', 'not your listing': '搵唔到呢個帖，請重新整理' };
const say = (e) => oops('操作唔成功', ERR[e.message] || e.message);

// ---------- 賣家評價 ----------
const R = { rep: {} }; // { seller 編號: [好評, 差評] }
export const loadRep = () => api('rpc/market_rep', {}).then((r) => { R.rep = r; emit(); }).catch(() => {});
onGameLoaded(loadRep);
const Mark = ({ good }) => <T s={13} b c={good ? C.ok : C.up}>{good ? '👍 好評' : '👎 差評'}</T>;
export function Rep({ l }) {
  const r = l.seller && R.rep[l.seller], [list, setList] = useState(null);
  if (!r) return null;
  const open = () => api('rpc/seller_notes', { p_seller: l.seller }).then(setList).catch(() => toast('載入唔到評價，請再試'));
  return (
    <>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`評價：${r[0]} 個好評，${r[1]} 個差評`} hitSlop={8} style={{ alignSelf: 'flex-start', backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}><T s={12}>👍 {r[0]}{r[1] ? ` · 👎 ${r[1]}` : ''}</T></Pressable>
      <Sheet visible={!!list} onClose={() => setList(null)} title={`${l.nickname || '匿名'} 嘅評價`}>
        {(list || []).map((x, i) => <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }}><Mark good={x.good} /><T s={13} style={{ flex: 1 }}>{x.note || ''}</T><Hint>{x.d}</Hint></View>)}
      </Sheet>
    </>
  );
}

// ---------- 卡牌詳情：玩家成交紀錄 ----------
export function CardDeals({ id }) {
  const [l, setL] = useState([]), g = S.gameId, lang = S.lang;
  useEffect(() => { let live = true; setL([]); api('rpc/card_deals', { p_game: g, p_card: id, p_lang: lang }).then((r) => live && setL(r)).catch(() => {}); return () => { live = false; }; }, [g, id, lang]);
  if (!l.length) return null;
  return (
    <View style={[st.panel, { gap: 2 }]}>
      <T s={16} b style={{ marginBottom: 4 }}>玩家成交紀錄</T>
      {l.map((x, i) => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderTopWidth: 1, borderColor: C.line }}><Hint style={{ width: 82 }}>{x.d}</Hint><T b c={C.price} style={{ flex: 1 }}>{money(x.p)}</T><Hint>{x.q} 張 · {COND[x.cond] || '不註明'}</Hint></View>)}
      <Hint style={{ marginTop: 6 }}>由買賣雙方喺本站確認，實際價錢只供參考。</Hint>
    </View>
  );
}

// ---------- 帖主：已成交／落架 ----------
export function DealSheet({ l, visible, onClose }) {
  const [who, setWho] = useState('?'), [rows, setRows] = useState([]), [keep, setKeep] = useState(false), [busy, setBusy] = useState(false);
  const chats = CH.list.filter((c) => !c.blocked), on = !!who && who !== '?';
  useEffect(() => {
    if (!visible) return;
    setWho(chats.length ? '?' : ''); setKeep(false); // 要自己揀，免得想落架嗰陣唔小心記低咗成交
    setRows(itemsOf(l).map((it) => ({ c: it.c, max: it.q, q: String(it.q), p: it.p ? String(it.p) : '' })));
    loadChats().catch(() => {});
  }, [visible]);
  const upd = (c, v) => setRows((x) => x.map((r) => (r.c === c ? { ...r, ...v } : r)));
  const go = async () => {
    const items = rows.map((r) => ({ c: r.c, q: Math.round(Number(r.q)), p: Number(r.p) })).filter((x) => x.q > 0);
    if (on && (!items.length || items.some((x) => !(x.p >= 1)))) return toast('請填張數同成交價');
    setBusy(true);
    try {
      if (on) await api('rpc/deal_create', { p_chat: who, p_listing: l.id, p_items: items, p_close: !keep }).then(() => keep || dropPhotos(l)); else await closeListing(l);
      onClose(); toast(on ? '已記低，等對方喺私訊確認' : '已落架');
      await refreshMarket();
    } catch (e) { say(e); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="已成交／落架" footer={<Btn kind="primary" t={on ? '記低成交' : '落架'} disabled={who === '?'} busy={busy} onPress={go} />}>
      <Select label="同邊個成交" value={who} onChange={setWho} placeholder="揀返對方…" opts={[...chats.map((c) => [c.id, `${c.name}（${c.last.slice(0, 16)}）`]), ['', '唔係經站內私訊成交，或者唔賣喇']]} />
      {on ? rows.map((r) => (
        <View key={r.c} style={{ gap: 6 }}>
          <T s={13} b numberOfLines={1}>{card(r.c).number} {nameOf(card(r.c))}（{langLabel(l.lang)}）</T>
          <View style={{ flexDirection: 'row', gap: 10 }}><Field style={{ flex: 1 }} label={`張數（最多 ${r.max}）`} value={r.q} onChangeText={(q) => upd(r.c, { q })} keyboardType="number-pad" maxLength={2} /><Field style={{ flex: 1.5 }} label="每張成交價 HK$" value={r.p} onChangeText={(p) => upd(r.c, { p })} keyboardType="decimal-pad" maxLength={8} /></View>
        </View>
      )) : null}
      {on ? <Check t="仲有得賣，保留呢個帖" value={keep} onChange={setKeep} /> : null}
      {on ? <Hint style={{ lineHeight: 18 }}>對方會收到私訊，確認咗先會變成公開成交紀錄（只顯示價錢同日期，唔會顯示你哋係邊個），之後可以互相評價。</Hint> : null}
    </Sheet>
  );
}

// ---------- 確認同互評（私訊同成交紀錄共用）----------
const lineOf = (d) => d.items.map((i) => { const c = gameData(d.game)?.byId?.get(i.c); return `${i.q}× ${c ? `${c.number} ${(d.lang === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || ''}` : i.c} HK$${i.p}`; }).join('、');
export const sumOf = (d) => d.items.reduce((a, i) => a + i.p * i.q, 0);
export const canRate = (d) => d.status === 'ok' && !d.mine && d.who !== null; // who = null：對方已經刪除帳戶
export function DealBody({ d, done }) { // done：做完重新載入
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const act = async (fn, body, msg) => { setBusy(true); try { await api(`rpc/${fn}`, body); toast(msg); if (fn === 'deal_rate') { setNote(''); loadRep(); } } catch (e) { say(e); } finally { setBusy(false); done(); refreshMe(true); } };
  return (
    <>
      <T s={14} b>{d.status === 'ok' ? '✓ 已成交' : d.ask ? '對方記低咗呢單成交，啱唔啱？' : '等緊對方確認成交'}</T><T s={13}>{lineOf(d)}</T>
      {d.ask ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind="primary" t="啱，確認成交" busy={busy} style={{ flex: 1.6 }} onPress={() => act('deal_answer', { p_deal: d.id, p_ok: true }, '已確認，可以評價對方')} />
          <Btn t="唔啱" disabled={busy} style={{ flex: 1 }} onPress={() => confirm('話對方知呢單成交資料唔啱？', '唔啱', () => act('deal_answer', { p_deal: d.id, p_ok: false }, '已通知對方'))} />
        </View>
      ) : null}
      {canRate(d) ? (
        <View style={{ gap: 8 }}>
          <Field value={note} onChangeText={setNote} maxLength={60} placeholder="一句評語（可留空，會公開）" accessibilityLabel="一句評語（可留空，會公開）" />
          <View style={{ flexDirection: 'row', gap: 8 }}>{[[true, '👍 好評'], [false, '👎 差評']].map(([good, t]) => <Btn key={t} t={t} disabled={busy} style={{ flex: 1 }} onPress={() => act('deal_rate', { p_deal: d.id, p_good: good, p_note: note }, '多謝評價')} />)}</View>
        </View>
      ) : null}
      {d.mine ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}><Hint>你俾咗</Hint><Mark good={d.mine.good} />{d.got ? <><Hint>· 對方俾你</Hint><Mark good={d.got.good} />{d.got.note ? <Hint>「{d.got.note}」</Hint> : null}</> : <Hint>· 對方未評價</Hint>}</View> : null}
    </>
  );
}
export function ChatDeals({ chat, tick }) { // tick：有新訊息就變，先再問一次
  const [l, setL] = useState([]);
  const load = () => (chat ? api('rpc/chat_deals', { p_chat: chat }).then((r) => setL(r.filter((d) => d.status !== 'no').slice(0, 2))).catch(() => {}) : null);
  useEffect(() => { load(); }, [chat, tick]);
  return l.map((d) => <View key={d.id} style={{ margin: 10, marginBottom: 0, padding: 12, gap: 8, borderWidth: 1, borderColor: C.gold, borderRadius: 12, backgroundColor: C.panel }}><DealBody d={d} done={load} /></View>);
}
