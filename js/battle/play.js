'use strict';
// 同電腦打 Hero Rush 嘅網頁畫面（試用）：淨係負責畫。流程喺 table.js，規則喺 core.js，效果喺 fx.js，電腦喺 worker.js（背景行）。
// 未打完嗰局存喺部機（hr_battle），重新整理都接得返。
const $ = (s) => document.querySelector(s);
const KEY = 'hr_battle', { Z4 } = HR, ids = new Map(), els = new Map(); let all = [];
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const LANG = localStorage.getItem('hr_lang') === 'zh' ? 'zh' : 'en'; // 卡圖版本跟卡牌頁
const pic = (d) => { const c = ids.get(d.id), u = c && (LANG === 'zh' ? c.imageUrlZh || c.imageUrl : c.imageUrl || c.imageUrlZh); return u ? HR_IMG(u) : '/img/no-card.svg'; };
const rich = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const btnHtml = (b, i) => `<button type="button" data-i="${i}" class="${b.p ? 'primary' : ''}"${b.d ? ' disabled' : ''}>${esc(b.t)}</button>`;
const B = HR.table({
  T, en: UI === 'en', all: () => all, card: (id) => ids.get(id), toast, draw,
  bar(o) {
    if (!o) { $('#bar').innerHTML = ''; return; }
    $('#bar').innerHTML = `<div class="btAsk"><p>${rich(o.t)}${o.s ? `<br><small>${esc(o.s)}</small>` : ''}</p>${o.src ? `<p class="fx" role="button" tabindex="0"><b>${esc(o.who)}</b> ${esc(o.fx)}</p>` : ''}</div><div class="btBtns">${o.btns.map(btnHtml).join('')}</div>`;
    $('#bar').onclick = (e) => { const b = e.target.closest('[data-i]'), f = e.target.closest('.fx'); if (b) o.btns[+b.dataset.i].f(); else if (f) sheet(o.src); };
  },
  list, close: () => $('#dlg').close(),
  log(t, big) { if (!t) return; const li = document.createElement('li'); li.textContent = t; if (big) li.className = 'big'; $('#log').prepend(li); $('#msg').textContent = t; },
  save(st) { try { if (st) localStorage.setItem(KEY, JSON.stringify({ ...st, v: B.VER })); else localStorage.removeItem(KEY); } catch {} },
  begin(st) { $('#setup').hidden = true; $('#table').hidden = $('#more').hidden = false; $('#uiLang').hidden = true; document.body.classList.add('live'); $('#ttl').textContent = st.names.join(' vs '); skeleton(); },
  engine(on) { const w = new Worker('/js/battle/worker.js'); w.onmessage = (e) => on(e.data); w.onerror = () => on('bad'); return { post: (m) => w.postMessage(m), stop: () => w.terminate() }; },
  over, setup: back,
}), { nm, who, zn } = B;

// ---------- 畫枱面 ----------
const zone = (p, z) => `<div class="zn z${z}" data-p="${p}" data-z="${z}"><span class="zl">${esc(zn(z))}</span></div>`;
function skeleton() {
  for (const p of [0, 1]) {
    const base = (h) => `<div class="btBase">${[0, 1, 2].map((i) => `<div class="zn zS" data-p="${p}" data-z="S" data-i="${h * 3 + i}"><span class="zl">${h * 3 + i === 1 || h * 3 + i === 4 ? esc(zn('S')) : ''}</span></div>`).join('')}</div>`;
    const pile = (z, n) => `<button type="button" class="pl p${z}" data-pile="${z}" data-p="${p}"><span>${esc(T(n))}</span><b></b></button>`;
    const front = `<div class="btRow"><div class="btInfo"><b class="nm">${esc(who(p))}</b><span class="rp"><b></b>/9</span><i class="pips">${'<i></i>'.repeat(9)}</i></div>${zone(p, 'L')}${zone(p, 'F')}${zone(p, 'R')}<div class="btPiles">${p ? pile('H', '手牌') : ''}${pile('D', '卡組')}${pile('T', '撤退')}${pile('V', '虛空')}</div></div>`;
    const back = `<div class="btRow">${base(0)}${zone(p, 'B')}${base(1)}</div>`; document.querySelector(`.side[data-p="${p}"]`).innerHTML = p ? back + front : front + back;
  }
  els.clear(); $('#hand').innerHTML = ''; $('#log').innerHTML = ''; $('#msg').textContent = '';
}
const box = (p, z, i) => document.querySelector(`.zn[data-p="${p}"][data-z="${z}"]${z === 'S' ? `[data-i="${i}"]` : ''}`);
const pileRect = (p, z) => (document.querySelector(`.pl[data-p="${p}"][data-pile="${z}"]`) || (z === 'H' && !p ? $('#hand') : document.querySelector(`.side[data-p="${p}"] .btInfo`))).getBoundingClientRect();
function cardEl(u) {
  let e = els.get(u); if (e) return e; e = document.createElement('button'); e.type = 'button'; e.className = 'c'; e.dataset.u = u; e.innerHTML = '<img alt="" referrerpolicy="no-referrer"><span class="cn"></span><b class="lv"></b><b class="rg"></b><b class="pw"></b><span class="ab"></span><i class="at"></i><em class="tip"></em>'; els.set(u, e); return e;
}
function paint(u) {
  const f = B.face(u), e = cardEl(u), [img, nm1, lv, rg, pw, ab, at, tip] = e.children; tip.textContent = f.tip;
  e.className = ['c', 'k' + f.d.c, f.x && 'x', !f.show && 'bk', ...['can', 'pick', 'sel', 'tgt', 'atk', 'def', 'na'].map((k) => f[k] && k)].filter(Boolean).join(' ');
  if (!f.show) { if (img.getAttribute('src')) img.removeAttribute('src'); e.setAttribute('aria-label', T('對手嘅蓋卡')); for (const x of [nm1, lv, rg, pw, ab, at]) x.textContent = ''; return; }
  const src = pic(f.d); if (img.dataset.s !== src || !img.getAttribute('src')) { img.dataset.s = src; img.src = src; }
  nm1.textContent = nm(f.d); lv.textContent = f.L; lv.className = 'lv ' + f.dl; rg.textContent = 'R' + f.R; rg.className = 'rg ' + f.dr; pw.textContent = f.P; pw.className = 'pw ' + f.dp; ab.textContent = f.ab; at.textContent = f.n ? '+' + f.n : '';
  e.setAttribute('aria-label', `${nm(f.d)} Lv${f.L} R${f.R} ${f.P}`);
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function move(e, a, b, ms = 300) { if (calm.matches || !a.width || !b.width || document.hidden) return; const x = a.left - b.left, y = a.top - b.top, k = a.width / b.width; if (Math.abs(x) + Math.abs(y) < 3) return; e.animate([{ transform: `translate(${x}px,${y}px) scale(${k})`, zIndex: 5 }, { transform: 'none', zIndex: 5 }], { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' }); }
function draw(ev) {
  const g = B.g, s = g.s, old = new Map(), keep = new Set(); g.calc(); for (const [u, e] of els) if (e.isConnected) old.set(u, e.getBoundingClientRect());
  const put = (el, u) => { for (const x of [...el.querySelectorAll('.c')]) if (+x.dataset.u !== u) x.remove(); if (u) { const e = cardEl(u); if (e.parentNode !== el) el.append(e); keep.add(u); } };
  for (const p of [0, 1]) {
    const q = s.pl[p]; for (const z of Z4) put(box(p, z), p === 0 && B.adj ? B.adj[z] : q[z]); for (let i = 0; i < 6; i++) put(box(p, 'S', i), q.S[i] || 0);
    const side = document.querySelector(`.side[data-p="${p}"]`); side.classList.toggle('on', s.p === p); side.querySelector('.rp b').textContent = q.rp; side.querySelectorAll('.pips i').forEach((x, i) => x.classList.toggle('on', i < q.rp));
    // 撤退區、虛空區有得發動就發光
    for (const z of 'DTVH') { const x = side.querySelector(`[data-pile="${z}"] b`); if (x) { x.textContent = q[z].length; x.parentNode.classList.toggle('can', !p && 'TV'.includes(z) && q[z].some((u) => B.hl.can?.has(u))); } } side.querySelector('[data-pile=D]').classList.toggle('low', q.D.length <= 5);
  }
  const hand = $('#hand'); for (const x of [...hand.children]) if (!s.pl[0].H.includes(+x.dataset.u)) x.remove(); s.pl[0].H.forEach((u, i) => { const e = cardEl(u); if (hand.children[i] !== e) hand.insertBefore(e, hand.children[i] || null); keep.add(u); }); hand.style.setProperty('--n', Math.max(1, s.pl[0].H.length));
  for (const el of document.querySelectorAll('.zn')) el.classList.toggle('tgt', !!B.hl.zone?.has(el.dataset.p + el.dataset.z) && (el.dataset.z !== 'S' || !el.querySelector('.c')));
  for (const [u, r] of old) if (!keep.has(u)) { const e = els.get(u), c = g.$(u); if (!calm.matches && !document.hidden && ev) { const k = e.cloneNode(true), to = pileRect(c.o, 'TVDH'.includes(c.z) ? c.z : 'T'); Object.assign(k.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 6, pointerEvents: 'none' }); document.body.append(k); k.animate([{ opacity: 1 }, { transform: `translate(${to.left + to.width / 2 - r.left - r.width / 2}px,${to.top + to.height / 2 - r.top - r.height / 2}px) scale(.3)`, opacity: 0.2 }], { duration: 320, easing: 'ease-in' }).onfinish = () => k.remove(); setTimeout(() => k.remove(), 600); } }
  for (const u of keep) { paint(u); const e = els.get(u), n = e.getBoundingClientRect(), o = old.get(u) || (ev?.k === 'mv' && ev.u === u ? pileRect(ev.fp, 'DTVH'.includes(ev.from) ? ev.from : 'D') : ev?.k === 'draw' ? pileRect(0, 'D') : null); if (o && ev) move(e, o, n); }
  if (ev?.k === 'atk' && !calm.matches) { const a = els.get(ev.u)?.getBoundingClientRect(), t = box(1 - ev.p, ev.z)?.getBoundingClientRect(); if (a && t) els.get(ev.u).animate([{ transform: 'none', zIndex: 7 }, { transform: `translate(${(t.left - a.left) * 0.45}px,${(t.top - a.top) * 0.45}px) scale(1.06)`, zIndex: 7, offset: 0.55 }, { transform: 'none', zIndex: 7 }], { duration: 520, easing: 'ease-in-out' }); }
}

// ---------- 視窗 ----------
function dlg(html, on) { const d = $('#dlg'); $('#dlgIn').innerHTML = html; $('#dlgIn').onclick = (e) => { if (e.target.closest('[data-x]')) d.close(); else on?.(e); }; if (!d.open) d.showModal(); d.scrollTop = 0; }
const closeBtn = (t = '關閉') => `<button type="button" data-x>${T(t)}</button>`;
function sheet(u) {
  const o = B.info(u); if (!o) return toast(T('對手嘅蓋卡，睇唔到')); const { d } = o, was = (v, x) => (v === x ? '' : ` <s>${x}</s>`);
  dlg(`<div class="btCard"><img src="${esc(pic(d))}" alt="" referrerpolicy="no-referrer"><div><h2>${esc(nm(d))}</h2>
    <p class="chips"><span class="k${d.c}">${esc(T(B.COLS[d.c] || ''))}</span><span>Lv ${o.L}${was(o.L, d.l)}</span><span>R ${o.R}${was(o.R, d.r)}</span><span>${T('戰力')} ${o.P}${was(o.P, d.p)}</span></p>
    <p class="hint">${esc(o.meta)}</p>${o.warn.map((w) => `<p class="btWarn">${esc(w)}</p>`).join('')}<p class="tx">${esc(o.tx)}</p></div></div>
    ${o.kids.length ? `<h3>${T('結附卡')}</h3><div class="btGrid">${o.kids.map((k) => thumb(k)).join('')}</div>` : ''}
    <div class="btBtns wide">${o.acts.map((a, i) => `<button type="button" class="primary" data-a="${i}">${esc(a.t)}${a.s ? `<small>${esc(a.s)}</small>` : ''}</button>`).join('')}${closeBtn()}</div>`,
  (e) => { const b = e.target.closest('[data-a]'), k = e.target.closest('[data-u]'); if (b) o.acts[+b.dataset.a].f(); else if (k) sheet(+k.dataset.u); });
}
const thumb = (u, cls = '', top = '', pre = '') => { const c = B.g.$(u); return `<button type="button" class="th${B.hl.can?.has(u) ? ' can' : ''}${cls}" data-u="${u}"><img src="${esc(pic(c.d))}" alt="${esc(nm(c.d))}" loading="lazy" referrerpolicy="no-referrer">${top}<span>${pre}Lv${c.d.l} · ${c.d.p}</span></button>`; };
// 一堆卡：淨係睇，或者揀（有 flip）
function list(o) {
  const g = B.g, mixed = o.us.some((x) => g.$(x).z !== g.$(o.us[0]).z), go = () => {
    const btns = o.btns?.() || [], last = o.sel?.length ? g.$(o.sel.at(-1)) : null;
    dlg(`<h2>${esc(o.title)}</h2>${o.note ? `<p class="hint">${esc(o.note)}</p>` : ''}<div class="btGrid">${o.us.map((u) => { const n = o.sel ? o.sel.indexOf(u) + 1 : 0, c = g.$(u); return thumb(u, n ? ' sel' : '', n && o.sel.length > 1 ? `<i>${n}</i>` : '', mixed ? esc(zn(c.z === 'A' ? 'S' : c.z)) + ' · ' : ''); }).join('') || `<p class="hint">${T('冇卡')}</p>`}</div>
      ${last ? `<p class="btPick"><b>${esc(nm(last.d))}</b> ${esc(B.text(last.d))}</p>` : ''}<div class="btBtns wide">${btns.map((b, i) => btnHtml(b, i).replace('data-i', 'data-b')).join('')}${closeBtn(o.btns ? '睇枱面' : '關閉')}</div>`,
    (e) => { const b = e.target.closest('[data-b]'), k = e.target.closest('[data-u]'); if (b) btns[+b.dataset.b].f(); else if (k && o.flip) { const y = $('#dlg').scrollTop; o.flip(+k.dataset.u); go(); $('#dlg').scrollTop = y; } else if (k) sheet(+k.dataset.u); });
  }; go();
}
const logs = () => dlg(`<h2>${T('對戰紀錄')}</h2><ol class="btLogIn">${$('#log').innerHTML}</ol><div class="btBtns wide">${closeBtn()}</div>`);
function menu() {
  dlg(`<h2>${T('選單')}</h2><div class="btBtns wide"><button type="button" data-m="log">${T('對戰紀錄')}</button><button type="button" data-m="rules">${T('規則重點')}</button><button type="button" class="danger" data-m="quit">${T('認輸，結束呢局')}</button>${closeBtn('返去對戰')}</div>`, (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (m === 'log') logs();
    if (m === 'rules') dlg(`<h2>${T('規則重點')}</h2>${$('.btRules ul').outerHTML}<div class="btBtns wide">${closeBtn()}</div>`);
    if (m === 'quit') dlg(`<h2>${T('結束呢局？')}</h2><p>${T('未打完嘅對局唔會保留。')}</p><div class="btBtns wide"><button type="button" class="danger" data-q>${T('結束')}</button>${closeBtn('返去對戰')}</div>`, (x) => { if (x.target.closest('[data-q]')) { $('#dlg').close(); B.leave(); back(); } });
  });
}
function over(win, how) {
  const s = B.g.s; dlg(`<div class="btOver ${win ? 'lose' : 'win'}"><h2>${win ? T('電腦贏咗') : T('你贏咗！')}</h2><p>${esc(how)} · ${T('打咗 {n} 個回合', { n: s.n })}</p><p class="score"><b>${s.pl[0].rp}</b> : <b>${s.pl[1].rp}</b></p></div><div class="btBtns wide"><button type="button" class="primary" data-n>${T('再打一局')}</button><button type="button" data-l>${T('換牌組')}</button>${closeBtn('睇返枱面')}</div>`,
    (e) => { if (e.target.closest('[data-n]')) B.again(); if (e.target.closest('[data-l]')) { $('#dlg').close(); B.leave(); back(); } });
}
function back() { $('#table').hidden = $('#more').hidden = true; $('#setup').hidden = $('#uiLang').hidden = false; document.body.classList.remove('live'); $('#ttl').innerHTML = `${T('同電腦打 Hero Rush')} <span class="tag">${T('試用')}</span>`; setup(); }

// ---------- 開始之前 ----------
function setup() {
  const starters = B.starters(), own = B.owned(read('hr_decks', [])), decks = [...own, ...starters], url = new URLSearchParams(location.search).get('deck'), last = read('hr_battle_pick', {}), ok = (id) => decks.some((d) => d.id === id && !d.err.length);
  let me = [url, last.me, own.find((d) => !d.err.length)?.id, 'SD01'].find(ok), foe = last.foe && (last.foe === '?' || ok(last.foe)) ? last.foe : '?', lv = last.lv || 1;
  const row = (d, on) => `<button type="button" role="radio" aria-checked="${on}" data-d="${esc(d.id)}"${d.err.length ? ' disabled' : ''}>${d.top ? `<img src="${esc(pic(d.top))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="q">?</span>'}<span><b>${esc(d.name)}</b><small>${esc(d.err[0] || d.sub)}</small></span></button>`;
  const go = () => {
    $('#mine').innerHTML = (own.length ? own.map((d) => row(d, d.id === me)).join('') : `<p class="hint">${T('你未有自己嘅牌組，可以先用預組試玩。')}</p>`) + starters.map((d) => row(d, d.id === me)).join('');
    $('#foe').innerHTML = row({ id: '?', name: T('隨機'), err: [], sub: T('六副預組抽一副') }, foe === '?') + starters.map((d) => row(d, d.id === foe)).join(''); for (const b of document.querySelectorAll('#lv button')) b.setAttribute('aria-checked', +b.dataset.lv === lv);
    const no = decks.find((d) => d.id === me)?.no || []; $('#warn').hidden = !no.length; $('#warn').textContent = no.length ? T('以下卡嘅效果未支援，對戰時當冇效果：{a}', { a: no.join('、') }) : '';
  };
  $('#mine').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) { me = b.dataset.d; go(); } }; $('#foe').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) { foe = b.dataset.d; go(); } }; $('#lv').onclick = (e) => { const b = e.target.closest('[data-lv]'); if (b) { lv = +b.dataset.lv; go(); } };
  $('#go').onclick = () => { const x = foe === '?' ? starters[Math.floor(Math.random() * 6)] : starters.find((d) => d.id === foe), m = decks.find((d) => d.id === me); try { localStorage.setItem('hr_battle_pick', JSON.stringify({ me, foe, lv })); } catch {} B.fresh({ decks: [m.l, x.l], names: [m.name, x.name], first: Math.random() < 0.5 ? 0 : 1, lv }); };
  const st = read(KEY, null), good = B.good(st), drop = () => localStorage.removeItem(KEY); $('#resume').hidden = !good; if (good) { $('#resume p').textContent = T('你有一局未打完：{a}', { a: st.names.join(' vs ') }); $('#goOn').onclick = () => B.start(st).catch(() => { drop(); location.reload(); }); $('#drop').onclick = () => { drop(); $('#resume').hidden = true; }; }
  $('#loading').hidden = true; $('#form').hidden = false; go();
}
document.querySelector('.btBoard').addEventListener('click', (e) => {
  if (!B.g) return; // 中間嗰條：電腦行緊就快轉，輪到你就睇紀錄
  if (e.target.closest('#msg')) { if (B.q) logs(); else B.speed(); return; }
  const pl = e.target.closest('.pl'); if (pl) { const z = pl.dataset.pile, p = +pl.dataset.p; if (z === 'T' || z === 'V') list({ title: `${who(p)} · ${zn(z)}`, us: B.g.s.pl[p][z].slice().reverse() }); return; }
  const c = e.target.closest('.c'), z = e.target.closest('.zn'), u = c ? +c.dataset.u : 0; if ((c || z) && B.press(u, z ? z.dataset.z : 'H', z ? +z.dataset.p : 0)) sheet(u);
});
// 卡圖點都載入唔到（例如斷網）：改為寫卡名。要早過 config.js 嗰個「換另一個圖源」先行，先知係咪最後一個圖源
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
addEventListener('error', (e) => { const i = e.target, c = i.tagName === 'IMG' && i.closest('.c'); if (c && !HR_IMG.from.get(i.src) && i.src !== BLANK) { c.dataset.noimg = 1; i.src = BLANK; } }, true);
$('#more').addEventListener('click', menu); $('#dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
if (!GAME.battle) $('#loading').textContent = T('對戰功能暫停緊。'); // js/games.js 嘅總掣
else fetch('/data/cards.json').then((r) => r.json()).then((l) => { all = l; for (const c of l) ids.set(c.id, c); setup(); }).catch(() => { $('#loading').textContent = T('載入唔到卡表，請檢查網絡之後再試。'); });
