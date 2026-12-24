// 同電腦打 Hero Rush（試用）。流程同規則同網站共用（src/battle/，由 scripts/app-shared.mjs 抄入嚟），呢度淨係負責畫。
import { memo, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Easing, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import '../battle/core';
import '../battle/fx';
import '../battle/ai';
import '../battle/table';
import { C } from '../config';
import { card, imgOf, read, S, save, useS } from '../store';
import { listen, post, useEngine } from '../engine';
import { Btn, Empty, Hint, Icon, Pic, Seg, st, T } from '../ui';
import { toast } from '../toast';

const { HR } = globalThis, tr = (s, v) => { let o = s; if (v) for (const k in v) o = o.split(`{${k}}`).join(v[k]); return o; };
const KC = { R: '#d9443c', Y: '#d3a20c', B: '#3b7fe0', G: '#2f9a4d', O: '#e0801f', P: '#9159d6' }, BLUE = '#6ab7ff', RED = '#ff5b5b';
const RULES = [
  '先攞到 9 分就贏。對面戰區有空位就叫「破綻」，打中一次攞 1 分。對手卡組冇卡，你都贏。',
  '每回合抽 2 張。之後可以：放 1 張手牌落基地（再抽 1 張）、號召最多 3 張角色、移動角色、用效果。',
  'Lv3 或以下免費號召。Lv4 或以上要撤退場上嘅卡，Lv 合共要啱啱好；基地嘅蓋卡每張當 Lv1。',
  '攻擊距離（R）由自己企嘅位計：先鋒打對面先鋒要 1，打側翼要 2，打後衛要 3。企後一格就要多 1。',
  '攻擊次序係先鋒、側翼、後衛。戰力高嗰個贏，一樣就兩個都撤退。',
];
const Rules = () => RULES.map((t) => <View key={t} style={{ flexDirection: 'row', gap: 6 }}><T s={13}>•</T><T s={13} style={{ flex: 1, lineHeight: 20 }}>{t}</T></View>);
const Bold = ({ t, ...p }) => <T {...p}>{t.split('**').map((x, i) => (i % 2 ? <T key={i} b s={p.s}>{x}</T> : x))}</T>; // **粗體**
const N = ({ c = '#fff', style, ...p }) => <Text allowFontScaling={false} style={[{ color: c, fontWeight: '800' }, style]} {...p} />; // 卡面嘅數字：大細跟張卡，唔跟字體設定
let calm = false; AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { calm = v; }).catch(() => {});

// ---------- 擺位：全部用計，唔使量度 ----------
function layout(W, H, bar) {
  const g = 4, msg = 28, ch = Math.max(56, Math.min((H - bar - msg - 7 * g - 12) / 4.9, (W - 26) * 0.281, 190)), cw = ch / 1.4, bh = ch * 0.64, bw = cw * 0.64, hh = ch * 0.9, hw = cw * 0.9, cx = W / 2;
  const free = Math.max(0, H - bar - msg - 4 * ch - hh - 7 * g - 12) / 4, y = [g + free * 0.4]; for (const [h, x] of [[ch, 0], [ch, free], [msg, free], [ch, 0], [ch, free]]) y.push(y.at(-1) + h + g + x); // 對手後排、對手前排、訊息、我前排、我後排、手牌
  const zone = (p, z, i = 0) => {
    const back = p ? y[0] : y[4], front = p ? y[1] : y[3], side = i < 3 ? cx - cw / 2 - g - (3 - i) * (bw + 3) + 3 : cx + cw / 2 + g + (i - 3) * (bw + 3);
    return z === 'S' ? { x: side, y: back + (ch - bh) / 2, w: bw, h: bh } : z === 'B' ? { x: cx - cw / 2, y: back, w: cw, h: ch } : { x: cx - cw / 2 + (z === 'L' ? -1 : z === 'R' ? 1 : 0) * (cw + 8), y: front, w: cw, h: ch };
  };
  const hand = (i, n) => { const step = n > 1 ? Math.min(hw + 4, (W - 12 - hw) / (n - 1)) : 0; return { x: (W - hw - step * (n - 1)) / 2 + step * i, y: y[5] + 10, w: hw, h: hh }; };
  const pile = (p, z) => { const l = p ? 'HDTV' : 'DTV', i = l.indexOf(z), h = Math.min(25, (ch - 6) / l.length); return { x: W - 6 - Math.min(84, cx - cw * 1.5 - 18), y: (p ? y[1] : y[3]) + i * (h + 2), w: Math.min(84, cx - cw * 1.5 - 18), h }; };
  const tiny = (r) => ({ x: r.x + r.w / 2 - 12, y: r.y + r.h / 2 - 17, w: 24, h: 34 }); // 牌堆入面嘅一張卡
  return { zone, hand, pile, tiny, msg: { x: 6, y: y[2], w: W - 12, h: msg }, info: (p) => ({ x: 6, y: p ? y[1] : y[3], w: cx - cw * 1.5 - 18, h: ch }) };
}

// ---------- 一張卡：撳嘅位即刻去到，圖就慢慢移過去 ----------
const Piece = memo(function Piece({ u, f, to, from, hit, hand, lang, onPress, ghost }) {
  const a = useRef(new Animated.Value(1)).current, b = useRef(new Animated.Value(0)).current, m = useRef({ from: from || to, to, go: !!from }).current;
  if (m.to.x !== to.x || m.to.y !== to.y || m.to.w !== to.w) { m.from = m.to; m.to = to; m.go = true; }
  useLayoutEffect(() => { if (!m.go) return; m.go = false; if (calm) return; a.setValue(0); Animated.timing(a, { toValue: 1, duration: ghost ? 300 : 270, easing: ghost ? Easing.in(Easing.quad) : Easing.out(Easing.cubic), useNativeDriver: true }).start(); });
  useEffect(() => { if (!hit || calm) return; b.setValue(0); Animated.sequence([Animated.timing(b, { toValue: 1, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }), Animated.timing(b, { toValue: 0, duration: 220, useNativeDriver: true })]).start(); }, [hit]);
  const move = (v) => a.interpolate({ inputRange: [0, 1], outputRange: [v, 0] }), p = m.from, k = to.w / 72, fs = (n) => Math.max(9, Math.min(17, n * k)), up = { up: '#6dffa4', dn: '#ff8f8f' };
  const line = f.sel || f.can ? C.gold : f.pick ? BLUE : f.tgt || f.def ? RED : f.atk ? '#fff' : f.show ? KC[f.d.c] || C.line : '#5a0d10', glow = f.sel || f.can || f.pick || f.tgt || f.atk || f.def;
  const tag = (t, d, style, s = 12) => <View style={[{ position: 'absolute', paddingHorizontal: 4, paddingVertical: 1, backgroundColor: '#000c', borderRadius: 4 }, style]}><N c={up[d]} style={{ fontSize: fs(s), lineHeight: fs(s) * 1.25, fontVariant: ['tabular-nums'] }}>{t}</N></View>;
  return (
    <Pressable testID={ghost ? undefined : `c${u}`} disabled={ghost} pointerEvents={ghost ? 'none' : 'auto'} accessible={!ghost} onPress={() => onPress(u)} accessibilityRole="button" accessibilityLabel={f.show ? `${f.d.n} Lv${f.L} R${f.R} ${f.P}${f.x ? ' 蓋卡' : ''}${f.sel ? ' 已揀' : f.can ? ' 撳得' : f.pick ? ' 揀得' : f.tgt ? ' 打得' : ''}` : '對手嘅蓋卡'} style={{ position: 'absolute', left: to.x, top: to.y - (hand && f.sel ? 10 : 0), width: to.w, height: to.h }}>
      <Animated.View style={{ flex: 1, opacity: ghost ? move(1) : 1, transform: [{ translateX: move(p.x - to.x + (p.w - to.w) / 2) }, { translateY: move(p.y - to.y + (p.h - to.h) / 2) }, ...(hit ? [{ translateX: b.interpolate({ inputRange: [0, 1], outputRange: [0, hit.x] }) }, { translateY: b.interpolate({ inputRange: [0, 1], outputRange: [0, hit.y] }) }] : []), { scale: a.interpolate({ inputRange: [0, 1], outputRange: [p.w / to.w, 1] }) }] }}>
        <View style={{ flex: 1, borderRadius: 7, borderWidth: glow ? 3 : 2, borderColor: line, borderStyle: f.x && f.show ? 'dashed' : 'solid', backgroundColor: f.show ? C.panel2 : '#8f1418', overflow: 'hidden', ...(glow && { boxShadow: `0 0 8px ${line}` }) }}>
          {f.show ? <>
            <N c={C.text} numberOfLines={4} style={{ position: 'absolute', left: 3, right: 3, top: hand ? '38%' : '28%', fontSize: fs(10), lineHeight: fs(10) * 1.25, fontWeight: '400', textAlign: hand ? 'left' : 'center' }}>{f.d.n}</N>
            <Pic u={imgOf(card(f.d.id) || {}, lang)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: f.x ? 0.32 : f.na ? 0.75 : 1 }} contentFit="cover" recyclingKey={f.d.id} />
            {tag(f.L, '', { left: 0, top: 0, backgroundColor: KC[f.d.c], borderBottomRightRadius: 5 })}
            {tag(`R${f.R}`, f.dr, hand ? { left: 0, top: fs(12) * 1.25 + 4 } : { right: 0, top: 0 })}
            {tag(f.P, f.dp, hand ? { left: 2, bottom: 0 } : { alignSelf: 'center', bottom: 0 })}
            {f.ab ? <N c="#ffe27a" style={{ position: 'absolute', left: 2, ...(hand ? { top: fs(12) * 2.6 + 8 } : { bottom: fs(12) * 1.3 + 3 }), fontSize: fs(10), textShadowColor: '#000', textShadowRadius: 3 }}>{f.ab}</N> : null}
            {f.n ? tag(`+${f.n}`, '', { right: 2, bottom: fs(12) * 1.3 + 4, backgroundColor: '#444e' }, 10) : null}
          </> : <View style={{ flex: 1, margin: 4, borderRadius: 4, borderWidth: 1, borderColor: '#ffffff33', alignItems: 'center', justifyContent: 'center' }}><Icon n="shield-half" s={to.w * 0.4} c="#ffffff44" /></View>}
          {f.tip ? <View style={{ position: 'absolute', left: 0, right: hand ? undefined : 0, top: '38%', backgroundColor: C.gold, alignItems: 'center', paddingHorizontal: 3 }}><N c="#111" style={{ fontSize: fs(12), lineHeight: fs(12) * 1.4 }}>{f.tip}</N></View> : null}
        </View>
      </Animated.View>
    </Pressable>
  );
}, (a, b) => a.lang === b.lang && a.to === b.to && a.hit === b.hit && a.onPress === b.onPress && a.key2 === b.key2);

// ---------- 枱面 ----------
const at = (r) => ({ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h });
function Board({ B, ui, sheet, dlg, size }) {
  const [box, setBox] = useState(size), [ghosts, setGhosts] = useState([]), last = useRef(new Map()).current, rects = useRef(new Map()).current, lunge = useRef({}).current, g = B.g, s = g.s, ev = ui.ev, barH = 84;
  const L = layout(box.w, box.h, barH), now = new Map(), z4 = HR.Z4;
  // 同一張卡位置冇變就用返同一個物件，唔使重畫
  const keep = (u, r) => { const o = rects.get(u); if (o && o.x === r.x && o.y === r.y && o.w === r.w) return o; rects.set(u, r); return r; };
  for (const p of [1, 0]) {
    const q = s.pl[p]; for (const z of z4) { const u = p === 0 && B.adj ? B.adj[z] : q[z]; if (u) now.set(u, { r: keep(u, L.zone(p, z)), z, p }); } q.S.forEach((u, i) => now.set(u, { r: keep(u, L.zone(p, 'S', i)), z: 'S', p }));
    if (!p) q.H.forEach((u, i) => now.set(u, { r: keep(u, L.hand(i, q.H.length)), z: 'H', p, hand: true }));
  }
  const pileOf = (c) => ('TVDH'.includes(c.z) ? L.pile(c.o, c.z === 'H' && !c.o ? 'D' : c.z) : L.pile(c.o, 'T'));
  // 離開枱面嘅卡：飛去撤退區、虛空區…
  useLayoutEffect(() => {
    const out = []; for (const [u, r] of last) if (!now.has(u)) { rects.delete(u); if (ev) out.push({ u, from: r, to: L.tiny(pileOf(g.$(u))), id: `${u}-${Date.now()}` }); } last.clear(); for (const [u, x] of now) last.set(u, x.r);
    if (!out.length || calm) return undefined; setGhosts((l) => [...l.slice(-6), ...out]); const t = setTimeout(() => setGhosts((l) => l.filter((x) => !out.includes(x))), 330); return () => clearTimeout(t);
  });
  const press = useCallback((u) => { const x = B.g?.$(u); if (!x) return; const z = x.z === 'A' ? '' : B.adj && x.p === 0 ? z4.find((k) => B.adj[k] === u) || x.z : x.z; if (B.press(u, z, x.p)) sheet(u); }, [B]);
  if (ev?.k === 'atk' && lunge.ev !== ev) { const a = now.get(ev.u)?.r, t = L.zone(1 - ev.p, ev.z); Object.assign(lunge, { ev, hit: a && { x: (t.x - a.x) * 0.45, y: (t.y - a.y) * 0.45 } }); } // 攻擊：撲向目標
  const start = (u) => { const p = last.has(u) ? null : ev?.k === 'mv' && ev.u === u ? L.pile(ev.fp, 'DTVH'.includes(ev.from) && !(ev.from === 'H' && !ev.fp) ? ev.from : 'D') : ev?.k === 'draw' ? L.pile(0, 'D') : null; return p && L.tiny(p); }; // 由邊個牌堆出嚟
  const hot = (p, z) => !!B.hl.zone?.has(p + z), lang = S.lang, zn = (p, z, i) => {
    const r = L.zone(p, z, i), on = hot(p, z) && !(z === 'S' && s.pl[p].S[i]); return (
      <Pressable key={p + z + i} testID={`z${p}${z}${i ?? ''}`} onPress={() => B.press(0, z, p)} disabled={!on} accessibilityRole={on ? 'button' : undefined} accessibilityLabel={`${p ? '對手' : '我方'}${B.zn(z)}${on ? ' 揀呢度' : ''}`} style={[at(r), { borderRadius: 7, borderWidth: on ? 2 : 1, borderStyle: on ? 'solid' : 'dashed', borderColor: on ? C.gold : C.line, backgroundColor: on ? `${C.gold}30` : `${C.panel}b0`, alignItems: 'center', justifyContent: 'center' }]}>
        {z !== 'S' || i === 1 || i === 4 ? <T s={11} c={on ? C.price : C.muted} b={on} numberOfLines={1}>{B.zn(z)}</T> : null}
      </Pressable>);
  };
  const b = ui.bar;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1) { rects.clear(); setBox({ w, h }); } }}>
      {[1, 0].map((p) => { const q = s.pl[p], i = L.info(p); return (
        <View key={p} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} pointerEvents="box-none">
          <View style={[at(i), { gap: 1 }]} pointerEvents="none"><T b s={13} c={s.p === p ? C.price : C.text}>{B.who(p)}</T><T s={12}><T b s={20} c={C.price}>{q.rp}</T>/9</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, width: 58 }}>{Array.from({ length: 9 }, (_, k) => <View key={k} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: k < q.rp ? C.gold : C.line }} />)}</View></View>
          {(p ? 'HDTV' : 'DTV').split('').map((z) => { const n = q[z].length, open = z === 'T' || z === 'V', can = !p && open && q[z].some((u) => B.hl.can?.has(u)); return (
            <Pressable key={z} testID={`p${p}${z}`} disabled={!open} onPress={() => dlg({ k: 'list', title: `${B.who(p)} · ${B.zn(z)}`, us: q[z].slice().reverse() })} accessibilityRole={open ? 'button' : undefined} accessibilityLabel={`${B.who(p)} ${B.zn(z)} ${n} 張`} hitSlop={2}
              style={[at(L.pile(p, z)), { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, borderRadius: 6, backgroundColor: open ? C.panel2 : 'transparent', borderWidth: can ? 2 : 0, borderColor: C.gold }]}>
              <T s={11} numberOfLines={1} c={open ? C.text : C.muted}>{{ H: '手牌', D: '卡組', T: '撤退', V: '虛空' }[z]}</T><T s={12} b c={z === 'D' && n <= 5 ? C.up : C.text}>{n}</T>
            </Pressable>); })}
          {z4.map((z) => zn(p, z))}{[0, 1, 2, 3, 4, 5].map((k) => zn(p, 'S', k))}
        </View>); })}
      <Pressable testID="msg" onPress={() => (B.q ? dlg({ k: 'log' }) : B.speed())} accessibilityRole="button" accessibilityLabel={`${ui.msg}。撳一下睇對戰紀錄`} style={[at(L.msg), { borderRadius: 6, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }]}><T s={12} numberOfLines={1}>{ui.msg}</T></Pressable>
      {[...now].map(([u, x]) => {
        const f = B.face(u); return <Piece key={u} u={u} f={f} key2={JSON.stringify({ ...f, d: f.d.id })} to={x.r} from={start(u)} hit={ev && lunge.ev === ev && ev.u === u ? lunge.hit : null} hand={x.hand} lang={lang} onPress={press} />;
      })}
      {ghosts.map((x) => <Piece key={x.id} ghost u={x.u} f={{ ...B.face(x.u), tip: '' }} key2="" to={x.to} from={x.from} lang={lang} onPress={press} />)}
      <View style={[st.panel, { position: 'absolute', left: 6, right: 6, bottom: 0, minHeight: barH - 6, paddingVertical: 8, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
        <View style={{ flex: 1, gap: 2 }}>{b ? <Bold t={b.t} s={14} style={{ lineHeight: 19 }} /> : null}{b?.s ? <Hint>{b.s}</Hint> : null}
          {b?.src ? <Pressable onPress={() => sheet(b.src)} accessibilityRole="button" accessibilityLabel={`睇 ${b.who}`}><T s={12} c={C.muted} numberOfLines={2} style={{ lineHeight: 16 }}><T s={12} b>{b.who}</T> {b.fx}</T></Pressable> : null}</View>
        {b?.btns.length ? <View style={{ gap: 6, maxWidth: '44%' }}>{b.btns.map((x, i) => <Btn key={i} id={`n${i}`} t={x.t} kind={x.p ? 'primary' : ''} disabled={x.d} onPress={x.f} style={{ minHeight: b.btns.length > 1 ? 36 : 42, paddingHorizontal: 12 }} />)}</View> : null}
      </View>
    </View>
  );
}

// ---------- 蓋喺枱面上面嘅視窗（唔用系統彈窗：連續開幾個唔會卡住） ----------
function Dialog({ B, ui, dlg, close, leave }) {
  const ins = useSafeAreaInsets(), d = ui.dlg, [, redraw] = useReducer((n) => n + 1, 0), lang = S.lang; if (!d) return null;
  const thumb = (u, sel = 0, many) => { const c = B.g.$(u), can = B.hl.can?.has(u); return (
    <Pressable key={u} testID={`t${u}`} onPress={() => { if (d.flip) { d.flip(u); redraw(); } else dlg({ k: 'card', u }); }} accessibilityRole="button" accessibilityState={{ selected: !!sel }} accessibilityLabel={`${c.d.n} Lv${c.d.l} ${c.d.p}`} style={{ width: '23%', borderRadius: 8, borderWidth: 2, borderColor: sel || can ? C.gold : C.line, overflow: 'hidden', backgroundColor: C.panel2 }}>
      <T s={10} numberOfLines={3} style={{ position: 'absolute', left: 3, right: 3, top: 20 }}>{c.d.n}</T><Pic u={imgOf(card(c.d.id) || {}, lang)} style={{ aspectRatio: 5 / 7 }} contentFit="cover" />
      {sel ? <View style={{ position: 'absolute', right: 3, top: 3, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}>{many ? <T b c="#111">{sel}</T> : <Icon n="checkmark" s={18} c="#111" />}</View> : null}
      <T s={11} style={{ textAlign: 'center', paddingVertical: 2 }} numberOfLines={1}>Lv{c.d.l} · {c.d.p}</T>
    </Pressable>); };
  const grid = (us, sel) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: '2.6%', rowGap: 8 }}>{us.map((u) => thumb(u, sel ? sel.indexOf(u) + 1 : 0, sel?.length > 1))}</View>, shut = (t = '關閉') => <Btn key="x" t={t} style={{ flex: 1 }} onPress={close} />, big = (t, f, p = 'primary') => <Btn key={t} t={t} kind={p} style={{ flex: 1 }} onPress={f} />;
  let title = '', body = null, foot = [shut()];
  if (d.k === 'card') {
    const o = B.info(d.u); if (!o) return null; const c = o.d, chip = (t, a, b2, color) => <View key={t} style={{ backgroundColor: color || C.panel2, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}><T s={12} b c={color ? '#fff' : C.text}>{t}{a !== undefined && a !== b2 ? <T s={12} c={C.muted}>（原本 {b2}）</T> : null}</T></View>;
    title = c.n; body = <>
      <View style={{ flexDirection: 'row', gap: 12 }}><Pic u={imgOf(card(c.id) || {}, lang)} style={{ width: 118, aspectRatio: 5 / 7, borderRadius: 8, backgroundColor: C.panel2 }} contentFit="cover" />
        <View style={{ flex: 1, gap: 6 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>{chip(B.COLS[c.c], undefined, undefined, KC[c.c])}{chip(`Lv ${o.L}`, o.L, c.l)}{chip(`R ${o.R}`, o.R, c.r)}{chip(`戰力 ${o.P}`, o.P, c.p)}</View><Hint>{o.meta}</Hint>{o.warn.map((w) => <T key={w} s={12} c={C.up}>{w}</T>)}</View></View>
      <T s={14} style={{ lineHeight: 21 }}>{o.tx}</T>{o.kids.length ? <><T b>結附卡</T>{grid(o.kids)}</> : null}
      {o.acts.map((a, i) => <Pressable key={i} testID={`a${i}`} onPress={a.f} accessibilityRole="button" accessibilityLabel={a.t} style={{ backgroundColor: C.accent, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12, gap: 3 }}><T b c="#fff" style={{ textAlign: 'center' }}>{a.t}</T>{a.s ? <T s={12} c="#fff" style={{ lineHeight: 17 }}>{a.s}</T> : null}</Pressable>)}</>;
  } else if (d.k === 'list') {
    const pick = d.sel?.length ? B.g.$(d.sel.at(-1)) : null, btns = d.btns?.() || [];
    title = d.title; body = <>{d.note ? <Hint style={{ lineHeight: 17 }}>{d.note}</Hint> : null}{d.us.length ? grid(d.us, d.sel) : <Hint>冇卡</Hint>}{pick ? <T s={12} c={C.muted} style={{ lineHeight: 18 }}><T s={12} b>{pick.d.n}</T> {B.text(pick.d)}</T> : null}</>;
    foot = [...btns.map((x, i) => <Btn key={i} id={`b${i}`} t={x.t} kind={x.p ? 'primary' : ''} disabled={x.d} style={{ flex: 1 }} onPress={x.f} />), shut(d.btns ? '睇枱面' : '關閉')];
  } else if (d.k === 'log') { title = '對戰紀錄'; body = ui.log.map(([t, b2], i) => <T key={ui.log.length - i} s={13} b={b2} c={b2 ? C.price : C.text} style={{ lineHeight: 19 }}>{t}</T>);
  } else if (d.k === 'rules') { title = '規則重點'; body = <Rules />;
  } else if (d.k === 'menu') { title = '選單'; body = <View style={{ gap: 8 }}><Btn t="對戰紀錄" onPress={() => dlg({ k: 'log' })} /><Btn t="規則重點" onPress={() => dlg({ k: 'rules' })} /><Btn t="認輸，結束呢局" onPress={() => dlg({ k: 'quit' })} /></View>; foot = [shut('返去對戰')];
  } else if (d.k === 'quit') { title = '結束呢局？'; body = <T>未打完嘅對局唔會保留。</T>; foot = [big('結束', leave), shut('返去對戰')];
  } else if (d.k === 'over') {
    const s = B.g.s; body = <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}><T s={26} b c={d.win ? C.up : C.ok}>{d.win ? '電腦贏咗' : '你贏咗！'}</T><T c={C.muted}>{d.how} · 打咗 {s.n} 個回合</T><T s={36} b>{s.pl[0].rp} : {s.pl[1].rp}</T></View>; foot = [big('再打一局', B.again), big('換牌組', leave, ''), shut('睇枱面')];
  }
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end' }}>
      <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#000a' }} onPress={close} accessibilityLabel="關閉" />
      <View style={[st.sheet, { maxHeight: '86%', paddingBottom: ins.bottom + 12 }]} accessibilityViewIsModal>
        {title ? <T s={17} b>{title}</T> : null}<ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>{body}</ScrollView><View style={{ flexDirection: 'row', gap: 8 }}>{foot}</View>
      </View>
    </View>
  );
}

// ---------- 開始之前 ----------
function Setup({ B, start, resume }) {
  const [starters] = useState(() => B.starters()), [own] = useState(() => B.owned(S.decks)), all = [...own, ...starters], ok = (id) => all.some((d) => d.id === id && !d.err.length), was = read('battlePick', {}), [st0, setSt0] = useState(() => read('battle')), good = B.good(st0);
  const [me, setMe] = useState(() => [S.activeId, was.me, own.find((d) => !d.err.length)?.id, 'SD01'].find(ok)), [foe, setFoe] = useState(ok(was.foe) ? was.foe : '?'), [lv, setLv] = useState(was.lv || 1), [help, setHelp] = useState(false), no = all.find((d) => d.id === me)?.no || [];
  const row = (d, on, set) => (
    <Pressable key={d.id} testID={`d${d.id}`} disabled={!!d.err.length} onPress={() => set(d.id)} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!d.err.length }} accessibilityLabel={`${d.name} ${d.err[0] || d.sub}`} style={{ width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 62, padding: 6, borderRadius: 10, borderWidth: on ? 2 : 1, borderColor: on ? C.price : C.line, backgroundColor: C.panel2, opacity: d.err.length ? 0.6 : 1 }}>
      {d.top ? <Pic u={imgOf(card(d.top.id) || {}, S.lang)} style={{ width: 36, height: 50, borderRadius: 4, backgroundColor: C.line }} contentFit="cover" /> : <View style={{ width: 36, height: 50, borderRadius: 4, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' }}><T b s={20} c={C.muted}>?</T></View>}
      <View style={{ flex: 1 }}><T b s={13} numberOfLines={2}>{d.name}</T><T s={11} c={d.err.length ? C.up : C.muted} numberOfLines={2}>{d.err[0] || d.sub}</T></View>
    </Pressable>), box = (t, kids) => <View style={st.panel}><T b s={16}>{t}</T>{kids}</View>, wrap = { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 };
  const go = () => { const x = foe === '?' ? starters[Math.floor(Math.random() * 6)] : starters.find((d) => d.id === foe), m = all.find((d) => d.id === me); save('battlePick', { me, foe, lv }); start({ decks: [m.l, x.l], names: [m.name, x.name], first: Math.random() < 0.5 ? 0 : 1, lv }); };
  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
      {good ? <View style={[st.panel, { borderColor: C.price }]}><T>你有一局未打完：{st0.names.join(' vs ')}</T><View style={{ flexDirection: 'row', gap: 8 }}><Btn t="繼續上一局" kind="primary" style={{ flex: 2 }} onPress={() => resume(st0)} /><Btn t="唔要" style={{ flex: 1 }} onPress={() => { save('battle', null); setSt0(null); }} /></View></View> : null}
      {box('你用邊副牌', <>{own.length ? null : <Hint>你未有自己嘅牌組，可以先用預組試玩。</Hint>}<View style={wrap}>{all.map((d) => row(d, d.id === me, setMe))}</View></>)}
      {box('電腦用邊副牌', <View style={wrap}>{[{ id: '?', name: '隨機', err: [], sub: '六副預組抽一副' }, ...starters].map((d) => row(d, d.id === foe, setFoe))}</View>)}
      {box('難度', <Seg value={lv} onChange={setLv} opts={[[1, '普通'], [2, '難']]} />)}
      {no.length ? <T c={C.up} s={13}>以下卡嘅效果未支援，對戰時當冇效果：{no.join('、')}</T> : null}
      <Btn t="開始對戰" kind="primary" style={{ minHeight: 50 }} onPress={go} />
      <View style={st.panel}><Pressable onPress={() => setHelp(!help)} accessibilityRole="button" accessibilityState={{ expanded: help }} style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 30, alignItems: 'center' }}><T b>點玩？規則重點</T><Icon n={help ? 'chevron-up' : 'chevron-down'} c={C.muted} /></Pressable>
        {help ? <><Rules /><Hint style={{ lineHeight: 18 }}>規則按官方綜合規則書 1.04 版寫。呢個係非官方試玩，同出版商冇關係；官方有任何裁定，以官方為準。</Hint></> : null}</View>
      <Hint style={{ lineHeight: 18 }}>全部喺你部手機計，唔使登入，唔會上載你嘅牌組。電腦睇唔到你嘅手牌。</Hint>
    </ScrollView>
  );
}

export default function Battle({ navigation }) {
  useS(); useEngine();
  const ins = useSafeAreaInsets(), win = useWindowDimensions(), [, tick] = useReducer((n) => n + 1, 0), ref = useRef(null);
  if (!ref.current) {
    const ui = { on: false, bar: null, dlg: null, log: [], msg: '', ev: null };
    const B = HR.table({
      T: tr, en: false, all: () => S.g.cards, card, toast, draw: (ev) => { ui.ev = ev; tick(); }, bar: (o) => { ui.bar = o; tick(); }, list: (o) => { ui.dlg = { k: 'list', ...o }; tick(); }, close: () => { if (ui.dlg) { ui.dlg = null; tick(); } },
      log: (t, big) => { if (t) { ui.msg = t; ui.log = [[t, big], ...ui.log].slice(0, 400); } }, save: (x) => save('battle', x && { ...x, hist: x.hist.slice(), v: B.VER }), begin: () => { Object.assign(ui, { on: true, dlg: null, log: [], msg: '', ev: null }); tick(); },
      engine: (on) => { const off = listen('bot', on); return { post: (m) => post('bot', m), stop: off }; }, over: (win, how) => { ui.dlg = { k: 'over', win, how }; tick(); }, setup: () => { ui.on = false; ui.dlg = null; tick(); },
    });
    ref.current = { B, ui }; if (__DEV__) globalThis.BT = ref.current; // 測試用
  }
  const { B, ui } = ref.current, live = ui.on && !!B.g, dlg = (d) => { ui.dlg = d; tick(); }, close = () => { ui.dlg = null; tick(); }, leave = () => { B.leave(); ui.on = false; ui.dlg = null; tick(); };
  const sheet = (u) => { if (B.info(u)) dlg({ k: 'card', u }); else toast('對手嘅蓋卡，睇唔到'); };
  useEffect(() => () => B.pause(), []); // 離開就停，局面已經存低
  useEffect(() => { navigation.setOptions({ headerShown: !live }); }, [live]);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { if (!ui.dlg) return false; close(); return true; }); return () => s.remove(); }, []);
  const run = (p) => p.catch(() => { save('battle', null); B.pause(); ui.on = false; toast('接唔返上一局，請重新開始'); tick(); });
  if (!S.g?.cards || S.gameId !== 'hero-rush') return <View style={{ flex: 1, backgroundColor: C.bg }}><Empty t="請先轉去 Hero Rush" /></View>;
  if (!live) return <View style={{ flex: 1, backgroundColor: C.bg }}><Setup B={B} start={(x) => run(B.fresh(x))} resume={(x) => run(B.start(x))} /></View>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 4 }}>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="返回" hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon n="chevron-back" s={24} /></Pressable>
        <T b s={14} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{B.st.names.join(' vs ')}</T>
        <Pressable testID="menu" onPress={() => dlg({ k: 'menu' })} accessibilityRole="button" accessibilityLabel="選單" hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon n="menu" s={24} /></Pressable>
      </View>
      <View style={{ flex: 1, marginBottom: ins.bottom + 6 }} importantForAccessibility={ui.dlg ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!ui.dlg}><Board key={B.run} B={B} ui={ui} sheet={sheet} dlg={dlg} size={{ w: win.width, h: win.height - ins.top - ins.bottom - 50 }} /></View>
      <Dialog B={B} ui={ui} dlg={dlg} close={close} leave={leave} />
    </View>
  );
}
