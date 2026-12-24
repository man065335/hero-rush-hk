// 每日價格走勢：線圖（撳住睇當日數字）、升跌摘要、每日價格表
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { C } from '../config';
import { conv, langLabel, loadHistory, money, S } from '../store';
import { Hint, Seg, T } from '../ui';

// 次序跟網站，顏色喺 config.js 嘅 series
const SERIES = ['香港最低', '香港中位數', '海外最低', '玩家放售最低'];
const H = 190, L = 44, R = 66, TOP = 12, B = 26;
const day = (d) => d.slice(5).replace('-', '/');
const lastOf = (a) => { let i = a.length - 1; while (i >= 0 && a[i] == null) i--; return i; };

function Diff({ prev, cur }) {
  if (prev == null || cur == null) return <T c={C.muted} s={13}>—</T>;
  if (prev === cur) return <T c={C.muted} s={13}>持平</T>;
  const up = cur > prev;
  return <T s={13} b c={up ? C.ok : C.up}>{up ? '▲ 升' : '▼ 跌'} {money(Math.abs(cur - prev))}（{Math.abs(((cur - prev) / prev) * 100).toFixed(1)}%）</T>;
}
const Row = ({ a, c }) => (
  <View style={{ flexDirection: 'row', paddingVertical: 7, borderBottomWidth: 1, borderColor: C.line }}>
    {a.map((t, i) => <T key={i} s={12} c={c} style={{ flex: 1, textAlign: i ? 'right' : 'left' }}>{t}</T>)}
  </View>
);

export function Lines({ days, ser, at, setAt }) {
  const [W, setW] = useState(0);
  const n = days.length;
  const vals = ser.flatMap((s) => s.data.filter((v) => v != null));
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min = Math.max(0, min * 0.8); max = max * 1.2 || 1; }
  const pad = (max - min) * 0.1; min = Math.max(0, min - pad); max += pad;
  const gap = conv(max) - conv(min), dp = gap < 0.3 ? 2 : gap < 4 ? 1 : 0; // 幾毫子嘅卡：刻度要有小數，唔好三條都係 0
  const x = (i) => (n === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const y = (v) => TOP + (1 - (v - min) / (max - min)) * (H - TOP - B);
  const pick = (e) => setAt(n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((e.nativeEvent.locationX - L) / (W - L - R)) * (n - 1)))));
  const path = (data) => {
    let d = '', pen = false;
    data.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  // 線尾直接寫價錢，太近就推開
  const ends = ser.map((s) => { const v = s.data[lastOf(s.data)]; return { k: s.name, v, ly: y(v) }; }).sort((a, b) => a.ly - b.ly);
  for (let i = 1; i < ends.length; i++) if (ends[i].ly - ends[i - 1].ly < 15) ends[i].ly = ends[i - 1].ly + 15;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }} accessible accessibilityLabel="每日價格走勢圖">
      {W ? (
        <Svg width={W} height={H}>
          {[min, (min + max) / 2, max].map((t, i) => <Line key={'l' + i} x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={C.line} />)}
          {[min, (min + max) / 2, max].map((t, i) => <SvgText key={'t' + i} x={L - 6} y={y(t) + 4} fill={C.muted} fontSize="11" textAnchor="end">{conv(t).toFixed(dp)}</SvgText>)}
          <SvgText x={x(0)} y={H - 6} fill={C.muted} fontSize="11" textAnchor={n === 1 ? 'middle' : 'start'}>{day(days[0])}</SvgText>
          {n > 1 ? <SvgText x={x(n - 1)} y={H - 6} fill={C.muted} fontSize="11" textAnchor="end">{day(days[n - 1])}</SvgText> : null}
          {at != null ? <Line x1={x(at)} x2={x(at)} y1={TOP} y2={H - B} stroke={C.muted} /> : null}
          {ser.map((s) => <Path key={s.name} d={path(s.data)} stroke={s.color} strokeWidth="2" fill="none" strokeLinejoin="round" />)}
          {ser.flatMap((s) => s.data.map((v, i) => (v != null && (n <= 31 || i === lastOf(s.data)) ? <Circle key={s.name + i} cx={x(i)} cy={y(v)} r="4" fill={s.color} stroke={C.bg} strokeWidth="2" /> : null)))}
          {ends.map((e) => <SvgText key={e.k} x={W - R + 8} y={e.ly + 4} fill={C.text} fontSize="12">{String(money(e.v))}</SvgText>)}
        </Svg>
      ) : null}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick} />
    </View>
  );
}

export default function Chart({ id }) {
  const [h, setH] = useState(null), [n, setN] = useState(30), [at, setAt] = useState(null), [table, setTable] = useState(false);
  const lang = S.lang;
  useEffect(() => { let live = true; loadHistory(id).then((d) => live && setH(d)); return () => { live = false; }; }, [id]);
  useEffect(() => { setAt(null); }, [id, n, lang]);
  const head = <T s={16} b>價格走勢</T>;
  if (!h) return <View style={{ gap: 6 }}>{head}<Hint>載入緊…</Hint></View>;
  const raw = h.s[`${id}|${lang}`];
  if (!raw) return <View style={{ gap: 6 }}>{head}<Hint>暫時未有{langLabel(lang)}價格記錄。</Hint></View>;
  const start = Math.max(0, h.days.length - n), days = h.days.slice(start);
  const ser = SERIES.map((name, k) => ({ name, color: C.series[k], data: days.map((_, i) => raw[k]?.[start + i] ?? null) })).filter((s) => s.data.some((v) => v != null));
  const lo = raw[0], cur = lastOf(lo), prev = cur > 0 ? lastOf(lo.slice(0, cur)) : -1;
  const rows = h.days.map((d, i) => ({ d, i })).filter(({ i }) => raw.some((a) => a[i] != null)).reverse(), vis = (lo || []).slice(start).filter((v) => v != null);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>{head}<Seg scroll value={n} onChange={setN} opts={[[30, '30 日'], [90, '90 日'], [180, '180 日']]} /></View>
      {cur >= 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline' }}>
          <T s={13}>香港最低價</T><T b c={C.price}>{money(lo[cur])}</T><Hint>（{day(h.days[cur])}）</Hint><Diff prev={prev >= 0 ? lo[prev] : null} cur={lo[cur]} />
          {vis.length > 1 ? <Hint>{n} 日內最低 {money(Math.min(...vis))}／最高 {money(Math.max(...vis))}</Hint> : null}
        </View>
      ) : <Hint>香港暫無報價</Hint>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 }}>
        {at != null && days[at] ? <Hint c={C.text}>{day(days[at])}</Hint> : null}
        {ser.map((s) => (
          <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: s.color }} /><Hint>{s.name}{at != null ? ` ${money(s.data[at])}` : ''}</Hint>
          </View>
        ))}
      </View>
      {ser.length ? <Lines days={days} ser={ser} at={at} setAt={setAt} /> : null}
      {rows.length < 2 ? <Hint>已記錄 {rows.length} 日。每日更新都會記低價錢，走勢會逐日累積。</Hint> : null}
      <Pressable onPress={() => setTable(!table)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}><T s={13} c={C.price}>{table ? '▼' : '▶'} 每日價格表（{rows.length} 日）</T></Pressable>
      {table ? <View><Row a={['日期', '香港最低', '中位數', '海外', '玩家']} c={C.muted} />{rows.map(({ d, i }) => <Row key={d} a={[day(d), ...[0, 1, 2, 3].map((k) => money(raw[k]?.[i]))]} />)}</View> : null}
    </View>
  );
}
