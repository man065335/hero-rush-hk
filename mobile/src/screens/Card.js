import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { best, boxSets, buys, card, cheapestBox, langLabel, loadEffect, markSeen, money, nameOf, offers, qtyOf, S, setCode, setQty, setTitle, shopName, toggleWatch, useS, watchDrop, wKey } from '../store';
import { isMine, itemsOf } from '../market';
import { addCart } from '../cart';
import { findOwn, quote, sellAdvice, suggest } from '../own';
import { Btn, CardImg, Empty, Field, Hint, open, Pic, Qty, Rar, Sheet, st, T, Tag } from '../ui';
import { toast } from '../toast';
import Chart from './Chart';
import Listing from './Listing';
import { OwnSheet } from './Own';
import { setAlert } from '../alerts';
import { CardDeals } from '../deals';
import { countViews } from '../me';

const verLabel = (v, first) => [v.rarity, v.set !== first.set ? v.set : '', /_p\d+$/i.test(v.id) ? '異畫' : /_r\d+$/.test(v.id) ? '再版' : ''].filter(Boolean).join(' ');

// 一行報價（卡牌詳情同盒價共用）
function Offer({ o, url, tags, best: top }) {
  return (
    <Pressable onPress={() => open(url)} disabled={!url} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line, backgroundColor: top ? '#f5c51814' : 'transparent' }}>
      <View style={{ flex: 1, gap: 3 }}>
        <T numberOfLines={1}>{shopName(o.shop)}</T>
        <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>
          {o.region === 'overseas' ? <Tag t={(S.g.shops[o.shop] || S.g.sealed.shops?.[o.shop])?.country || '海外'} c={C.info} /> : null}{tags}
          <T s={11} c={o.inStock ? C.ok : C.muted}>{o.inStock ? '有貨' : '缺貨'}</T>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <T s={16} b c={C.price}>{o.region === 'overseas' ? '≈' : ''}{money(o.price)}</T>
        {o.cur && o.cur !== 'HKD' ? <Hint s={11}>{o.cur} {o.orig}</Hint> : null}
      </View>
      <T c={C.muted}>{url ? '›' : ' '}</T>
    </Pressable>
  );
}

// 賣俾卡舖定賣俾玩家
function SellBox({ id, want }) {
  const l = buys(id), top = l[0], s = suggest(id, S.lang), left = (x) => (x.left ? `仲收 ${x.left} 張` : '');
  const title = <T s={16} b>賣俾卡舖定賣俾玩家？</T>;
  if (!top) return <View style={st.panel}>{title}<Hint style={{ lineHeight: 19 }}>暫時未有卡舖喺網上公開收呢張卡嘅價錢。可以放售俾玩家，或者直接問卡舖。</Hint></View>;
  const [win, say] = sellAdvice(top.p, s?.p, want);
  const side = (on, t, p, sub) => (
    <View style={{ flex: 1, gap: 2, padding: 10, borderRadius: 10, borderWidth: on ? 2 : 1, borderColor: on ? C.ok : C.line, backgroundColor: C.panel2 }}>
      <Hint>{t}</Hint><T s={20} b c={C.price}>{p}</T><Hint s={11}>{sub}</Hint>
    </View>
  );
  return (
    <View style={st.panel}>
      {title}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {side(win === 'shop', '賣俾卡舖', money(top.p), [top.name, left(top)].filter(Boolean).join(' · '))}
        {side(win === 'player', '賣俾玩家', s ? `約 ${money(s.p)}` : '—', want ? `玩家徵求價 ${money(want)}` : s ? (s.os ? '跟海外參考價' : '放售建議價') : '未有售價')}
      </View>
      <T style={{ lineHeight: 21 }}>{say}</T>
      <View>
        {l.map((x) => (
          <Pressable key={x.id} onPress={() => open(x.url)} accessibilityRole="link" accessibilityLabel={`${x.name} 收卡頁`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line }}>
            <View style={{ flex: 1 }}><T numberOfLines={1}>{x.name}</T>{x.left ? <Hint s={11}>{left(x)}</Hint> : null}</View>
            <T s={16} b c={C.price}>{money(x.p)}</T><T c={C.muted}>›</T>
          </Pressable>
        ))}
      </View>
      <Hint style={{ lineHeight: 18 }}>收卡價係卡舖喺網上公布嘅參考價，以全新無瑕計，實際以舖面驗卡為準。{top.p >= 3000 ? '貴價卡出手前最好問多幾間。' : ''}</Hint>
    </View>
  );
}

// 遊遊亭：條款唔准轉載，所以唔抄佢啲價，只係直接連過去嗰張卡嘅搜尋頁
function Yuyu({ c }) {
  const y = GAMES[S.gameId].yuyu, yen = S.g.fx?.JPY;
  if (!y || S.lang !== 'ja') return null;
  const go = (k) => open(`https://yuyu-tei.jp/${k}/${y}/s/search?search_word=${encodeURIComponent(S.gameId === 'pokemon' ? `${c.localId}/${c.total}` : c.number)}`);
  return (
    <View style={{ gap: 6, marginTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T b style={{ flex: 1 }}>日本遊遊亭</T><Btn t="睇售價" label="遊遊亭售價" onPress={() => go('sell')} /><Btn t="睇買取價" label="遊遊亭買取價" onPress={() => go('buy')} /></View>
      <Hint>喺佢網站直接睇今日價{yen ? `（¥1,000 ≈ ${money(1000 * yen)}）` : ''}</Hint>
    </View>
  );
}

// 減價通知：設定目標價
function AlertSheet({ id, visible, onClose }) {
  const now = quote(S.gameId, id, S.lang)?.p, cur = S.watch[wKey(id)]?.a, [p, setP] = useState('');
  useEffect(() => { if (visible) setP(cur ? String(cur) : now ? String(cut(now, 10)) : ''); }, [visible]);
  const save = async (a) => {
    if (a !== null && !(a >= 0.1 && a <= 1000000)) return toast('請填目標價');
    onClose();
    const ok = await setAlert(id, a);
    toast(a === null ? '已取消減價通知' : ok ? `跌到 HK$${a} 或以下就會通知你` : '手機未准呢個 App 發通知，可以喺手機設定開返');
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="減價通知">
      <T c={C.muted}>{now ? `而家卡舖最平 HK$${now}` : '卡舖暫時未有報價，有價之後先會開始比較'}</T>
      <Field label="跌到呢個價或者以下就通知我（HK$）" value={p} onChangeText={setP} keyboardType="decimal-pad" maxLength={9} />
      {now ? <View style={{ flexDirection: 'row', gap: 8 }}>{[5, 10, 20].map((n) => <Btn key={n} t={`平 ${n}%`} style={{ flex: 1 }} onPress={() => setP(String(cut(now, n)))} />)}</View> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {cur ? <Btn t="取消通知" style={{ flex: 1 }} onPress={() => save(null)} /> : null}
        <Btn t="儲存" kind="primary" style={{ flex: 2 }} onPress={() => save(Math.round(Number(p) * 10) / 10)} />
      </View>
      <Hint style={{ lineHeight: 18 }}>淨係計卡舖有貨價。App 收埋咗之後，手機一日會喺背景查幾次，唔係即時。iPhone 如果掃走咗 App，要再開返先會繼續查。登入咗，目標價會跟住帳號；喺另一部手機改咗，呢部機要開一開 App 先會更新。</Hint>
    </Sheet>
  );
}
const cut = (n, pct) => { const v = n * (1 - pct / 100); return v >= 20 ? Math.round(v) : Math.round(v * 10) / 10; };

export default function Card({ route, navigation }) {
  useS();
  const ins = useSafeAreaInsets();
  const { id } = route.params;
  const c = card(id);
  const [fx, setFx] = useState(''), [own, setOwn] = useState(null), [bell, setBell] = useState(false);
  useEffect(() => {
    let live = true;
    setFx('');
    if (c) { markSeen(id); loadEffect(c).then((t) => live && setFx(t || '')); }
    return () => { live = false; };
  }, [id, S.lang, !!c]);
  // 計邊個帖喺畫面停留咗 1 秒：box = { 捲咗幾多, 畫面高, 帖子欄位置, 每個帖嘅 [位置, 高度] }
  const box = useRef({ y: 0, h: 0, top: 0, at: {} }).current, timer = useRef(0);
  const look = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (navigation.isFocused()) countViews((S.g?.listings || []).filter((l) => { const p = box.at[l.id]; if (!p) return false; const y = box.top + p[0] - box.y; return Math.min(y + p[1], box.h) - Math.max(y, 0) >= p[1] * 0.3; }));
    }, 1000);
  };
  useEffect(() => { box.at = {}; return () => clearTimeout(timer.current); }, [id]);
  if (!c) return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty busy={S.loading} t={S.loading ? '載入緊…' : S.error || '搵唔到呢張卡'} /></View>;
  const b = best(id), all = offers(id, false, true), vers = S.g.cards.filter((v) => v.number === c.number);
  const mine = findOwn(S.gameId, id, S.lang), watched = S.watch[wKey(id)], drop = watchDrop(id);
  const price = (l) => itemsOf(l).find((x) => x.c === id)?.p;
  // 出售由平至貴，之後先到徵求（由高至低）
  const has = S.g.listings.filter((l) => itemsOf(l).some((it) => it.c === id));
  const ls = [...has.filter((l) => l.type === 'sell').sort((x, y) => (price(x) ?? 1e9) - (price(y) ?? 1e9)), ...has.filter((l) => l.type === 'want').sort((x, y) => (price(y) ?? -1) - (price(x) ?? -1))];
  const want = Math.max(0, ...ls.filter((l) => l.type === 'want' && l.lang === S.lang && !isMine(l)).map((l) => price(l) || 0));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 18, paddingBottom: 30 }} scrollEventThrottle={100} onLayout={(e) => { box.h = e.nativeEvent.layout.height; look(); }} onScroll={(e) => { box.y = e.nativeEvent.contentOffset.y; look(); }}>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <CardImg c={c} style={{ width: 132, borderRadius: 8, alignSelf: 'flex-start' }} />
          <View style={{ flex: 1, gap: 6 }}>
            <T s={19} b accessibilityRole="header">{nameOf(c)}</T>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Hint>{c.number}</Hint><Rar r={c.rarity} /></View>
            <Hint>{[c.setNameZh || c.setName || c.set, c.zh, S.lang === 'en' ? c.nameZh : c.nameJa, S.lang === 'en' ? '' : c.nameEn].filter((x, i, l) => x && x !== nameOf(c) && l.indexOf(x) === i).join(' · ')}</Hint>
            <T s={27} b c={C.price}>{money(b?.price)}</T>
            <Hint>{b ? `最平：${shopName(b.shop)}${b.inStock ? '' : '（缺貨）'}` : `暫無${langLabel(S.lang)}公開報價`}</Hint>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Btn icon={mine ? 'checkmark' : 'add'} t={mine ? `我有 ${mine.q} 張` : '我有呢張'} style={{ minHeight: 40, paddingHorizontal: 10 }} onPress={() => setOwn({ g: S.gameId, c: id, l: S.lang })} />
              <Btn icon={watched?.a ? 'notifications' : 'notifications-outline'} t={watched?.a ? `≤ HK$${watched.a}` : '減價通知'} label={watched?.a ? `減價通知 HK$${watched.a}` : '減價通知'} style={{ minHeight: 40, paddingHorizontal: 10 }} onPress={() => setBell(true)} />
            </View>
            {c.unofficial ? <Hint c={C.price}>官方卡表未收錄此版本，圖片暫用普通版</Hint> : null}
          </View>
        </View>
        {fx ? <View style={st.panel}><T style={{ lineHeight: 22 }} selectable>{fx}</T></View> : null}
        {vers.length > 1 ? (
          <View style={{ gap: 8 }}>
            <T s={16} b>全部 {vers.length} 個版本</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9 }}>
              {vers.map((v) => (
                <Pressable key={v.id} onPress={() => navigation.setParams({ id: v.id })} accessibilityRole="button" accessibilityLabel={verLabel(v, vers[0])} accessibilityState={{ selected: v.id === id }} style={{ width: 92, borderRadius: 9, borderWidth: 1, borderColor: v.id === id ? C.gold : C.line, backgroundColor: C.panel, padding: 5, alignItems: 'center', gap: 3 }}>
                  <CardImg c={v} style={{ width: 80 }} />
                  <T s={11} c={C.muted} numberOfLines={1}>{verLabel(v, vers[0])}</T><T s={13} b c={C.price}>{money(best(v.id)?.price)}</T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <Chart id={id} />
        <View style={st.panel} onLayout={(e) => { box.top = e.nativeEvent.layout.y; look(); }}>
          <T s={16} b>玩家放售{ls.length ? <Hint>  {ls.filter((l) => l.type === 'sell').length} 個出售 · {ls.filter((l) => l.type === 'want').length} 個徵求</Hint> : null}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn t="出售" kind="primary" style={{ flex: 1 }} onPress={() => navigation.navigate('Post', { card: id, type: 'sell' })} />
            <Btn t="＋購物車" style={{ flex: 1.4 }} onPress={() => addCart(id)} />
            <Btn t="徵求" style={{ flex: 1 }} onPress={() => navigation.navigate('Post', { card: id, type: 'want' })} />
          </View>
          {ls.map((l) => <View key={l.id} onLayout={(e) => { const { y, height } = e.nativeEvent.layout; box.at[l.id] = [y, height]; look(); }}><Listing l={l} focus={id} nav={navigation} /></View>)}
          {ls.length ? null : <Hint style={{ lineHeight: 19 }}>暫時未有玩家放售呢張卡。有卡想賣？撳「出售」做第一個！</Hint>}
        </View>
        <CardDeals id={id} />
        <SellBox id={id} want={want} />
        <View style={{ gap: 2 }}>
          <T s={16} b style={{ marginBottom: 4 }}>各卡店報價</T>
          {all.map((o, i) => <Offer key={i} o={o} best={!!b && o.shop === b.shop && o.price === b.price && o.inStock === b.inStock} url={o.url || S.g.shops[o.shop]?.url} tags={o.kind === 'listing' ? <Tag t={`玩家 ${o.seller || '匿名'}`} /> : null} />)}
          {all.length ? null : <Hint>暫無{langLabel(S.lang)}公開報價</Hint>}
          <Yuyu c={c} />
          <Hint style={{ marginTop: 8, lineHeight: 18 }}>價格只供參考，交易前請向賣家確認。海外價以當日匯率換算港幣，未計運費及關稅。</Hint>
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingHorizontal: 14, paddingBottom: ins.bottom + 10, backgroundColor: C.bar, borderTopWidth: 1, borderColor: C.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Qty q={qtyOf(id)} onChange={(q) => setQty(id, q)} /><Hint>張在牌組</Hint></View>
        <Btn icon={watched ? 'star' : 'star-outline'} t={drop ? `平咗 ${money(drop.was - drop.now)}` : watched ? '已收藏' : '收藏'} onPress={() => toast(toggleWatch(id) ? '已收藏，減價會喺列表標示' : '已取消收藏')} />
      </View>
      <OwnSheet item={own} onClose={() => setOwn(null)} />
      <AlertSheet id={id} visible={bell} onClose={() => setBell(false)} />
    </View>
  );
}

// 原盒／預組／單包價
export function Box({ route }) {
  useS();
  const { set } = route.params, s = boxSets()[set];
  if (!s) return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty t="暫時未有資料" /></View>;
  const b = cheapestBox(s);
  const part = (title, list) => (list?.length ? (
    <View><T s={16} b style={{ marginBottom: 4 }}>{title}</T>{list.map((o, i) => <Offer key={i} o={o} url={(S.g.sealed.shops?.[o.shop] || S.g.shops[o.shop])?.url} tags={o.lang ? <Tag t={langLabel(o.lang)} /> : null} />)}</View>
  ) : null);
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, gap: 20, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        {s.img ? <Pic u={s.img} style={{ width: 120, height: 130, borderRadius: 8, backgroundColor: '#fff' }} contentFit="contain" /> : null}
        <View style={{ flex: 1, gap: 5 }}>
          <T s={20} b>{setCode(set)}</T><T c={C.muted}>{setTitle(set)}</T><T s={24} b c={C.price}>{money(b.price)}</T>
          {s.packsPerBox ? <Hint style={{ lineHeight: 18 }}>每盒 {s.packsPerBox} 包，每包約 {money(b.price / s.packsPerBox)}</Hint> : null}
        </View>
      </View>
      {part('原盒', s.box)}{part('預組（一副）', s.deck)}{part('單包', s.pack)}
      <Hint>海外價已換算，未計運費。「每包約」= 盒價 ÷ 每盒包數。</Hint>
    </ScrollView>
  );
}
