// Hero Rush 對戰引擎測試：node scripts/test-battle.mjs [亂打幾多局] [種子]
//   1. 每張角色卡都要有效果程式（或者冇效果）
//   2. 用官方規則逐條驗（射程、號召、相殺、替換、結附…）
//   3. 隨機牌組亂打，每一步檢查局面有冇壞
//   4. 電腦對電腦（普通對難），每一步一樣檢查
//   5. App 用嘅嗰份同網站一樣（scripts/app-shared.mjs）
import { readFileSync } from 'node:fs';
for (const f of ['core', 'fx', 'ai']) (0, eval)(readFileSync(new URL(`../js/battle/${f}.js`, import.meta.url), 'utf8'));
const { HR } = globalThis, games = +(process.argv[2] || 300), seed0 = +(process.argv[3] || 1);
const all = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url))).filter((c) => c.cardType === 'character'), num = new Map(); for (const c of all) if (!num.has(c.number)) num.set(c.number, HR.def(c, all));
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
ok([...num.values()].every((d) => !d.no), '有卡未寫效果：' + [...num.values()].filter((d) => d.no).map((d) => d.num).join(' '));

// ---------- 2. 規則 ----------
const D = (n) => num.get(n), filler = D('SD01-013') || [...num.values()].find((d) => d.fl);
// 擺一個局面：{ F, L, R, B, S: [...], K: [...蓋卡], H, T, V, D }（卡號），玩家 0 先
function board(a, b = {}, o = {}) {
  const g = HR.start({ decks: [Array(50).fill(filler), Array(50).fill(filler)], seed: o.seed || 5, first: 0 }), s = g.s, at = {};
  for (const [p, x] of [[0, a], [1, b]]) {
    for (const u of s.pl[p].H) { s.c[u].z = 'D'; s.pl[p].D.unshift(u); } s.pl[p].H = [];
    const mk = (n, own = p) => { const c = s.c[s.pl[own].D.shift()]; c.d = D(n) || (() => { throw new Error('冇呢張 ' + n); })(); (at[n] ||= []).push(c); return c; };
    const seat = (v, z) => { const [n, ...att] = Array.isArray(v) ? v : [v], c = mk(n); c.p = p; g.seat(c, p, z); for (const x2 of att) { const k = mk(x2); k.z = 'A'; k.h = c.u; k.p = p; c.a = [...c.a, k.u]; } return c; };
    for (const z of HR.Z4) if (x[z]) seat(x[z], z); for (const v of x.S || []) seat(v, 'S'); for (const v of x.K || []) seat(v, 'S').x = true;
    for (const z of 'HTV') for (const n of x[z] || []) { const c = mk(n); c.z = z; s.pl[p][z].push(c.u); } for (const n of (x.D || []).slice().reverse()) { const c = mk(n); s.pl[p].D.push(c.u); }
    s.pl[p].rp = x.rp || 0;
  }
  s.n = o.n || 3; s.p = o.p || 0; s.ph = o.ph || 'main'; g.dirty = true; g.at1 = (n, i = 0) => at[n][i]; return g;
}
// 行一段：ans(req) 俾答案；返返最後一個問題
function drive(it, ans, max = 400) { let r = it.next(), n = 0; while (!r.done && n++ < max) { const a = ans(r.value); if (a === undefined) return r.value; r = it.next(a); } return r.value; }
const first = (r) => r.k === 'pick' ? r.us.slice(0, r.n) : r.k === 'yes' ? true : r.k === 'spot' ? r.zs[0] : r.k === 'order' ? 0 : r.k === 'opt' ? 0 : r.k === 'aim' ? r.ts[0] : undefined;
const play = (g, gen, ans = first) => drive(gen, ans);
{ // 射程由自己企嘅位計：先鋒打先鋒 1、側翼打先鋒 2、後衛打先鋒 3
  const g = board({ F: 'SD01-013', L: 'SD01-013', B: 'BP01-091' }, { F: 'SD01-013', L: 'SD01-013', R: 'SD01-013', B: 'SD01-013' });
  eq(g.targets(g.at(0, 'F')).map((t) => t.z).join(''), 'F', 'R1 喺先鋒淨係打到先鋒'); eq(g.targets(g.at(0, 'L')).length, 0, 'R1 喺側翼打唔到'); eq(g.targets(g.at(0, 'B')).map((t) => t.z).join(''), 'FLR', 'R4 喺後衛打到先鋒同側翼');
}
{ // 號召：Lv6 要撤退加埋啱啱 6；蓋卡當 Lv1
  const g = board({ F: 'SD01-013', L: 'SD01-013', K: ['SD01-013', 'SD01-013'], H: ['BP01-001'] }), c = g.at1('BP01-001'), f = g.at(0, 'F'), l = g.at(0, 'L'), k = g.K(0);
  ok(g.canCall(0, c), 'Lv3+3 可以號召 Lv6'); ok(g.okFuel(0, c, [f.u, l.u]), '3+3=6'); ok(!g.okFuel(0, c, [f.u, k[0].u]), '3+1≠6'); ok(!g.okFuel(0, c, []), '冇撤退唔得');
  play(g, g.act(0, { t: 'call', u: c.u, sac: [f.u, l.u], z: 'F' })); eq([c.z, f.z, l.z], ['F', 'T', 'T'], '號召後位置');
}
{ // 相殺：兩張都撤退；攻擊破綻：時間線 +1
  const g = board({ F: 'SD01-013' }, { F: 'SD01-013' }, { ph: 'atk' }), a = g.at(0, 'F'), t = g.at(1, 'F'); drive(g.run(), (r) => (r.k === 'atk' ? r.ts[0] : r.k === 'cnt' ? { t: 'pass' } : first(r))); eq([a.z, t.z, g.s.pl[0].rp], ['T', 'T', 0], '同戰力相殺');
  const h = board({ F: 'SD01-013' }, {}, { ph: 'atk' }); drive(h.run(), (r) => (r.k === 'atk' ? r.ts[0] : r.k === 'cnt' ? { t: 'pass' } : first(r))); eq(h.s.pl[0].rp, 1, '打破綻得 1 分');
}
{ // 第 9 張衝擊卡即刻贏；猛襲一次得 2
  const g = board({ F: 'SD06-001', rp: 7 }, {}, { ph: 'atk' }); drive(g.run(), (r) => (r.k === 'atk' ? r.ts[0] : r.k === 'cnt' ? { t: 'pass' } : first(r))); eq([g.s.win, g.s.pl[0].rp], [0, 9], '猛襲 7→9 即勝');
}
{ // 戰力減到 0 撤退；超出部分仍然計
  const g = board({ F: 'SD01-013' }, { F: 'BP01-024' }), t = g.at(1, 'F'); play(g, g.up(t, { p: -1000 }, g.at(0, 'F'))); eq(t.z, 'T', '戰力 500-1000 撤退');
}
{ // 唯一：場上有同名就唔可以再放
  const g = board({ F: 'BP02-012', H: ['BP02-012'], S: ['SD01-013', 'SD01-013'] }), c = g.at1('BP02-012', 1); eq(g.fits(c, 0, 'f').length, 0, '唯一'); ok(g.canCall(0, c), '但可以撤退舊嗰張嚟號召'); ok(!g.okFuel(0, c, g.S(0).map((x) => x.u)), '唔撤退舊嗰張唔得');
}
{ // 結附：跟住去撤退區，觸發「跟隨」效果
  const g = board({ F: ['SD01-013', 'SP01-028'] }), h = g.at(0, 'F'), w = g.at1('SP01-028'); eq(g.r(h), 0, '結附 R-1'); drive((function* () { yield* g.ret(h, null); yield* g.flush(); })(), first); eq([h.z, 'FLRB'.includes(w.z)], ['T', true], '終極蜘蛛俠跟隨後返場');
}
{ // 變更蓋過之前嘅增減，之後嘅增減再加
  const g = board({ F: 'SD01-013' }), c = g.at(0, 'F'); play(g, g.up(c, { r: 2 }, null)); play(g, g.up(c, { rs: 1 }, null)); eq(g.r(c), 1, '變更蓋過 +2'); play(g, g.up(c, { r: 1 }, null)); eq(g.r(c), 2, '變更後再 +1');
}
{ // 替換：位置、狀態、結附卡都交換
  const g = board({ F: ['LP01-045', 'SP01-036'], S: ['SD01-013'] }), a = g.at(0, 'F'), b = g.S(0)[0]; play(g, g.up(a, { p: 1000 }, null)); play(g, g.swap(a, b, null)); eq([a.z, b.z, b.a.length, a.a.length, g.pw(b)], ['S', 'F', 1, 0, 4500 + 1000 + 1000], '互相替換');
  const h = board({ F: ['SD01-013', 'SP01-064'] }), m = h.at1('SP01-064'), o = h.at(0, 'F'); play(h, h.swap(m, o, null)); eq([m.z, o.z, o.h === m.u, m.a.length], ['F', 'A', true, 1], '結附卡同被結附卡替換');
}
{ // 失去效果：反毒液結附；奧丁獲得撤退區效果
  const g = board({ F: ['BP01-006', 'SP01-067'] }), c = g.at(0, 'F'); eq([g.pw(c), g.r(c)], [500, 2], '黑豹失去效果');
  const h = board({ F: 'BP02-002', T: ['SD05-013'], H: ['SD01-013'] }), m = h.at(0, 'F'); play(h, h.act(0, { t: 'fx', u: m.u, f: m.d.f[0].id })); eq(h.fx(m).length, 2, '奧丁多咗一個效果');
}
{ // 攔截、應對：對方攻擊時
  const g = board({ F: 'BP01-006' }, { F: 'SD01-013', L: 'LP01-058' }, { ph: 'atk' }), b = g.at(1, 'L'); let saw = 0; // R2 打到側翼
  drive(g.run(), (r) => (r.k === 'atk' ? r.ts.find((t) => t.z === 'F') : r.k === 'cnt' ? (r.p === 1 && r.acts.some((a) => a.t === 'blk') ? (saw++, r.acts.find((a) => a.t === 'blk')) : { t: 'pass' }) : r.k === 'main' ? undefined : first(r))); eq([saw, b.bd > 0 || b.z === 'T'], [1, true], '攔截改咗目標');
}
{ // 場上嘅卡屬於擁有者：對方嘅卡撤退去返對方撤退區
  const g = board({ H: ['BP01-028'] }, { S: ['SD01-013'] }), c = g.at1('BP01-028'), t = g.S(1)[0]; play(g, g.act(0, { t: 'fx', u: c.u, f: c.d.f[0].id }), (r) => (r.k === 'pick' && r.p === 0 ? [r.us.find((u) => u === t.u) || r.us[0]] : first(r))); eq([c.z, c.p, t.z], ['S', 1, 'T'], '黑寡婦深入敵後'); play(g, g.ret(c, null)); eq([c.z, g.s.pl[0].T.includes(c.u)], ['T', true], '返自己撤退區');
}
{ // 洛基由手牌結附敵方：R 變 0 打唔到
  const g = board({ H: ['LP01-055'] }, { F: 'SD01-013' }), c = g.at1('LP01-055'), t = g.at(1, 'F'); play(g, g.act(0, { t: 'fx', u: c.u, f: c.d.f[0].id })); eq([g.r(t), g.pw(t), c.p], [0, 5500, 1], '洛基控制者轉咗做對方');
}
{ // 卡組冇卡即輸
  const g = board({ F: 'LP01-042' }); g.s.pl[0].D.splice(0, g.s.pl[0].D.length - 2); play(g, g.act(0, { t: 'fx', u: g.at(0, 'F').u, f: g.at(0, 'F').d.f[0].id })); eq(g.s.win, 1, '捨棄到冇卡組就輸');
}
{ // 減少數加減：嚎叫翻倍、托尼每張 Lv6 減 500
  const g = board({ F: 'SP01-052' }), c = g.at(0, 'F'); play(g, g.up(c, { p: -1000 }, null)); eq(g.pw(c), 1000, '翻倍'); const h = board({ F: 'SD01-013', L: 'BP01-001', B: 'SP01-013' }), d = h.at(0, 'F'); play(h, h.up(d, { p: -1000 }, null)); eq(h.pw(d), 4000, '-1000 變 -500');
}
{ // 免疫：基地嘅自由意志美國隊長唔怕 Lv4 或以下
  const g = board({ F: 'SD01-013' }, { S: ['BP01-062'] }), c = g.S(1)[0]; play(g, g.up(c, { p: -500 }, g.at(0, 'F'))); eq(g.pw(c), 1000, '免疫 Lv3');
}
{ // 亂打好難撞到嘅幾個效果，直接驗
  const g = board({ F: 'SP01-047', T: ['SP01-023'] }), h = g.at(0, 'F'), v = g.at1('SP01-023'); play(g, (function* () { yield* g.att(v, h, null); yield* g.flush(); })()); eq([h.z, v.z], ['T', 'T'], '毒液結附納爾就撤退納爾');
  const k = board({ F: 'BP01-074', L: 'BP01-072', H: ['BP02-064'] }, { F: 'SD01-013' }), c = k.at1('BP02-064'), t = k.at(1, 'F'); play(k, (function* () { yield* k.put(c, 0, 'f', null, { z: 'R' }); yield* k.flush(); })()); eq([t.z, c.z, k.s.pl[0].D[0] === c.u], ['V', 'D', true], '富蘭克林裁剪敵方再返卡組底');
  const q = board({ B: 'PB02-011', T: ['SD01-013', 'SD01-013', 'SD01-013'], rp: 6 }, { H: ['SD01-013'] }), e = q.at1('SD01-013', 3); play(q, (function* () { yield* q.put(e, 1, 'F', null); yield* q.flush(); })()); eq([e.z, q.s.pl[0].V.length], ['V', 3], '寶石滅霸裁剪我方回合進場嘅敵方角色');
}

// ---------- 3. 亂打 ----------
function rng(seed) { let a = seed | 0; return (n) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); }; }
const defs = [...new Map([...num.values()].map((d) => [d.n, d])).values()], cols = 'RYBGOP';
// 針對某張卡嘅牌組：3 張佢＋同佢有關（效果文字提到嘅特徵、名稱）嘅卡，再用同色卡補夠
const texts = new Map(all.map((c) => [c.number, c.effectZh || '']));
export function deckFor(d, rnd) {
  const words = [...(texts.get(d.num) || '').matchAll(/【([^】/]+)】/g)].map((m) => m[1]), rel = (x) => x.n !== d.n && words.some((w) => x.t.includes(w) || x.n.includes(w)), near = defs.filter(rel), n = {}, o = [], cs = new Set([d.c]);
  const add = (x, k) => { for (; k > 0 && o.length < 50 && (n[x.n] || 0) < 3; k--) { cs.add(x.c); n[x.n] = (n[x.n] || 0) + 1; o.push(x); } }; add(d, 3); if (d.fl || !near.some((x) => x.c === d.c)) cs.add(near[rnd(near.length || 1)]?.c || cols[rnd(6)]);
  for (let i = 0; i < 40 && near.length; i++) { const x = near[rnd(near.length)]; if (cs.has(x.c) || cs.size < 2) add(x, 1 + rnd(3)); if (o.length > 32) break; }
  if (cs.size < 2) cs.add(cols[rnd(6)]); const l = defs.filter((x) => cs.has(x.c)); while (o.length < 50) add(l[rnd(l.length)], 1); return o;
}
export function deck(rnd) { const a = cols[rnd(6)], b = cols[rnd(6)], l = defs.filter((d) => d.c === a || d.c === b), o = []; const n = {}; while (o.length < 50) { const d = l[rnd(l.length)]; if ((n[d.n] || 0) < 3) { n[d.n] = (n[d.n] || 0) + 1; o.push(d); } } return o; }
function sacs(g, r, rnd) { const l = r.us.map((u) => g.$(u)); for (let t = 0; t < 400; t++) { const a = l.slice(); let left = r.need; const o = []; while (left > 0 && a.length) { const [c] = a.splice(rnd(a.length), 1), v = g.fl(c); if (v ? v <= left : rnd(2)) { o.push(c.u); left -= v; } } if (!left && g.okFuel(r.p, g.$(r.u), o)) return o; } throw new Error('搵唔到撤退組合 ' + g.$(r.u).d.num); }
export function rand(g, r, rnd) {
  switch (r.k) {
    case 'mull': return r.us.filter(() => rnd(3) === 0);
    case 'main': return !r.acts.length || rnd(9) === 0 ? { t: 'end' } : r.acts[rnd(r.acts.length)];
    case 'cnt': return rnd(5) < 2 ? { t: 'pass' } : r.acts[rnd(r.acts.length)];
    case 'adj': { if (rnd(3)) return null; const z = ['F', 'L', 'R', 'B'].sort(() => rnd(3) - 1), o = {}; r.us.forEach((u, i) => { o[z[i]] = u; }); return o; }
    case 'atk': return rnd(6) ? r.ts[rnd(r.ts.length)] : { skip: rnd(2) ? true : r.ts[0].a };
    case 'aim': return r.ts[rnd(r.ts.length)];
    case 'pick': { const n = r.all ? (rnd(4) ? r.all : 0) : r.min + rnd(r.n - r.min + 1), l = r.us.slice(), o = []; while (o.length < n) o.push(...l.splice(rnd(l.length), 1)); return o; }
    case 'yes': return rnd(4) > 0; case 'spot': return r.zs[rnd(r.zs.length)]; case 'order': return rnd(r.us.length); case 'opt': return rnd(r.n); case 'sac': return sacs(g, r, rnd);
  } throw new Error('未知問題 ' + r.k);
}
export function sound(g) { // 局面有冇壞
  const s = g.s, e = [], seen = new Set(), own = [0, 0], put = (u, z, p) => { const c = s.c[u]; if (seen.has(u)) e.push(`${c.d.num} 重複`); seen.add(u); own[c.o]++; if (c.z !== z) e.push(`${c.d.num} 位置 ${c.z}≠${z}`); if (p !== undefined && c.p !== p) e.push(`${c.d.num} 控制者唔啱`); for (const k of c.a) { const a = s.c[k]; if (a.h !== u) e.push(`${a.d.num} 結附錯`); put(k, 'A', c.p); if (a.a.length) e.push(`${a.d.num} 結附卡有結附卡`); } if (c.x && c.a.length) e.push('蓋卡有結附卡'); };
  for (const p of [0, 1]) { const q = s.pl[p]; for (const z of 'DHTV') for (const u of q[z]) { put(u, z); if (s.c[u].o !== p) e.push(`${s.c[u].d.num} 去錯玩家`); if (s.c[u].m.length) e.push('場外有狀態'); } for (const z of HR.Z4) if (q[z]) { put(q[z], z, p); if (s.c[q[z]].x) e.push('戰區有蓋卡'); } for (const u of q.S) put(u, 'S', p); if (q.S.length > 6) e.push('基地超過 6 張');
    const n = {}; for (const c of g.FC(p)) if (c.d.ab & HR.AB.uni) { if (n[c.d.n]) e.push(`唯一重複 ${c.d.n}`); n[c.d.n] = 1; } }
  if (own[0] !== 50 || own[1] !== 50) e.push(`卡數 ${own}`); if (s.q.length) e.push('有觸發未處理'); g.dirty = true; g.calc(); for (const c of g.on) if (c.z !== 'A' && c.P <= 0) e.push(`${c.d.num} 戰力 0 仲喺場`); return e;
}
if (process.argv[1]?.endsWith('test-battle.mjs')) {
  const used = new Map(), t0 = Date.now(), end = {}; let steps = 0, turns = 0, stuck = 0, played = 0;
  const one = (seed, mk) => {
    const rnd = rng(seed), g = HR.start({ decks: [mk(rnd), mk(rnd)], seed, first: seed & 1 }), it = g.run(); let r = it.next(), n = 0; played++; const go = g.go; g.go = function* (c, f, e) { const v = yield* go.call(this, c, f, e); if (v !== false) used.set(f.id, (used.get(f.id) || 0) + 1); return v; };
    try { while (!r.done) { if (r.value.st) { const e = sound(g); if (e.length) throw new Error(e.join('；')); } if (++n > 4000) { stuck++; break; } r = it.next(rand(g, r.value, rnd)); steps++; } } catch (e) { bad++; console.log(`種子 ${seed}，第 ${g.s.n} 回合 ${g.s.ph}：${e.stack.split('\n').slice(0, 5).join('\n')}`); }
    turns += g.s.n; end[g.s.how || '未完'] = (end[g.s.how || '未完'] || 0) + 1;
  };
  for (let i = 0; i < games && bad < 7; i++) one(seed0 * 1000 + i, deck);
  const ids = new Map(); for (const d of num.values()) for (const f of d.f) if (f.k !== 'S') ids.set(f.id, d); const left = () => [...ids].filter(([id]) => !used.has(id));
  for (let k = 0; k < 40 && bad < 7; k++) for (const [id, d] of left()) if (!used.has(id)) one(seed0 * 100000 + id * 100 + k, (rnd) => deckFor(d, rnd)); // 未用過嘅效果，用針對性牌組再打
  console.log(`亂打 ${played} 局：每局平均 ${(turns / played).toFixed(1)} 回合、${Math.round(steps / played)} 步，完局方式 ${JSON.stringify(end)}，${Date.now() - t0} ms`); console.log(`觸發／起動效果 ${ids.size} 個，用過 ${ids.size - left().length} 個${left().length ? '；未用過：' + left().map(([, d]) => d.num).join(' ') : ''}`);
  // ---------- 4. 電腦對電腦 ----------
  const t1 = Date.now(), wins = [0, 0]; let made = 0;
  for (let i = 0; i < 12 && bad < 7; i++) {
    const seed = seed0 * 500 + i, rnd = rng(seed), g = HR.start({ decks: i % 2 ? [deck(rnd), deck(rnd)] : [0, 3].map((k) => HR.starter('SD0' + (1 + (k + i / 2) % 6), all).map((c) => HR.def(c, all))), seed, first: i & 1 }), it = g.run(); let r = it.next(), snap, hist = [], n = 0;
    try { while (!r.done) { if (r.value.st) { const e = sound(g); if (e.length) throw new Error(e.join('；')); snap = g.clone(); hist = []; } if (++n > 3000) throw new Error('行極都未完'); const a = HR.ai.think(snap, hist, r.value.p ? 2 : 1, seed + n, { cap: r.value.p ? 6 : 2, ms: 1e9 }); hist.push(a); made++; r = it.next(a); } wins[g.s.win]++; } catch (e) { bad++; console.log(`電腦對電腦第 ${i} 局：${e.stack.split('\n').slice(0, 5).join('\n')}`); }
  }
  console.log(`電腦對電腦 12 局（普通 ${wins[0]}：難 ${wins[1]}），${made} 個決定，${Date.now() - t1} ms`);
  const { spawnSync } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), app = spawnSync('node', [fileURLToPath(new URL('app-shared.mjs', import.meta.url)), '--check'], { encoding: 'utf8' }); console.log(app.stdout.trim()); if (app.status) bad++;
  if (stuck) { bad++; console.log('有', stuck, '局行極都未完'); }
  console.log(bad ? `有 ${bad} 個問題` : 'ALL OK'); process.exit(bad ? 1 : 0);
}
