// 影相認卡嘅索引：data/<遊戲>/scan.json = { v: 計法版本, ids: [卡], b: base64，每張卡 96 byte }
// Hero Rush 中英文版唔同圖，兩套都計，id 後面加「|en」「|zh」，咁連語言都認到
// 淨係計新卡；改咗 js/scan-core.js 嘅計法就將 V 加一，全部重新計。要先 npm i sharp。
// 用法：node scripts/build-scan.mjs [遊戲…]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import sharp from 'sharp';
import { unpackCards } from './pack.mjs';
import { imgKey } from './img-key.mjs';
(0, eval)(readFileSync(new URL('../js/scan-core.js', import.meta.url), 'utf8'));

const V = 1, R2 = process.env.IMG_BASE || 'https://pub-cd9695d8eb5249baa81db5e475566a43.r2.dev', { WORDS } = ScanCore, W = 240, H = 336;
const read = async (u) => {
  const f = '.' + u;
  if (u.startsWith('/') && existsSync(f)) return readFileSync(f);
  if (!process.env.IMG_BASE) await new Promise((ok) => setTimeout(ok, 4000)); // 四條線，合共一秒一張，唔好谷爆圖庫
  const r = await fetch(`${R2}/${imgKey(u)}`);
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return Buffer.from(await r.arrayBuffer());
};
for (const g of process.argv[2] ? process.argv.slice(2) : ['hero-rush', 'one-piece', 'gundam']) {
  const dir = g === 'hero-rush' ? 'data' : `data/${g}`, file = `${dir}/scan.json`;
  const cards = unpackCards(JSON.parse(readFileSync(`${dir}/cards.json`))).flatMap((c) => (c.imageUrlZh ? [{ id: `${c.id}|en`, imageUrl: c.imageUrl }, { id: `${c.id}|zh`, imageUrl: c.imageUrlZh }] : [c])).filter((c) => c.imageUrl);
  const old = existsSync(file) ? JSON.parse(readFileSync(file)) : null, had = new Map();
  if (old?.v === V) { const b = Buffer.from(old.b, 'base64'); old.ids.forEach((id, i) => had.set(id, b.subarray(i * WORDS * 4, (i + 1) * WORDS * 4))); }
  const todo = cards.filter((c) => !had.has(c.id)); let bad = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let c; (c = todo.pop()); ) {
      try {
        const px = await sharp(await read(c.imageUrl)).flatten({ background: '#fff' }).toColourspace('srgb').resize(W, H, { fit: 'fill' }).raw().toBuffer();
        const bits = new Int32Array(WORDS); ScanCore.describe(ScanCore.toLab(px, W, H, 3), { x: W / 2, y: H / 2, h: H, a: 0 }, bits);
        had.set(c.id, Buffer.from(bits.buffer));
      } catch (e) { bad++; console.log('skip', c.id, e.message); }
    }
  }));
  const ok = cards.filter((c) => had.has(c.id));
  writeFileSync(file, JSON.stringify({ v: V, ids: ok.map((c) => c.id), b: Buffer.concat(ok.map((c) => had.get(c.id))).toString('base64') }));
  console.log(g, ok.length, 'cards', bad, 'skipped');
}
