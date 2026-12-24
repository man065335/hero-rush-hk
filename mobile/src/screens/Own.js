// 我的卡冊：總值、賺蝕、走勢同每張卡
import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { C, GAMES } from '../config';
import { buys, ensureGame, gameData, money, S, setLang, switchGame, useS } from '../store';
import { delOwn, findOwn, ownKey, ownRows, saveOwn, totals, value } from '../own';
import { Btn, CardImg, Empty, Field, Hint, Rar, Select, Sheet, st, T } from '../ui';
import { toast } from '../toast';
import { Lines } from './Chart';

const titleOf = (r) => { const c = gameData(r.g)?.byId.get(r.c); return (c && (r.l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn)) || r.c; };

function Gain({ cost, now, s = 13 }) {
  const d = now - cost;
  if (Math.abs(d) < 0.05) return <T s={s} c={C.muted}>打和</T>;
  return <T s={s} b c={d > 0 ? C.ok : C.up}>{d > 0 ? '▲ 賺' : '▼ 蝕'} {money(Math.abs(d))}{cost ? `（${Math.abs((d / cost) * 100).toFixed(0)}%）` : ''}</T>;
}

// 加入／修改：item = { g, c, l }，null = 收埋
export function OwnSheet({ item, onClose }) {
  const [q, setQ] = useState('1'), [p, setP] = useState(''), [last, setLast] = useState(null);
  useEffect(() => { if (item) { const r = findOwn(item.g, item.c, item.l); setQ(String(r?.q || 1)); setP(r?.p != null ? String(r.p) : ''); setLast({ ...item, has: !!r }); } }, [item]);
  if (!last) return null; // 收埋嗰陣個名唔好即刻消失
  const save = () => {
    const n = Math.round(Number(q)), cost = p.trim() === '' ? null : Math.round(Number(p) * 10) / 10;
    if (!(n >= 1 && n <= 999)) return toast('張數要係 1 至 999');
    if (cost != null && !(cost >= 0 && cost <= 1000000)) return toast('買入價要係 0 至 1,000,000');
    if (saveOwn({ g: last.g, c: last.c, l: last.l, q: n, p: cost })) { onClose(); toast(`已記低：${titleOf(last)} × ${n}`); }
  };
  return (
    <Sheet visible={!!item} onClose={onClose} title={last.has ? '修改卡冊' : '加入卡冊'}>
      <T c={C.muted} numberOfLines={1}>{gameData(last.g)?.byId.get(last.c)?.number} {titleOf(last)}（{GAMES[last.g].langs[last.l]}）</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Field style={{ flex: 1 }} label="我有幾多張" value={q} onChangeText={setQ} keyboardType="number-pad" maxLength={3} selectTextOnFocus />
        <Field style={{ flex: 1.5 }} label="每張買入價 HK$（可留空）" value={p} onChangeText={setP} keyboardType="decimal-pad" maxLength={9} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {last.has ? <Btn t="移除" style={{ flex: 1 }} onPress={() => { delOwn(last); onClose(); toast('已由卡冊移除'); }} /> : null}
        <Btn t="儲存" kind="primary" style={{ flex: 2 }} onPress={save} />
      </View>
    </Sheet>
  );
}

const SORT = [['new', '最新加入'], ['high', '總值高至低'], ['gain', '賺得最多']];
export default function Own({ navigation }) {
  useS();
  const [pick, setPick] = useState(''), [sort, setSort] = useState('new'), [edit, setEdit] = useState(null), [chart, setChart] = useState(null), [at, setAt] = useState(null);
  const all = ownRows(), games = [...new Set(all.map((r) => r.g))], was = games.includes(pick) ? pick : '';
  const need = games.filter((g) => !gameData(g)).join();
  useEffect(() => { if (need) need.split(',').forEach((g) => ensureGame(g).catch(() => {})); }, [need]);

  const list = all.filter((r) => !was || r.g === was).map((r) => ({ r, c: gameData(r.g)?.byId?.get(r.c), v: value(r.g, r.c, r.l), b: buys(r.c, r.l, r.g)[0] }));
  // 賣晒俾卡舖值幾多：每款用收得最高嗰間，張數唔超過佢仲收幾多張
  const sold = list.filter((x) => x.b), cash = sold.reduce((a, x) => a + x.b.p * Math.min(x.r.q, x.b.left ?? x.r.q), 0);
  const priced = list.filter((x) => x.v), known = priced.filter((x) => x.r.p != null);
  const sum = (l, f) => l.reduce((a, x) => a + f(x) * x.r.q, 0);
  const total = sum(priced, (x) => x.v), cost = sum(known, (x) => x.r.p), missing = list.length - priced.length;
  const gain = (x) => (x.v && x.r.p != null ? (x.v - x.r.p) * x.r.q : -Infinity);
  list.sort({ new: (a, b) => (b.r.t || 0) - (a.r.t || 0), high: (a, b) => (b.v || 0) * b.r.q - (a.v || 0) * a.r.q, gain: (a, b) => gain(b) - gain(a) }[sort]);

  const key = need ? '' : JSON.stringify(priced.map((x) => [ownKey(x.r), x.r.q]).sort());
  useEffect(() => {
    let live = true;
    setAt(null);
    if (key && key !== '[]') totals(priced.map((x) => x.r)).then((d) => live && setChart({ key, ...d }));
    return () => { live = false; };
  }, [key]);

  // 轉去嗰張卡嘅遊戲同語言，之後開畫面
  const go = (r, screen, params) => { if (r.g !== S.gameId) switchGame(r.g); if (r.l !== S.lang) setLang(r.l); navigation.navigate(screen, params); };
  const scan = <Btn kind="primary" icon="camera" t="影相加卡（試用）" onPress={() => navigation.navigate('Scan')} />;
  if (!all.length) return <View style={{ flex: 1, backgroundColor: C.bg, paddingHorizontal: 24 }}><Empty t="卡冊未有卡。打開任何一張卡，撳「我有呢張」，就會計到成副身家值幾多。Hero Rush、One Piece 同高達可以直接影相加入。" />{scan}</View>;
  const y = chart?.key === key && chart.days.length > 1 ? [...chart.sum.slice(0, -1), total] : null; // 最後一點一定係而家總值
  const head = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <View style={[st.panel, { gap: 4 }]}>
        <Hint>總值</Hint>
        <T s={34} b c={C.price} accessibilityLabel={`總值 ${money(total)}`}>{need ? '計算緊…' : money(total)}</T>
        {known.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}><Gain cost={cost} now={sum(known, (x) => x.v)} s={15} /><Hint>成本 {money(cost)}{known.length < list.length ? `（只計有填買入價嘅 ${known.length} 款）` : ''}</Hint></View> : <Hint>填咗買入價就會計賺蝕</Hint>}
        <Hint>{list.length} 款 · {list.reduce((a, x) => a + x.r.q, 0)} 張{missing && !need ? ` · ${missing} 款未有價，冇計入總值` : ''}</Hint>
        {sold.length && !need ? <T>賣俾卡舖大約 <T b c={C.ok}>{money(cash)}</T> <Hint>（{sold.length} 款有卡舖收緊，每款計收價最高嗰間）</Hint></T> : null}
        {y ? <View style={{ marginTop: 6 }}>{at != null && chart.days[at] ? <Hint c={C.text}>{chart.days[at]} {money(y[at])}</Hint> : <Hint>總值走勢（撳住睇當日數字）</Hint>}<Lines days={chart.days} ser={[{ name: '總值', color: C.series[0], data: y }]} at={at} setAt={setAt} /></View> : chart?.key === key ? <Hint>總值走勢會由今日開始逐日累積。</Hint> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {games.length > 1 ? <Select style={{ flex: 1 }} label="遊戲" value={was} onChange={setPick} opts={[['', '全部遊戲'], ...games.map((g) => [g, GAMES[g].short])]} /> : null}
        <Select style={{ flex: 1 }} label="排序" value={sort} onChange={setSort} opts={SORT} />
      </View>
      {scan}
      <Btn icon="checkbox-outline" t="齊卡進度" onPress={() => navigation.navigate('Sets')} />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <FlatList data={list} extraData={S.g} keyExtractor={(x) => ownKey(x.r)} contentContainerStyle={{ padding: 14, paddingBottom: 30 }} ListHeaderComponent={head}
        ListFooterComponent={<Hint style={{ marginTop: 12, lineHeight: 18 }}>總值用香港卡舖最低價計；寶可夢冇香港價就用海外參考價。價格只供參考，唔代表一定賣得到呢個價。</Hint>}
        renderItem={({ item: { r, c, v, b } }) => (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderColor: C.line }}>
            <Pressable onPress={() => c && go(r, 'Card', { id: r.c })} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              {c ? <CardImg c={c} lang={r.l} style={{ width: 54 }} /> : <View style={{ width: 54, aspectRatio: 5 / 7, borderRadius: 6, backgroundColor: C.panel2 }} />}
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint numberOfLines={1} style={{ flexShrink: 1 }}>{c?.number || r.c}</Hint><Rar r={c?.rarity} /></View>
                <T b s={13} numberOfLines={1}>{c || !need ? titleOf(r) : '載入緊…'}</T>
                <Hint numberOfLines={1}>{GAMES[r.g].short} · {GAMES[r.g].langs[r.l]}</Hint>
                <Hint numberOfLines={2}>{r.q} 張{v ? ` × ${money(v)}` : ''}{r.p != null ? ` · 買入 ${money(r.p)}` : ''}{b ? ` · 卡舖收 ${money(b.p)}` : ''}</Hint>
              </View>
            </Pressable>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <T b s={16} c={C.price}>{v ? money(v * r.q) : '未有價'}</T>
              {v && r.p != null ? <Gain cost={r.p * r.q} now={v * r.q} s={12} /> : null}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Btn t="修改" label={`修改 ${titleOf(r)}`} style={{ minHeight: 38, paddingHorizontal: 11 }} onPress={() => setEdit({ g: r.g, c: r.c, l: r.l })} />
                <Btn t="放售" label={`放售 ${titleOf(r)}`} style={{ minHeight: 38, paddingHorizontal: 11 }} disabled={!c} onPress={() => go(r, 'Post', { card: r.c, type: 'sell', lang: r.l, qty: r.q })} />
              </View>
            </View>
          </View>
        )} />
      <OwnSheet item={edit} onClose={() => setEdit(null)} />
    </View>
  );
}
