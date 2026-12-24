'use strict';
// 同電腦打 Hero Rush 嘅畫面（試用）。規則喺 core.js，效果喺 fx.js，電腦喺 worker.js（背景行）。
// 流程：g.run() 每次俾一條問題，輪到玩家就喺畫面問，輪到電腦就等背景答，再餵返入去。
// 一局 = 種子＋所有答案，存喺部機（hr_battle），重新整理都接得返。
const $ = (s) => document.querySelector(s);
const KEY = 'hr_battle', VER = 1, { AB, FL, Z4, DEP } = HR; // 規則或者效果改咗就加 VER，舊嘅未完對局會作廢
const B = { byId: new Map(), all: [], g: null, q: null, hl: {}, els: new Map(), run: 0, mute: 0, bots: [] };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

// ---------- 文字 ----------
const LANG = localStorage.getItem('hr_lang') === 'zh' ? 'zh' : 'en'; // 卡圖版本跟卡牌頁
const pic = (d) => { const c = B.byId.get(d.id), u = c && (LANG === 'zh' ? c.imageUrlZh || c.imageUrl : c.imageUrl || c.imageUrlZh); return u ? HR_IMG(u) : '/img/no-card.svg'; };
const nm = (d) => (UI === 'en' ? d.en || d.n : d.n);
const who = (p) => (p ? T('電腦') : T('你'));
const ZN = { F: '先鋒', L: '側翼', R: '側翼', B: '後衛', S: '基地', H: '手牌', T: '撤退區', V: '虛空區', D: '卡組' }, zn = (z) => T(ZN[z]);
const COLS = { R: '紅色', Y: '黃色', B: '藍色', G: '綠色', O: '橙色', P: '紫色' };
const ABS = { cnt: ['應', '應對', 'CT'], blk: ['攔', '攔截', 'BL'], dbl: ['連', '連擊', 'x2'], ast: ['強', '強襲', 'AS'], air: ['空', '空襲', 'AR'], qck: ['速', '速攻', 'QK'], ons: ['猛', '猛襲', 'ON'] };
const text = (d) => { const c = B.byId.get(d.id); return ((UI === 'en' ? c?.effectEn : c?.effectZh) || c?.effectEn || '').trim(); };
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
  if (v.fx) o.push(T('獲得「{c}」嘅效果', { c: nm(v.fx) })); if (v.lose) o.push(T('失去效果')); if (v.dn) o.push(T('受到嘅戰力減少 +{n}', { n: v.dn })); if (v.fl) o.push(T({ na: '本回合不能攻擊', nm: '本回合不能移動', ns: '本回合不能撤退嚟號召' }[v.fl] || '受到限制')); return o.join(UI === 'en' ? ', ' : '、');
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
const DELAY = { turn: 600, draw: 220, fx: 600, mv: 340, cover: 360, open: 420, rev: 850, swap: 420, up: 360, rp: 550, xa: 300, blk: 500, atk: 560, cmp: 700, adj: 360, call: 0, over: 0 };

// ---------- 畫枱面 ----------
const zone = (p, z) => `<div class="zn z${z}" data-p="${p}" data-z="${z}"><span class="zl">${esc(zn(z))}</span></div>`;
function skeleton() {
  for (const p of [0, 1]) {
    const base = (h) => `<div class="btBase">${[0, 1, 2].map((i) => `<div class="zn zS" data-p="${p}" data-z="S" data-i="${h * 3 + i}"><span class="zl">${h * 3 + i === 1 || h * 3 + i === 4 ? esc(zn('S')) : ''}</span></div>`).join('')}</div>`;
    const pile = (z, n) => `<button type="button" class="pl p${z}" data-pile="${z}" data-p="${p}"><span>${esc(T(n))}</span><b></b></button>`;
    const front = `<div class="btRow"><div class="btInfo"><b class="nm">${esc(who(p))}</b><span class="rp"><b></b>/9</span><i class="pips">${'<i></i>'.repeat(9)}</i></div>${zone(p, 'L')}${zone(p, 'F')}${zone(p, 'R')}<div class="btPiles">${p ? pile('H', '手牌') : ''}${pile('D', '卡組')}${pile('T', '撤退')}${pile('V', '虛空')}</div></div>`;
    const back = `<div class="btRow">${base(0)}${zone(p, 'B')}${base(1)}</div>`; document.querySelector(`.side[data-p="${p}"]`).innerHTML = p ? back + front : front + back;
  }
  B.els.clear(); $('#hand').innerHTML = ''; $('#log').innerHTML = ''; $('#msg').textContent = '';
}
const box = (p, z, i) => document.querySelector(`.zn[data-p="${p}"][data-z="${z}"]${z === 'S' ? `[data-i="${i}"]` : ''}`);
const pileRect = (p, z) => (document.querySelector(`.pl[data-p="${p}"][data-pile="${z}"]`) || (z === 'H' && !p ? $('#hand') : document.querySelector(`.side[data-p="${p}"] .btInfo`))).getBoundingClientRect();
const seen = (c) => !c.x || c.p === 0 || c.kn;
function cardEl(u) {
  let e = B.els.get(u); if (e) return e; e = document.createElement('button'); e.type = 'button'; e.className = 'c'; e.dataset.u = u; e.innerHTML = '<img alt="" referrerpolicy="no-referrer"><span class="cn"></span><b class="lv"></b><b class="rg"></b><b class="pw"></b><span class="ab"></span><i class="at"></i><em class="tip"></em>'; B.els.set(u, e); return e;
}
function paint(u) {
  const g = B.g, c = g.$(u), d = c.d, e = cardEl(u), on = g.isF(c), h = B.hl, b = g.s.bt, show = seen(c), hand = c.z === 'H' ? g.hand(c) : null, img = e.firstChild;
  const L = c.x || !on ? (hand ? hand.l : d.l) : c.L, R = on && !c.x ? c.R : d.r, P = on && !c.x ? c.P : d.p, Y = on && !c.x ? c.Y : hand ? hand.a & AB.cnt : 0;
  e.className = ['c', 'k' + d.c, c.x && 'x', !show && 'bk', (h.can?.has(u) || c.a.some((k) => h.can?.has(k))) && 'can', h.pick?.has(u) && 'pick', h.sel?.has(u) && 'sel', h.tgt?.has(u) && 'tgt', b?.a === u && 'atk', b?.t === u && 'def', on && !c.x && c.X & FL.na && 'na'].filter(Boolean).join(' ');
  if (!show) { if (img.getAttribute('src')) img.removeAttribute('src'); e.setAttribute('aria-label', T('對手嘅蓋卡')); for (const k of [2, 3, 4, 5, 6]) e.children[k].textContent = ''; e.children[1].textContent = ''; e.children[7].textContent = h.tip?.get(u) || ''; return; }
  const src = pic(d); if (img.dataset.s !== src || !img.getAttribute('src')) { img.dataset.s = src; img.src = src; } const cls = (v, o) => (v > o ? ' up' : v < o ? ' dn' : ''), [, nm1, lv, rg, pw, ab, at, tip] = e.children;
  nm1.textContent = nm(d); lv.textContent = L; lv.className = 'lv' + cls(L, d.l); rg.textContent = 'R' + R; rg.className = 'rg' + cls(R, d.r); pw.textContent = P; pw.className = 'pw' + cls(P, d.p);
  ab.textContent = Object.entries(ABS).filter(([k]) => Y & AB[k]).map(([, v]) => (UI === 'en' ? v[2] : v[0])).join(' '); at.textContent = c.a.length ? '+' + c.a.length : ''; tip.textContent = h.tip?.get(u) || '';
  e.setAttribute('aria-label', `${nm(d)} Lv${L} R${R} ${P}`);
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function move(e, a, b, ms = 300) { if (calm.matches || !a.width || !b.width || document.hidden) return; const x = a.left - b.left, y = a.top - b.top, k = a.width / b.width; if (Math.abs(x) + Math.abs(y) < 3) return; e.animate([{ transform: `translate(${x}px,${y}px) scale(${k})`, zIndex: 5 }, { transform: 'none', zIndex: 5 }], { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' }); }
function draw(ev) {
  const g = B.g, s = g.s, old = new Map(), keep = new Set(); g.calc(); for (const [u, e] of B.els) if (e.isConnected) old.set(u, e.getBoundingClientRect());
  const put = (el, u) => { for (const x of [...el.querySelectorAll('.c')]) if (+x.dataset.u !== u) x.remove(); if (u) { const e = cardEl(u); if (e.parentNode !== el) el.append(e); keep.add(u); } };
  for (const p of [0, 1]) {
    const q = s.pl[p]; for (const z of Z4) put(box(p, z), p === 0 && B.adj ? B.adj[z] : q[z]); for (let i = 0; i < 6; i++) put(box(p, 'S', i), q.S[i] || 0);
    const side = document.querySelector(`.side[data-p="${p}"]`); side.classList.toggle('on', s.p === p); side.querySelector('.rp b').textContent = q.rp; side.querySelectorAll('.pips i').forEach((x, i) => x.classList.toggle('on', i < q.rp));
    // 撤退區、虛空區有得發動就發光
    for (const z of 'DTVH') { const x = side.querySelector(`[data-pile="${z}"] b`); if (x) { x.textContent = q[z].length; x.parentNode.classList.toggle('can', !p && 'TV'.includes(z) && q[z].some((u) => B.hl.can?.has(u))); } } side.querySelector('[data-pile=D]').classList.toggle('low', q.D.length <= 5);
  }
  const hand = $('#hand'); for (const x of [...hand.children]) if (!s.pl[0].H.includes(+x.dataset.u)) x.remove(); s.pl[0].H.forEach((u, i) => { const e = cardEl(u); if (hand.children[i] !== e) hand.insertBefore(e, hand.children[i] || null); keep.add(u); }); hand.style.setProperty('--n', Math.max(1, s.pl[0].H.length));
  for (const el of document.querySelectorAll('.zn')) el.classList.toggle('tgt', !!B.hl.zone?.has(el.dataset.p + el.dataset.z) && (el.dataset.z !== 'S' || !el.querySelector('.c')));
  for (const [u, r] of old) if (!keep.has(u)) { const e = B.els.get(u), c = g.$(u); if (!calm.matches && !document.hidden && ev) { const k = e.cloneNode(true), to = pileRect(c.o, 'TVDH'.includes(c.z) ? c.z : 'T'); Object.assign(k.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 6, pointerEvents: 'none' }); document.body.append(k); k.animate([{ opacity: 1 }, { transform: `translate(${to.left + to.width / 2 - r.left - r.width / 2}px,${to.top + to.height / 2 - r.top - r.height / 2}px) scale(.3)`, opacity: 0.2 }], { duration: 320, easing: 'ease-in' }).onfinish = () => k.remove(); setTimeout(() => k.remove(), 600); } }
  for (const u of keep) { paint(u); const e = B.els.get(u), n = e.getBoundingClientRect(), o = old.get(u) || (ev?.k === 'mv' && ev.u === u ? pileRect(ev.fp, 'DTVH'.includes(ev.from) ? ev.from : 'D') : ev?.k === 'draw' ? pileRect(0, 'D') : null); if (o && ev) move(e, o, n); }
  if (ev?.k === 'atk' && !calm.matches) { const a = B.els.get(ev.u)?.getBoundingClientRect(), t = box(1 - ev.p, ev.z)?.getBoundingClientRect(); if (a && t) B.els.get(ev.u).animate([{ transform: 'none', zIndex: 7 }, { transform: `translate(${(t.left - a.left) * 0.45}px,${(t.top - a.top) * 0.45}px) scale(1.06)`, zIndex: 7, offset: 0.55 }, { transform: 'none', zIndex: 7 }], { duration: 520, easing: 'ease-in-out' }); }
}
function log(t, big) { if (!t) return; const li = document.createElement('li'); li.textContent = t; if (big) li.className = 'big'; $('#log').prepend(li); $('#msg').textContent = t; }
const wait = (ms) => new Promise((ok) => { if (B.fast || !ms) return ok(); const t = setTimeout(ok, ms); B.skip = () => { clearTimeout(t); ok(); }; });
const ff = () => (B.fast ? [] : [{ t: T('快轉'), f: () => { B.fast = true; $('#bar .btBtns').innerHTML = ''; B.skip?.(); } }]);
async function show(e) {
  if (e.k === 'over') return; if (e.k === 'turn') { B.mute = 0; $('#bar').innerHTML = ''; } if (e.k !== 'call') log(line(e), e.k === 'turn');
  if (e.k === 'fx') { B.hl = { sel: new Set([e.u]) }; bar(T('發動效果'), e.p ? ff() : [], { src: e.u, fx: fxText(B.g.$(e.u), e.f) }); } else if (B.g.s.p && !$('#bar .btAsk')) bar(T('電腦嘅回合'), ff());
  draw(e); await wait(e.k === 'fx' && e.p ? 1100 : DELAY[e.k] ?? 300); if (e.k === 'fx') B.hl = {};
}

// ---------- 問玩家 ----------
function bar(t, btns = [], o = {}) {
  const c = o.src ? B.g.$(o.src) : null, fx = o.fx ?? (c && B.g.cur?.c === c ? fxText(c, B.g.cur.f) : '');
  $('#bar').innerHTML = `<div class="btAsk"><p>${t}</p>${c ? `<p class="fx" role="button" tabindex="0"><b>${esc(nm(c.d))}</b> ${esc(fx)}</p>` : ''}</div><div class="btBtns">${btns.map((b, i) => `<button type="button" data-i="${i}" class="${b.p ? 'primary' : ''}"${b.d ? ' disabled' : ''}>${esc(b.t)}</button>`).join('')}</div>`;
  $('#bar').onclick = (e) => { const b = e.target.closest('[data-i]'), f = e.target.closest('.fx'); if (b) btns[+b.dataset.i].f(); else if (f && c) sheet(c.u); };
}
const CONTEXT = () => { const g = B.g, b = g.s.bt; if (!b) return ''; const a = g.$(b.a), t = b.t ? g.$(b.t) : null, x = g.pw(a), y = t ? g.pw(t) : 0; return `${esc(nm(a.d))} <b>${x}</b> ${T('攻擊')} ${t ? `${esc(nm(t.d))} <b>${y}</b>` : T('{z}破綻', { z: zn(b.z) })}`; };
// 揀卡嗰陣上面嗰句字
const PK = {
  down: '揀 1 張敵方角色減戰力', rdn: '揀 1 張敵方角色減攻擊距離', hurt: '揀 1 張敵方角色', up: '揀 1 張我方角色加強', disc: '揀 {n} 張手牌捨棄', cut: '揀 {n} 張裁剪（放入虛空區）', put: '揀 1 張放置進場', back: '揀 1 張加入手牌', base: '揀 1 張敵方角色移去基地', prune: '揀 1 張裁剪', kill: '揀 {n} 張撤退', att: '揀 {n} 張做結附卡', host: '揀結附喺邊張角色', mute: '揀結附喺邊張角色', limit: '手牌超過 9 張，揀 {n} 張捨棄', copy: '揀 1 張，獲得佢嘅效果', cost: '揀 {n} 張卡嚟發動效果', set: '揀 {n} 張蓋放落基地', open: '揀 1 張蓋卡翻開', bot: '揀 {n} 張放返卡組底', bounce: '揀 1 張敵方角色移走', home: '揀我方 1 張卡移回或者替換', cover: '揀 1 張角色蓋伏', show: '揀 1 張展示', max: '揀 1 張，用佢嘅戰力計', top: '揀 1 張放返卡組頂', det: '揀 1 張結附卡解除', bbm: '揀 1 張喺戰區同基地之間移動', lvdn: '揀 1 張減 Lv', swap: '揀 1 張互相替換', lock: '揀 1 張，本回合不能移動', rset: '揀 1 張改攻擊距離', move: '揀 1 張結附卡轉移', pull: '揀 1 張敵方基地角色移去戰區', totop: '揀想放返卡組頂嘅卡（先揀嘅喺最面），其餘去卡組底', cutfoe: '揀對手撤退區 1 張裁剪',
};
const inView = (u) => { const c = B.g.$(u); return c.z !== 'A' && (B.g.isF(c) || (c.z === 'H' && c.o === 0)); };
const ASK = {
  mull(q) {
    const sel = new Set(), go = () => { B.hl = { pick: new Set(q.us), sel }; draw(); bar(T('起始手牌：揀想換走嘅卡，換幾多張都得'), [{ t: sel.size ? T('換 {n} 張', { n: sel.size }) : T('唔換，開始'), p: 1, f: () => B.done([...sel]) }]); };
    B.tap = (u) => { if (!q.us.includes(u)) return false; sel.has(u) ? sel.delete(u) : sel.add(u); B.last = u; go(); return true; }; go();
  },
  main(q) {
    const s = B.g.s, left = (s.n === 1 ? 1 : 3) - s.calls; B.hl = { can: new Set(q.acts.map((a) => a.u)) }; draw(); B.tap = null;
    const fight = s.n > 1 && !s.fl[0].sb && B.g.B(0).length; bar(`${T('你嘅行動階段：撳發光嘅卡')}<br><small>${T('仲可以號召 {n} 次', { n: left })} · ${s.dep ? T('基地部署已用') : T('未放基地（放 1 張抽 1 張）')}</small>`, [{ t: fight ? T('去攻擊') : T('完成回合'), p: 1, f: () => B.done({ t: 'end' }) }]);
  },
  adj(q) {
    const pl = B.g.s.pl[0], was = Object.fromEntries(Z4.map((z) => [z, pl[z]])), can = new Set(q.us); let from = ''; B.adj = { ...was };
    const go = () => { B.hl = { can: from ? new Set() : can, sel: new Set(from && B.adj[from] ? [B.adj[from]] : []), zone: new Set(from ? Z4.filter((z) => z !== from).map((z) => '0' + z) : []) }; draw(); bar(from ? T('再撳一個位，兩個位對調') : T('攻擊之前可以調位：先撳一張角色，再撳想去嘅位'), [{ t: T('開始攻擊'), p: 1, f: () => { const a = B.adj; B.adj = null; B.done(Z4.some((z) => a[z] !== was[z]) ? a : null); } }]); };
    B.tap = (u, z, p) => { if (p !== 0 || !DEP.hasOwnProperty(z)) return false; if (!from) { if (B.adj[z]) from = z; } else { if (z !== from) [B.adj[from], B.adj[z]] = [B.adj[z], B.adj[from]]; from = ''; } go(); return true; }; go();
  },
  // 揀攻擊者同目標；會寫埋打落去邊個贏
  atk(q, fix) {
    const g = B.g, as = [...new Set(q.ts.map((t) => t.a ?? q.u))]; let a = fix || as.length === 1 ? as[0] : 0;
    const res = (x) => { if (!x.t) return T('+{n} 分', { n: g.has(g.$(a), 'ons') ? 2 : 1 }); const m = g.pw(g.$(a)), n = g.pw(g.$(x.t)); return m > n ? T('贏') : m < n ? T('輸') : T('同歸於盡'); };
    const go = () => {
      const l = q.ts.filter((t) => (t.a ?? q.u) === a), side = a ? 1 - g.$(a).p : 1; B.hl = { can: new Set(fix ? [] : as), sel: new Set(a ? [a] : []), tgt: new Set(l.map((x) => x.t).filter(Boolean)), zone: new Set(l.filter((x) => x.g).map((x) => side + x.z)), tip: new Map(l.filter((x) => x.t).map((x) => [x.t, res(x)])) }; draw();
      const c = a ? g.$(a) : null; bar(c ? `${esc(nm(c.d))} <b>${g.pw(c)}</b> R${g.r(c)}：${T('揀目標')}` : T('揀用邊張角色攻擊'), fix ? [] : [...(a ? [{ t: T('佢唔打'), f: () => B.done({ skip: a }) }] : []), ...(as.length > 1 ? [{ t: T('兩張都唔打'), f: () => B.done({ skip: true }) }] : [])], fix && q.src ? { src: q.src } : {});
      B.tap = (u, z, p) => {
        if (!fix && as.includes(u)) { a = u; go(); return true; } if (!a || p !== side) return false; const m = l.filter((x) => x.z === z); if (!m.length) return false; if (m.length === 1) { B.done(m[0]); return true; }
        bar(T('空襲：打角色，定係當破綻打？'), m.map((x) => ({ t: x.g ? T('當破綻打（{r}）', { r: res(x) }) : T('打角色（{r}）', { r: res(x) }), p: x.g, f: () => B.done(x) }))); return true;
      };
    }; go();
  },
  aim(q) { ASK.atk(q, true); },
  cnt(q) {
    const s = B.g.s, pass = () => B.done({ t: 'pass' }); if (B.mute === s.n) return pass(); B.hl = { can: new Set(q.acts.map((a) => a.u)) }; draw(); B.tap = null;
    bar(`${s.bt ? CONTEXT() : T('回合完之前')}<br><small>${T('可以應對：撳發光嘅卡')}</small>`, [{ t: T('唔應對'), p: 1, f: pass }, { t: T('今回合唔再問'), f: () => { B.mute = s.n; pass(); } }]);
  },
  pick(q) {
    const sel = [], t = T(PK[q.key] || '揀 {n} 張', { n: q.n > 1 && q.min < q.n && !q.all ? T('最多 {n}', { n: q.n }) : q.n }), ok = () => (q.all ? !sel.length && !q.min ? false : sel.length === q.all : sel.length >= Math.max(1, q.min) && sel.length <= q.n), all = q.us.every(inView);
    const flip = (u) => { const i = sel.indexOf(u); if (i >= 0) sel.splice(i, 1); else { if (q.n === 1) sel.length = 0; if (sel.length < q.n) sel.push(u); else return toast(T('最多揀 {n} 張', { n: q.n })); } }, done = () => B.done([...sel]);
    const btns = () => [{ t: q.n > 1 ? T('確定（{k}/{n}）', { k: sel.length, n: q.n }) : T('確定'), p: 1, d: !ok(), f: done }, ...(q.min ? [] : [{ t: T('唔做'), f: () => B.done([]) }])];
    if (all) { const go = () => { B.hl = { pick: new Set(q.us), sel: new Set(sel) }; draw(); bar(esc(t), btns(), { src: q.src }); }; B.tap = (u) => { if (!q.us.includes(u)) return false; flip(u); go(); return true; }; go(); return; }
    // 有卡唔喺枱面（撤退區、虛空區、卡組、結附卡）：開清單揀
    B.hl = {}; draw(); B.tap = null; const open = () => list(t, q.us, { sel, flip, btns, src: q.src }); bar(esc(t), [{ t: T('揀卡'), p: 1, f: open }, ...(q.min ? [] : [{ t: T('唔做'), f: () => B.done([]) }])], { src: q.src }); open();
  },
  yes(q) { B.hl = { sel: new Set([q.src]) }; draw(); B.tap = null; bar(T('要唔要發動？'), [{ t: T('發動'), p: 1, f: () => B.done(true) }, { t: T('唔使'), f: () => B.done(false) }], { src: q.src }); },
  spot(q) { const p = q.side ?? q.p, z = new Set(q.zs.map((x) => p + x)); B.hl = { zone: z, sel: new Set([q.u]) }; draw(); B.tap = (u, a, b) => { if (!z.has(b + a) || (a !== 'S' && u)) return false; B.done(a); return true; }; bar(T('{a} 放喺邊？撳發光嘅空位', { a: esc(nm(B.g.$(q.u).d)) }), q.zs.includes('S') ? [{ t: T('放基地'), f: () => B.done('S') }] : []); },
  order(q) { B.hl = { sel: new Set(q.us) }; draw(); B.tap = null; bar(T('幾個效果同時觸發，先做邊個？'), q.us.map((u, i) => ({ t: nm(B.g.$(u).d), f: () => B.done(i) }))); },
  opt(q) { B.hl = {}; draw(); B.tap = null; bar(T('揀一樣做'), [{ t: T('裁剪撤退區嘅【蛛網】'), f: () => B.done(0) }, { t: T('虛空區嘅【蛛網】放返撤退區'), f: () => B.done(1) }], { src: q.src }); },
  sac(q) { // 撤退嚟號召：先幫手揀好最抵嘅組合，玩家可以改
    const g = B.g, c = g.$(q.u), sel = [...(HR.ai.options(g, q, Math.random)[0] || [])];
    const go = () => { const n = sel.reduce((v, u) => v + g.fl(g.$(u)), 0); B.hl = { pick: new Set(q.us), sel: new Set(sel), tip: new Map(q.us.map((u) => [u, 'Lv' + g.fl(g.$(u))])) }; draw(); bar(`${T('號召 {a}：撤退合共啱啱 Lv{n}', { a: esc(nm(c.d)), n: q.need })}<br><small>${T('而家揀咗 Lv{n}', { n })}</small>`, [{ t: T('確定'), p: 1, d: !g.okFuel(0, c, sel), f: () => B.done([...sel]) }]); };
    B.tap = (u) => { if (!q.us.includes(u)) return false; const i = sel.indexOf(u); i < 0 ? sel.push(u) : sel.splice(i, 1); go(); return true; }; go();
  },
};
const ask = (q) => new Promise((ok) => { B.fast = false; B.q = q; B.done = (a) => { B.q = B.tap = B.adj = null; B.hl = {}; $('#dlg').close(); $('#bar').innerHTML = ''; ok(a); }; ASK[q.k](q); });

// ---------- 視窗 ----------
function dlg(html, on) { const d = $('#dlg'); $('#dlgIn').innerHTML = html; $('#dlgIn').onclick = (e) => { if (e.target.closest('[data-x]')) d.close(); else on?.(e); }; if (!d.open) d.showModal(); d.scrollTop = 0; }
const actText = (a, c) => { const g = B.g; if (a.t === 'dep') return T('放落基地（抽 1 張）'); if (a.t === 'call') { const n = g.hand(c).l; return n > 3 ? T('號召（撤退合共 Lv{n}）', { n }) : T('號召'); } if (a.t === 'mv') return g.inB(c) ? T('移去基地') : T('移去戰區'); if (a.t === 'blk') return T('攔截'); return T('發動效果'); };
function sheet(u) {
  const g = B.g, c = g.$(u), d = c.d, on = g.isF(c) && !c.x; if (!seen(c)) return toast(T('對手嘅蓋卡，睇唔到')); g.calc(); const L = on ? c.L : c.z === 'H' ? g.hand(c).l : d.l, R = on ? c.R : d.r, P = on ? c.P : d.p, card = B.byId.get(d.id);
  const acts = (B.q && (B.q.k === 'main' || B.q.k === 'cnt') ? B.q.acts : []).filter((a) => a.u === u), was = (v, o) => (v === o ? '' : ` <s>${o}</s>`), kids = g.A(c), host = g.host(c);
  dlg(`<div class="btCard"><img src="${esc(pic(d))}" alt="" referrerpolicy="no-referrer"><div><h2>${esc(nm(d))}</h2>
    <p class="chips"><span class="k${d.c}">${esc(T(COLS[d.c] || ''))}</span><span>Lv ${L}${was(L, d.l)}</span><span>R ${R}${was(R, d.r)}</span><span>${T('戰力')} ${P}${was(P, d.p)}</span></p>
    <p class="hint">${esc(d.num)} · ${esc((UI === 'en' ? card?.traitsEn : card?.traitsZh) || '')}${c.x ? ' · ' + T('蓋卡（冇效果，號召時當 Lv1）') : ''}${host ? ' · ' + T('結附於 {b}', { b: esc(nm(host.d)) }) : ''}</p>
    ${on && c.lz ? `<p class="btWarn">${T('失去效果')}</p>` : ''}${d.no ? `<p class="btWarn">${T('呢張卡嘅效果未支援，當冇效果')}</p>` : ''}<p class="tx">${esc(text(d) || T('冇效果'))}</p></div></div>
    ${kids.length ? `<h3>${T('結附卡')}</h3><div class="btGrid">${kids.map(thumb).join('')}</div>` : ''}
    <div class="btBtns wide">${acts.map((a, i) => `<button type="button" class="primary" data-a="${i}">${esc(actText(a, c))}${a.t === 'fx' ? `<small>${esc(fxText(c, g.findFx(c, a.f)))}</small>` : ''}</button>`).join('')}<button type="button" data-x>${T('關閉')}</button></div>`,
  (e) => { const b = e.target.closest('[data-a]'), k = e.target.closest('[data-u]'); if (b) B.done(acts[+b.dataset.a]); else if (k) sheet(+k.dataset.u); });
}
const thumb = (c) => `<button type="button" class="th${B.hl.can?.has(c.u) ? ' can' : ''}" data-u="${c.u}"><img src="${esc(pic(c.d))}" alt="${esc(nm(c.d))}" loading="lazy" referrerpolicy="no-referrer"><span>Lv${c.d.l} · ${c.d.p}</span></button>`;
function list(title, us, o = {}) {
  const g = B.g, src = o.src ? g.$(o.src) : null, go = () => {
    dlg(`<h2>${esc(title)}</h2>${src ? `<p class="hint">${esc(nm(src.d))}：${esc(g.cur?.c === src ? fxText(src, g.cur.f) : '')}</p>` : ''}<div class="btGrid">${us.map((u) => { const c = g.$(u), n = o.sel ? o.sel.indexOf(u) + 1 : 0; return thumb(c).replace('class="th', `class="th${n ? ' sel' : ''}`).replace('<span>', `${n && o.sel.length > 1 ? `<i>${n}</i>` : ''}<span>${us.some((x) => g.$(x).z !== c.z) ? esc(zn(c.z === 'A' ? 'S' : c.z)) + ' · ' : ''}`); }).join('') || `<p class="hint">${T('冇卡')}</p>`}</div>
      ${o.sel?.length ? `<p class="btPick">${o.sel.map((u) => `<b>${esc(nm(g.$(u).d))}</b> ${esc(text(g.$(u).d))}`).slice(-1)[0]}</p>` : ''}<div class="btBtns wide">${o.btns ? o.btns().map((b, i) => `<button type="button" data-b="${i}" class="${b.p ? 'primary' : ''}"${b.d ? ' disabled' : ''}>${esc(b.t)}</button>`).join('') : ''}<button type="button" data-x>${o.btns ? T('睇枱面') : T('關閉')}</button></div>`,
    (e) => { const b = e.target.closest('[data-b]'), k = e.target.closest('[data-u]'); if (b) o.btns()[+b.dataset.b].f(); else if (k && o.flip) { const y = $('#dlg').scrollTop; o.flip(+k.dataset.u); go(); $('#dlg').scrollTop = y; } else if (k) sheet(+k.dataset.u); });
  }; go();
}
const logs = () => dlg(`<h2>${T('對戰紀錄')}</h2><ol class="btLogIn">${$('#log').innerHTML}</ol><div class="btBtns wide"><button type="button" data-x>${T('關閉')}</button></div>`);
function menu() {
  dlg(`<h2>${T('選單')}</h2><div class="btBtns wide"><button type="button" data-m="log">${T('對戰紀錄')}</button><button type="button" data-m="rules">${T('規則重點')}</button><button type="button" class="danger" data-m="quit">${T('認輸，結束呢局')}</button><button type="button" data-x>${T('返去對戰')}</button></div>`, (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (m === 'log') logs();
    if (m === 'rules') dlg(`<h2>${T('規則重點')}</h2>${$('.btRules ul').outerHTML}<div class="btBtns wide"><button type="button" data-x>${T('關閉')}</button></div>`);
    if (m === 'quit') dlg(`<h2>${T('結束呢局？')}</h2><p>${T('未打完嘅對局唔會保留。')}</p><div class="btBtns wide"><button type="button" class="danger" data-q>${T('結束')}</button><button type="button" data-x>${T('返去對戰')}</button></div>`, (x) => { if (x.target.closest('[data-q]')) { $('#dlg').close(); leave(); } });
  });
}
function over(win, st) {
  const how = B.g.s.how === 'deck' ? (win ? T('你嘅卡組冇卡') : T('電腦嘅卡組冇卡')) : T('時間線夠 9 分'); localStorage.removeItem(KEY); draw(); bar(win ? T('電腦贏咗') : T('你贏咗！'), [{ t: T('再打一局'), p: 1, f: again }, { t: T('換牌組'), f: leave }]);
  function again() { $('#dlg').close(); start({ ...st, seed: (Math.random() * 2 ** 31) | 0, first: 1 - st.first, hist: [] }); }
  dlg(`<div class="btOver ${win ? 'lose' : 'win'}"><h2>${win ? T('電腦贏咗') : T('你贏咗！')}</h2><p>${esc(how)} · ${T('打咗 {n} 個回合', { n: B.g.s.n })}</p><p class="score"><b>${B.g.s.pl[0].rp}</b> : <b>${B.g.s.pl[1].rp}</b></p></div><div class="btBtns wide"><button type="button" class="primary" data-n>${T('再打一局')}</button><button type="button" data-l>${T('換牌組')}</button><button type="button" data-x>${T('睇返枱面')}</button></div>`, (e) => { if (e.target.closest('[data-n]')) again(); if (e.target.closest('[data-l]')) { $('#dlg').close(); leave(); } });
}

// ---------- 對局 ----------
const bot = () => new Promise((ok) => { if (B.bots.length) return ok(B.bots.shift()); const t = setTimeout(() => { if (!B.q) bar(T('電腦諗緊…')); }, 350); B.need = (m) => { clearTimeout(t); ok(m); }; });
async function start(st) {
  const id = ++B.run, defOf = (i) => HR.def(B.byId.get(i), B.all), g = (B.g = HR.start({ decks: st.decks.map((d) => d.map(defOf)), seed: st.seed, first: st.first })), it = g.run(); let r = it.next();
  B.bots = []; B.need = null; B.worker?.terminate(); for (const a of st.hist) r = it.next(a); // 接返上次嗰局
  const ids = [...new Set(st.decks.flat())], w = (B.worker = new Worker('/js/battle/worker.js')); w.onmessage = ({ data: m }) => { if (m.id !== B.run) return; const f = B.need; B.need = null; f ? f(m) : B.bots.push(m); };
  w.onerror = () => oopsBar(); w.postMessage({ id, lv: st.lv, seed: st.seed, first: st.first, hist: st.hist, defs: ids.map((i) => HR.pack(defOf(i))), decks: st.decks.map((d) => d.map((i) => ids.indexOf(i))) });
  g.show = true; B.hl = {}; B.adj = null; B.mute = 0; B.fast = false; $('#setup').hidden = true; $('#table').hidden = $('#more').hidden = false; $('#uiLang').hidden = true; document.body.classList.add('live'); $('#ttl').textContent = st.names.join(' vs '); skeleton(); draw(); if (!st.hist.length) log(st.first ? T('電腦先攻') : T('你先攻'), true); save(st);
  while (!r.done) {
    const q = r.value; if (q.k === 'show') { await show(q.e); if (id !== B.run) return; r = it.next(); continue; }
    let a; if (q.p === 1) { const m = await bot(); if (id !== B.run) return; if (m.k !== (g.s.rng ^ g.s.t)) return oopsBar(); a = m.a; } else { a = await ask(q); if (id === B.run) w.postMessage({ id, a }); } if (id !== B.run) return; st.hist.push(a); save(st); r = it.next(a);
  }
  w.terminate(); over(r.value, st);
}
const oopsBar = () => bar(T('電腦對手出咗問題，請重新整理再試。'), [{ t: T('重新整理'), p: 1, f: () => location.reload() }]);
const save = (st) => { try { localStorage.setItem(KEY, JSON.stringify({ ...st, v: VER })); } catch {} };
function leave() { B.run++; B.worker?.terminate(); B.g = B.q = B.tap = null; localStorage.removeItem(KEY); $('#table').hidden = $('#more').hidden = true; $('#setup').hidden = $('#uiLang').hidden = false; document.body.classList.remove('live'); $('#ttl').innerHTML = `${T('同電腦打 Hero Rush')} <span class="tag">${T('試用')}</span>`; setup(); }

// ---------- 開始之前 ----------
const SDS = ['SD01', 'SD02', 'SD03', 'SD04', 'SD05', 'SD06'];
function deckOf(id, name, cards) { // cards = [[卡 id, 張數]]
  const l = [], no = new Set(); for (const [i, n] of cards) { const c = B.byId.get(i); if (c?.cardType === 'character' && c.level != null) for (let k = 0; k < n; k++) l.push(i); } const defs = l.map((i) => HR.def(B.byId.get(i), B.all)); for (const d of defs) if (d.no) no.add(nm(d));
  const err = HR.legal(defs).map((e) => (e[0] === 'n' ? T('而家 {n} 張，要啱啱 50 張', { n: e[1] }) : e[0] === 'c' ? T('有 {n} 種顏色，最多 2 種', { n: e[1] }) : T('「{a}」有 {n} 張，同名最多 3 張', { a: e[1], n: e[2] })));
  return { id, name, l, err, no: [...no], cols: [...new Set(defs.map((d) => d.c))], pic: defs.length ? pic(defs.reduce((a, b) => (b.l > a.l ? b : a))) : '' };
}
function setup() {
  const starters = SDS.map((s) => { const l = HR.starter(s, B.all), n = l[0]; return { ...deckOf(s, `${s} ${UI === 'en' ? n.setName : n.setNameZh || n.setName}`, l.map((c) => [c.id, 1])), sd: true }; });
  const own = read('hr_decks', []).map((d) => deckOf(d.id, d.name, Object.entries(d.cards || {}))).filter((d) => d.l.length), all = [...own, ...starters], url = new URLSearchParams(location.search).get('deck'), last = read('hr_battle_pick', {});
  const ok = (id) => all.some((d) => d.id === id && !d.err.length); let me = [url, last.me, own.find((d) => !d.err.length)?.id, 'SD01'].find(ok), foe = last.foe && (last.foe === '?' || ok(last.foe)) ? last.foe : '?', lv = last.lv || 1;
  const row = (d, on) => `<button type="button" role="radio" aria-checked="${on}" data-d="${esc(d.id)}"${d.err.length ? ' disabled' : ''}>${d.pic ? `<img src="${esc(d.pic)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="q">?</span>'}<span><b>${esc(d.name)}</b><small>${d.err.length ? esc(d.err[0]) : d.sub ? esc(d.sub) : d.cols.map((c) => T(COLS[c])).join(UI === 'en' ? ' / ' : '／') + (d.sd ? ' · ' + T('官方預組') : '')}</small></span></button>`;
  const go = () => {
    $('#mine').innerHTML = (own.length ? own.map((d) => row(d, d.id === me)).join('') : `<p class="hint">${T('你未有自己嘅牌組，可以先用預組試玩。')}</p>`) + starters.map((d) => row(d, d.id === me)).join('');
    $('#foe').innerHTML = row({ id: '?', name: T('隨機'), err: [], sub: T('六副預組抽一副') }, foe === '?') + starters.map((d) => row(d, d.id === foe)).join(''); for (const b of document.querySelectorAll('#lv button')) b.setAttribute('aria-checked', +b.dataset.lv === lv);
    const no = all.find((d) => d.id === me)?.no || []; $('#warn').hidden = !no.length; $('#warn').textContent = no.length ? T('以下卡嘅效果未支援，對戰時當冇效果：{a}', { a: no.join('、') }) : '';
  };
  $('#mine').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) { me = b.dataset.d; go(); } }; $('#foe').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) { foe = b.dataset.d; go(); } }; $('#lv').onclick = (e) => { const b = e.target.closest('[data-lv]'); if (b) { lv = +b.dataset.lv; go(); } };
  $('#go').onclick = () => { const x = foe === '?' ? starters[Math.floor(Math.random() * 6)] : starters.find((d) => d.id === foe), m = all.find((d) => d.id === me); try { localStorage.setItem('hr_battle_pick', JSON.stringify({ me, foe, lv })); } catch {} start({ decks: [m.l, x.l], names: [m.name, x.name], seed: (Math.random() * 2 ** 31) | 0, first: Math.random() < 0.5 ? 0 : 1, lv, hist: [] }); };
  const st = read(KEY, null), good = st?.v === VER && st.decks?.every((d) => d.every((i) => B.byId.has(i))); $('#resume').hidden = !good; if (good) { $('#resume p').textContent = T('你有一局未打完：{a}', { a: st.names.join(' vs ') }); $('#goOn').onclick = () => start(st).catch(() => { localStorage.removeItem(KEY); location.reload(); }); $('#drop').onclick = () => { localStorage.removeItem(KEY); $('#resume').hidden = true; }; }
  $('#loading').hidden = true; $('#form').hidden = false; go();
}
document.querySelector('.btBoard').addEventListener('click', (e) => {
  if (!B.g) return; // 中間嗰條：電腦行緊就快轉，輪到你就睇紀錄
  if (e.target.closest('#msg')) { if (B.q) logs(); else { B.fast = true; B.skip?.(); } return; }
  const pl = e.target.closest('.pl'); if (pl) { const z = pl.dataset.pile, p = +pl.dataset.p; if (z === 'T' || z === 'V') list(`${who(p)} · ${zn(z)}`, B.g.s.pl[p][z].slice().reverse()); return; }
  const c = e.target.closest('.c'), z = e.target.closest('.zn'), u = c ? +c.dataset.u : 0; if (!c && !z) return; if (B.tap?.(u, z ? z.dataset.z : 'H', z ? +z.dataset.p : 0)) return; if (u) sheet(u);
});
// 卡圖點都載入唔到（例如斷網）：改為寫卡名。要早過 config.js 嗰個「換另一個圖源」先行，先知係咪最後一個圖源
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
addEventListener('error', (e) => { const i = e.target, c = i.tagName === 'IMG' && i.closest('.c'); if (c && !HR_IMG.from.get(i.src) && i.src !== BLANK) { c.dataset.noimg = 1; i.src = BLANK; } }, true);
$('#more').addEventListener('click', menu); $('#dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
if (!GAME.battle) $('#loading').textContent = T('對戰功能暫停緊。'); // js/games.js 嘅總掣
else fetch('/data/cards.json').then((r) => r.json()).then((l) => { B.all = l; for (const c of l) B.byId.set(c.id, c); setup(); }).catch(() => { $('#loading').textContent = T('載入唔到卡表，請檢查網絡之後再試。'); });
