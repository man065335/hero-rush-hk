'use strict';
// 電腦對手喺背景行，畫面唔會窒。呢度有一局一模一樣嘅對局（同一個種子、同一批答案），輪到電腦就諗好再話返俾畫面。k = 核對碼，兩邊唔一樣就即係行歪咗。
importScripts('core.js', 'fx.js', 'ai.js');
let g, it, r, snap, hist, lv, seed, n, id;
const give = (a) => { hist.push(a); r = it.next(a); };
const mark = () => { if (!r.done && r.value.st) { snap = g.clone(); hist = []; } };
function run() { for (;;) { mark(); if (r.done || r.value.p !== 1) return; const a = HR.ai.think(snap, hist, lv, seed + ++n * 13); postMessage({ id, a, k: g.s.rng ^ g.s.t }); give(a); } }
onmessage = ({ data: m }) => {
  if (m.id !== id) { ({ id, lv, seed } = m); n = m.hist.length; const k = m.defs.map(HR.make); g = HR.start({ decks: m.decks.map((d) => d.map((i) => k[i])), seed, first: m.first }); it = g.run(); r = it.next(); hist = []; for (const a of m.hist) { mark(); give(a); } } else give(m.a);
  run();
};
