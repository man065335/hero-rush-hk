'use strict';
const TITLE = { movers: '升跌榜', calendar: '發售日曆', shops: '香港卡舖' };
const $ = (s) => document.querySelector(s);
let fx = null;
const money = (n) => Cur.fmt(n, Cur.get(), fx);
const safe = (u) => (/^https:\/\//.test(u || '') ? u : '');
const json = {}, load = (f) => (json[f] ||= fetch(`/data/${f}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => null));
const enDate = (d, o) => new Date(d).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const md = (d) => (UI === 'en' ? enDate(d.slice(0, 10), { day: 'numeric', month: 'short' }) : `${+d.slice(5, 7)}/${+d.slice(8, 10)}`);
const last = localStorage.getItem('hr_last_game');
const Q = new URLSearchParams(location.search).get('g') || ''; // 主頁「即將推出」：直接睇嗰隻遊戲嘅發售日
let mvG = GAMES[last] ? last : MY_GAMES[0] || 'one-piece', calG = Object.hasOwn(COMING, Q) ? Q : '';
const segs = (el, list, on) => { el.innerHTML = list.map(([k, t]) => `<button data-g="${k}" class="${k === on ? 'on' : ''}">${t}</button>`).join(''); const b = el.querySelector('.on'); if (b) el.scrollLeft = b.offsetLeft - el.offsetLeft - 60; };

// ---------- 升跌榜 ----------
const pct = (x) => Math.round(((x.price - x.prev) / x.prev) * 100);
const nameOf = (x) => (UI === 'en' || x.lang === 'en' ? x.nameEn || x.nameZh : x.nameZh || x.nameEn) || x.id;
async function movers() {
  segs($('#mvGame'), GAME_LIST.map(([k, g]) => [k, g.short]), mvG);
  const h = await load('home'), w = h?.games[mvG]?.wk;
  fx = h?.fx;
  const n = w ? Math.round((new Date(w.to) - new Date(w.from)) / 864e5) : 0;
  $('#mvInfo').textContent = !h ? T('載入唔到資料，請再試') : !w ? T('呢隻遊戲暫時未有升跌紀錄。') : n ? T('{a} 至 {b}（{n} 日）', { a: md(w.from), b: md(w.to), n }) + (n < 7 ? T('，記錄夠 7 日就會變成每週榜') : '') : T('啱啱開始記錄，聽日就有得比較。');
  $('#share').hidden = !w || !(w.up.length + w.down.length);
  const col = (t, l, c) => `<div class="box"><h2>${t}</h2><ul class="mv">${l.map((x, i) => `<li><a href="/${mvG}/#card=${encodeURIComponent(x.id)}" data-l="${esc(x.lang)}"><span class="k">${i + 1}</span><img loading="lazy" src="${esc(HR_IMG(x.img))}" alt="">
    <span class="n"><small>${esc(x.number)} <span class="rar r-${esc((x.rarity || 'x').replace(/[+★]+$/, ''))}">${esc(x.rarity)}</span> ${esc(T(GAMES[mvG].langs[x.lang] || x.lang))}</small><b>${esc(nameOf(x))}</b><small>${money(x.prev)} → ${money(x.price)}</small></span>
    <span class="r"><span class="${c}">${c === 'up' ? '▲' : '▼'} ${Math.abs(pct(x))}%</span></span></a></li>`).join('') || '<li class="empty">暫時未有</li>'}</ul></div>`;
  $('#mvCols').innerHTML = w ? col('升得最多', w.up, 'up') + col('跌得最多', w.down, 'down') : '';
}
// 出圖：1080 闊，升、跌各最多 5 張。圖入面嘅字用固定深色底，唔跟網頁背景色
const pic = (u) => new Promise((ok) => { const i = new Image(), r = HR_IMG(u); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => { const o = HR_IMG.from.get(i.src); if (o && i.src !== new URL(o, location).href) i.src = o; else ok(null); }; i.src = r; });
async function draw() {
  const w = (await load('home')).games[mvG].wk, F = 'system-ui, "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';
  const parts = [[T('升得最多'), w.up.slice(0, 5), '#3ccf7a', '▲'], [T('跌得最多'), w.down.slice(0, 5), '#ff6b6b', '▼']].filter((p) => p[1].length);
  const W = 1080, RH = 150, H = 190 + parts.reduce((a, p) => a + 80 + p[1].length * RH, 0) + 70, cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = W; cv.height = H;
  const fit = (t, x, y, max) => { while (t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2) + '…'; g.fillText(t, x, y); };
  g.fillStyle = '#0f1117'; g.fillRect(0, 0, W, H);
  const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#7d0d10'); gr.addColorStop(1, '#e23636'); g.fillStyle = gr; g.fillRect(0, 0, W, 160);
  g.fillStyle = '#f5c518'; g.fillRect(0, 160, W, 6);
  g.fillStyle = '#fff'; g.font = `800 54px ${F}`; g.fillText(T('{g} 升跌榜', { g: T(GAMES[mvG].short) }), 44, 78);
  g.font = `30px ${F}`; g.fillText(T('{a} 至 {b} · 香港卡舖有貨最低價', { a: md(w.from), b: md(w.to) }), 44, 128);
  let y = 190;
  for (const [t, l, c, a] of parts) {
    g.fillStyle = c; g.font = `800 38px ${F}`; g.fillText(`${a} ${t}`, 44, y + 48); y += 80;
    const ims = await Promise.all(l.map((x) => pic(x.img)));
    l.forEach((x, i) => {
      if (i % 2 === 0) { g.fillStyle = '#181b24'; g.fillRect(24, y, W - 48, RH - 8); }
      if (ims[i]) g.drawImage(ims[i], 44, y + 7, 91, 128);
      g.fillStyle = '#8b93a7'; g.font = `26px ${F}`; g.fillText(`${x.number} ${x.rarity || ''} · ${T(GAMES[mvG].langs[x.lang] || '')}`, 158, y + 40);
      g.fillStyle = '#e8eaf0'; g.font = `700 34px ${F}`; fit(nameOf(x), 158, y + 84, 620);
      g.fillStyle = '#8b93a7'; g.font = `28px ${F}`; g.fillText(`${money(x.prev)} → `, 158, y + 124); const dx = g.measureText(`${money(x.prev)} → `).width; g.fillStyle = '#f5c518'; g.font = `700 28px ${F}`; g.fillText(money(x.price), 158 + dx, y + 124);
      g.fillStyle = c; g.font = `800 46px ${F}`; g.textAlign = 'right'; g.fillText(`${a} ${Math.abs(pct(x))}%`, W - 48, y + 88); g.textAlign = 'left';
      y += RH;
    });
  }
  g.fillStyle = '#8b93a7'; g.font = `26px ${F}`; g.fillText(`${T('TCG單卡格價網')} · ${location.host}`, 44, H - 26);
  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}
$('#share').addEventListener('click', async (e) => {
  const b = e.currentTarget; const t = b.querySelector('span'); b.disabled = true; t.textContent = T('出緊圖…');
  try {
    const f = new File([await draw()], `${mvG}-movers.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) await navigator.share({ files: [f], title: T('升跌榜') });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  } catch (x) { if (x.name !== 'AbortError') alert(T('出唔到圖，請再試')); }
  finally { b.disabled = false; t.textContent = T('出圖分享'); }
});

// ---------- 發售日曆 ----------
const hk = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);
const CAL = { ...GAMES, ...COMING };
const TYPE = { pack: '卡包', deck: '預組' };
const yen = (p) => (UI === 'en' ? p.replace(/[（(]税込[）)]/, ' (tax incl.)').replace('1パック', '1 pack').replace('1ボックス', '1 box').replace(/([\d,]+)円/, '¥$1').replace('￥', '¥') : p);
function calRow(x, soon) {
  const day = x.d.length > 7, n = day ? Math.round((new Date(x.d) - new Date(hk())) / 864e5) : null, u = safe(x.url), tag = u ? `a href="${esc(u)}" target="_blank" rel="noopener"` : 'div';
  return `<li><${tag}><span class="d">${day ? `<b>${+x.d.slice(8)}</b><small>${UI === 'en' ? enDate(x.d, soon ? { weekday: 'short' } : { month: 'short' }) : `${soon ? '' : +x.d.slice(5, 7) + ' 月 '}週${'日一二三四五六'[new Date(x.d).getUTCDay()]}`}</small>` : `<small>${T('日期')}<br>${T('未定')}</small>`}</span>
    ${x.img ? `<img class="im" loading="lazy" src="${esc(HR_IMG(x.img))}" alt="">` : '<span class="im ph">未有圖</span>'}
    <span class="n"><small>${esc(T(CAL[x.g].short))} · ${esc(T(CAL[x.g].langs[x.l] || x.l))} · ${T(TYPE[x.t])}</small><b>${x.c && x.c !== x.n ? esc(x.c) + ' ' : ''}${esc(x.n)}</b>${x.p ? `<small>${T('官方定價 {p}', { p: esc(yen(x.p)) })}</small>` : ''}</span>
    ${soon && day ? `<span class="left">${n ? T('仲有 {n} 日', { n }) : T('今日')}</span>` : ''}</${u ? 'a' : 'div'}></li>`;
}
async function calendar() {
  segs($('#calGame'), [['', '全部'], ...[...GAME_LIST, ...Object.entries(COMING)].map(([k, g]) => [k, g.short])], calG);
  const r = await load('releases');
  if (!r) { $('#calList').innerHTML = '<p class="empty">載入唔到資料，請再試</p>'; return; }
  const t = hk(), all = r.items.filter((x) => CAL[x.g] && (!calG || x.g === calG)), soon = all.filter((x) => (x.d.length > 7 ? x.d >= t : x.d >= t.slice(0, 7))), past = all.filter((x) => !soon.includes(x)).reverse();
  const by = new Map(); soon.forEach((x) => { const m = x.d.slice(0, 7); by.set(m, [...(by.get(m) || []), x]); });
  const none = Object.entries(CAL).filter(([g]) => !calG || g === calG).flatMap(([g, { short: n, langs: ls }]) => Object.entries(ls).filter(([l]) => !soon.some((x) => x.g === g && x.l === l)).map(([, l]) => `${T(n)} ${T(l)}`));
  $('#calList').innerHTML = [...by].map(([m, l]) => `<section class="box"><h2>${UI === 'en' ? enDate(m, { month: 'long', year: 'numeric' }) : `${+m.slice(0, 4)} 年 ${+m.slice(5)} 月`}</h2><ul class="cal">${l.map((x) => calRow(x, true)).join('')}</ul></section>`).join('')
    + (none.length ? `<p class="hint">${T('暫時未查到下一彈嘅發售日：')}${none.join(UI === 'en' ? ', ' : '、')}</p>` : '')
    + (past.length ? `<section class="box"><h2>最近 60 日出咗</h2><ul class="cal">${past.map((x) => calRow(x)).join('')}</ul></section>` : '');
}

// ---------- 卡舖 ----------
async function shops() {
  const [s, h] = await Promise.all([load('shops'), load('home')]);
  if (!s) { $('#shopList').innerHTML = '<p class="empty">載入唔到資料，請再試</p>'; return; }
  const en = (t) => (UI === 'en' && s.en[t]) || t; // 地區、時間、港鐵站嘅英文喺 shops.json
  const tel = (p) => `<a class="btn" href="tel:+852${p.replace(/\D/g, '')}" aria-label="${T('致電 {p}', { p: esc(p) })}">${ico('call')}${esc(p)}</a>`;
  $('#shopList').innerHTML = s.shops.map((x) => `<article class="shop"><h2>${esc(x.name)}</h2>
    <div class="tags">${Object.entries(h?.shops?.[x.id] || {}).map(([g, n]) => `<span class="tag">${esc(T(GAMES[g]?.short || g))} ${T('{n} 款', { n: n.toLocaleString() })}</span>`).join('')}</div>
    ${x.places.map((p) => `<div class="pl"><div><p><b>${esc(en(p.area))}</b> ${esc(p.addr)}</p><p class="hint" style="margin:2px 0 0">${p.mtr ? esc(en(p.mtr)) + '<br>' : ''}${esc(en(p.hours))}</p></div>
      <a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.name + ' ' + p.addr)}" target="_blank" rel="noopener">${ico('location')}${T('地圖')}</a></div>`).join('')}
    <div class="act"><a class="btn" href="${esc(safe(x.url))}" target="_blank" rel="noopener">網店</a>${x.buy ? `<a class="btn" href="${esc(safe(x.buy))}" target="_blank" rel="noopener">收卡表</a>` : ''}${x.ig ? `<a class="btn" href="${esc(safe(x.ig))}" target="_blank" rel="noopener">Instagram</a>` : ''}${[x.phone, ...x.places.map((p) => p.phone)].filter(Boolean).map(tel).join('')}</div></article>`).join('');
  $('#shopInfo').textContent = T('地址同營業時間由卡舖自己嘅網站同 Instagram 抄低，核對日期 {d}，去之前最好再問清楚。「款」係本站見到嗰間舖有報價嘅單卡款數。', { d: s.checkedAt });
}

// ---------- 分頁 ----------
const VIEW = { movers, calendar, shops };
function show() {
  const t = VIEW[location.hash.slice(1)] ? location.hash.slice(1) : 'movers';
  $('#title').textContent = TITLE[t];
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  for (const k of Object.keys(VIEW)) $('#s-' + k).hidden = k !== t;
  VIEW[t]();
}
// 手機左上角返回：由本站其他頁嚟就返去嗰頁，否則去主頁
$('#back').addEventListener('click', () => { if (document.referrer.startsWith(location.origin + '/') && history.length > 1) history.back(); else location.href = '/'; });
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) location.replace('#' + b.dataset.t); });
$('#mvGame').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { mvG = b.dataset.g; movers(); } });
$('#calGame').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { calG = b.dataset.g; calendar(); } });
// 開卡之前轉埋語言（同一隻遊戲日文、英文係分開嘅）
$('#mvCols').addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) localStorage.setItem(GAMES[mvG].store + 'lang', a.dataset.l); });
addEventListener('hashchange', show);
addEventListener('hr-cur', show);
show();
