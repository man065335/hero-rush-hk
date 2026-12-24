'use strict';
// 影相認卡嘅計法。整索引（scripts/build-scan.mjs）同認相（js/scan-worker.js）用同一份，改咗要重新整索引。
// 每張卡變成 752 個「比旁邊光定暗、偏紅定偏綠」嘅答案（96 byte）；張相喺唔同位置、大細、角度都計一次，搵答案最夾嗰張卡。
const ScanCore = (() => {
  const GW = 20, GH = 28, AW = 8, AH = 12, NL = GW * GH, NA = AW * AH, DIM = NL + 2 * NA, WORDS = 24, RATIO = 63 / 88;
  const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const CB = Float32Array.from({ length: 1025 }, (_, i) => { const t = i / 1024; return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; });

  // RGBA → 光暗同顏色三層，再輕輕磨平（每格只抽 9 點，唔磨平會有雜點）
  function toLab(d, w, h, step = 4) {
    const n = w * h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += step) {
      const r = LIN[d[j]], g = LIN[d[j + 1]], b = LIN[d[j + 2]];
      const x = CB[Math.min(1024, ((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047) * 1024) | 0], y = CB[Math.min(1024, (0.2126 * r + 0.7152 * g + 0.0722 * b) * 1024) | 0], z = CB[Math.min(1024, ((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883) * 1024) | 0];
      L[i] = (116 * y - 16) * 2.55; A[i] = 500 * (x - y); B[i] = 200 * (y - z);
    }
    return { w, h, L: box(L, w, h), A: box(A, w, h), B: box(B, w, h) };
  }
  function box(s, w, h) {
    const t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0, r = y * w; x < w; x++) t[r + x] = (s[r + (x ? x - 1 : 0)] + s[r + x] + s[r + (x < w - 1 ? x + 1 : x)]) / 3;
    for (let y = 0; y < h; y++) for (let x = 0, r = y * w, u = (y ? y - 1 : 0) * w, v = (y < h - 1 ? y + 1 : y) * w; x < w; x++) o[r + x] = (t[u + x] + t[r + x] + t[v + x]) / 3;
    return o;
  }

  // 一格抽 3×3 點；位置用「卡入面嘅比例」表示
  const grid = (gw, gh) => { const u = new Float32Array(gw * 3), v = new Float32Array(gh * 3); for (let i = 0; i < gw * 3; i++) u[i] = (i + 0.5) / (gw * 3) - 0.5; for (let i = 0; i < gh * 3; i++) v[i] = (i + 0.5) / (gh * 3) - 0.5; return { gw, gh, u, v }; };
  const GL = grid(GW, GH), GA = grid(AW, AH);
  // pose = { x, y: 卡中心, h: 卡高（像素）, a: 角度（弧度）}
  // 位置先逐行逐欄計好；成張卡喺相入面就唔使逐點檢查出界
  const PX = new Float64Array(GW * 3), PY = new Float64Array(GW * 3), QX = new Float64Array(GH * 3), QY = new Float64Array(GH * 3);
  function sample(src, img, p, g, out, off, src2, off2) {
    const { w, h } = img, ch = p.h, cw = p.h * RATIO, c = Math.cos(p.a), s = Math.sin(p.a), nu = g.gw * 3, nv = g.gh * 3, { gw, gh, u, v } = g;
    for (let i = 0; i < nu; i++) { const X = u[i] * cw; PX[i] = p.x + X * c; PY[i] = p.y + X * s; }
    for (let j = 0; j < nv; j++) { const Y = v[j] * ch; QX[j] = Y * s; QY[j] = Y * c; }
    const hx = (Math.abs(c) * cw + Math.abs(s) * ch) / 2, hy = (Math.abs(s) * cw + Math.abs(c) * ch) / 2, inside = p.x - hx >= 0 && p.x + hx < w && p.y - hy >= 0 && p.y + hy < h;
    for (let gy = 0, k = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++, k++) {
      let t = 0, t2 = 0;
      for (let j = gy * 3, je = j + 3; j < je; j++) { const qx = QX[j], qy = QY[j]; for (let i = gx * 3, ie = i + 3; i < ie; i++) {
        let ix = (PX[i] - qx) | 0, iy = (PY[i] + qy) | 0;
        if (!inside) { ix = ix < 0 ? 0 : ix >= w ? w - 1 : ix; iy = iy < 0 ? 0 : iy >= h ? h - 1 : iy; }
        const at = iy * w + ix; t += src[at]; if (src2) t2 += src2[at];
      } }
      out[off + k] = t / 9; if (src2) out[off2 + k] = t2 / 9;
    }
  }
  // 減走附近平均光暗（抗反光、光線唔平均）
  const R = 6, KER = Float32Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / 18));
  const SX = norm1(GW), SY = norm1(GH), T2 = new Float32Array(NL), T3 = new Float32Array(NL);
  function norm1(n) { const o = []; for (let i = 0; i < n; i++) { let s = 0; for (let k = -R; k <= R; k++) if (i + k >= 0 && i + k < n) s += KER[k + R]; o.push(1 / s); } return o; }
  const RP = new Float32Array(GW + 2 * R), CP = new Float32Array((GH + 2 * R) * GW), [K0, K1, K2, K3, K4, K5, K6] = KER; // 左右對稱：K7 = K5…；四邊補零，唔使逐點計範圍
  function blur(s, o) {
    for (let y = 0; y < GH; y++) {
      const r = y * GW, q = (y + R) * GW; for (let x = 0; x < GW; x++) RP[x + R] = s[r + x];
      for (let x = 0; x < GW; x++) CP[q + x] = (RP[x] * K0 + RP[x + 1] * K1 + RP[x + 2] * K2 + RP[x + 3] * K3 + RP[x + 4] * K4 + RP[x + 5] * K5 + RP[x + 6] * K6 + RP[x + 7] * K5 + RP[x + 8] * K4 + RP[x + 9] * K3 + RP[x + 10] * K2 + RP[x + 11] * K1 + RP[x + 12] * K0) * SX[x];
    }
    for (let y = 0; y < GH; y++) {
      const f = SY[y], a = y * GW; for (let x = 0; x < GW; x++) { const q = a + x; o[q] = (CP[q] * K0 + CP[q + GW] * K1 + CP[q + 2 * GW] * K2 + CP[q + 3 * GW] * K3 + CP[q + 4 * GW] * K4 + CP[q + 5 * GW] * K5 + CP[q + 6 * GW] * K6 + CP[q + 7 * GW] * K5 + CP[q + 8 * GW] * K4 + CP[q + 9 * GW] * K3 + CP[q + 10 * GW] * K2 + CP[q + 11 * GW] * K1 + CP[q + 12 * GW] * K0) * f; }
    }
  }
  const V = new Float32Array(DIM);
  // 計一個位置：V = 數值，bits = 正負。quick = 粗搵用，唔計光暗起伏，快一倍
  function describe(img, p, bits, quick) {
    sample(img.L, img, p, GL, V, 0); sample(img.A, img, p, GA, V, NL, img.B, NL + NA);
    blur(V, T2); bits.fill(0);
    if (quick) { for (let i = 0; i < NL; i++) V[i] -= T2[i]; sign(0, NL, bits); sign(NL, NA, bits); sign(NL + NA, NA, bits); return bits; }
    for (let i = 0; i < NL; i++) { V[i] -= T2[i]; T3[i] = V[i] * V[i]; }
    blur(T3, T2); for (let i = 0; i < NL; i++) V[i] /= Math.sqrt(T2[i]) + 4;
    part(0, NL, 1); part(NL, NA, 0.6); part(NL + NA, NA, 0.6);
    for (let i = 0; i < DIM; i++) if (V[i] > 0) bits[i >> 5] |= 1 << (i & 31);
    return bits;
  }
  function sign(o, n, bits) { let m = 0; for (let i = o; i < o + n; i++) m += V[i]; m /= n; for (let i = o; i < o + n; i++) if (V[i] > m) bits[i >> 5] |= 1 << (i & 31); }
  function part(o, n, k) { let m = 0, q = 0; for (let i = o; i < o + n; i++) m += V[i]; m /= n; for (let i = o; i < o + n; i++) { V[i] -= m; q += V[i] * V[i]; } q = k / (Math.sqrt(q * n) + 1e-6); for (let i = o; i < o + n; i++) V[i] *= q; }
  const pop = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
  // 官方圖有「SAMPLE」水印，真卡冇，所以嗰啲位置唔計（M：1 = 計）
  let M, NB;
  const setMask = (m) => { M = m || new Int32Array(WORDS).fill(-1); M[WORDS - 1] &= 0xffff; NB = 0; for (const v of M) NB += pop(v); };
  setMask();
  const dist = (b, codes, i) => { let d = 0; for (let k = 0, o = i * WORDS; k < WORDS; k++) d += pop((b[k] ^ codes[o + k]) & M[k]); return d; };
  const agree = (d) => 1 - (2 * d) / NB; // 1 = 全中，0 = 亂估
  // 用數值再計一次（分得開同一個編號嘅唔同版本）
  const fine = (codes, i) => { let s = 0; for (let k = 0, o = i * WORDS; k < DIM; k++) if ((M[k >> 5] >>> (k & 31)) & 1) s += (codes[o + (k >> 5)] >>> (k & 31)) & 1 ? V[k] : -V[k]; return s; };

  // 中英文版同一幅圖、淨係字唔同：另外睇卡下半部嘅文字位置（32×18 格，邊度有字、邊度冇），用嚟分語言
  const TW = 32, TH = 18, TN = TW * TH, TWORDS = TN / 32, TV = new Float32Array(TN), TS = new Float32Array(TN);
  function text(img, p) {
    const { w, h, L } = img, ch = p.h, cw = ch * RATIO, c = Math.cos(p.a), s = Math.sin(p.a);
    for (let gy = 0, k = 0; gy < TH; gy++) for (let gx = 0; gx < TW; gx++, k++) {
      let t = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const X = (0.05 + (0.9 * (gx + (i + 0.5) / 3)) / TW - 0.5) * cw, Y = (0.63 + (0.29 * (gy + (j + 0.5) / 3)) / TH - 0.5) * ch;
        t += L[Math.max(0, Math.min(h - 1, (p.y + X * s + Y * c) | 0)) * w + Math.max(0, Math.min(w - 1, (p.x + X * c - Y * s) | 0))];
      }
      TS[k] = t;
    }
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      let a = 0, q = 0;
      for (let j = Math.max(0, y - 3); j <= Math.min(TH - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(TW - 1, x + 3); i++) { a += TS[j * TW + i]; q++; }
      TV[y * TW + x] = TS[y * TW + x] - a / q;
    }
    const bits = new Int32Array(TWORDS); for (let i = 0; i < TN; i++) if (TV[i] > 0) bits[i >> 5] |= 1 << (i & 31);
    return bits;
  }
  // i 同 j 係同一張卡嘅兩個語言：返返似啲嗰個
  let texts = null, pair = null;
  const setText = (t, p) => { texts = t; pair = p; };
  function speaks(img, p, i, j) {
    let a = -1e9, b = -1e9;
    for (const dx of [-0.01, 0, 0.01]) for (const dy of [-0.008, 0, 0.008]) {
      text(img, { ...p, x: p.x + dx * p.h, y: p.y + dy * p.h }); let m = 1e-6, s = 0, t = 0;
      for (let k = 0; k < TN; k++) { const v = TV[k], w = k >> 5, z = k & 31; m += Math.abs(v); s += (texts[i * TWORDS + w] >>> z) & 1 ? v : -v; t += (texts[j * TWORDS + w] >>> z) & 1 ? v : -v; }
      a = Math.max(a, s / m); b = Math.max(b, t / m);
    }
    return b > a ? j : i;
  }

  // 喺一堆位置搵最夾嘅卡；每個位置記住最夾嗰張。隔行用一半答案快速篩，唔會影響最後結果（之後會用全部答案微調）
  const HW = WORDS / 2, HB = new Int32Array(HW), A5 = 0x55555555, A3 = 0x33333333, AF = 0x0f0f0f0f; let half = null, from = null, fromM = null;
  function scan(img, poses, codes, n) {
    if (from !== codes || fromM !== M) { half = new Int32Array(n * HW); for (let i = 0; i < n; i++) for (let k = 0; k < HW; k++) half[i * HW + k] = codes[i * WORDS + 2 * k] & M[2 * k]; from = codes; fromM = M; }
    const b = new Int32Array(WORDS), out = [], H = half;
    for (const p of poses) {
      describe(img, p, b, true); for (let k = 0; k < HW; k++) HB[k] = b[2 * k] & M[2 * k];
      let best = 1e9, at = -1;
      for (let i = 0, o = 0; i < n; i++, o += HW) {
        let q = 0; // 每個 byte 最多加到 96，唔會滿
        for (let k = 0; k < HW; k += 2) { let v = HB[k] ^ H[o + k], w = HB[k + 1] ^ H[o + k + 1]; v -= (v >>> 1) & A5; w -= (w >>> 1) & A5; v = (v & A3) + ((v >>> 2) & A3) + (w & A3) + ((w >>> 2) & A3); q += (v & AF) + ((v >>> 4) & AF); }
        q = (q & 0xff00ff) + ((q >>> 8) & 0xff00ff); const d = (q & 0xffff) + (q >>> 16); if (d < best) { best = d; at = i; }
      }
      out.push({ p, i: at, d: best });
    }
    return out;
  }
  // 由一個大概位置開始，逐步移啱佢
  function refine(img, p, i, codes, end = 0.2, max = 4) {
    const b = new Int32Array(WORDS); let cur = p, d = dist(describe(img, p, b), codes, i);
    for (let st = 1; st > end; st *= 0.55) for (let go = true, k = 0; go && k < max; k++) {
      go = false;
      for (const [x, y, h, a] of [[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1]]) {
        const q = { x: cur.x + x * st * cur.h * 0.02, y: cur.y + y * st * cur.h * 0.02, h: cur.h * (1 + h * st * 0.03), a: cur.a + a * st * 0.03 }, e = dist(describe(img, q, b), codes, i);
        if (e < d) { d = e; cur = q; go = true; }
      }
    }
    return { p: cur, i, d };
  }
  // 微調最似嗰幾張，排名次。nums[i] = 卡編號（同編號 = 同一張卡嘅唔同版本）
  function rank(img, hits, codes, n, nums, keep = 8) {
    const seen = new Map();
    for (const h of hits.sort((a, b) => a.d - b.d)) { if (!seen.has(nums[h.i])) seen.set(nums[h.i], h); if (seen.size === keep) break; }
    const r = [...seen.values()].map((h) => refine(img, h.p, h.i, codes)).sort((a, b) => a.d - b.d), top = r[0];
    if (!top) return null;
    const b = new Int32Array(WORDS); describe(img, top.p, b);
    // 同一個編號嘅唔同版本，加埋同圖唔同編號嘅再版卡（例如預組同補充包），全部俾人揀
    const me = codes.slice(top.i * WORDS, (top.i + 1) * WORDS), alike = (i) => nums[i] === nums[top.i] || agree(dist(me, codes, i)) > 0.75;
    const next = r.slice(1).filter((x) => !alike(x.i)), best = []; let rival = next[0] ? agree(next[0].d) : -1; // rival = 最似嘅另一張卡有幾似
    for (let i = 0; i < n; i++) if (alike(i)) best.push([i, fine(codes, i)]); else rival = Math.max(rival, agree(dist(b, codes, i)));
    best.sort((x, y) => y[1] - x[1]);
    // 同一幅圖嘅再版（淨係系列唔同）喺相入面分唔到：預設揀排先嗰張，多數係原版
    const o = best[0][0], ref = codes.slice(o * WORDS, (o + 1) * WORDS), pic = best.filter((x) => agree(dist(ref, codes, x[0])) > 0.9).sort((x, y) => x[0] - y[0]);
    const ids = [...pic, ...best.filter((x) => !pic.includes(x))].map((x) => x[0]), two = texts ? pair[ids[0]] : -1;
    if (two >= 0 && speaks(img, top.p, ids[0], two) === two) { ids.splice(ids.indexOf(two), 1); ids.unshift(two); }
    return { pose: top.p, score: agree(top.d), gap: agree(top.d) - rival, best: ids, others: next.slice(0, 5).map((x) => x.i) };
  }

  // 對準框影：只搵框附近。frame = { x, y, h }
  function near(img, f, codes, n, nums) {
    const ps = [];
    for (const s of [0.9, 0.95, 1, 1.05, 1.1]) for (const a of [-0.1, -0.05, 0, 0.05, 0.1]) for (const dx of [-0.05, 0, 0.05]) for (const dy of [-0.04, 0, 0.04]) ps.push({ x: f.x + dx * f.h * RATIO, y: f.y + dy * f.h, h: f.h * s, a });
    return rank(img, scan(img, ps, codes, n), codes, n, nums);
  }
  // 揀舊相：成張相搵，可以有幾張卡
  function all(img, codes, n, nums, tick) {
    const { w, h } = img, max = Math.min(h * 1.02, (w * 1.02) / RATIO), hits = [];
    const sizes = []; for (let s = max; s > Math.max(h, w) * 0.27; s /= 1.13) sizes.push(s);
    sizes.forEach((s, k) => {
      const ps = [], cw = s * RATIO, sx = cw * 0.11, sy = s * 0.08;
      const nx = Math.max(0, Math.ceil((w - cw) / sx)), ny = Math.max(0, Math.ceil((h - s) / sy));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (const a of [-0.2, -0.1, 0, 0.1, 0.2]) ps.push({ x: nx ? cw / 2 + ((w - cw) * i) / nx : w / 2, y: ny ? s / 2 + ((h - s) * j) / ny : h / 2, h: s, a });
      hits.push(...scan(img, ps, codes, n));
      tick?.((k + 1) / sizes.length);
    });
    // 粗搵嘅位置未夠準，啱嗰張可能排得好後：頭 240 個先快速移一移，再排過
    hits.sort((a, b) => a.d - b.d);
    const near2 = (p, q, k) => Math.hypot(p.x - q.x, p.y - q.y) < k * p.h, cand = [];
    for (const t of hits) { if (cand.length === 240) break; if (!cand.some((u) => u.i === t.i && near2(t.p, u.p, 0.1))) cand.push(t); }
    const fast = cand.map((t) => refine(img, t.p, t.i, codes, 0.9, 2)).sort((a, b) => a.d - b.d);
    // 由最夾開始逐個位置睇；同已經認到嗰張重疊就跳過
    const found = [], tried = [];
    const over = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.36 * Math.max(p.h, q.h);
    for (const t of fast) {
      if (tried.length === 14 || found.length === 9) break;
      if (tried.some((q) => over(t.p, q))) continue;
      const r = rank(img, fast.filter((u) => near2(t.p, u.p, 0.15)), codes, n, nums, 6);
      tried.push(r.pose);
      if (sure(r)) found.push(r);
    }
    return found;
  }
  const sure = (r) => !!r && r.score > 0.45 && r.score + r.gap > 0.72; // 門檻由模擬測試定（冇卡或者影錯遊戲嘅卡，相加最高 0.67；認啱嘅差唔多全部 0.77 以上）
  return { WORDS, TWORDS, RATIO, NL, NA, GW, GH, AW, AH, setMask, setText, toLab, describe, text, near, all, sure };
})();
if (typeof globalThis !== 'undefined') globalThis.ScanCore = ScanCore;
