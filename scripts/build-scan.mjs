// 影相認卡嘅索引：data/<遊戲>/scan.json = { v: 計法版本, m: 邊啲位置要計, ids: [卡], b: 粗格（搵喺邊），base64，每張卡 96 byte, fm／f: 細格（核對係咪嗰張），每張卡 228 byte, t: 文字位置，每張卡 72 byte（有兩種語言先有） }
// Hero Rush 中英文版唔同圖，兩套都計，id 後面加「|en」「|zh」，咁連語言都認到
// 淨係計新卡；改咗 js/scan-core.js 嘅計法就將 V 加一，全部重新計。要先 npm i sharp。
// 用法：node scripts/build-scan.mjs [遊戲…]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import sharp from 'sharp';
import { unpackCards } from './pack.mjs';
import { imgKey } from './img-key.mjs';
(0, eval)(readFileSync(new URL('../js/scan-core.js', import.meta.url), 'utf8'));

const V = 3, R2 = process.env.IMG_BASE || 'https://pub-cd9695d8eb5249baa81db5e475566a43.r2.dev', { WORDS, TWORDS, FWORDS } = ScanCore, W = 240, H = 336, CROP = [0.0515, 0.074, 0.897]; // 左、上、大細（用一張真嘅 BP01-127 MR 對出嚟）
const read = async (u) => {
  const f = '.' + u;
  if (u.startsWith('/') && existsSync(f)) return readFileSync(f);
  if (!process.env.IMG_BASE) await new Promise((ok) => setTimeout(ok, 4000)); // 四條線，合共一秒一張，唔好谷爆圖庫
  const r = await fetch(`${R2}/${imgKey(u)}`);
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return Buffer.from(await r.arrayBuffer());
};
// 官方圖嘅「SAMPLE」水印位置（120×168 黑白圖）。真卡冇水印：水印啲點用附近嘅色填返，成格多數係水印嘅就唔計。
const MASKS = JSON.parse(readFileSync(new URL('./scan-mask.json', import.meta.url)));
const letters = (g) => { const b = Buffer.from(MASKS[g], 'base64'); return Uint8Array.from({ length: W * H }, (_, i) => { const k = ((i / W) >> 1) * 120 + ((i % W) >> 1); return (b[k >> 3] >> (k & 7)) & 1; }); };
function fill(px, on) {
  // 縮到 60×84 先計附近（冇水印）嘅平均色，夠用又快
  const w = W / 4, h = H / 4, K = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => [k, Math.exp((-k * k) / 5)]); let a = new Float32Array(w * h * 4);
  for (let i = 0; i < W * H; i++) if (!on[i]) { const o = (((i / W) >> 2) * w + ((i % W) >> 2)) * 4; for (let c = 0; c < 3; c++) a[o + c] += px[i * 3 + c]; a[o + 3]++; }
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const o = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [k, q] of K) { const u = x + k * dx, v = y + k * dy; if (u >= 0 && v >= 0 && u < w && v < h) for (let c = 0; c < 4; c++) o[(y * w + x) * 4 + c] += a[(v * w + u) * 4 + c] * q; }
    a = o;
  }
  for (let i = 0; i < W * H; i++) if (on[i]) { const o = (((i / W) >> 2) * w + ((i % W) >> 2)) * 4; if (a[o + 3] > 0) for (let c = 0; c < 3; c++) px[i * 3 + c] = a[o + c] / a[o + 3]; }
}
// 細格有水印嘅位置唔計
function maskFine(on) {
  const { FW, FH } = ScanCore, m = new Int32Array(FWORDS).fill(-1), a = W / FW, b = H / FH;
  for (let k = 0; k < FW * FH; k++) { let s = 0, q = 0; for (let j = Math.floor(((k / FW) | 0) * b); j < (((k / FW) | 0) + 1) * b; j++) for (let i = Math.floor((k % FW) * a); i < ((k % FW) + 1) * a; i++) { s += on[j * W + i] || 0; q++; } if (s / q > 0.4) m[k >> 5] &= ~(1 << (k & 31)); }
  return m;
}
function maskOf(on) {
  const { NL, NA, GW, GH, AW, AH } = ScanCore, m = new Int32Array(WORDS).fill(-1), off = (k) => { m[k >> 5] &= ~(1 << (k & 31)); };
  const part = (gw, gh, k) => { const a = W / gw, b = H / gh, x = (k % gw) * a, y = ((k / gw) | 0) * b; let s = 0; for (let j = y; j < y + b; j++) for (let i = x; i < x + a; i++) s += on[j * W + i]; return s / (a * b); };
  for (let k = 0; k < NL; k++) if (part(GW, GH, k) > 0.45) off(k);
  for (let k = 0; k < NA; k++) if (part(AW, AH, k) > 0.45) { off(NL + k); off(NL + NA + k); }
  return m;
}
// 有啲官方圖四邊有白邊，切走先（真卡冇）
async function trim(buf) {
  const S = 160, { data: d, info } = await sharp(buf).flatten({ background: '#fff' }).resize(S, null).removeAlpha().raw().toBuffer({ resolveWithObject: true }), h = info.height, ink = (x, y) => Math.min(d[(y * S + x) * 3], d[(y * S + x) * 3 + 1], d[(y * S + x) * 3 + 2]) < 235;
  const row = (y) => { let n = 0; for (let x = 0; x < S; x++) n += ink(x, y); return n > S / 2; }, col = (x) => { let n = 0; for (let y = 0; y < h; y++) n += ink(x, y); return n > h / 2; };
  let t = 0, b = h - 1, l = 0, r = S - 1; while (t < b && !row(t)) t++; while (b > t && !row(b)) b--; while (l < r && !col(l)) l++; while (r > l && !col(r)) r--;
  if (b - t < h * 0.8 || r - l < S * 0.8 || (!t && !l && b === h - 1 && r === S - 1)) return sharp(buf);
  const m = await sharp(buf).metadata(), k = m.width / S; return sharp(buf).extract({ left: Math.round(l * k), top: Math.round(t * k), width: Math.floor((r - l + 1) * k), height: Math.min(m.height - Math.round(t * k), Math.floor((b - t + 1) * k)) });
}
for (const g of process.argv[2] ? process.argv.slice(2) : ['hero-rush', 'one-piece', 'gundam']) {
  const dir = g === 'hero-rush' ? 'data' : `data/${g}`, file = `${dir}/scan.json`;
  const cards = unpackCards(JSON.parse(readFileSync(`${dir}/cards.json`))).flatMap((c) => (c.imageUrlZh ? [{ id: `${c.id}|en`, imageUrl: c.imageUrl }, { id: `${c.id}|zh`, imageUrl: c.imageUrlZh }] : [c])).filter((c) => c.imageUrl);
  // 官方未有真圖嘅高罕衝擊卡（同普通版用同一幅圖）：真卡係冇框、放大咗嘅同一幅畫，所以切走普通版嘅框先計
  const first = new Map(); for (const c of cards) { const k = c.id.split('_')[0] + c.imageUrl; if (first.has(k)) c.crop = true; else first.set(k, c); }
  const old = existsSync(file) ? JSON.parse(readFileSync(file)) : null, had = new Map(), fine = new Map();
  const two = cards.some((c) => c.id.includes('|')), text = new Map(); // two = 有兩種語言，要多計文字位置
  if (old?.v === V) { const b = Buffer.from(old.b, 'base64'), t = Buffer.from(old.t || '', 'base64'); const f = Buffer.from(old.f, 'base64'); old.ids.forEach((id, i) => { had.set(id, b.subarray(i * WORDS * 4, (i + 1) * WORDS * 4)); fine.set(id, f.subarray(i * FWORDS * 4, (i + 1) * FWORDS * 4)); if (two) text.set(id, t.subarray(i * TWORDS * 4, (i + 1) * TWORDS * 4)); }); }
  const todo = cards.filter((c) => !had.has(c.id)), on = letters(g); let bad = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let c; (c = todo.pop()); ) {
      try {
        let pic = (await trim(await read(c.imageUrl))).flatten({ background: '#fff' }).toColourspace('srgb');
        if (c.crop) { const { data, info: { width: w, height: h } } = await pic.png().toBuffer({ resolveWithObject: true }); pic = sharp(data).extract({ left: Math.round(w * CROP[0]), top: Math.round(h * CROP[1]), width: Math.round(w * CROP[2]), height: Math.round(h * CROP[2]) }); }
        const px = await pic.clone().resize(W, H, { fit: 'fill' }).raw().toBuffer();
        fill(px, on);
        const bits = new Int32Array(WORDS), img = ScanCore.toLab(px, W, H, 3), at = { x: W / 2, y: H / 2, h: H, a: 0 }; ScanCore.describe(img, at, bits); ScanCore.detail(img, at); fine.set(c.id, Buffer.from(ScanCore.detailBits().buffer));
        if (two) text.set(c.id, Buffer.from(ScanCore.text(ScanCore.toLab(await pic.resize(W * 2, H * 2, { fit: 'fill' }).raw().toBuffer(), W * 2, H * 2, 3), { x: W, y: H, h: H * 2, a: 0 }).buffer));
        had.set(c.id, Buffer.from(bits.buffer));
      } catch (e) { bad++; console.log('skip', c.id, e.message); }
    }
  }));
  const ok = cards.filter((c) => had.has(c.id));
  writeFileSync(file, JSON.stringify({ v: V, m: Buffer.from(maskOf(on).buffer).toString('base64'), ids: ok.map((c) => c.id), b: Buffer.concat(ok.map((c) => had.get(c.id))).toString('base64'), fm: Buffer.from(maskFine(on).buffer).toString('base64'), f: Buffer.concat(ok.map((c) => fine.get(c.id))).toString('base64'), ...(two && { t: Buffer.concat(ok.map((c) => text.get(c.id))).toString('base64') }) }));
  console.log(g, ok.length, 'cards', bad, 'skipped');
}
