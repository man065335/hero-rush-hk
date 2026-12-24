'use strict';
// 對戰流程，網頁（play.js）同 App（mobile/src/screens/Battle.js）共用：問玩家咩、撳得邊張、紀錄點寫、開局同接返上次。點畫由 V 提供。
// 流程：g.run() 每次俾一條問題，輪到玩家就喺畫面問，輪到電腦就等背景答，再餵返入去。一局 = 種子＋所有答案，所以隨時接得返。
// V = { T, en, all, card(id), draw(ev), bar(o), list(o), log(t, big), close(), toast(t), save(st), begin(st), over(win, how, st), engine(on) → { post, stop } }
//   bar 同 list 嘅字：**粗體**；o.btns = [{ t 字, p 主要, d 撳唔到, f 撳咗做咩 }]，list 嘅 btns 係 function（揀完一張要重新計）
HR.table = (V) => {
  const { AB, FL, Z4, DEP } = HR, T = V.T, VER = 1; // 規則或者效果改咗就加 VER，舊嘅未完對局會作廢
  const B = { VER, g: null, st: null, q: null, hl: {}, adj: null, tap: null, run: 0, mute: 0, fast: false, bots: [] };

  // ---------- 文字 ----------
  const nm = (d) => (V.en ? d.en || d.n : d.n), who = (p) => (p ? T('電腦') : T('你'));
  const ZN = { F: '先鋒', L: '側翼', R: '側翼', B: '後衛', S: '基地', H: '手牌', T: '撤退區', V: '虛空區', D: '卡組' }, zn = (z) => T(ZN[z]);
  const COLS = { R: '紅色', Y: '黃色', B: '藍色', G: '綠色', O: '橙色', P: '紫色' };
  const ABS = { cnt: ['應', '應對', 'CT'], blk: ['攔', '攔截', 'BL'], dbl: ['連', '連擊', 'x2'], ast: ['強', '強襲', 'AS'], air: ['空', '空襲', 'AR'], qck: ['速', '速攻', 'QK'], ons: ['猛', '猛襲', 'ON'] };
  const text = (d) => { const c = V.card(d.id); return ((V.en ? c?.effectEn : c?.effectZh) || c?.effectEn || '').trim(); };
  // 卡面文字入面某一個效果嗰段（問玩家嗰陣淨係出嗰段，唔使睇晒成張卡）
  const TAGS = /(COUNTER\s*·\s*ACTI|TRIG|AUTO|ACTI|應對·起動|觸發|常駐|起動)\s*[【（][^】）]+[】）]\s*[:：]/g;
  function fxText(c, f) {
    if (!c || !f) return ''; const all = [c.d, ...c.m.map((m) => m.fx).filter(Boolean)]; // 有啲卡會獲得另一張卡嘅效果
    for (const d of all) {
      const i = d.f.filter((x) => x.k !== 'S').indexOf(f), t = text(d).replace(/\((?!戰區)[^)]*\)|（(?!戰區)[^）]*）/g, ''); if (i < 0) continue;
      const l = [...t.matchAll(TAGS)], k = l.filter((m) => !/^(AUTO|常駐)/.test(m[1])); if (k.length !== d.f.filter((x) => x.k !== 'S').length) return t;
      const a = k[i], n = l[l.indexOf(a) + 1]; return t.slice(a.index, n ? n.index : undefined).trim();
    }
    return '';
  }
  const sgn = (n) => (n > 0 ? '+' : '') + n;
  function upText(v) {
    const o = []; if (v.p) o.push(T('戰力') + ' ' + sgn(v.p)); if (v.r) o.push('R' + sgn(v.r)); if (v.l) o.push('Lv' + sgn(v.l)); if (v.rs !== undefined) o.push(T('R 變更為 {n}', { n: v.rs })); if (v.ab) o.push(T('獲得【{a}】', { a: T(ABS[v.ab][1]) })); if (v.no) o.push(T('失去【{a}】', { a: T(ABS[v.no][1]) }));
    if (v.fx) o.push(T('獲得「{c}」嘅效果', { c: nm(v.fx) })); if (v.lose) o.push(T('失去效果')); if (v.dn) o.push(T('受到嘅戰力減少 +{n}', { n: v.dn })); if (v.fl) o.push(T({ na: '本回合不能攻擊', nm: '本回合不能移動', ns: '本回合不能撤退嚟號召' }[v.fl] || '受到限制')); return o.join(V.en ? ', ' : '、');
  }
  // 對戰紀錄：每件事一句
  function line(e) {
    const g = B.g, c = e.u ? g.$(e.u) : null, a = c ? nm(c.d) : '', p = e.p != null ? who(e.p) : '';
    switch (e.k) {
      case 'turn': return e.p ? T('第 {n} 回合：電腦', { n: e.n }) : T('第 {n} 回合：你', { n: e.n });
      case 'draw': return T('{p}抽 {n} 張卡', { p, n: e.n });
      case 'fx': return T('{a} 發動效果', { a });
      case 'cover': return T('{a} 被蓋伏', { a }); case 'open': return T('翻開 {a}', { a }); case 'xa': return T('{a} 可以多攻擊 1 次', { a }); case 'blk': return T('{a} 攔截', { a });
      case 'rev': return T('展示 {a}', { a: e.us.map((u) => nm(g.$(u).d)).join('、') }); case 'swap': return T('{a} 同 {b} 互相替換', { a, b: nm(g.$(e.v).d) });
      case 'up': return a + '：' + upText(e.v); case 'rp': return T('{p}攞到 {n} 分（{x}/9）', { p, n: e.n, x: g.s.pl[e.p].rp }); case 'adj': return T('{p}調整位置', { p });
      case 'atk': return e.t ? T('{a} 攻擊 {b}', { a, b: nm(g.$(e.t).d) }) : T('{a} 攻擊{z}破綻', { a, z: zn(e.z) }); case 'cmp': return T('戰力 {x} 對 {y}', { x: e.x, y: e.y }) + ' · ' + (e.x > e.y ? T('攻擊方贏') : e.x < e.y ? T('防守方贏') : T('同歸於盡'));
      case 'mv': {
        const q = who(e.to === 'S' && e.why === 'set' ? e.tp : e.fp), z = zn(e.to), hid = c.x && c.p === 1 && !c.kn;
        if (e.why === 'call') return e.to === 'T' ? T('撤退 {a} 嚟號召', { a }) : T('{p}號召 {a} 到{z}', { p: who(e.tp), a, z }); if (e.why === 'set') return hid || e.from === 'D' ? T('{p}蓋放 1 張卡落基地', { p: q }) : T('{p}將 {a} 蓋放落基地', { p: q, a });
        if (e.why === 'att') return T('{a} 結附於 {b}', { a, b: nm(g.$(e.h).d) }); if (e.why === 'det') return T('{a} 解除結附，去{z}', { a, z }); if (e.why === 'move') return T('{a} 移去{z}', { a, z });
        if (e.to === 'T') return e.why === 'battle' ? T('{a} 戰敗撤退', { a }) : e.why === 'zero' ? T('{a} 戰力變 0，撤退', { a }) : e.why === 'disc' || e.why === 'rule' ? T('{p}捨棄 {a}', { p: q, a }) : T('{a} 撤退', { a });
        if (e.to === 'V') return T('裁剪 {a}（去虛空區）', { a }); if (e.to === 'H') return T('{a} 返回手牌', { a }); if (e.to === 'D') return T('{a} 返回卡組', { a }); return T('{a} 放置進場（{z}）', { a, z });
      }
    }
    return '';
  }

  // ---------- 一張卡而家點畫 ----------
  const seen = (c) => !c.x || c.p === 0 || c.kn; // 對手嘅蓋卡睇唔到
  const dir = (v, o) => (v > o ? 'up' : v < o ? 'dn' : '');
  function face(u) {
    const g = B.g, c = g.$(u), d = c.d, on = g.isF(c), live = on && !c.x, h = B.hl, b = g.s.bt, hand = c.z === 'H' ? g.hand(c) : null; g.calc();
    const L = live ? c.L : hand ? hand.l : d.l, R = live ? c.R : d.r, P = live ? c.P : d.p, Y = live ? c.Y : hand ? hand.a & AB.cnt : 0;
    return {
      d, show: seen(c), x: c.x, L, R, P, dl: dir(L, d.l), dr: dir(R, d.r), dp: dir(P, d.p), n: c.a.length, tip: h.tip?.get(u) || '', ab: Object.keys(ABS).filter((k) => Y & AB[k]).map((k) => (V.en ? ABS[k][2] : ABS[k][0])).join(' '),
      can: h.can?.has(u) || c.a.some((k) => h.can?.has(k)), pick: !!h.pick?.has(u), sel: !!h.sel?.has(u), tgt: !!h.tgt?.has(u), atk: b?.a === u, def: b?.t === u, na: live && !!(c.X & FL.na),
    };
  }
  // 撳開一張卡：詳情同而家做到嘅嘢。睇唔到就 null
  function info(u) {
    const g = B.g, c = g.$(u), d = c.d, on = g.isF(c) && !c.x, r = V.card(d.id), host = g.host(c); if (!seen(c)) return null; g.calc();
    const act = (a) => { if (a.t === 'dep') return T('放落基地（抽 1 張）'); if (a.t === 'call') { const n = g.hand(c).l; return n > 3 ? T('號召（撤退合共 Lv{n}）', { n }) : T('號召'); } if (a.t === 'mv') return g.inB(c) ? T('移去基地') : T('移去戰區'); if (a.t === 'blk') return T('攔截'); return T('發動效果'); };
    return {
      d, L: on ? c.L : c.z === 'H' ? g.hand(c).l : d.l, R: on ? c.R : d.r, P: on ? c.P : d.p, tx: text(d) || T('冇效果'), kids: c.a, warn: [on && c.lz && T('失去效果'), d.no && T('呢張卡嘅效果未支援，當冇效果')].filter(Boolean),
      meta: [d.num, (V.en ? r?.traitsEn : r?.traitsZh) || '', c.x && T('蓋卡（冇效果，號召時當 Lv1）'), host && T('結附於 {b}', { b: nm(host.d) })].filter(Boolean).join(' · '),
      acts: (B.q && (B.q.k === 'main' || B.q.k === 'cnt') ? B.q.acts : []).filter((a) => a.u === u).map((a) => ({ t: act(a), s: a.t === 'fx' ? fxText(c, g.findFx(c, a.f)) : '', f: () => B.done(a) })),
    };
  }

  // ---------- 播放（每件事停一停等玩家睇到） ----------
  const DELAY = { turn: 600, draw: 220, fx: 600, mv: 340, cover: 360, open: 420, rev: 850, swap: 420, up: 360, rp: 550, xa: 300, blk: 500, atk: 560, cmp: 700, adj: 360, call: 0, over: 0 };
  const wait = (ms) => new Promise((ok) => { if (B.fast || !ms) return ok(); const t = setTimeout(ok, ms); B.skip = () => { clearTimeout(t); ok(); }; });
  let shown = false; // 底部有冇字
  function bar(t, btns = [], o = {}) { const c = o.src ? B.g.$(o.src) : null; shown = true; V.bar({ t, s: o.s || '', btns, src: c ? c.u : 0, who: c ? nm(c.d) : '', fx: o.fx ?? (c && B.g.cur?.c === c ? fxText(c, B.g.cur.f) : '') }); }
  const clear = () => { shown = false; V.bar(null); };
  const speed = () => { B.fast = true; B.skip?.(); }, ff = () => (B.fast ? [] : [{ t: T('快轉'), f: speed }]);
  async function show(e) {
    if (e.k === 'over') return; if (e.k === 'turn') { B.mute = 0; clear(); } if (e.k !== 'call') V.log(line(e), e.k === 'turn');
    if (e.k === 'fx') { B.hl = { sel: new Set([e.u]) }; bar(T('發動效果'), e.p ? ff() : [], { src: e.u, fx: fxText(B.g.$(e.u), e.f) }); } else if (B.g.s.p && !shown) bar(T('電腦嘅回合'), ff());
    V.draw(e); await wait(e.k === 'fx' && e.p ? 1100 : DELAY[e.k] ?? 300); if (e.k === 'fx') B.hl = {};
  }

  // ---------- 問玩家 ----------
  // 揀卡嗰陣上面嗰句字
  const PK = {
    down: '揀 1 張敵方角色減戰力', rdn: '揀 1 張敵方角色減攻擊距離', hurt: '揀 1 張敵方角色', up: '揀 1 張我方角色加強', disc: '揀 {n} 張手牌捨棄', cut: '揀 {n} 張裁剪（放入虛空區）', put: '揀 1 張放置進場', back: '揀 1 張加入手牌', base: '揀 1 張敵方角色移去基地', prune: '揀 1 張裁剪', kill: '揀 {n} 張撤退', att: '揀 {n} 張做結附卡', host: '揀結附喺邊張角色', mute: '揀結附喺邊張角色', limit: '手牌超過 9 張，揀 {n} 張捨棄', copy: '揀 1 張，獲得佢嘅效果', cost: '揀 {n} 張卡嚟發動效果', set: '揀 {n} 張蓋放落基地', open: '揀 1 張蓋卡翻開', bot: '揀 {n} 張放返卡組底', bounce: '揀 1 張敵方角色移走', home: '揀我方 1 張卡移回或者替換', cover: '揀 1 張角色蓋伏', show: '揀 1 張展示', max: '揀 1 張，用佢嘅戰力計', top: '揀 1 張放返卡組頂', det: '揀 1 張結附卡解除', bbm: '揀 1 張喺戰區同基地之間移動', lvdn: '揀 1 張減 Lv', swap: '揀 1 張互相替換', lock: '揀 1 張，本回合不能移動', rset: '揀 1 張改攻擊距離', move: '揀 1 張結附卡轉移', pull: '揀 1 張敵方基地角色移去戰區', totop: '揀想放返卡組頂嘅卡（先揀嘅喺最面），其餘去卡組底', cutfoe: '揀對手撤退區 1 張裁剪',
  };
  const inView = (u) => { const c = B.g.$(u); return c.z !== 'A' && (B.g.isF(c) || (c.z === 'H' && c.o === 0)); };
  const fight = () => { const g = B.g, b = g.s.bt, a = g.$(b.a), t = b.t ? g.$(b.t) : null; return `${nm(a.d)} **${g.pw(a)}** ${T('攻擊')} ${t ? `${nm(t.d)} **${g.pw(t)}**` : T('{z}破綻', { z: zn(b.z) })}`; };
  const ASK = {
    mull(q) {
      const sel = new Set(), go = () => { B.hl = { pick: new Set(q.us), sel }; V.draw(); bar(T('起始手牌：揀想換走嘅卡，換幾多張都得'), [{ t: sel.size ? T('換 {n} 張', { n: sel.size }) : T('唔換，開始'), p: 1, f: () => B.done([...sel]) }]); };
      B.tap = (u) => { if (!q.us.includes(u)) return false; sel.has(u) ? sel.delete(u) : sel.add(u); go(); return true; }; go();
    },
    main(q) {
      const s = B.g.s, left = (s.n === 1 ? 1 : 3) - s.calls, war = s.n > 1 && !s.fl[0].sb && B.g.B(0).length; B.hl = { can: new Set(q.acts.map((a) => a.u)) }; V.draw(); B.tap = null;
      bar(T('你嘅行動階段：撳發光嘅卡'), [{ t: war ? T('去攻擊') : T('完成回合'), p: 1, f: () => B.done({ t: 'end' }) }], { s: `${T('仲可以號召 {n} 次', { n: left })} · ${s.dep ? T('基地部署已用') : T('未放基地（放 1 張抽 1 張）')}` });
    },
    adj(q) {
      const pl = B.g.s.pl[0], was = Object.fromEntries(Z4.map((z) => [z, pl[z]])), can = new Set(q.us); let from = ''; B.adj = { ...was };
      const go = () => { B.hl = { can: from ? new Set() : can, sel: new Set(from && B.adj[from] ? [B.adj[from]] : []), zone: new Set(from ? Z4.filter((z) => z !== from).map((z) => '0' + z) : []) }; V.draw(); bar(from ? T('再撳一個位，兩個位對調') : T('攻擊之前可以調位：先撳一張角色，再撳想去嘅位'), [{ t: T('開始攻擊'), p: 1, f: () => { const a = B.adj; B.adj = null; B.done(Z4.some((z) => a[z] !== was[z]) ? a : null); } }]); };
      B.tap = (u, z, p) => { if (p !== 0 || !Object.hasOwn(DEP, z)) return false; if (!from) { if (B.adj[z]) from = z; } else { if (z !== from) [B.adj[from], B.adj[z]] = [B.adj[z], B.adj[from]]; from = ''; } go(); return true; }; go();
    },
    // 揀攻擊者同目標；會寫埋打落去邊個贏
    atk(q, fix) {
      const g = B.g, as = [...new Set(q.ts.map((t) => t.a ?? q.u))]; let a = fix || as.length === 1 ? as[0] : 0;
      const res = (x) => { if (!x.t) return T('+{n} 分', { n: g.has(g.$(a), 'ons') ? 2 : 1 }); const m = g.pw(g.$(a)), n = g.pw(g.$(x.t)); return m > n ? T('贏') : m < n ? T('輸') : T('同歸於盡'); };
      const go = () => {
        const l = q.ts.filter((t) => (t.a ?? q.u) === a), side = a ? 1 - g.$(a).p : 1; B.hl = { can: new Set(fix ? [] : as), sel: new Set(a ? [a] : []), tgt: new Set(l.map((x) => x.t).filter(Boolean)), zone: new Set(l.filter((x) => x.g).map((x) => side + x.z)), tip: new Map(l.filter((x) => x.t).map((x) => [x.t, res(x)])) }; V.draw();
        const c = a ? g.$(a) : null; bar(c ? `${nm(c.d)} **${g.pw(c)}** R${g.r(c)}：${T('揀目標')}` : T('揀用邊張角色攻擊'), fix ? [] : [...(a ? [{ t: T('佢唔打'), f: () => B.done({ skip: a }) }] : []), ...(as.length > 1 ? [{ t: T('兩張都唔打'), f: () => B.done({ skip: true }) }] : [])], fix && q.src ? { src: q.src } : {});
        B.tap = (u, z, p) => {
          if (!fix && as.includes(u)) { a = u; go(); return true; } if (!a || p !== side) return false; const m = l.filter((x) => x.z === z); if (!m.length) return false; if (m.length === 1) { B.done(m[0]); return true; }
          bar(T('空襲：打角色，定係當破綻打？'), m.map((x) => ({ t: x.g ? T('當破綻打（{r}）', { r: res(x) }) : T('打角色（{r}）', { r: res(x) }), p: x.g, f: () => B.done(x) }))); return true;
        };
      }; go();
    },
    aim(q) { ASK.atk(q, true); },
    cnt(q) {
      const s = B.g.s, pass = () => B.done({ t: 'pass' }); if (B.mute === s.n) return pass(); B.hl = { can: new Set(q.acts.map((a) => a.u)) }; V.draw(); B.tap = null;
      bar(s.bt ? fight() : T('回合完之前'), [{ t: T('唔應對'), p: 1, f: pass }, { t: T('今回合唔再問'), f: () => { B.mute = s.n; pass(); } }], { s: T('可以應對：撳發光嘅卡') });
    },
    pick(q) {
      const sel = [], t = T(PK[q.key] || '揀 {n} 張', { n: q.n > 1 && q.min < q.n && !q.all ? T('最多 {n}', { n: q.n }) : q.n }), ok = () => (q.all ? sel.length === q.all : sel.length >= Math.max(1, q.min) && sel.length <= q.n), src = { src: q.src };
      const flip = (u) => { const i = sel.indexOf(u); if (i >= 0) sel.splice(i, 1); else { if (q.n === 1) sel.length = 0; if (sel.length < q.n) sel.push(u); else V.toast(T('最多揀 {n} 張', { n: q.n })); } };
      const skip = q.min ? [] : [{ t: T('唔做'), f: () => B.done([]) }], btns = () => [{ t: q.n > 1 ? T('確定（{k}/{n}）', { k: sel.length, n: q.n }) : T('確定'), p: 1, d: !ok(), f: () => B.done([...sel]) }, ...skip];
      if (q.us.every(inView)) { const go = () => { B.hl = { pick: new Set(q.us), sel: new Set(sel) }; V.draw(); bar(t, btns(), src); }; B.tap = (u) => { if (!q.us.includes(u)) return false; flip(u); go(); return true; }; go(); return; }
      // 有卡唔喺枱面（撤退區、虛空區、卡組、結附卡）：開清單揀
      B.hl = {}; V.draw(); B.tap = null; const c = q.src ? B.g.$(q.src) : null, open = () => V.list({ title: t, note: c ? nm(c.d) + '：' + (B.g.cur?.c === c ? fxText(c, B.g.cur.f) : '') : '', us: q.us, sel, flip, btns }); bar(t, [{ t: T('揀卡'), p: 1, f: open }, ...skip], src); open();
    },
    yes(q) { B.hl = { sel: new Set([q.src]) }; V.draw(); B.tap = null; bar(T('要唔要發動？'), [{ t: T('發動'), p: 1, f: () => B.done(true) }, { t: T('唔使'), f: () => B.done(false) }], { src: q.src }); },
    spot(q) { const p = q.side ?? q.p, z = new Set(q.zs.map((x) => p + x)); B.hl = { zone: z, sel: new Set([q.u]) }; V.draw(); B.tap = (u, a, b) => { if (!z.has(b + a) || (a !== 'S' && u)) return false; B.done(a); return true; }; bar(T('{a} 放喺邊？撳發光嘅空位', { a: nm(B.g.$(q.u).d) }), q.zs.includes('S') ? [{ t: T('放基地'), f: () => B.done('S') }] : []); },
    order(q) { B.hl = { sel: new Set(q.us) }; V.draw(); B.tap = null; bar(T('幾個效果同時觸發，先做邊個？'), q.us.map((u, i) => ({ t: nm(B.g.$(u).d), f: () => B.done(i) }))); },
    opt(q) { B.hl = {}; V.draw(); B.tap = null; bar(T('揀一樣做'), [{ t: T('裁剪撤退區嘅【蛛網】'), f: () => B.done(0) }, { t: T('虛空區嘅【蛛網】放返撤退區'), f: () => B.done(1) }], { src: q.src }); },
    sac(q) { // 撤退嚟號召：先幫手揀好最抵嘅組合，玩家可以改
      const g = B.g, c = g.$(q.u), sel = [...(HR.ai.options(g, q, Math.random)[0] || [])];
      const go = () => { const n = sel.reduce((v, u) => v + g.fl(g.$(u)), 0); B.hl = { pick: new Set(q.us), sel: new Set(sel), tip: new Map(q.us.map((u) => [u, 'Lv' + g.fl(g.$(u))])) }; V.draw(); bar(T('號召 {a}：撤退合共啱啱 Lv{n}', { a: nm(c.d), n: q.need }), [{ t: T('確定'), p: 1, d: !g.okFuel(0, c, sel), f: () => B.done([...sel]) }], { s: T('而家揀咗 Lv{n}', { n }) }); };
      B.tap = (u) => { if (!q.us.includes(u)) return false; const i = sel.indexOf(u); i < 0 ? sel.push(u) : sel.splice(i, 1); go(); return true; }; go();
    },
  };
  const ask = (q) => new Promise((ok) => { B.fast = false; B.q = q; B.done = (a) => { B.q = B.tap = B.adj = null; B.hl = {}; V.close(); clear(); ok(a); }; ASK[q.k](q); });
  // 撳咗枱面：u = 卡（冇就 0），z = 位，p = 邊邊。要開卡詳情就返返 true
  const press = (u, z, p) => !!B.g && !B.tap?.(u, z, p) && !!u;

  // ---------- 對局 ----------
  // st = { decks: [我副牌 id, 電腦副牌 id], names, seed, first, lv, hist }
  const bot = () => new Promise((ok) => { if (B.bots.length) return ok(B.bots.shift()); const t = setTimeout(() => { if (!B.q) bar(T('電腦諗緊…')); }, 350); B.need = (m) => { clearTimeout(t); ok(m); }; });
  const wrong = () => bar(T('電腦對手出咗問題，撳「再試」接返落去。'), [{ t: T('再試'), p: 1, f: () => start(B.st) }]);
  async function start(st) {
    const id = ++B.run, defOf = (i) => HR.def(V.card(i), V.all()), g = HR.start({ decks: st.decks.map((d) => d.map(defOf)), seed: st.seed, first: st.first }), it = g.run(); let r = it.next();
    B.eng?.stop(); for (const a of st.hist) r = it.next(a); // 接返上次嗰局
    Object.assign(B, { g, st, bots: [], need: null, q: null, tap: null, hl: {}, adj: null, mute: 0, fast: false }); g.show = true;
    const ids = [...new Set(st.decks.flat())], defs = ids.map((i) => HR.pack(defOf(i))), decks = st.decks.map((d) => d.map((i) => ids.indexOf(i)));
    const tell = () => B.eng.post({ id, lv: st.lv, seed: st.seed, first: st.first, hist: st.hist, defs, decks });
    B.eng = V.engine((m) => { if (id !== B.run) return; if (m === 'gone') { B.bots = []; tell(); return; } if (m === 'bad') return wrong(); if (m.id !== id) return; const f = B.need; B.need = null; f ? f(m) : B.bots.push(m); }); // gone = 背景俾系統收走咗，由頭行返
    tell(); V.begin(st); V.draw(); V.log(st.hist.length ? T('繼續上一局') : st.first ? T('電腦先攻') : T('你先攻'), true); V.save(st);
    while (!r.done) {
      const q = r.value; if (q.k === 'show') { await show(q.e); if (id !== B.run) return; r = it.next(); continue; }
      let a; if (q.p === 1) { const m = await bot(); if (id !== B.run) return; if (m.k !== (g.s.rng ^ g.s.t)) return wrong(); a = m.a; } else { a = await ask(q); if (id !== B.run) return; B.eng.post({ id, a }); }
      st.hist.push(a); V.save(st); r = it.next(a);
    }
    B.eng.stop(); V.save(null); V.draw(); const win = r.value, how = g.s.how === 'deck' ? (win ? T('你嘅卡組冇卡') : T('電腦嘅卡組冇卡')) : T('時間線夠 9 分');
    bar(win ? T('電腦贏咗') : T('你贏咗！'), [{ t: T('再打一局'), p: 1, f: again }, { t: T('換牌組'), f: () => { leave(); V.setup(); } }]); V.over(win, how, st);
  }
  const fresh = (st) => start({ ...st, seed: (Math.random() * 2 ** 31) | 0, hist: [] });
  const again = () => { V.close(); return fresh({ ...B.st, first: 1 - B.st.first }); };
  const pause = () => { B.run++; B.eng?.stop(); Object.assign(B, { g: null, q: null, tap: null, eng: null }); }; // 離開畫面：局面留低，之後接得返
  const leave = () => { pause(); V.save(null); };

  // ---------- 牌組 ----------
  const SDS = ['SD01', 'SD02', 'SD03', 'SD04', 'SD05', 'SD06'];
  function deckOf(id, name, cards) { // cards = [[卡 id, 張數]]
    const l = [], no = new Set(); for (const [i, n] of cards) { const c = V.card(i); if (c?.cardType === 'character' && c.level != null) for (let k = 0; k < n; k++) l.push(i); } const defs = l.map((i) => HR.def(V.card(i), V.all())); for (const d of defs) if (d.no) no.add(nm(d));
    const err = HR.legal(defs).map((e) => (e[0] === 'n' ? T('而家 {n} 張，要啱啱 50 張', { n: e[1] }) : e[0] === 'c' ? T('有 {n} 種顏色，最多 2 種', { n: e[1] }) : T('「{a}」有 {n} 張，同名最多 3 張', { a: e[1], n: e[2] })));
    return { id, name, l, err, no: [...no], sub: [...new Set(defs.map((d) => d.c))].map((c) => T(COLS[c])).join(V.en ? ' / ' : '／'), top: defs.length ? defs.reduce((a, b) => (b.l > a.l ? b : a)) : null };
  }
  const starters = () => SDS.map((s) => { const l = HR.starter(s, V.all()), n = l[0], d = deckOf(s, `${s} ${V.en ? n.setName : n.setNameZh || n.setName}`, l.map((c) => [c.id, 1])); return { ...d, sub: `${d.sub} · ${T('官方預組')}` }; });
  const owned = (decks) => decks.map((d) => deckOf(d.id, d.name, Object.entries(d.cards || {}))).filter((d) => d.l.length);
  const good = (st) => st?.v === VER && !!st.decks?.every((d) => d.every((i) => V.card(i))); // 存低嗰局仲用唔用得

  return Object.assign(B, { nm, who, zn, face, info, press, speed, start, fresh, again, pause, leave, deckOf, starters, owned, good, COLS, text });
};
