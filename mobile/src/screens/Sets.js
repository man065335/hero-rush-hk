// 齊卡進度：由「我的卡冊」計每個系列有幾多、仲欠邊啲，一鍵放帖徵求（規則同網站 js/sets.js 一致）
// 預設每個編號有任何一個版本就當有（異畫、再版唔使分開儲）；剔「每個版本都要」就逐個版本計。
import { FlatList, Pressable, View } from 'react-native';
import { C, GAMES } from '../config';
import { emit, gameData, money, read, S, save, setCode, setLang, switchGame, useS } from '../store';
import { ownRows, value } from '../own';
import { Btn, Check, Empty, Hint, st, T } from '../ui';
import { toast } from '../toast';
import { CardRow, useGames } from './Mine';

const MAX = 60; // 一個帖最多 60 款卡
const isFull = () => !!read('setFull');
function setsOf(g, l) { // 系列 → 卡；卡表更新咗會重新計
  const x = gameData(g); if (!x) return null;
  if (x.setsFrom !== x.cards) { x.setsFrom = x.cards; x.setsBy = {}; }
  if (!x.setsBy[l]) {
    const m = x.setsBy[l] = new Map();
    for (const c of x.cards) if (!GAMES[g].byLang || c.lang === l) { if (!m.has(c.set)) m.set(c.set, []); m.get(c.set).push(c); }
  }
  return x.setsBy[l];
}
// 一個系列要儲嘅嘢：每項係可以互相代替嘅卡
function units(cards) {
  if (isFull()) return cards.map((c) => [c]);
  const m = new Map();
  for (const c of cards) { if (!m.has(c.number)) m.set(c.number, []); m.get(c.number).push(c); }
  return [...m.values()];
}
function progress(g, l, set) {
  const have = new Set(ownRows().filter((r) => r.g === g && r.l === l).map((r) => r.c)), all = units(setsOf(g, l)?.get(set) || []);
  const miss = all.filter((u) => !u.some((c) => have.has(c.id)));
  return { all: all.length, got: all.length - miss.length, miss };
}
const title = (c) => { const n = c.setNameZh || c.setName || '', m = n.match(/「(.+)」$/); return [setCode(c.set), m ? m[1] : n].filter((x, i, a) => x && a.indexOf(x) === i).join(' '); };
const pct = (p) => (p.got === p.all ? 100 : Math.min(99, Math.max(p.got ? 1 : 0, Math.floor((p.got / p.all) * 100))));
const Bar = ({ n }) => <View style={{ height: 6, borderRadius: 3, backgroundColor: C.panel2, overflow: 'hidden' }}><View style={{ width: `${n}%`, height: 6, backgroundColor: C.ok }} /></View>;

export default function Sets({ navigation }) {
  useS();
  const own = ownRows(), need = useGames(own.map((r) => r.g)), seen = new Map();
  for (const r of own) { const c = gameData(r.g)?.byId?.get(r.c); if (c) seen.set(`${r.g}|${r.l}|${c.set}`, { g: r.g, l: r.l, set: c.set, c }); }
  const list = [...seen.values()].map((s) => ({ ...s, ...progress(s.g, s.l, s.set) })).sort((a, b) => b.got / b.all - a.got / a.all || b.got - a.got);
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={list} extraData={S.g} keyExtractor={(s) => `${s.g}|${s.l}|${s.set}`} contentContainerStyle={{ padding: 12, gap: 10 }}
      ListHeaderComponent={own.length ? <Check t="每個版本都要（異畫、再版分開計）" value={isFull()} onChange={(v) => { save('setFull', v); emit(); }} /> : null}
      ListEmptyComponent={need ? <Empty busy t="載入緊…" /> : <Empty t={own.length ? '卡冊入面嘅卡搵唔到系列。' : '卡冊未有卡。打開任何一張卡撳「我有呢張」，就會計到每個系列儲咗幾多。'} />}
      renderItem={({ item: s }) => (
        <Pressable onPress={() => navigation.navigate('SetOne', { g: s.g, l: s.l, set: s.set })} accessibilityRole="button" accessibilityLabel={`${title(s.c)} ${s.got} / ${s.all}`} style={[st.panel, { gap: 8 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, gap: 2 }}><T b numberOfLines={1}>{title(s.c)}</T><Hint numberOfLines={1}>{GAMES[s.g].short} · {GAMES[s.g].langs[s.l]}</Hint></View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}><T s={16} b c={s.got === s.all ? C.ok : C.price}>{s.got === s.all ? '✓ 齊晒' : `${pct(s)}%`}</T><Hint>{s.got} / {s.all}</Hint></View>
          </View>
          <Bar n={pct(s)} />
        </Pressable>
      )} />
  );
}

// 一個系列：仲欠邊啲、補齊大約幾錢
export function SetOne({ route, navigation }) {
  useS();
  const { g, l, set } = route.params, need = useGames([g]), cards = setsOf(g, l)?.get(set) || [];
  if (!cards.length) return <View style={{ flex: 1, backgroundColor: C.bg }}>{need ? <Empty busy t="載入緊…" /> : <Empty t="搵唔到呢個系列" />}</View>;
  const p = progress(g, l, set);
  // 欠嘅卡：有幾個版本就揀最平嗰個
  const miss = p.miss.map((u) => u.map((c) => ({ c, p: value(g, c.id, l) })).sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity))[0]);
  const priced = miss.filter((x) => x.p), none = miss.length - priced.length;
  const want = () => { // 一個帖只可以屬於一隻遊戲，所以要轉過去
    if (g !== S.gameId) switchGame(g);
    if (l !== S.lang) setLang(l);
    if (miss.length > MAX) toast(`一個帖最多 ${MAX} 款卡，今次先放頭 ${MAX} 款`);
    navigation.navigate('Post', { type: 'want', lang: l, ids: miss.slice(0, MAX).map((x) => x.c.id) });
  };
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={miss} keyExtractor={(x) => x.c.id} contentContainerStyle={{ padding: 12 }}
      ListHeaderComponent={
        <View style={[st.panel, { marginBottom: 8 }]}>
          <T s={17} b>{title(cards[0])}</T>
          <T><T b>{p.got} / {p.all}</T>（{pct(p)}%）{miss.length ? ` · 仲欠 ${miss.length} 款` : ''}</T><Bar n={pct(p)} />
          {priced.length ? <Hint>補齊大約要 {money(priced.reduce((a, x) => a + x.p, 0))}{none ? `（${none} 款未有價，冇計入）` : ''}</Hint> : null}
          {miss.length ? <Btn kind="primary" t="一鍵徵求欠嘅卡" onPress={want} /> : <T c={C.ok} b>恭喜，呢個系列齊晒！</T>}
        </View>}
      renderItem={({ item: { c, p: v } }) => (
        <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }}><CardRow nav={navigation} g={g} id={c.id} l={l} right={v ? <T b c={C.price}>{money(v)}</T> : <Hint>未有價</Hint>} /></View>
      )} />
  );
}
