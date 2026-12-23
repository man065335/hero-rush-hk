'use strict';
// Hero Rush 對戰規則引擎（試用）。按官方《綜合規則書 1.04》寫；冇畫面、冇網絡，網頁、測試同之後嘅 App 共用同一份。
// 每張卡嘅效果喺 fx.js，電腦對手喺 ai.js。
// 用法：g = HR.start({ decks: [50 張, 50 張], seed, first })，再行 g.run()：每次 yield 一個要玩家決定嘅問題，答完就繼續。
// 問題入面有 st: 1 嘅係「穩定位」：成個局面都喺 g.s 入面，複製咗之後可以由嗰度重新行（電腦就係咁樣試行棋）。
const HR = (() => {
  // 位置：D 卡組 H 手牌 F 先鋒 L/R 側翼 B 後衛 S 基地 T 撤退區 V 虛空區 A 結附
  const Z4 = ['F', 'L', 'R', 'B'], DEP = { F: 0, L: 1, R: 1, B: 2 };
  const ZS = { b: 'FLRB', f: 'FLRBS', s: 'S', h: 'H', t: 'T', v: 'V', F: 'F', W: 'LR', B: 'B' };
  // 能力：應對 攔截 連擊 強襲 空襲 唯一 速攻 猛襲
  const AB = { cnt: 1, blk: 2, dbl: 4, ast: 8, air: 16, uni: 32, qck: 64, ons: 128 };
  // 限制同特別規則：不能攻擊、不能移動、只能打 Lv6、只能打先鋒區、跳過應對步驟、相殺唔撤退、同敵方後衛距離 1、敵方先鋒打我距離 3、唔可以撤退嚟號召
  const FL = { na: 1, nm: 2, l6: 4, fo: 8, sc: 16, ts: 32, db: 64, df: 128, ns: 256 };
  const E0 = Object.freeze([]), U0 = Object.freeze({}), COL = { Red: 'R', Yellow: 'Y', Blue: 'B', Green: 'G', Orange: 'O', Purple: 'P' };
  const bits = (n) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

  // ---------- 卡 ----------
  let FX = {}, BYTEXT = null;
  const flat = (t) => (t || '').replace(/[\s\u3000【】]+/g, '').replace(/（[^）]*）/g, ''); // 同一段效果嘅寫法（空格、括號、註解）唔同都當一樣
  const setFx = (t) => { FX = t; BYTEXT = null; let id = 1; for (const k in t) for (const x of t[k]) if (typeof x === 'object') x.id ||= id++; }; // 編號跟住卡表次序，畫面同背景計算兩邊先會一樣
  // card = data/cards.json 嘅一張角色卡。同一段效果文字（再版卡）自動用返同一份程式；搵唔到 = 未支援（no），當冇效果；fl = 不擁有效果
  function def(card, all) {
    if (!BYTEXT && all) { BYTEXT = new Map(); for (const c of all) if (FX[c.number] && c.effectZh) BYTEXT.set(flat(c.effectZh), c.number); }
    const text = flat(card.effectZh), fl = text ? text === '無效果' : !card.effectEn, key = fl ? '' : FX[card.number] ? card.number : BYTEXT?.get(text) || '';
    return make({ id: card.id, num: card.number, n: card.nameZh || card.nameEn, en: card.nameEn, c: COL[card.color], l: card.level, p: card.power, r: card.attackRange, t: card.traitsZh || '', fl, no: !fl && !key, key });
  }
  function make(o) { const d = { ...o, ab: 0, f: E0 }; if (FX[o.key]?.length) { d.f = []; for (const x of FX[o.key]) if (typeof x === 'string') d.ab |= AB[x]; else d.f.push(x); } return d; }
  const pack = ({ ab, f, w, ...o }) => o; // 傳去背景計算（函數傳唔到，嗰邊用 make 砌返）
  // 官方預組嘅卡（SD01–06）砌一副 50 張：細 Lv 嘅 3 張、最大 Lv 嗰 4 款 2 張（官方每款幾多張未有資料，張數係自己配）
  function starter(set, all) { const l = [...new Map(all.filter((c) => c.set === set && c.cardType === 'character' && c.level != null).map((c) => [c.number, c])).values()].sort((a, b) => a.level - b.level || a.number.localeCompare(b.number)), o = []; for (let k = 0; k < 3; k++) for (const c of l) if (o.length < 50) o.push(c); return o; }

  class Game {
    constructor(s) { this.s = s; this.dirty = true; this.show = this.quick = false; this.cur = null; }
    clone() {
      const s = this.s, n = { ...s, c: s.c.map((k) => k && { ...k }), pl: s.pl.map((q) => ({ ...q, D: q.D.slice(), H: q.H.slice(), S: q.S.slice(), T: q.T.slice(), V: q.V.slice() })), fl: s.fl.map((f) => ({ ...f })), cc: s.cc.map((a) => a.slice()), bt: s.bt && { ...s.bt }, q: s.q.slice() };
      return new Game(n);
    }
    rnd(n) { let t = (this.s.rng = (this.s.rng + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * n | 0; }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

    // ---------- 查局面（m.p = 控制者；場外嘅卡 = 擁有者） ----------
    $(u) { return this.s.c[u]; }
    zone(p, z) { return this.s.pl[p][z].map((u) => this.s.c[u]); }
    at(p, z) { const u = this.s.pl[p][z]; return u ? this.s.c[u] : null; }
    B(p) { const o = []; for (const z of Z4) { const u = this.s.pl[p][z]; if (u) o.push(this.s.c[u]); } return o; } // 戰區角色
    W(p) { return [this.at(p, 'L'), this.at(p, 'R')].filter(Boolean); }
    S(p) { return this.zone(p, 'S').filter((c) => !c.x); } // 基地角色
    K(p) { return this.zone(p, 'S').filter((c) => c.x); } // 蓋卡
    F(p) { return [...this.B(p), ...this.S(p)]; } // 場上角色
    FC(p) { const o = []; for (const c of this.F(p)) { o.push(c); for (const u of c.a) o.push(this.s.c[u]); } return o; } // 場上睇得到正面嘅卡牌（連結附卡）
    BC(p) { let n = 0; for (const c of this.zone(p, 'S')) n += 1 + c.a.length; return n; } // 基地卡牌數
    H(p) { return this.zone(p, 'H'); }
    T(p) { return this.zone(p, 'T'); }
    V(p) { return this.zone(p, 'V'); }
    A(c) { return c.a.map((u) => this.s.c[u]); }
    host(c) { return c.z === 'A' ? this.s.c[c.h] : null; }
    gaps(p) { let n = 0; for (const z of Z4) if (!this.s.pl[p][z]) n++; return n; }
    zn(c) { return c.z === 'A' ? this.s.c[c.h].z : c.z; }
    isF(c) { return c.z === 'A' || c.z === 'S' || DEP[c.z] !== undefined; }
    inB(c) { return DEP[c.z] !== undefined; } // 戰區角色
    isC(c) { return this.inB(c) || (c.z === 'S' && !c.x); } // 場上角色
    get me() { return this.s.p; }
    lv(c) { if (this.isF(c)) { this.calc(); return c.L; } return c.z === 'H' ? this.hand(c).l : c.d.l; }
    r(c) { if (this.isF(c)) { this.calc(); return c.R; } return c.d.r; }
    pw(c) { if (this.isF(c)) { this.calc(); return c.P; } return c.d.p; }
    has(c, k) { if (this.isF(c)) { this.calc(); return !!(c.Y & AB[k]); } return c.z === 'H' ? !!(this.hand(c).a & AB[k]) : !!(c.d.ab & AB[k]); }
    flag(c, k) { this.calc(); return !!(c.X & FL[k]); }
    battle() { return this.s.ph === 'adj' || this.s.ph === 'atk' || this.s.ph === 'cstep' || this.s.ph === 'judge'; } // 戰鬥階段
    dist(a, b) { return DEP[a.z] + DEP[b.z] + 1; }

    // ---------- 數值同常駐效果 ----------
    fx(c) { let f = c.d.f; for (const m of c.m) if (m.fx) f = f.concat(m.fx.f); return f; }
    zok(f, c) { return ZS[f.z].includes(c.z === 'A' ? this.s.c[c.h].z : c.z); }
    calc() {
      if (!this.dirty) return; this.dirty = false;
      const F = (this.on = [...this.FC(0), ...this.FC(1)]), src = [], lose = [];
      this.pf = [0, 0];
      for (const c of F) {
        c.lz = c.m.some((m) => m.lose); c.q = null; this.sum(c);
        if (!c.lz) for (const f of this.fx(c)) if (f.k === 'S' && this.zok(f, c)) (f.lose ? lose : src).push([c, f]);
      }
      for (const [c, f] of lose) if (!c.lz) f.f(this, c, (t) => { if (t) t.lz = true; });
      // 有啲常駐效果要睇其他卡嘅數值，計幾次直到冇變
      for (let n = 0; n < 4; n++) {
        for (const c of F) c.q = null;
        for (const [c, f] of src) if (!c.lz) f.f(this, c, (t, o) => {
          if (!t) return; const q = (t.q ||= { l: [], r: [], p: [], n: [], a: 0, x: 0, dn: 0, dm: 1, im: null }), ts = Math.max(c.ts, t.ts);
          if (o.l) q.l.push([o.l, ts]); if (o.r) q.r.push([o.r, ts]); if (o.p > 0) q.p.push(o.p); else if (o.p < 0) q.n.push(o.p);
          if (o.ls !== undefined) q.ls = !q.ls || q.ls[1] <= ts ? [o.ls, ts] : q.ls; if (o.rs !== undefined) q.rs = !q.rs || q.rs[1] <= ts ? [o.rs, ts] : q.rs;
          if (o.ab) q.a |= AB[o.ab]; if (o.fl) q.x |= FL[o.fl]; if (o.dn) q.dn += o.dn; if (o.dm) q.dm *= o.dm; if (o.im) (q.im ||= []).push(o.im);
        });
        let same = true; for (const c of F) if (this.sum(c)) same = false;
        if (same) break;
      }
    }
    // 「變更」會蓋過之前嘅增減，之後嘅增減再加上去（301.41）
    static val(base, set, stat, mods, k) {
      const ks = k + 's'; let v = base, t = -1; if (set) [v, t] = set;
      for (const m of mods) if (m[ks] !== undefined && m.t > t) { v = m[ks]; t = m.t; }
      if (stat) for (const [x, ts] of stat) if (t < 0 || ts > t) v += x;
      for (const m of mods) if (m[k] && m.t > t) v += m[k];
      return v;
    }
    sum(c) {
      const q = c.q, d = c.d; let dn = q ? q.dn : 0, a = c.lz ? d.ab & AB.uni : d.ab, x = q ? q.x : 0, no = 0, p = d.p; const dm = q ? q.dm : 1;
      for (const m of c.m) { if (m.dn) dn += m.dn; if (m.fl) x |= m.fl; if (!c.lz) { if (m.ab) a |= m.ab; if (m.fx) a |= m.fx.ab; } if (m.no) no |= m.no; }
      if (q && !c.lz) a |= q.a; a &= ~no;
      const neg = (v) => -Math.max(0, -v + dn) * dm;
      if (q) { for (const v of q.p) p += v; for (const v of q.n) p += neg(v); }
      for (const m of c.m) if (m.p) p += m.p > 0 ? m.p : neg(m.p);
      const L = Math.max(0, Game.val(d.l, q?.ls, q?.l, c.m, 'l')), R = Math.max(0, Game.val(d.r, q?.rs, q?.r, c.m, 'r')), P = Math.max(0, p);
      const ch = c.L !== L || c.R !== R || c.P !== P || c.Y !== a || c.X !== x; c.L = L; c.R = R; c.P = P; c.Y = a; c.X = x; c.I = q ? q.im : null;
      return ch;
    }
    // 手牌嘅 Lv 同能力（有啲效果會改手牌）
    hand(c) {
      const o = { l: c.d.l, a: c.d.ab, no: false }, put = (t, v) => { if (t !== c) return; if (v.l) o.l += v.l; if (v.ab) o.a |= AB[v.ab]; if (v.no) o.no = true; };
      this.calc();
      for (const f of c.d.f) if (f.k === 'S' && f.z === 'h') f.f(this, c, put);
      for (const m of this.on) if (m.p === c.o && !m.lz) for (const f of m.d.f) if (f.k === 'S' && f.hand && this.zok(f, m)) f.hand(this, m, put, c);
      o.l = Math.max(0, o.l); return o;
    }
    immune(c, src) { if (!src || src === c) return false; this.calc(); return !!c.I && c.I.some((f) => f(src)); }

    // ---------- 觸發 ----------
    used(c, f) { return c.us[f.id] || 0; }
    mark(c, f, n) { c.us = { ...c.us, [f.id]: (c.us[f.id] || 0) + n }; }
    emit(e) {
      this.calc(); const s = this.s;
      const look = (c) => { for (const f of this.fx(c)) if (f.k === 'T' && f.e.includes(e.k) && this.zok(f, c) && (!f.n || this.used(c, f) < f.n) && f.c(this, c, e)) s.q.push({ u: c.u, p: c.p, f, e }); };
      for (const c of this.on) if (!c.lz) look(c);
      for (const p of [0, 1]) for (const u of s.pl[p].H) look(s.c[u]);
      if (e.c && (e.c.z === 'T' || e.c.z === 'V') && !e.lost) look(e.c);
    }
    // 同一時點：先回合玩家、後對方；一個效果結算完先到下一個，派生嘅效果跟住結算（304.1）
    *flush() {
      yield* this.zero(null); const s = this.s; if (!s.q.length) return; const all = s.q; s.q = [];
      for (const p of [s.p, 1 - s.p]) {
        const l = all.filter((h) => h.p === p);
        while (l.length && s.win == null) {
          let i = 0; if (l.length > 1 && l.some((h) => h.f !== l[0].f)) i = yield { k: 'order', p, us: l.map((h) => h.u), fs: l.map((h) => h.f.id) };
          const [h] = l.splice(i, 1); yield* this.fire(h); yield* this.flush();
        }
      }
    }
    *fire(h) {
      const c = this.$(h.u), f = h.f; if (++this.fuse > 150) return; // 防止兩張卡互相觸發冇完冇了
      if (!this.zok(f, c) || (this.isF(c) && (this.calc(), c.lz || c.x)) || (f.n && this.used(c, f) >= f.n)) return;
      yield* this.go(c, f, h.e);
    }
    *go(c, f, e) {
      const old = this.cur; this.cur = { c, f, said: false }; this.mark(c, f, 1);
      const ok = yield* f.f(this, c, e); if (ok === false && f.k === 'T' && this.used(c, f) > 0) this.mark(c, f, -1);
      this.cur = old; yield* this.zero(null); return ok;
    }
    *say(e) {
      if (!this.show) return; const k = this.cur;
      if (k && !k.said) { k.said = true; k.c.kn = true; yield { k: 'show', e: { k: 'fx', u: k.c.u, p: k.c.p, f: k.f } }; }
      yield { k: 'show', e };
    }

    // ---------- 問玩家 ----------
    // key = 揀嚟做咩（畫面用嚟出字，電腦用嚟估好定壞）；may = 可以唔揀（效果寫「可以」）
    *pick(p, list, key, o = {}) {
      const src = o.src, l = src ? list.filter((c) => !this.isF(c) || !this.immune(c, src)) : list, n = Math.min(o.n ?? 1, l.length), min = o.may ? 0 : o.min ?? n;
      if (!l.length || !n) return [];
      if (min >= l.length) return l;
      const a = yield { k: 'pick', p, key, us: l.map((c) => c.u), n, min, all: o.may && o.min ? n : 0, src: src?.u, v: o.v }; // all = 要揀就要揀齊
      return a.map((u) => this.$(u));
    }
    *one(p, list, key, o) { return (yield* this.pick(p, list, key, o))[0] || null; }
    *yes(m, key) { return yield { k: 'yes', p: m.p, key, src: m.u }; }
    *spot(p, zs, c, side) { return zs.length < 2 ? zs[0] : yield { k: 'spot', p, zs, u: c.u, side }; }

    // ---------- 郁卡 ----------
    take(c) {
      const s = this.s; this.dirty = true;
      if (c.z === 'A') { const h = s.c[c.h]; h.a = h.a.filter((u) => u !== c.u); return; }
      const q = s.pl[DEP[c.z] !== undefined || c.z === 'S' ? c.p : c.o]; if (DEP[c.z] !== undefined) q[c.z] = 0; else q[c.z] = q[c.z].filter((u) => u !== c.u);
    }
    wipe(c) { c.m = E0; c.a = E0; c.us = U0; c.h = c.mv = c.at = c.sk = c.xa = c.xc = c.bd = 0; c.x = false; c.e = -1; c.L = c.R = c.P = c.Y = c.X = 0; c.I = c.q = null; c.lz = false; }
    seat(c, p, z) { const q = this.s.pl[p]; c.z = z; c.p = p; c.ts = ++this.s.t; if (z === 'S') q.S.push(c.u); else q[z] = c.u; this.dirty = true; }
    clash(c, p, not) { return this.FC(p).some((x) => x !== c && x !== not && x.d.n === c.d.n && ((x.d.ab | c.d.ab) & AB.uni)); } // 唯一
    fits(c, p, w, not) { if (this.clash(c, p, not)) return E0; const q = this.s.pl[p]; return [...ZS[w]].filter((z) => (z === 'S' ? q.S.length < 6 : !q[z])); }
    // 去撤退區／虛空區／手牌／卡組。why：battle 戰敗 zero 戰力變 0 eff 效果 call 號召 disc 效果捨棄 rule 規則 fol 跟住被結附卡 swap 替換
    *leave(c, to, why, src, o = U0) {
      this.calc(); const s = this.s, on = this.isF(c), a = on ? c.a : E0, seen = c.kn || c.z === 'T' || c.z === 'V' || (on && !c.x);
      const e = { k: to === 'T' ? 'toT' : to === 'V' ? 'toV' : to === 'D' && !o.top ? 'bot' : '', c, p: c.p, from: this.zn(c), on, ch: on && c.z !== 'A' && !c.x, att: c.z === 'A', lost: on && (c.x || c.lz), why, s: src, sp: src ? src.p : -1, w: o.w, lv: on ? c.L : c.d.l, pw: on ? c.P : c.d.p, h: c.h };
      this.take(c); this.wipe(c); c.p = c.o; c.z = to; c.kn = to === 'H' ? seen : to !== 'D';
      const l = s.pl[c.o][to]; if (to === 'D' && !o.top) l.unshift(c.u); else l.push(c.u);
      yield* this.say({ k: 'mv', u: c.u, from: e.from, fp: e.p, to, tp: c.o, why });
      if (e.k) this.emit(e);
      for (const u of a) yield* this.leave(s.c[u], to, 'fol', src, o);
      return true;
    }
    *many(x, to, why, src, o) { let n = 0; for (const c of Array.isArray(x) ? x : [x]) if (c && !(this.isF(c) && this.immune(c, src)) && c.z !== to) { yield* this.leave(c, to, why, src, o); n++; } if (to === 'D' || n) this.out(); return n; }
    *ret(x, src, why = 'eff') { return yield* this.many(x, 'T', why, src); } // 撤退
    *prune(x, src) { return yield* this.many(x, 'V', 'eff', src); } // 裁剪
    *bounce(x, src) { return yield* this.many(x, 'H', 'eff', src); } // 移回手牌
    *bottom(x, src) { return yield* this.many(x, 'D', 'eff', src); } // 移回卡組底
    *top(x, src) { return yield* this.many(x, 'D', 'eff', src, { top: 1 }); }
    *disc(x, src) { return yield* this.many(x, 'T', 'disc', src); } // 捨棄（手牌或卡組）
    out() { const s = this.s; if (s.win == null) for (const p of [0, 1]) if (!s.pl[p].D.length) { s.win = 1 - p; s.how = 'deck'; } }
    *draw(p, n) {
      const q = this.s.pl[p]; let k = 0; for (; k < n && q.D.length; k++) { const c = this.$(q.D.pop()); c.z = 'H'; c.kn = false; q.H.push(c.u); }
      this.dirty = true; if (k) yield* this.say({ k: 'draw', p, n: k }); this.out(); return k === n;
    }
    deckTop(p, n) { const D = this.s.pl[p].D; return D.slice(Math.max(0, D.length - n)).reverse().map((u) => this.$(u)); }
    // 捨棄（或裁剪）卡組頂／底 n 張，返返嗰啲卡；唔夠就盡做
    *mill(p, n, src, o = U0) { const D = this.s.pl[p].D, l = o.bot ? D.slice(0, n).map((u) => this.$(u)) : this.deckTop(p, n); for (const c of l) yield* this.leave(c, o.cut ? 'V' : 'T', o.cut ? 'eff' : 'disc', src); this.out(); return l; }
    // 正面放置進場。w = b 戰區 f 場上 s 基地 F/W/B 指定位置
    *put(c, p, w, src, o = U0) {
      const zs = this.fits(c, p, w); if (!zs.length) return false;
      const z = zs.includes(o.z) ? o.z : yield* this.spot(o.who ?? (src ? src.p : p), zs, c, p), from = this.zn(c), fp = c.p;
      this.take(c); this.wipe(c); this.seat(c, p, z); c.e = this.s.n; c.kn = true;
      yield* this.say({ k: 'mv', u: c.u, from, fp, to: z, tp: p, why: o.by || 'eff' });
      this.emit({ k: 'in', c, p, z, from, by: o.by || 'eff', s: src, sp: src ? src.p : -1, n: o.n || 0, att: false });
      if (z === 'S') this.emit({ k: 'bup', p }); if (from === 'D') this.out();
      yield* this.zero(src); return true;
    }
    *set(c, p, src) { // 蓋放進基地
      if (this.s.pl[p].S.length >= 6) return false; const from = this.zn(c), fp = c.p, kn = c.z === 'T' || c.z === 'V';
      this.take(c); this.wipe(c); this.seat(c, p, 'S'); c.x = true; c.kn = kn; this.dirty = true;
      yield* this.say({ k: 'mv', u: c.u, from, fp, to: 'S', tp: p, why: 'set' }); this.emit({ k: 'bup', p }); return true;
    }
    *setTop(p, n, src) { let k = 0; for (; k < n; k++) { const [c] = this.deckTop(p, 1); if (!c || !(yield* this.set(c, p, src))) break; } this.out(); return k === n; } // 卡組頂 n 張蓋放進基地
    *cover(c, src) { // 蓋伏基地角色
      if (!c || c.z !== 'S' || c.x || this.immune(c, src)) return false; const a = c.a, p = c.p; this.wipe(c); c.p = p; c.x = true; c.kn = true; this.dirty = true;
      yield* this.say({ k: 'cover', u: c.u }); for (const u of a) yield* this.leave(this.$(u), 'T', 'fol', src); yield* this.zero(src); return true;
    }
    *open(c, src) { // 翻開蓋卡；撞到「唯一」就只展示
      if (!c || !c.x) return false; c.kn = true; if (this.clash(c, c.p)) { yield* this.say({ k: 'rev', us: [c.u] }); return false; }
      c.x = false; c.e = -1; c.ts = ++this.s.t; this.dirty = true; yield* this.say({ k: 'open', u: c.u }); yield* this.zero(src); return true;
    }
    *att(c, h, src) { // 結附
      if (!c || !h || c === h || !this.isC(h) || c.h === h.u || this.immune(h, src)) return false; const on = this.isF(c); if (on && this.immune(c, src)) return false;
      if (!(on && c.p === h.p) && this.clash(c, h.p)) return false;
      const a = on ? c.a : E0, from = this.zn(c), fp = c.p; this.take(c); if (on) c.a = E0; else { this.wipe(c); c.e = this.s.n; }
      c.z = 'A'; c.h = h.u; c.p = h.p; c.ts = ++this.s.t; c.kn = true; h.a = [...h.a, c.u]; this.dirty = true;
      yield* this.say({ k: 'mv', u: c.u, from, fp, to: 'A', h: h.u, tp: h.p, why: 'att' });
      for (const u of a) yield* this.leave(this.$(u), 'T', 'fol', src);
      if (!on) this.emit({ k: 'in', c, p: h.p, z: h.z, from, by: 'eff', s: src, sp: src ? src.p : -1, att: true });
      this.emit({ k: 'att', c, h, p: h.p, s: src }); yield* this.zero(src); return true;
    }
    *det(c, w, src) { // 解除結附
      if (!c || c.z !== 'A') return false; const p = c.p, zs = this.fits(c, p, w); if (!zs.length) return false;
      const z = yield* this.spot(src ? src.p : p, zs, c, p), from = this.zn(c); this.take(c); c.h = 0; this.seat(c, p, z);
      yield* this.say({ k: 'mv', u: c.u, from, fp: p, to: z, tp: p, why: 'det' }); if (z === 'S' && from !== 'S') this.emit({ k: 'bup', p }); yield* this.zero(src); return true;
    }
    // 移動去指定位（同一方）。戰區同基地之間 = 戰基移動
    *mv(c, z, src) {
      if (!c || !this.inB(c) && c.z !== 'S' || c.x || c.z === z || this.flag(c, 'nm') || this.immune(c, src)) return false; const p = c.p, q = this.s.pl[p]; if (z === 'S' ? q.S.length >= 6 : q[z]) return false;
      const from = c.z; this.take(c); this.seat(c, p, z);
      yield* this.say({ k: 'mv', u: c.u, from, fp: p, to: z, tp: p, why: 'move' });
      if ((from === 'S') !== (z === 'S')) this.emit({ k: 'bb', c, p, from, to: z }); if (z === 'S') this.emit({ k: 'bup', p });
      yield* this.zero(src); return true;
    }
    canBb(c) { if (!this.isC(c) || this.flag(c, 'nm')) return false; const q = this.s.pl[c.p]; return this.inB(c) ? q.S.length < 6 : Z4.some((z) => !q[z]); }
    *bb(c, src) { // 進行 1 次戰基移動
      if (!c || !this.canBb(c)) return false; if (this.inB(c)) return yield* this.mv(c, 'S', src);
      return yield* this.mv(c, yield* this.spot(src ? src.p : c.p, Z4.filter((z) => !this.s.pl[c.p][z]), c, c.p), src);
    }
    *defect(c, p, src) { // 移動去對方基地
      if (!this.isC(c) || this.s.pl[p].S.length >= 6 || this.clash(c, p)) return false; const from = c.z, fp = c.p; this.take(c); this.seat(c, p, 'S'); for (const u of c.a) this.$(u).p = p;
      yield* this.say({ k: 'mv', u: c.u, from, fp, to: 'S', tp: p, why: 'move' }); this.emit({ k: 'bup', p }); return true;
    }
    // 互相替換（301.18）：位置、狀態、結附卡都換。a 可以喺手牌／撤退區；b 一定喺場上
    *swap(a, b, src) {
      if (!a || !b || a === b || this.immune(b, src) || (this.isF(b) && b.z !== 'A' && this.flag(b, 'nm'))) return false;
      const s = this.s, KS = ['m', 'at', 'sk', 'xa', 'xc', 'mv', 'bd', 'e'];
      const seat = (slot, c, old) => { c.z = slot.z; c.h = slot.h; c.p = slot.p; if (slot.z === 'A') { const h = s.c[slot.h]; h.a = h.a.map((u) => (u === old.u ? c.u : u)); } else if (slot.z === 'S') s.pl[slot.p].S = s.pl[slot.p].S.map((u) => (u === old.u ? c.u : u)); else s.pl[slot.p][slot.z] = c.u; };
      const kids = (c) => { for (const u of c.a) { const k = s.c[u]; k.h = c.u; k.p = c.p; } };
      if (this.isF(a)) {
        if (a.z !== 'A' && this.flag(a, 'nm')) return false;
        const x = { z: a.z, h: a.h, p: a.p }, y = { z: b.z, h: b.h, p: b.p }, za = this.zn(a), zb = this.zn(b), aa = a.a, ba = b.a;
        for (const k of KS) [a[k], b[k]] = [b[k], a[k]];
        if (x.z === 'A' && x.h === b.u) { seat(y, a, b); a.a = ba.map((u) => (u === a.u ? b.u : u)); b.z = 'A'; b.h = a.u; b.a = aa; kids(a); }
        else if (y.z === 'A' && y.h === a.u) { seat(x, b, a); b.a = aa.map((u) => (u === b.u ? a.u : u)); a.z = 'A'; a.h = b.u; a.a = ba; kids(b); }
        else { const mark = { u: -1 }; seat(x, mark, a); seat(y, a, b); seat(x, b, mark); a.a = ba; b.a = aa; kids(a); kids(b); }
        a.ts = b.ts = ++s.t; this.dirty = true; yield* this.say({ k: 'swap', u: a.u, v: b.u });
        if (x.p === y.p && x.z !== 'A' && y.z !== 'A' && (za === 'S') !== (zb === 'S')) { this.emit({ k: 'bb', c: a, p: a.p, from: za, to: zb }); this.emit({ k: 'bb', c: b, p: b.p, from: zb, to: za }); }
      } else {
        if (this.clash(a, b.p, b)) return false; const slot = { z: b.z, h: b.h, p: b.p }, z = this.zn(b), from = a.z, st = {}; for (const k of KS) st[k] = b[k]; const ba = b.a; this.calc(); const lost = b.lz;
        this.take(a); this.wipe(a); seat(slot, a, b); Object.assign(a, st); a.a = ba; a.e = s.n; a.ts = ++s.t; a.kn = true; kids(a);
        this.wipe(b); b.p = b.o; b.z = from; b.kn = true; s.pl[b.o][from].push(b.u); this.dirty = true;
        yield* this.say({ k: 'swap', u: a.u, v: b.u, from });
        this.emit({ k: 'in', c: a, p: a.p, z, from, by: 'eff', s: src, sp: src ? src.p : -1, att: slot.z === 'A' }); if (slot.z === 'A') this.emit({ k: 'att', c: a, h: s.c[slot.h], p: a.p, s: src });
        if (from === 'T') this.emit({ k: 'toT', c: b, p: slot.p, from: z, on: true, ch: slot.z !== 'A', att: slot.z === 'A', lost, why: 'swap', s: src, sp: src ? src.p : -1, lv: b.d.l, pw: b.d.p });
      }
      yield* this.zero(src); return true;
    }
    *reveal(cs, p, src) { for (const c of cs) c.kn = true; yield* this.say({ k: 'rev', us: cs.map((c) => c.u), p }); this.emit({ k: 'rev', cs, p, from: cs[0]?.z, s: src }); }
    // 本回合生效嘅增減。v = { p 戰力, r, l, rs/ls 變更, ab 能力, no 失去能力, fl, lose 失去效果, dn 戰力減少數加減, fx 獲得效果 }
    *up(c, v, src) {
      if (!c || !this.isC(c) && c.z !== 'A' || this.immune(c, src)) return false;
      this.calc(); const was = c.P, m = { ...v, t: ++this.s.t }; if (v.ab) m.ab = AB[v.ab]; if (v.no) m.no = AB[v.no]; if (v.fl) m.fl = FL[v.fl]; c.m = [...c.m, m]; this.dirty = true; this.calc();
      yield* this.say({ k: 'up', u: c.u, v });
      if (v.p) this.emit({ k: 'pw', c, p: c.p, v: v.p > 0 ? v.p : c.P - was || v.p, s: src, sp: src ? src.p : -1 }); if (v.r > 0) this.emit({ k: 'rg', c, p: c.p, v: v.r, s: src });
      yield* this.zero(src); return true;
    }
    *zero(src) { // 戰力變 0 即刻撤退
      for (let go = true; go && this.s.win == null;) { go = false; this.calc(); for (const c of this.on) if (c.z !== 'A' && c.P <= 0) { yield* this.leave(c, 'T', 'zero', src); go = true; break; } }
    }
    *gain(p, n) { const q = this.s.pl[p]; q.rp += n; yield* this.say({ k: 'rp', p, n }); if (q.rp >= 9 && this.s.win == null) { this.s.win = p; this.s.how = 'rp'; } this.emit({ k: 'rp', p, n }); }

    // ---------- 效果常用句（fx.js 用） ----------
    q(m) { return 1 - m.p; }
    *hit(m, v, f, key) { const c = yield* this.one(m.p, f ? this.B(1 - m.p).filter(f) : this.B(1 - m.p), key || (v.p < 0 ? 'down' : v.r < 0 ? 'rdn' : 'hurt'), { src: m, v }); if (c) yield* this.up(c, v, m); return c; } // 敵方戰區 1 張角色本回合獲得…
    *hitF(m, v, f) { const l = this.F(1 - m.p), c = yield* this.one(m.p, f ? l.filter(f) : l, v.p < 0 ? 'down' : 'rdn', { src: m, v }); if (c) yield* this.up(c, v, m); return c; } // 敵方場上
    *buff(m, v, f, all) { const l = all ? this.F(m.p) : this.B(m.p), c = yield* this.one(m.p, f ? l.filter(f) : l, 'up', { src: m, v }); if (c) yield* this.up(c, v, m); return c; } // 我方戰區（all = 場上）
    // 捨棄我方 n 張手牌（要齊先算做到）；may = 可以唔做
    *dis(m, n = 1, f, may) { const l = this.H(m.p).filter((c) => c !== m && (!f || f(c))); if (l.length < n) return null; const a = yield* this.pick(m.p, l, 'disc', { n, may, min: n, src: m }); if (a.length < n) return null; yield* this.disc(a, m); return a; }
    // 裁剪我方撤退區（z = H 手牌、V 虛空區唔適用）n 張
    *cut(m, n = 1, f, may, z = 'T') { const l = this.zone(m.p, z).filter((c) => c !== m && (!f || f(c))); if (l.length < n) return null; const a = yield* this.pick(m.p, l, 'cut', { n, may, min: n, src: m }); if (a.length < n) return null; yield* this.prune(a, m); return a; }
    *mil(m, n = 1, may) { if (this.s.pl[m.p].D.length < n) return null; if (may && !(yield* this.yes(m, 'mill'))) return null; return yield* this.mill(m.p, n, m); } // 捨棄我方卡組頂
    *top1(m, n = 1, may) { if (this.s.pl[m.p].S.length >= 6) return false; if (may && !(yield* this.yes(m, 'settop'))) return false; return yield* this.setTop(m.p, n, m); } // 卡組頂蓋放進基地
    *from(m, z, f, w, may, side = m.p) { const l = this.zone(side, z).filter((c) => (!f || f(c)) && this.fits(c, m.p, w).length), c = yield* this.one(m.p, l, 'put', { may, src: m }); return c && (yield* this.put(c, m.p, w, m)) ? c : null; } // 由手牌／撤退區／虛空區放置進我方場上
    *back(m, z, f, may) { const c = yield* this.one(m.p, this.zone(m.p, z).filter((x) => !f || f(x)), 'back', { may, src: m }); if (c) yield* this.bounce(c, m); return c; } // 移回手牌
    *kick(m, f, may) { // 把敵方戰區 1 張角色移動至敵方基地
      if (this.s.pl[1 - m.p].S.length >= 6) return null; const c = yield* this.one(m.p, this.B(1 - m.p).filter((x) => !this.flag(x, 'nm') && (!f || f(x))), 'base', { may, src: m }); return c && (yield* this.mv(c, 'S', m)) ? c : null;
    }
    *kill(m, f, may, cut) { const c = yield* this.one(m.p, this.B(1 - m.p).filter((x) => !f || f(x)), cut ? 'prune' : 'kill', { may, src: m }); if (c) yield* (cut ? this.prune(c, m) : this.ret(c, m)); return c; } // 撤退（cut = 裁剪）敵方戰區 1 張角色
    *killF(m, f, may, cut) { const c = yield* this.one(m.p, this.F(1 - m.p).filter((x) => !f || f(x)), cut ? 'prune' : 'kill', { may, src: m }); if (c) yield* (cut ? this.prune(c, m) : this.ret(c, m)); return c; } // 敵方場上
    *lend(m, z, f, h, may, n = 1) { const a = yield* this.pick(m.p, this.zone(m.p, z).filter((c) => c !== m && (!f || f(c)) && !this.clash(c, h.p)), 'att', { may, n, min: may ? 1 : undefined, src: m }); let k = 0; for (const c of a) if (yield* this.att(c, h, m)) k++; return k === a.length ? k : 0; } // 由我方某區揀卡結附於 h
    rand(l) { return l.length ? l[this.rnd(l.length)] : null; } // 隨機
    *extra(c, src) { if (!c || this.immune(c, src)) return false; c.xa++; yield* this.say({ k: 'xa', u: c.u }); return true; } // 額外 1 次攻擊機會
    *opt(m, key, n) { return yield { k: 'opt', p: m.p, key, n, src: m.u }; } // 二選一

    // ---------- 行動 ----------
    // 撤退嚟號召：場上角色同蓋卡（蓋卡當 Lv1）
    fuel(p, c) { this.calc(); const s = this.s, f = s.fl[p]; return [...this.F(p).filter((x) => !(x.X & FL.ns) && !(f.n5 && x.L >= 5) && !((this.pf[p] & 1) && x.L === 6)), ...this.K(p)]; }
    fl(c) { return c.x ? 1 : this.lv(c); }
    canCall(p, c, cn) {
      const h = this.hand(c); if (h.no || (cn && !(h.a & AB.cnt))) return false;
      if (h.l <= 3) return this.fits(c, p, 'f').length > 0;
      // 有同名「唯一」喺場：一定要撤退埋佢（或者佢結附緊嗰張）
      const l = this.fuel(p, c), must = this.clash(c, p) ? this.FC(p).filter((x) => x.d.n === c.d.n).map((x) => this.host(x) || x) : []; if (must.some((x) => !l.includes(x))) return false;
      const need = h.l - must.reduce((n, x) => n + this.fl(x), 0); if (need < 0) return false; let set = 1;
      for (const x of l) { const v = this.fl(x); if (v > 0 && v <= need && !must.includes(x)) set |= set << v; } return !!(set >> need & 1);
    }
    // 撤退呢批卡夠唔夠、放唔放得落
    okFuel(p, c, us) { const need = this.hand(c).l, l = us.map((u) => this.$(u)), ok = this.fuel(p, c); return need <= 3 ? !us.length : l.length > 0 && l.every((x) => ok.includes(x)) && l.reduce((n, x) => n + this.fl(x), 0) === need && !this.FC(p).some((x) => x.d.n === c.d.n && ((x.d.ab | c.d.ab) & AB.uni) && !l.includes(x) && !l.includes(this.host(x))); }
    acts(p) { // 行動階段可以做嘅嘢
      const s = this.s, o = [], q = s.pl[p]; this.calc();
      if (!s.dep && q.S.length < 6) for (const u of q.H) o.push({ t: 'dep', u });
      if (s.calls < (s.n === 1 ? 1 : 3)) for (const u of q.H) if (this.canCall(p, s.c[u])) o.push({ t: 'call', u });
      for (const c of this.F(p)) if (!c.mv && c.e !== s.n && this.canBb(c)) o.push({ t: 'mv', u: c.u });
      this.fxActs(p, 'AC', o); return o;
    }
    fxActs(p, ks, o) {
      const s = this.s, look = (c) => { if (this.isF(c) && (c.lz || c.x)) return; for (const f of this.fx(c)) if (ks.includes(f.k) && this.zok(f, c) && (this.quick ? this.used(c, f) < (f.n || 1) : (!f.n || this.used(c, f) < f.n) && this.can(c, f))) o.push({ t: 'fx', u: c.u, f: f.id }); }; // quick = 電腦快速試行：唔逐個試做唔做到
      for (const c of this.FC(p)) look(c); for (const z of 'HTV') for (const u of s.pl[p][z]) if (s.c[u].d.f.length) look(s.c[u]);
      if (s.bt && s.p !== p) for (const c of this.B(p)) if ((c.Y & AB.blk) && !(c.us.blk) && this.blockable(c)) o.push({ t: 'blk', u: c.u });
      return o;
    }
    // 效果開頭做唔做到（304.2）：喺副本試行到第一個問題
    can(c, f) { if (f.if && !f.if(this, c)) return false; const g = this.clone(), r = f.f(g, g.$(c.u), U0).next(); return !(r.done && r.value === false); }
    findFx(c, id) { return this.fx(c).find((f) => f.id === id); }
    *act(p, a, cn) {
      const s = this.s, c = this.$(a.u); this.cur = null;
      if (a.t === 'dep') { s.dep = 1; yield* this.set(c, p); yield* this.draw(p, 1); }
      else if (a.t === 'call') yield* this.call(p, c, a, cn);
      else if (a.t === 'mv') { c.mv = 1; if (this.inB(c)) yield* this.mv(c, 'S'); else yield* this.mv(c, a.z || (yield* this.spot(p, Z4.filter((z) => !s.pl[p][z]), c, p))); }
      else if (a.t === 'blk') { c.us = { ...c.us, blk: 1 }; yield* this.say({ k: 'blk', u: c.u, a: s.bt.a }); yield* this.redirect({ z: c.z, t: c.u, g: false }); }
      else if (a.t === 'fx') { const f = this.findFx(c, a.f); c.kn = true; yield* this.go(c, f, U0); }
      yield* this.flush();
    }
    *call(p, c, a, cn) {
      const s = this.s, need = this.hand(c).l; let us = a.sac; if (cn) s.cc[p][cn === 'cphase' ? 1 : 0]++; else s.calls++; s.fl[p].nc = 1;
      if (need > 3 && !us) us = yield { k: 'sac', p, u: c.u, need, us: this.fuel(p, c).map((x) => x.u) };
      const l = (us || E0).map((u) => this.$(u)); yield* this.say({ k: 'call', u: c.u, p });
      for (const x of l) yield* this.leave(x, 'T', 'call', null);
      yield* this.put(c, p, 'f', null, { by: 'call', who: p, n: l.length, z: a.z });
    }

    // ---------- 戰鬥 ----------
    chance(c) { this.calc(); return c.sk ? 0 : 1 + (c.Y & AB.dbl ? 1 : 0) + c.xa - c.at; }
    targets(a, only) { // 攻擊距離由自己企嘅位計起
      this.calc(); if (!this.inB(a) || (a.X & FL.na)) return []; const p = 1 - a.p, r = a.R, o = [];
      if (r > 0) for (const z of Z4) {
        const t = this.at(p, z); let d = DEP[a.z] + DEP[z] + 1; if (t && z === 'B' && (a.X & FL.db)) d = 1; if (t && (t.X & FL.df) && a.z === 'F') d = 3;
        if (d > r || ((a.X & FL.fo) && z !== 'F')) continue;
        if (t) { if (!(a.X & FL.l6) || t.L === 6) o.push({ z, t: t.u, g: false }); if ((a.Y & AB.air) && !only && !(a.X & FL.l6)) o.push({ z, t: 0, g: true }); } else if (!only && !(a.X & FL.l6)) o.push({ z, t: 0, g: true });
      }
      return o;
    }
    stage() { // 輪到邊啲角色攻擊
      const s = this.s; for (; s.bi < 3; s.bi++) { const o = []; for (const z of ['F', 'LR', 'B'][s.bi]) { const c = this.at(s.p, z); if (!c || c.sk) continue; const n = this.chance(c), only = n <= 0 && c.xc > 0; if (n > 0 || only) for (const t of this.targets(c, only)) o.push({ a: c.u, ...t }); } if (o.length) return o; } return null;
    }
    // 攻擊過程中：ok 繼續、again 要再揀目標、end 完結
    check() {
      const b = this.s.bt, a = this.$(b.a); if (!this.inB(a) || a.p !== this.s.p || (this.calc(), a.X & FL.na)) return 'end';
      const l = this.targets(a, b.only); if (!l.length) return 'end'; if (b.t) { const t = this.$(b.t); if (this.inB(t) && t.p !== a.p) b.z = t.z; }
      return l.some((x) => x.z === b.z && x.t === b.t && x.g === b.g) ? 'ok' : 'again';
    }
    blockable(c) { const b = this.s.bt, a = this.$(b.a); return b.t !== c.u && this.targets(a, b.only).some((x) => x.t === c.u); }
    *redirect(x) { const b = this.s.bt, t = x.t ? this.$(x.t) : null; b.z = x.z; b.t = x.t; b.g = x.g; if (t) t.bd++; yield* this.say({ k: 'atk', u: b.a, z: b.z, t: b.t, g: b.g, p: this.s.p }); this.emit({ k: 'atk', c: this.$(b.a), p: this.s.p, t, z: b.z, g: b.g, re: 1 }); } // 變更攻擊目標
    *aim(first) { // 目標步驟
      const s = this.s, b = s.bt, a = this.$(b.a);
      for (let re = !first; ;re = true) {
        if (re) { const l = this.targets(a, b.only), x = l.length > 1 ? yield { k: 'aim', p: s.p, u: a.u, ts: l } : l[0]; b.z = x.z; b.t = x.t; b.g = x.g; }
        if (b.t) this.$(b.t).bd++; yield* this.say({ k: 'atk', u: a.u, z: b.z, t: b.t, g: b.g, p: s.p });
        this.emit({ k: 'atk', c: a, p: s.p, t: b.t ? this.$(b.t) : null, z: b.z, g: b.g, re: re ? 1 : 0 }); yield* this.flush(); if (s.win != null) return;
        const r = this.check(); if (r === 'end') { s.bt = null; s.ph = 'atk'; return; } if (r === 'ok') break;
      }
      b.w = 1 - s.p; b.ps = 0; s.ph = a.X & FL.sc ? 'judge' : 'cstep';
    }
    cActs(p) { // 應對步驟／應對階段可以做嘅嘢
      const s = this.s, o = [], k = s.ph === 'cphase' ? 1 : 0; this.calc(); if (!s.cc[p][k]) for (const u of s.pl[p].H) { const c = s.c[u]; if ((c.d.ab & AB.cnt || c.d.f.length || this.on.length) && this.canCall(p, c, true)) o.push({ t: 'call', u }); }
      return this.fxActs(p, 'C', o);
    }
    *judge() {
      const s = this.s, b = s.bt, a = this.$(b.a); s.bt = null; s.ph = 'atk'; this.calc(); let hit = b.g;
      if (!b.g) {
        const t = this.$(b.t), x = a.P, y = t.P; yield* this.say({ k: 'cmp', u: a.u, v: t.u, x, y });
        const lose = (l, w) => this.emit({ k: 'lose', c: l, p: l.p, w, lv: l.L });
        if (x > y) { this.emit({ k: 'win', c: a, p: a.p, l: t, atk: true }); lose(t, a); hit = !!(a.Y & AB.ast); yield* this.leave(t, 'T', 'battle', null, { w: a }); }
        else if (x < y) { this.emit({ k: 'win', c: t, p: t.p, l: a, atk: false }); lose(a, t); yield* this.leave(a, 'T', 'battle', null, { w: t }); }
        else { this.emit({ k: 'tie', a, b: t }); lose(a, null); lose(t, null); const sa = (a.X & FL.ts) || (a.Y & AB.qck), sb = t.X & FL.ts; if (!sa) yield* this.leave(a, 'T', 'battle', null); if (!sb) yield* this.leave(t, 'T', 'battle', null); }
      }
      if (hit) { yield* this.gain(a.p, 1 + (a.Y & AB.ons ? 1 : 0)); this.emit({ k: 'gap', c: a, p: a.p }); }
      yield* this.flush();
    }

    // ---------- 成局 ----------
    *run() {
      const s = this.s;
      for (; s.win == null;) { this.fuse = 0; this.dirty = true; switch (s.ph) { // 階段轉咗，有啲常駐效果要重計
        case 'mull': { // 起始手牌：換嘅放卡組底，抽返同樣張數，再洗
          const p = s.mp, a = yield { k: 'mull', st: 1, p, us: s.pl[p].H.slice() }, q = s.pl[p];
          if (a.length) { for (const u of a) { q.H.splice(q.H.indexOf(u), 1); q.D.unshift(u); s.c[u].z = 'D'; } yield* this.draw(p, a.length); this.shuffle(q.D); }
          if (p === s.first) s.mp = 1 - p; else s.ph = 'start'; break;
        }
        case 'start': yield* this.say({ k: 'turn', p: s.p, n: s.n }); this.emit({ k: 'ts', p: s.p }); yield* this.flush(); if (s.win == null) { yield* this.draw(s.p, 2); yield* this.flush(); s.ph = 'main'; } break;
        case 'main': { const a = yield { k: 'main', st: 1, p: s.p, acts: this.acts(s.p) }; if (a.t === 'end') s.ph = s.n === 1 || s.fl[s.p].sb ? 'cinit' : 'adj'; else yield* this.act(s.p, a); break; }
        case 'adj': { // 調整戰區位置（唔算移動）
          const l = this.B(s.p); s.bi = 0; if (l.length) { const a = yield { k: 'adj', st: 1, p: s.p, us: l.map((c) => c.u) }; if (a) { const q = s.pl[s.p]; let ch = false; for (const z of Z4) { if (q[z] !== (a[z] || 0)) ch = true; q[z] = a[z] || 0; if (q[z]) s.c[q[z]].z = z; } if (ch) { this.dirty = true; yield* this.say({ k: 'adj', p: s.p }); yield* this.zero(null); yield* this.flush(); } } }
          s.ph = 'atk'; break;
        }
        case 'atk': {
          const l = this.stage(); if (!l) { s.ph = 'cinit'; break; } const x = yield { k: 'atk', st: 1, p: s.p, ts: l };
          if (x.skip) { for (const u of x.skip === true ? new Set(l.map((t) => t.a)) : [x.skip]) s.c[u].sk = 1; break; }
          const a = s.c[x.a], only = this.chance(a) <= 0; if (only) a.xc--; else a.at++; s.bt = { a: x.a, z: x.z, t: x.t, g: x.g, only, w: 0, ps: 0 }; yield* this.aim(true); break;
        }
        case 'cinit': s.bt = null; s.cw = 1 - s.p; s.cp = 0; s.ph = 'cphase'; break;
        case 'cstep': case 'cphase': { // 輪流應對，對方先；兩個連續唔做就完
          const st = s.ph === 'cstep', b = s.bt, w = st ? b.w : s.cw, l = this.cActs(w), a = l.length ? yield { k: 'cnt', st: 1, p: w, acts: l, ph: s.ph } : { t: 'pass' };
          if (st) b.w = 1 - w; else s.cw = 1 - w;
          if (a.t === 'pass') { if ((st ? ++b.ps : ++s.cp) >= 2) s.ph = st ? 'judge' : 'end'; break; }
          if (st) b.ps = 0; else s.cp = 0; yield* this.act(w, a, s.ph); if (!st || s.win != null) break;
          const r = this.check(); if (r === 'end') { s.bt = null; s.ph = 'atk'; } else if (r === 'again') yield* this.aim(false); break;
        }
        case 'judge': yield* this.judge(); break;
        case 'end': {
          this.emit({ k: 'te', p: s.p }); yield* this.flush(); if (s.win != null) break;
          for (const c of s.c) if (c) { if (c.m.length) c.m = E0; c.at = c.sk = c.xa = c.xc = c.mv = c.bd = 0; if (c.us !== U0) c.us = U0; }
          this.dirty = true; yield* this.zero(null); s.q = [];
          const q = s.pl[s.p]; if (q.H.length > 9) { const a = yield { k: 'pick', p: s.p, key: 'limit', us: q.H.slice(), n: q.H.length - 9, min: q.H.length - 9 }; for (const u of a) yield* this.leave(s.c[u], 'T', 'rule', null); yield* this.flush(); for (const c of s.c) if (c?.m.length) c.m = E0; this.dirty = true; if (s.win != null) break; }
          s.n++; s.p = 1 - s.p; s.dep = s.calls = 0; s.cc = [[0, 0], [0, 0]]; s.fl = [{}, {}]; s.ph = 'start'; break;
        }
      } }
      yield* this.say({ k: 'over', p: s.win }); return s.win;
    }
  }

  // decks = 兩副各 50 張 def（可以重複）；first = 邊個先攻
  function start({ decks, seed = 1, first = 0 }) {
    const c = [null], pl = decks.map((d, o) => { const D = d.map((x) => { const k = { u: c.length, d: x, o, p: o, z: 'D', h: 0, x: false, a: E0, m: E0, us: U0, e: -1, ts: 0, mv: 0, at: 0, sk: 0, xa: 0, xc: 0, bd: 0, kn: false, L: 0, R: 0, P: 0, Y: 0, X: 0, I: null, q: null, lz: false }; c.push(k); return k.u; }); return { D, H: [], S: [], T: [], V: [], F: 0, L: 0, R: 0, B: 0, rp: 0 }; });
    const g = new Game({ rng: seed | 0, n: 1, p: first, first, mp: first, ph: 'mull', t: 0, dep: 0, calls: 0, cc: [[0, 0], [0, 0]], fl: [{}, {}], bi: 0, bt: null, cw: 0, cp: 0, q: [], c, pl, win: null, how: '' });
    for (const p of [0, 1]) { g.shuffle(pl[p].D); for (let i = 0; i < 6; i++) { const k = c[pl[p].D.pop()]; k.z = 'H'; pl[p].H.push(k.u); } }
    return g;
  }
  // 牌組合唔合規則（101.1）：50 張、最多 2 色、同名最多 3 張
  function legal(defs) {
    const e = [], n = {}; for (const d of defs) n[d.n] = (n[d.n] || 0) + 1; const col = new Set(defs.map((d) => d.c));
    if (defs.length !== 50) e.push(['n', defs.length]); if (col.size > 2) e.push(['c', col.size]); for (const k in n) if (n[k] > 3) e.push(['s', k, n[k]]); return e;
  }
  return { AB, FL, Z4, DEP, ZS, COL, bits, Game, def, make, pack, starter, setFx, start, legal, flat };
})();
if (typeof globalThis !== 'undefined') globalThis.HR = HR;
