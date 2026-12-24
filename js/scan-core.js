'use strict';
// 影相認卡嘅計法。整索引（scripts/build-scan.mjs）同認相（js/scan-worker.js）用同一份，改咗要重新整索引。
// 粗格：每張卡變成 752 個「比旁邊光定暗、偏紅定偏綠」嘅答案（96 byte）；張相喺唔同位置、大細、角度都計一次，搵最夾嘅候選。
// 細格：1,800 個「比旁邊光定暗」嘅答案（228 byte），連斜影都對準埋，用嚟核對候選係咪真係嗰張。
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
  // 計一個位置：V = 數值，bits = 正負
  function describe(img, p, bits) {
    sample(img.L, img, p, GL, V, 0); sample(img.A, img, p, GA, V, NL, img.B, NL + NA);
    blur(V, T2); bits.fill(0);
    for (let i = 0; i < NL; i++) { V[i] -= T2[i]; T3[i] = V[i] * V[i]; }
    blur(T3, T2); for (let i = 0; i < NL; i++) V[i] /= Math.sqrt(T2[i]) + 4;
    part(0, NL, 1); part(NL, NA, 0.6); part(NL + NA, NA, 0.6);
    for (let i = 0; i < DIM; i++) if (V[i] > 0) bits[i >> 5] |= 1 << (i & 31);
    return bits;
  }
  function part(o, n, k) { let m = 0, q = 0; for (let i = o; i < o + n; i++) m += V[i]; m /= n; for (let i = o; i < o + n; i++) { V[i] -= m; q += V[i] * V[i]; } q = k / (Math.sqrt(q * n) + 1e-6); for (let i = o; i < o + n; i++) V[i] *= q; }
  const pop = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
  // 官方圖有「SAMPLE」水印，真卡冇，所以嗰啲位置唔計（M：1 = 計）
  let M, NB;
  const setMask = (m) => { M = m || new Int32Array(WORDS).fill(-1); M[WORDS - 1] &= 0xffff; NB = 0; for (const v of M) NB += pop(v); };
  setMask();
  const dist = (b, codes, i) => { let d = 0; for (let k = 0, o = i * WORDS; k < WORDS; k++) d += pop((b[k] ^ codes[o + k]) & M[k]); return d; };
  const agree = (d) => 1 - (2 * d) / NB; // 1 = 全中，0 = 亂估

  // 中英文版同一幅圖、淨係字唔同：另外睇卡下半部嘅文字位置（32×18 格，邊度有字、邊度冇），用嚟分語言
  const TW = 32, TH = 18, TN = TW * TH, TWORDS = TN / 32, TV = new Float32Array(TN), TS = new Float32Array(TN);
  function text(img, p) {
    const { w, h, L } = img, ch = p.h, c = Math.cos(p.a), s = Math.sin(p.a), pk = p.k || 0, pl = p.l || 0, cs = ch * RATIO * (1 + (p.s || 0)), rs = ch * (p.r || 0);
    for (let gy = 0, k = 0; gy < TH; gy++) for (let gx = 0; gx < TW; gx++, k++) {
      let t = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const u = 0.05 + (0.9 * (gx + (i + 0.5) / 3)) / TW - 0.5, v = 0.63 + (0.29 * (gy + (j + 0.5) / 3)) / TH - 0.5, d = 1 / (1 + pk * v + pl * u), X = (u * cs + v * rs) * d, Y = v * ch * d;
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

  // ---------- 粗搵 ----------
  // 每個位置留低最夾嗰三張。淨係用「明顯」嘅格（強過平均）去比：位置差少少、反光嗰陣，弱嘅格會亂跳。每格淨係抽四隻角，夠用又快
  const K = new Int32Array(WORDS), Q = new Int32Array(WORDS), PARTS = [[0, NL], [NL, NA], [NL + NA, NA]], A5 = 0x55555555, A3 = 0x33333333, AF = 0x0f0f0f0f, FLAT = 3;
  function corners(src, img, p, g, off, src2, off2) {
    const { w, h } = img, ch = p.h, cw = ch * RATIO, c = Math.cos(p.a), s = Math.sin(p.a), { gw, gh, u, v } = g, W1 = w - 1, H1 = h - 1;
    for (let i = 0; i < gw * 3; i++) { const X = u[i] * cw; PX[i] = p.x + X * c; PY[i] = p.y + X * s; }
    const hx = (Math.abs(c) * cw + Math.abs(s) * ch) / 2, hy = (Math.abs(s) * cw + Math.abs(c) * ch) / 2, inside = p.x - hx >= 0 && p.x + hx < w && p.y - hy >= 0 && p.y + hy < h;
    for (let gy = 0, k = 0; gy < gh; gy++) {
      const y0 = v[gy * 3] * ch, y1 = v[gy * 3 + 2] * ch, a0 = y0 * s, b0 = y0 * c, a1 = y1 * s, b1 = y1 * c;
      for (let i = 0; i < gw * 3; i += 3, k++) {
        let q0 = PX[i] - a0, q1 = PX[i + 2] - a0, q2 = PX[i] - a1, q3 = PX[i + 2] - a1, r0 = PY[i] + b0, r1 = PY[i + 2] + b0, r2 = PY[i] + b1, r3 = PY[i + 2] + b1;
        if (!inside) { q0 = q0 < 0 ? 0 : q0 > W1 ? W1 : q0; q1 = q1 < 0 ? 0 : q1 > W1 ? W1 : q1; q2 = q2 < 0 ? 0 : q2 > W1 ? W1 : q2; q3 = q3 < 0 ? 0 : q3 > W1 ? W1 : q3; r0 = r0 < 0 ? 0 : r0 > H1 ? H1 : r0; r1 = r1 < 0 ? 0 : r1 > H1 ? H1 : r1; r2 = r2 < 0 ? 0 : r2 > H1 ? H1 : r2; r3 = r3 < 0 ? 0 : r3 > H1 ? H1 : r3; }
        const m0 = (r0 | 0) * w + (q0 | 0), m1 = (r1 | 0) * w + (q1 | 0), m2 = (r2 | 0) * w + (q2 | 0), m3 = (r3 | 0) * w + (q3 | 0);
        V[off + k] = (src[m0] + src[m1] + src[m2] + src[m3]) / 4; if (src2) V[off2 + k] = (src2[m0] + src2[m1] + src2[m2] + src2[m3]) / 4;
      }
    }
  }
  // Q = 答案，K = 邊啲格要計（兩個都執好次序：雙數字排先，等先比一半嗰陣記憶體連續）；返返計幾多格，0 = 淨色枱面
  function rough(img, p) {
    corners(img.L, img, p, GL, 0); blur(V, T2); let e = 0;
    for (let i = 0; i < NL; i++) { V[i] -= T2[i]; e += T3[i] = V[i] * V[i]; } if (e < FLAT * FLAT * NL) return 0;
    corners(img.A, img, p, GA, NL, img.B, NL + NA); blur(T3, T2); for (let i = 0; i < NL; i++) V[i] /= Math.sqrt(T2[i]) + 4;
    K.fill(0); Q.fill(0); let c = 0;
    for (const [o, n] of PARTS) {
      let m = 0, a = 0; for (let i = o; i < o + n; i++) m += V[i]; m /= n; for (let i = o; i < o + n; i++) { const v = V[i] - m; V[i] = v; a += v < 0 ? -v : v; } a /= n;
      for (let i = o; i < o + n; i++) { const v = V[i], w = i >> 5, z = 1 << (i & 31); if ((v > a || v < -a) && M[w] & z) { const j = (w >> 1) + (w & 1) * HW; K[j] |= z; c++; if (v > 0) Q[j] |= z; } }
    }
    return c;
  }
  const HW = WORDS / 2, hist = new Int32Array(DIM); let E = null, O = null, from = null; // E、O = 每張卡雙數、單數嗰 12 個字
  // 12 個字有幾多格唔同
  function differ(C, o, f) {
    let q = 0;
    for (let k = 0; k < HW; k += 2) { let v = Q[f + k] ^ (C[o + k] & K[f + k]), w = Q[f + k + 1] ^ (C[o + k + 1] & K[f + k + 1]); v -= (v >>> 1) & A5; w -= (w >>> 1) & A5; v = (v & A3) + ((v >>> 2) & A3) + (w & A3) + ((w >>> 2) & A3); q += (v & AF) + ((v >>> 4) & AF); }
    q = (q & 0xff00ff) + ((q >>> 8) & 0xff00ff); return (q & 0xffff) + (q >>> 16);
  }
  function scan(img, poses, codes, n) {
    if (from !== codes) { E = new Int32Array(n * HW); O = new Int32Array(n * HW); for (let i = 0; i < n; i++) for (let k = 0; k < HW; k++) { E[i * HW + k] = codes[i * WORDS + 2 * k]; O[i * HW + k] = codes[i * WORDS + 2 * k + 1]; } from = codes; }
    const out = [], half = new Int16Array(n);
    for (const p of poses) {
      const c = rough(img, p); if (!c) continue;
      // 先用一半答案篩剩 60 張左右，再用齊全部答案排名
      hist.fill(0); for (let i = 0, o = 0; i < n; i++, o += HW) hist[(half[i] = differ(E, o, 0))]++;
      let cut = 0; for (let t = 0; t < 60; cut++) t += hist[cut];
      let d1 = 1e9, d2 = 1e9, d3 = 1e9, i1 = -1, i2 = -1, i3 = -1;
      for (let i = 0; i < n; i++) {
        if (half[i] >= cut) continue; const d = half[i] + differ(O, i * HW, HW);
        if (d < d3) { if (d < d1) { d3 = d2; i3 = i2; d2 = d1; i2 = i1; d1 = d; i1 = i; } else if (d < d2) { d3 = d2; i3 = i2; d2 = d; i2 = i; } else { d3 = d; i3 = i; } }
      }
      out.push({ p, i: i1, s: 1 - (2 * d1) / c }, { p, i: i2, s: 1 - (2 * d2) / c }, { p, i: i3, s: 1 - (2 * d3) / c });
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
  // ---------- 細格（36×50，淨係光暗）：粗格負責搵喺邊，細格負責核對係咪嗰張 ----------
  const FW = 36, FH = 50, FN = FW * FH, FWORDS = (FN + 31) >> 5, FR = 5, IW = FW + 1, D = new Float32Array(FN), I1 = new Float64Array(IW * (FH + 1)), I2 = new Float64Array(IW * (FH + 1));
  const at = (x, y, w, h) => { const i = x < 0 ? 0 : x >= w ? w - 1 : x | 0, j = y < 0 ? 0 : y >= h ? h - 1 : y | 0; return j * w + i; };
  // p 多四個數，影得斜都對得返：k 上下闊窄、l 左右高低、s 闊高比例、r 斜拉
  function detail(img, p) {
    const { w, h, L } = img, ch = p.h, c = Math.cos(p.a), s = Math.sin(p.a), k = p.k || 0, l = p.l || 0, cs = ch * RATIO * (1 + (p.s || 0)), rs = ch * (p.r || 0);
    // 每格抽 4 點：中心加減四分一格
    const ax = (cs * c) / FW / 4, ay = (cs * s) / FW / 4, bx = (rs * c - ch * s) / FH / 4, by = (rs * s + ch * c) / FH / 4, x1 = ax + bx, y1 = ay + by, x2 = ax - bx, y2 = ay - by;
    for (let gy = 0, i = 0; gy < FH; gy++) for (let gx = 0, v = (gy + 0.5) / FH - 0.5; gx < FW; gx++, i++) {
      const u = (gx + 0.5) / FW - 0.5, d = 1 / (1 + k * v + l * u), X = (u * cs + v * rs) * d, Y = v * ch * d, x = p.x + X * c - Y * s, y = p.y + X * s + Y * c;
      D[i] = (L[at(x + x1, y + y1, w, h)] + L[at(x - x1, y - y1, w, h)] + L[at(x + x2, y + y2, w, h)] + L[at(x - x2, y - y2, w, h)]) / 4;
    }
    // 每格減走附近 11×11 格嘅平均，再除以嗰忽嘅起伏（累積和，唔使逐格加）
    for (let y = 0; y < FH; y++) for (let x = 0, a = 0, b = 0; x < FW; x++) { const v = D[y * FW + x], q = (y + 1) * IW + x + 1; a += v; b += v * v; I1[q] = I1[q - IW] + a; I2[q] = I2[q - IW] + b; }
    for (let y = 0, i = 0; y < FH; y++) for (let x = 0, t = Math.max(0, y - FR) * IW, b = Math.min(FH, y + FR + 1) * IW, dy = (b - t) / IW; x < FW; x++, i++) {
      const e = Math.max(0, x - FR), f = Math.min(FW, x + FR + 1), n = (f - e) * dy, m = (I1[b + f] - I1[t + f] - I1[b + e] + I1[t + e]) / n, q = (I2[b + f] - I2[t + f] - I2[b + e] + I2[t + e]) / n - m * m, v = (D[i] - m) / (Math.sqrt(q > 0 ? q : 0) + 4);
      D[i] = v > 1.5 ? 1.5 : v < -1.5 ? -1.5 : v;
    }
  }
  const detailBits = () => { const b = new Int32Array(FWORDS); for (let i = 0; i < FN; i++) if (D[i] > 0) b[i >> 5] |= 1 << (i & 31); return b; };
  let FC = null, FM = null, FB = 0; // FM：1 = 計；FB = 起伏最少當咁多：大片淨色嘅畫面得幾條邊，好易撞中
  const setDetail = (c, m) => { FC = c; FM = m || new Int32Array(FWORDS).fill(-1); FB = 0; for (let k = 0; k < FN; k++) FB += ((FM[k >> 5] >>> (k & 31)) & 1) / 2; };
  // 而家呢個位同第 i 張卡夾幾多：明顯嘅格計多啲。1 = 全中，0 = 亂估
  function match(i) { let s = 0, m = 0; for (let k = 0, o = i * FWORDS; k < FN; k++) { const w = k >> 5, z = k & 31; if ((FM[w] >>> z) & 1) { const v = D[k]; m += v < 0 ? -v : v; s += (FC[o + w] >>> z) & 1 ? v : -v; } } return s / (m > FB ? m : FB); }
  const TUNE = [['x', 0.008, 1], ['y', 0.008, 1], ['h', 0.012, 1], ['a', 0.012], ['k', 0.06], ['l', 0.06], ['s', 0.02], ['r', 0.02]], LIM = { k: 0.6, l: 0.6, s: 0.12, r: 0.15 };
  function tune(img, p, i, from = 1, to = 0.15) {
    let cur = { k: 0, l: 0, s: 0, r: 0, ...p }, f = (detail(img, cur), match(i));
    for (let z = from; z > to; z *= 0.55) for (let go = true, t = 0; go && t < 4; t++) { go = false; for (const [n, st, rel] of TUNE) for (const g of [1, -1]) { const e = { ...cur, [n]: cur[n] + g * st * z * (rel ? cur.h : 1) }; if (Math.abs(e[n]) > (LIM[n] ?? 1e9)) continue; detail(img, e); const v = match(i); if (v > f) { f = v; cur = e; go = true; break; } } }
    return { p: cur, i, f };
  }
  // 微調最似嗰幾張，排名次。nums[i] = 卡編號（同編號 = 同一張卡嘅唔同版本）
  function rank(img, hits, codes, n, nums, keep = 8) {
    // 每個編號留最多 3 個起點（一個起點好易卡住喺錯少少嘅位）
    const seen = new Map();
    for (const h of hits) { const l = seen.get(nums[h.i]); if (!l) { if (seen.size < keep) seen.set(nums[h.i], [h]); } else if (l.length < 3 && !l.some((q) => q.p === h.p)) l.push(h); }
    let r = [...seen.values()].flat().map((h) => (h.d ? h : refine(img, h.p, h.i, codes, 0.9, 2))); if (!r.length) return null;
    // 用細格核對，邊移邊淘汰
    for (const x of r) { detail(img, x.p); x.f = match(x.i); }
    const starts = r; r = r.slice().sort((a, b) => b.f - a.f).slice(0, 5);
    for (const [z, k] of [[1, 3], [0.55, 2], [0.3, 2]]) { r = r.map((x) => tune(img, x.p, x.i, z, z * 0.9)).sort((a, b) => b.f - a.f); if (r[0].f < 0.42) return null; const got = new Set(); r = r.filter((x) => !got.has(nums[x.i]) && got.add(nums[x.i])).slice(0, k); }
    r[0] = tune(img, r[0].p, r[0].i, 0.17);
    // 未夠高分：可能卡住喺錯少少嘅位，由其他起點再行一次
    if (r[0].f < 0.8) for (const x of [r[0], ...starts.filter((x) => nums[x.i] === nums[r[0].i])]) { const y = tune(img, x.p, r[0].i); if (y.f > r[0].f) r[0] = y; }
    const top = r[0]; detail(img, top.p);
    // 同一個編號嘅唔同版本，加埋同圖唔同編號嘅再版卡（例如預組同補充包），全部俾人揀
    const me = codes.slice(top.i * WORDS, (top.i + 1) * WORDS), alike = (i) => nums[i] === nums[top.i] || agree(dist(me, codes, i)) > 0.75;
    const next = r.slice(1).filter((x) => !alike(x.i)), best = []; let rival = next[0] ? next[0].f : 0; // rival = 最似嘅另一張卡有幾似
    for (let i = 0; i < n; i++) if (alike(i)) best.push([i, match(i)]); else rival = Math.max(rival, match(i));
    best.sort((x, y) => y[1] - x[1]);
    // 同一幅圖嘅再版（淨係系列唔同）喺相入面分唔到：預設揀排先嗰張，多數係原版
    const o = best[0][0], ref = codes.slice(o * WORDS, (o + 1) * WORDS), pic = best.filter((x) => agree(dist(ref, codes, x[0])) > 0.9).sort((x, y) => x[0] - y[0]);
    const ids = [...pic, ...best.filter((x) => !pic.includes(x))].map((x) => x[0]), two = texts ? pair[ids[0]] : -1;
    if (two >= 0 && speaks(img, top.p, ids[0], two) === two) { ids.splice(ids.indexOf(two), 1); ids.unshift(two); }
    return { pose: top.p, box: cutBox(top.p), score: top.f, gap: top.f - rival, best: ids, others: next.slice(0, 5).map((x) => x.i) };
  }
  // 剪相用：張卡（連斜影）轉正之後嘅長方形，四邊留少少位，卡邊同卡角先睇得清楚。{ x, y } = 中心，a = 要轉返幾多
  function cutBox(p, m = 0.045) {
    const cs = p.h * RATIO * (1 + (p.s || 0)), rs = p.h * (p.r || 0), X = [], Y = [], c = Math.cos(p.a), s = Math.sin(p.a), e = 2 * m * p.h;
    for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) { const d = 1 / (1 + (p.k || 0) * v + (p.l || 0) * u); X.push((u * cs + v * rs) * d); Y.push(v * p.h * d); }
    const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    return { x: p.x + x * c - y * s, y: p.y + x * s + y * c, w: x1 - x0 + e, h: y1 - y0 + e, a: p.a };
  }

  // 對準框影：只搵框附近。frame = { x, y, h }
  function near(img, f, codes, n, nums) {
    const ps = [];
    for (const s of [0.9, 0.95, 1, 1.05, 1.1]) for (const a of [-0.1, -0.05, 0, 0.05, 0.1]) for (const dx of [-0.05, 0, 0.05]) for (const dy of [-0.04, 0, 0.04]) ps.push({ x: f.x + dx * f.h * RATIO, y: f.y + dy * f.h, h: f.h * s, a });
    return rank(img, scan(img, ps, codes, n).sort((a, b) => b.s - a.s), codes, n, nums);
  }
  // 揀舊相：成張相搵，可以有幾張卡
  function all(img, codes, n, nums, tick) {
    const { w, h } = img, max = Math.min(h * 1.02, (w * 1.02) / RATIO), hits = [];
    const sizes = []; for (let s = max; s > Math.max(h, w) * 0.27; s /= 1.13) sizes.push(s);
    sizes.forEach((s, k) => {
      const ps = [], cw = s * RATIO, sx = cw * 0.11, sy = s * 0.08;
      const nx = Math.max(0, Math.ceil((w - cw) / sx)), ny = Math.max(0, Math.ceil((h - s) / sy));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (let t = 0; t < 5; t++) ps.push({ x: nx ? cw / 2 + ((w - cw) * i) / nx : w / 2, y: ny ? s / 2 + ((h - s) * j) / ny : h / 2, h: s, a: (t - 2) / 10 });
      hits.push(...scan(img, ps, codes, n));
      tick?.((0.75 * (k + 1)) / sizes.length); // 粗搵大約佔四分三時間
    });
    // 成張相最夾嘅 400 對（卡，位置），每對留最多 3 個起點；快速移一移，再排過
    hits.sort((a, b) => b.s - a.s);
    const near2 = (p, q, k) => Math.hypot(p.x - q.x, p.y - q.y) < k * p.h, like = (p, q) => near2(p, q, 0.25) && Math.abs(Math.log(p.h / q.h)) < 0.3, by = new Map(), pairs = [];
    for (const t of hits) {
      let l = by.get(nums[t.i]); if (!l) by.set(nums[t.i], (l = [])); const o = l.find((x) => like(t.p, x[0].p));
      if (o) { if (o.length < 3 && !o.some((x) => x.p === t.p)) o.push(t); } else if (pairs.length < 400) { const x = [t]; l.push(x); pairs.push(x); }
    }
    for (const x of pairs) x[0] = refine(img, x[0].p, x[0].i, codes, 0.9, 2);
    pairs.sort((a, b) => a[0].d - b[0].d);
    const places = []; for (const x of pairs) { let g = places.find((g) => like(x[0].p, g.p)); if (!g) { if (places.length === 30) continue; places.push((g = { p: x[0].p, l: [] })); } if (g.l.length < 6) g.l.push(x); }
    // 由最夾開始逐個位置睇；同已經認到嗰張重疊就跳過
    const found = [], over = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.36 * Math.max(p.h, q.h); let tried = 0;
    for (const g of places) {
      if (tried === 24 || found.length === 9) break;
      if (found.some((q) => over(g.p, q.pose))) continue;
      const r = rank(img, g.l.flat(), codes, n, nums); tried++; tick?.(0.75 + tried / 97); if (!r) continue;
      if (sure(r) && !found.some((q) => over(r.pose, q.pose))) found.push(r);
    }
    return found;
  }
  // 門檻由模擬相同真相定：冇卡或者影錯遊戲嘅卡，分數加領先最高 0.71；真卡差唔多全部 0.95 以上
  const sure = (r) => !!r && r.score > 0.5 && r.gap > 0.12 && r.score + r.gap > 0.79;
  return { FWORDS, FW, FH, setDetail, detail, detailBits, match, tune, WORDS, TWORDS, RATIO, NL, NA, GW, GH, AW, AH, setMask, setText, toLab, describe, text, near, all, sure };
})();
if (typeof globalThis !== 'undefined') globalThis.ScanCore = ScanCore;
