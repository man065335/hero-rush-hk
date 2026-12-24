'use strict';
// Hero Rush 電腦對手。做法：每個可以揀嘅選擇都試行好多次（之後雙方用簡單規則快速打落去），揀平均結果最好嗰個。
// 唔會偷睇：試行之前會將電腦睇唔到嘅卡（玩家手牌、蓋卡、雙方卡組）亂數調換，所以佢唔知玩家手上有咩。
(() => {
  const { AB, FL, Z4, DEP } = HR;
  const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---------- 評分（1 分左右 = 1 張手牌） ----------
  const W = { rp: 3, late: 0.35, gap: 0.8, hand: 1.1, base: 1, field: 1, set: 0.8, deck: 0.06 };
  const ABV = [[AB.blk, 0.5], [AB.dbl, 1.4], [AB.ast, 0.9], [AB.air, 0.9], [AB.qck, 0.3], [AB.ons, 1.1]], abv = (y) => { let v = 0; for (const [k, x] of ABV) if (y & k) v += x; return v; };
  const card = (d) => (d.w ??= 0.3 + d.p * 0.0004 + Math.min(d.r, 4) * 0.4 + d.l * 0.12 + abv(d.ab) + d.f.length * 0.35); // 張卡本身（手牌、撤退區）
  const live = (c) => 0.3 + c.P * 0.00045 + Math.min(c.R, 4) * 0.4 + c.L * 0.08 + abv(c.Y) + (c.lz ? 0 : c.d.f.length * 0.3) + c.a.length * 0.3 - (c.X & FL.na ? 1 : 0); // 喺戰區
  const seat = (c) => (c.x ? W.set : c.z === 'S' ? 0.4 + c.L * 0.3 + (c.d.f.some((f) => f.z === 's' || f.z === 'f') ? 0.4 : 0) : live(c)); // 喺場上
  const rps = (n) => { let v = 0; for (let i = 0; i < Math.min(n, 9); i++) v += W.rp * (1 + W.late * Math.max(0, i - 3)); return v; }; // 愈近 9 張愈值錢
  function side(g, p) {
    const q = g.s.pl[p]; let v = rps(q.rp), n = q.H.length; for (const c of g.B(p)) v += W.field * live(c); for (const u of q.S) v += W.base * seat(g.$(u));
    for (const u of q.H) v += W.hand * (0.7 + 0.12 * card(g.$(u).d)); if (n > 7) v -= (n - 7) * 0.6; const d = q.D.length; if (d < 14) v -= (14 - d) * (14 - d) * W.deck; return v;
  }
  // 下一個行動嘅玩家打到對面幾多個破綻
  function threat(g, p) {
    const a = [...g.B(p), ...g.S(p)].filter((c) => c.R > 0 && !(c.X & FL.na)).map((c) => c.R).sort((x, y) => y - x).slice(0, 4), q = 1 - p; if (!a.length) return 0; let v = 0, k = a.length;
    for (const [z, w] of [['F', 1], ['L', 0.8], ['R', 0.8], ['B', 0.45]]) if (!g.s.pl[q][z] && k > 0 && a[0] > DEP[z]) { v += w; k--; } return v * W.gap * W.rp;
  }
  function score(g, p) { const s = g.s; if (s.win != null) return s.win === p ? 1000 - s.n : -1000 + s.n; g.calc(); return side(g, p) - side(g, 1 - p) + (s.p === p ? threat(g, p) : -threat(g, 1 - p)); }

  // ---------- 簡單規則（試行用，亦用嚟排選擇） ----------
  // 邊啲「揀卡」係壞事：揀到對方就揀最值錢，揀到自己就揀最唔值錢
  const BAD = new Set(['kill', 'prune', 'base', 'bounce', 'cover', 'mute', 'lock', 'lvdn', 'down', 'rdn', 'hurt', 'cutfoe', 'cost', 'home', 'disc', 'cut', 'bot', 'limit', 'pull', 'set']);
  const worth = (g, c) => (g.isF(c) && c.z !== 'A' ? seat(c) : card(c.d));
  function pickVal(g, r, c) {
    const own = (g.isF(c) ? c.p : c.o) === r.p, k = r.key; let v = worth(g, c);
    if (k === 'down' && r.v?.p) { if (g.isC(c) && c.P + r.v.p <= 0) v += 4; const b = g.s.bt; if (b && (b.a === c.u || b.t === c.u)) v += 2; } else if (k === 'rdn') v = c.R + v * 0.2;
    else if (k === 'up' || k === 'rset') { const b = g.s.bt; if (g.inB(c)) v += 1; if (b && (b.a === c.u || b.t === c.u)) v += 2.5; } else if (k === 'back' || k === 'put' || k === 'att') v = card(c.d) + c.d.l * 0.1; else if (k === 'host') v += g.inB(c) ? 1.5 : 0; else if (k === 'max') v = c.P || c.d.p;
    return BAD.has(k) === own ? -v : v;
  }
  function pickBest(g, r, R, noise) {
    const l = r.us.map((u) => [u, pickVal(g, r, g.$(u)) + R() * noise]).sort((a, b) => b[1] - a[1]); let n = r.n;
    if (r.all) n = R() < 0.8 ? r.all : 0; else if (r.min < r.n) n = r.min === 0 && r.n === 1 ? (R() < 0.85 ? 1 : 0) : r.key === 'cost' ? r.min + Math.floor(R() * (r.n - r.min + 1)) : R() < 0.75 ? r.n : r.min;
    return l.slice(0, n).map((x) => x[0]);
  }
  // 撤退邊啲嚟號召：總值最低而 Lv 啱啱好
  function fuel(g, p, c, need, us, R, noise = 0) {
    const must = g.clash(c, p) ? us.filter((u) => { const x = g.$(u); return !x.x && (x.d.n === c.d.n || g.A(x).some((a) => a.d.n === c.d.n)); }) : []; let left = need, cost = 0; for (const u of must) { left -= g.fl(g.$(u)); cost += seat(g.$(u)); }
    if (left < 0) return null; const dp = Array(left + 1).fill(null); dp[0] = [cost, must];
    for (const u of us) if (!must.includes(u)) { const x = g.$(u), v = g.fl(x); if (!v || v > left) continue; const w = seat(x) + x.a.length * 0.3 + (noise ? R() * noise : 0); for (let s = left; s >= v; s--) if (dp[s - v] && (!dp[s] || dp[s - v][0] + w < dp[s][0])) dp[s] = [dp[s - v][0] + w, [...dp[s - v][1], u]]; }
    return dp[left] && dp[left][1].length ? dp[left] : null;
  }
  // 攻擊一個目標嘅得失
  function hit(g, a, z, t, gapv) {
    if (!t) return gapv + (a.Y & AB.ons ? gapv : 0); const x = a.P, y = t.P;
    if (x > y) return live(t) * 0.8 + (a.Y & AB.ast ? gapv : 0) + 0.2; if (x === y) return live(t) * 0.8 - (a.Y & AB.qck ? 0 : live(a) * 0.8); return -live(a) * 0.8 - 0.5;
  }
  const gapv = (g, p) => { const n = g.s.pl[p].rp; return n >= 8 ? 200 : W.rp * (1 + W.late * Math.max(0, n - 3)); };
  // 排位：試晒所有排法，計順住次序攻擊大概攞幾多分
  function arrange(g, p, us, R, noise, top) {
    g.calc(); const cs = us.map((u) => g.$(u)), q = 1 - p, foe = Z4.map((z) => g.at(q, z)), gv = gapv(g, p), out = [];
    const foeR = g.F(q).some((c) => c.R > 0), go = (i, used, at) => {
      if (i === cs.length) {
        let v = 0; const f = foe.slice(); for (const z of Z4) { const c = at[z]; if (!c) { v -= foeR ? (z === 'F' ? 1.6 : z === 'B' ? 0.5 : 1.1) : 0; continue; } v += c.P * (z === 'F' ? 0.0003 : z === 'B' ? 0 : 0.00012); if (c.X & FL.na) continue; let b = 0, bi = -1; for (let k = 0; k < 4; k++) if (DEP[z] + DEP[Z4[k]] + 1 <= c.R) { const h = hit(g, c, Z4[k], f[k], gv); if (h > b) { b = h; bi = k; } } v += b; if (bi >= 0 && f[bi] && c.P >= f[bi].P) f[bi] = null; }
        out.push([v + R() * noise, at]); return;
      }
      for (const z of Z4) if (!used.includes(z)) go(i + 1, used + z, { ...at, [z]: cs[i] });
    };
    go(0, '', {}); out.sort((a, b) => b[0] - a[0]); return out.slice(0, top).map(([, at]) => Object.fromEntries(Object.entries(at).map(([z, c]) => [z, c.u])));
  }
  function atkVal(g, p, x) {
    const a = g.$(x.a), t = x.t ? g.$(x.t) : null; let v = hit(g, a, x.z, t, gapv(g, p)); // 打甩個位，後面嘅隊友就有破綻打
    if (t && a.P >= t.P) for (const c of g.B(p)) if (c !== a && !c.at && !c.sk && DEP[c.z] > DEP[a.z] && DEP[c.z] + DEP[x.z] + 1 <= c.R && !(c.X & FL.na)) { v += gapv(g, p) * 0.5; break; } return v;
  }
  function actVal(g, p, a) { // 行動階段
    const s = g.s, q = s.pl[p], c = g.$(a.u), gaps = g.gaps(p);
    if (a.t === 'dep') return q.D.length > 7 ? 3.4 - card(c.d) * 0.4 + (c.d.l > 3 ? 0.2 : 0) : -1;
    if (a.t === 'call') { const need = g.hand(c).l; if (need <= 3) return gaps ? 1.6 + card(c.d) * 0.4 : q.S.length < 5 ? 0.6 + c.d.l * 0.1 : 0; const f = fuel(g, p, c, need, g.fuel(p, c).map((x) => x.u)); return f ? 0.8 + (card(c.d) * 1.15 - f[0]) * 0.5 : -1; }
    if (a.t === 'mv') return g.inB(c) ? -0.6 : gaps ? 1.4 + live(c) * 0.2 : -1; return c.z === 'H' ? 0.9 : 1.2;
  }
  function cntVal(g, p, a) { // 應對
    const s = g.s, b = s.bt, c = g.$(a.u); if (!b) return a.t === 'call' ? 0.9 : 0.4; const mine = s.p === p, A = g.$(b.a), t = b.t ? g.$(b.t) : null, gv = gapv(g, s.p), now = hit(g, A, b.z, t, gv);
    if (a.t === 'blk') return now - hit(g, A, c.z, c, gv) + 0.2; if (a.t === 'call') return !mine && g.gaps(p) ? (now > 0 ? 1.4 : 0.5) : 0.2; return (mine ? now < 0 : now > 0) ? 1 : 0.3;
  }
  const best = (l, f, R, noise) => { let b = null, v = -1e9; for (const x of l) { const y = f(x) + R() * noise; if (y > v) { v = y; b = x; } } return [b, v]; };
  function spotVal(g, r, z) { const c = g.$(r.u), q = g.s.pl[r.side ?? r.p], R0 = c.R || c.d.r, P0 = c.P || c.d.p; if (z === 'S') return 0.1; const b = g.s.bt; let v = z === 'F' ? 1 + P0 * 0.0002 : z === 'B' ? 0.4 + (R0 > 2 ? 0.6 : 0) : 0.8 + (R0 > 1 ? 0.3 : 0); if (b && g.s.p !== r.p && b.z === z && !b.t) v += 1.5; return (r.side ?? r.p) === r.p ? v : -v; }
  function fast(g, r, R) {
    const p = r.p;
    switch (r.k) {
      case 'main': { if (!r.acts.length) return { t: 'end' }; const [a, v] = best(r.acts, (a) => actVal(g, p, a), R, 1.2); return v < 0.9 ? { t: 'end' } : a; }
      case 'adj': return arrange(g, p, r.us, R, 0.6, 1)[0];
      case 'atk': { const [x, v] = best(r.ts, (x) => atkVal(g, p, x), R, 0.4); return v > 0.15 ? x : { skip: x.a }; }
      case 'cnt': { const [a, v] = best(r.acts, (a) => cntVal(g, p, a), R, 0.8); return v < 0.9 ? { t: 'pass' } : a; }
      case 'pick': return pickBest(g, r, R, 0.7);
      case 'yes': return R() < 0.85; case 'spot': return best(r.zs, (z) => spotVal(g, r, z), R, 0.5)[0]; case 'order': return 0; case 'opt': return Math.floor(R() * r.n);
      case 'sac': return fuel(g, p, g.$(r.u), r.need, r.us, R, 0.5)[1]; case 'aim': return best(r.ts, (x) => atkVal(g, g.$(r.u).p, { a: r.u, ...x }) * (g.$(r.u).p === p ? 1 : -1), R, 0.3)[0];
      case 'mull': { const l = r.us.map((u) => g.$(u)), low = l.filter((c) => c.d.l <= 3).length; return low >= 4 ? [] : l.filter((c) => c.d.l > 3).slice(0, Math.max(0, 6 - low - (low > 2 ? 2 : 1))).map((c) => c.u); }
    }
    throw new Error('AI ' + r.k);
  }

  // ---------- 有咩可以揀 ----------
  const uniq = (l, f) => { const m = new Map(); for (const x of l) { const k = f(x); if (!m.has(k)) m.set(k, x); } return [...m.values()]; };
  function options(g, r, R) {
    const p = r.p, id = (u) => { const c = g.$(u); return g.isF(c) || c.a.length ? 'u' + u : c.z + c.d.num; };
    switch (r.k) {
      case 'main': { const l = uniq(r.acts, (a) => a.t + id(a.u) + (a.f || '')), dep = l.filter((a) => a.t === 'dep').sort((a, b) => actVal(g, p, b) - actVal(g, p, a)).slice(0, 4); return [{ t: 'end' }, ...dep, ...l.filter((a) => a.t !== 'dep')]; }
      case 'cnt': return [{ t: 'pass' }, ...uniq(r.acts, (a) => a.t + id(a.u) + (a.f || ''))];
      case 'adj': return [null, ...arrange(g, p, r.us, R, 0, 6)];
      case 'atk': return [...r.ts.slice().sort((a, b) => atkVal(g, p, b) - atkVal(g, p, a)).slice(0, 12), ...uniq(r.ts, (x) => x.a).map((x) => ({ skip: x.a }))];
      case 'aim': return r.ts; case 'yes': return [true, false]; case 'spot': return r.zs; case 'opt': return Array.from({ length: r.n }, (_, i) => i);
      case 'order': return uniq(r.us.map((u, i) => i), (i) => r.us[i] + ':' + r.fs[i]).slice(0, 6);
      case 'sac': { const o = [fuel(g, p, g.$(r.u), r.need, r.us, R)[1]]; for (let i = 0; i < 14; i++) o.push(fuel(g, p, g.$(r.u), r.need, r.us, R, i < 7 ? 2 : 8)[1]); return uniq(o, (a) => a.slice().sort().join()).slice(0, 7); }
      case 'pick': {
        const l = uniq(r.us, id).sort((a, b) => pickVal(g, r, g.$(b)) - pickVal(g, r, g.$(a))), none = r.min === 0 ? [[]] : []; if (r.n === 1) return [...l.slice(0, 12).map((u) => [u]), ...none];
        const s = r.us.slice().sort((a, b) => pickVal(g, r, g.$(b)) - pickVal(g, r, g.$(a))), o = [], sz = r.all ? [r.all] : r.min === r.n ? [r.n] : [r.n, ...(r.n - r.min > 1 ? [Math.max(1, r.n - 1), 1] : []), ...(r.min ? [r.min] : [])];
        for (const n of new Set(sz)) { o.push(s.slice(0, n)); for (let i = 0; i < 4; i++) o.push(s.map((u) => [u, pickVal(g, r, g.$(u)) + R() * (2 + i * 2)]).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0])); }
        return [...uniq(o, (a) => a.slice().sort().join()).slice(0, 8), ...none];
      }
    }
    return null;
  }

  // ---------- 試行 ----------
  // 將 p 睇唔到嘅卡亂數調換：對方手牌、卡組、蓋卡（未見過嘅）一堆，自己卡組一堆
  function hide(g, p, R) {
    const s = g.s, mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = l[i].d; l[i].d = l[j].d; l[j].d = t; } }, q = s.pl[1 - p];
    mix([...q.H, ...q.D, ...q.S.filter((u) => s.c[u].x)].map((u) => s.c[u]).filter((c) => !c.kn)); mix(s.pl[p].D.map((u) => s.c[u]).filter((c) => !c.kn)); g.dirty = true;
  }
  // snap = 上一個穩定位嘅副本，hist = 之後答過嘅答案；返返行到而家呢條問題嘅局面
  function replay(snap, hist) { const g = snap.clone(), it = g.run(); let r = it.next(); for (const a of hist) r = it.next(a); return [g, it, r]; }
  function sim(snap, hist, a, p, seed, turns, mix) {
    const R = rng(seed), [g, it] = replay(snap, hist), end = g.s.n + turns; hide(g, p, R); g.s.rng = (seed * 7919) | 0; g.quick = true;
    let r = it.next(a), n = 0, one = null; while (!r.done && !(r.value.st && g.s.n >= end) && ++n < 500) { if (one == null && turns > 1 && r.value.st && g.s.n === end - 1) one = score(g, p); r = it.next(fast(g, r.value, R)); }
    const v = score(g, p); return one == null ? v : one * (1 - mix) + v * mix;
  }
  // 揀答案。lv 1 = 普通（睇到自己回合完，每個選擇試 2 次）、2 = 難（睇埋對手下一個回合，試多好多次）。數字係電腦自己對打幾千局揀出嚟
  function think(snap, hist, lv, seed = 1, o = {}) {
    const R = rng(seed), [g, , { value: r }] = replay(snap, hist), p = r.p; if (r.k === 'mull') return fast(g, r, R); let l = options(g, r, R); if (l.length < 2) return l[0];
    const hard = lv > 1, ms = o.ms ?? (hard ? 900 : 400), cap = o.cap ?? (hard ? 32 : 2), turns = hard ? 2 : 1, top = W.top ?? (hard ? 0.3 : 1), mix = W.mix ?? 0.3, t0 = Date.now(), st = l.map((a) => ({ a, l: [], v: 0, n: 0 })), mine = snap.s.p === p; let on = st.slice(); // 自己回合：之後點行自己話事，所以睇最好嗰幾次嘅平均
    const mean = (x) => { const k = mine ? Math.max(1, Math.round(x.n * top)) : x.n, y = x.l.slice().sort((a, b) => b - a); let v = 0; for (let i = 0; i < k; i++) v += y[i]; return v / k; };
    for (let i = 0; i < cap && on.length > 1; i++) {
      for (const x of on) { x.l.push(sim(snap, hist, x.a, p, (seed + i * 101) | 0, turns, mix)); x.n++; if (Date.now() - t0 > ms && i > 0) break; }
      if (Date.now() - t0 > ms) break; if (i === 2 || i === 5 || i === 11 || i === 19) { for (const x of on) x.v = mean(x); on.sort((a, b) => b.v - a.v); on = on.slice(0, Math.max(2, Math.ceil(on.length / 2))); }
    }
    const k = Math.max(...on.map((x) => x.n)); on = on.filter((x) => x.n === k); for (const x of on) x.v = mean(x); let b = on[0]; for (const x of on) if (x.v > b.v + 1e-9) b = x; if (o.log) o.log(r, st); return b.a;
  }
  // 背景嗰邊：有一局一模一樣嘅對局（同一個種子、同一批答案），輪到電腦就諗好再話返俾畫面。網頁喺 Worker 行，App 喺隱形嘅 WebView 行。
  // post({ id, a, k })：a = 答案，k = 核對碼，畫面嗰邊計到唔一樣就即係行歪咗
  function bot(post) {
    let g, it, r, snap, hist, lv, seed, n, id; const give = (a) => { hist.push(a); r = it.next(a); }, mark = () => { if (!r.done && r.value.st) { snap = g.clone(); hist = []; } };
    const run = () => { for (;;) { mark(); if (r.done || r.value.p !== 1) return; const a = think(snap, hist, lv, seed + ++n * 13); post({ id, a, k: g.s.rng ^ g.s.t }); give(a); } };
    return (m) => {
      if (m.decks) { ({ id, lv, seed } = m); n = m.hist.length; const k = m.defs.map(HR.make); g = HR.start({ decks: m.decks.map((d) => d.map((i) => k[i])), seed, first: m.first }); it = g.run(); r = it.next(); hist = []; for (const a of m.hist) { mark(); give(a); } } else if (m.id === id) give(m.a); else return;
      run();
    };
  }
  HR.ai = { think, fast, options, score, hide, replay, rng, bot, W };
})();
