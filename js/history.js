'use strict';
// 每張卡的每日價格走勢：線圖（十字線＋提示）、升跌摘要、每日價格表。
// 資料：data/history.json → { days: [...], s: { 'BP01-001_UR|en': [香港最低[], 香港中位[], 海外最低[], 玩家放售最低[]] }（舊資料可能只有三個） }

const History = (() => {
  // 四個系列用固定次序的分類色（已用 dataviz 驗證器測試深色背景：色盲分辨、對比度全部通過）
  const SERIES = [
    { name: T('香港最低'), color: '#338ced' },
    { name: T('香港中位數'), color: '#e76624' },
    { name: T('海外最低'), color: '#00a888' },
    { name: T('玩家放售最低'), color: '#d28e05' },
  ];
  let data = null;
  let loading = null;
  let range = 30;

  async function load() {
    if (data) return data;
    loading ||= fetch(GAME.data + 'history.json').then((r) => (r.ok ? r.json() : { days: [], s: {} })).catch(() => ({ days: [], s: {} }));
    data = await loading;
    return data;
  }

  const fmtDay = (d) => d.slice(5).replace('-', '/');
  const pct = (a, b) => ((b - a) / a) * 100;

  function changeHTML(prev, cur) {
    if (prev == null || cur == null) return '<span class="chg flat">—</span>';
    if (cur === prev) return `<span class="chg flat">${T('持平')}</span>`;
    const up = cur > prev;
    const d = cur - prev;
    return `<span class="chg ${up ? 'up' : 'down'}">${T(up ? '▲ 升' : '▼ 跌')} ${money(Math.abs(Math.round(d * 10) / 10))} (${Math.abs(pct(prev, cur)).toFixed(1)}%)</span>`;
  }

  // ---------- chart ----------
  // W 跟實際闊度，令手機上啲字唔會縮細
  function chartSVG(days, series, W) {
    const H = 190, L = 40, R = 64, T = 12, B = 26;
    const all = series.flatMap((s) => s.data.filter((v) => v != null));
    let lo = Math.min(...all), hi = Math.max(...all);
    if (lo === hi) { lo = Math.max(0, lo * 0.8); hi = hi * 1.2 || 1; }
    const pad = (hi - lo) * 0.1; lo = Math.max(0, lo - pad); hi += pad;
    const n = days.length;
    const x = (i) => (n === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (n - 1));
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

    // recessive grid: 3 ticks
    const ticks = [lo, (lo + hi) / 2, hi];
    let g = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="hgrid"/><text x="${L - 6}" y="${y(t) + 4}" class="hax" text-anchor="end">${Math.round(conv(t))}</text>`).join('');
    g += `<text x="${x(0)}" y="${H - 6}" class="hax" text-anchor="${n === 1 ? 'middle' : 'start'}">${fmtDay(days[0])}</text>`;
    if (n > 1) g += `<text x="${x(n - 1)}" y="${H - 6}" class="hax" text-anchor="end">${fmtDay(days[n - 1])}</text>`;

    // lines (null = gap) + markers
    const showDots = n <= 31;
    series.forEach((s) => {
      let d = '', pen = false;
      s.data.forEach((v, i) => {
        if (v == null) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true;
      });
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      s.data.forEach((v, i) => {
        if (v == null) return;
        const last = i === s.lastIdx;
        if (showDots || last) g += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`;
      });
    });

    // direct end labels, nudged apart so they never collide
    const labels = series.filter((s) => s.lastIdx >= 0).map((s) => ({ s, ly: y(s.data[s.lastIdx]) })).sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < labels.length; i++) if (labels[i].ly - labels[i - 1].ly < 15) labels[i].ly = labels[i - 1].ly + 15;
    labels.forEach(({ s, ly }) => {
      g += `<text x="${W - R + 8}" y="${ly + 4}" class="hlab">${money(s.data[s.lastIdx])}</text>`;
    });

    // hover layer
    g += `<line class="hcross" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/>`;
    g += `<rect class="hhit" x="${L - 10}" y="0" width="${W - L - R + 20}" height="${H}" fill="transparent"/>`;
    return { svg: `<svg viewBox="0 0 ${W} ${H}" class="hsvg" role="img" aria-label="每日價格走勢圖">${g}</svg>`, x, W, n };
  }

  function bindHover(wrap, days, series, geom) {
    const svg = wrap.querySelector('svg');
    const tip = wrap.querySelector('.htip');
    const cross = svg.querySelector('.hcross');
    const move = (ev) => {
      const rect = svg.getBoundingClientRect();
      const px = ((ev.clientX - rect.left) / rect.width) * geom.W;
      let best = 0, bd = Infinity;
      for (let i = 0; i < geom.n; i++) { const dd = Math.abs(geom.x(i) - px); if (dd < bd) { bd = dd; best = i; } }
      const cx = geom.x(best);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      tip.innerHTML = `<b>${days[best]}</b>` + series.map((s) => `<div><i style="background:${s.color}"></i>${s.name}：${s.data[best] == null ? '—' : money(s.data[best])}</div>`).join('');
      tip.hidden = false;
      const left = (cx / geom.W) * rect.width;
      tip.style.left = `${Math.min(Math.max(left + 12, 0), rect.width - tip.offsetWidth)}px`;
    };
    const hit = svg.querySelector('.hhit');
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  }

  // ---------- public ----------
  async function render(id, el) {
    el.innerHTML = '<p class="hint">載入價格走勢…</p>';
    const h = await load();
    if (S.dlgCard !== id) return; // 用戶已經揀咗另一張卡
    const ser = h.s[`${id}|${S.lang}`];
    if (!ser) { el.innerHTML = `<h4>${T('價格走勢')}</h4><p class="hint">${T('暫時未有{l}價格記錄。', { l: LANG_LABEL[S.lang] })}</p>`; return; }

    const start = Math.max(0, h.days.length - range);
    const days = h.days.slice(start);
    const series = SERIES.map((s, k) => {
      const d = (ser[k] || []).slice(start);
      let lastIdx = -1;
      d.forEach((v, i) => { if (v != null) lastIdx = i; });
      return { ...s, data: d, lastIdx };
    }).filter((s) => s.lastIdx >= 0);

    // headline: latest HK low vs previous recorded day
    const lo = ser[0];
    let cur = null, prev = null, ci = -1;
    for (let i = lo.length - 1; i >= 0; i--) if (lo[i] != null) { if (cur == null) { cur = lo[i]; ci = i; } else { prev = lo[i]; break; } }
    const vis = lo.slice(start).filter((v) => v != null);
    const recorded = h.days.filter((_, i) => ser.some((a) => a[i] != null)).length;

    const W = Math.max(300, Math.min(600, Math.round(el.clientWidth || 560)));
    const geom = series.length ? chartSVG(days, series, W) : null;
    const rows = h.days.map((d, i) => ({ d, i })).filter(({ i }) => ser.some((a) => a[i] != null)).reverse();
    let prevLo = null;
    const tableRows = rows.map(({ d, i }, k) => {
      // 升跌同「之前一個有香港最低價嘅日子」比較
      let p = null;
      for (let j = i - 1; j >= 0; j--) if (lo[j] != null) { p = lo[j]; break; }
      prevLo = p;
      return `<tr><td>${d}</td><td>${lo[i] == null ? '—' : money(lo[i])}</td><td>${changeHTML(prevLo, lo[i])}</td><td>${ser[1][i] == null ? '—' : money(ser[1][i])}</td><td>${ser[2][i] == null ? '—' : money(ser[2][i])}</td><td>${ser[3]?.[i] == null ? '—' : money(ser[3][i])}</td></tr>`;
    }).join('');

    el.innerHTML = `
      <div class="hHead">
        <h4>價格走勢</h4>
        <div class="hRange modeSwitch">${[30, 90, 180].map((r) => `<button type="button" data-hrange="${r}" class="${r === range ? 'active' : ''}">${T('{n} 日', { n: r })}</button>`).join('')}</div>
      </div>
      <p class="hSummary">${cur != null ? `${T('香港最低價')} <b>${money(cur)}</b> (${h.days[ci]}) ${changeHTML(prev, cur)}${offers(id, false, true).some((o) => o.region !== 'overseas' && o.inStock) ? '' : ` <span class="hint">${T('（全部缺貨，顯示卡舖標價）')}</span>`}` : T('香港暫無有貨報價')}
        ${vis.length > 1 ? `<span class="hint">· ${T('{n} 日內最低 {lo}／最高 {hi}', { n: range, lo: money(Math.min(...vis)), hi: money(Math.max(...vis)) })}</span>` : ''}</p>
      ${series.length > 1 ? `<div class="hLegend">${series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>` : ''}
      ${geom ? `<div class="hChart">${geom.svg}<div class="htip" hidden></div></div>` : ''}
      ${recorded < 2 ? `<p class="hint">${T('已記錄 {n} 日。每次價格更新都會記低當日價錢，走勢會逐日累積。', { n: recorded })}</p>` : ''}
      <details class="hTable"><summary>${T('每日價格表（{n} 日）', { n: rows.length })}</summary>
        <table class="priceTable"><thead><tr><th>日期</th><th>香港最低</th><th>升跌</th><th>香港中位數</th><th>海外最低</th><th>玩家放售最低</th></tr></thead><tbody>${tableRows}</tbody></table>
      </details>`;
    if (geom) bindHover(el.querySelector('.hChart'), days, series, geom);
    el.querySelectorAll('[data-hrange]').forEach((b) => b.addEventListener('click', () => { range = Number(b.dataset.hrange); render(id, el); }));
  }

  // 淨係畫線圖（我的卡冊總值）
  function line(el, days, name, data) {
    const series = [{ name, color: SERIES[0].color, data, lastIdx: data.length - 1 }];
    const geom = chartSVG(days, series, Math.max(300, Math.min(900, Math.round(el.clientWidth || 560))));
    el.innerHTML = `<div class="hChart">${geom.svg}<div class="htip" hidden></div></div>`;
    bindHover(el.firstChild, days, series, geom);
  }
  return { render, load, line };
})();
