// 將官方原圖縮細（400px 闊 WebP），每 200 張夾成一個檔放上 GitHub Release「images-transfer」，
// 再由 workers/card-images.js 每分鐘攞一個拆開放入 R2（所以唔使 R2 密鑰）。入咗 R2 嘅檔會自動刪走。
// 用法（GitHub Actions）：node scripts/pack-images.mjs [最多幾多分鐘]；測試：OUT=<資料夾> MAX=<張數> node scripts/pack-images.mjs
// 每個官方網站一次淨係攞一張，張張之間有停頓；連續 5 次失敗就當人哋唔想俾，今次唔再試嗰個網站。
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { imgKey } from './img-key.mjs';

const root = new URL('..', import.meta.url), { OUT, MAX = Infinity } = process.env;
const END = Date.now() + Number(process.argv[2] || 30) * 6e4, REL = 'images-transfer', R2 = 'https://pub-cd9695d8eb5249baa81db5e475566a43.r2.dev/';
const PER = 200, CAP = 9.3e9; // R2 免費額 10 GB，去到 9.3 GB 就停
const GAP = { 'img.yugipedia.com': 1000 }, UA = { 'img.yugipedia.com': 'hk-card-price-site/1.0' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 1e9 });
const json = async (u) => { const r = await fetch(`${u}?t=${Date.now()}`); if (r.status === 404) return null; if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };

const seed = (await json(R2 + '_have.json')) || { bytes: 0, keys: [] };
let state = { n: 0, bytes: 0, keys: [] };
const number = (a) => Number(a.match(/^b(\d+)\.bin$/)?.[1] || 0);
const assets = () => JSON.parse(gh('release', 'view', REL, '--json', 'assets')).assets.map((a) => a.name);
async function tidy() { // 刪走已經入咗 R2 嘅檔
  const at = (await json(R2 + '_at.json'))?.n || 0, l = assets();
  for (const a of l) if (number(a) && number(a) <= at) gh('release', 'delete-asset', REL, a, '-y');
  return Math.max(at, ...l.map(number));
}
if (!OUT) {
  try { assets(); } catch { gh('release', 'create', REL, '--prerelease', '--target', process.env.GITHUB_SHA, '--title', '卡圖搬運（暫存）', '--notes', '自動產生，入咗圖庫就會刪走。'); }
  if (assets().includes('packed.json')) state = JSON.parse(gh('release', 'download', REL, '-p', 'packed.json', '-O', '-'));
  state.n = Math.max(state.n, await tidy());
}
const have = new Set([...seed.keys, ...state.keys]), todo = {};
for (let i = 0; i < 144; i++) for (const u of JSON.parse(await readFile(new URL(`data/img-sync/${i}.json`, root), 'utf8'))) if (u[0] === '~' && !have.has(imgKey(u.slice(1)))) (todo[new URL(u.slice(1)).host] ||= []).push(u.slice(1));
console.log(`have ${have.size}, to do`, Object.fromEntries(Object.entries(todo).map(([h, l]) => [h, l.length])));

let box = [], done = 0, stop = false, busy = Promise.resolve();
async function flush() {
  const l = box; box = [];
  if (!l.length) return;
  const head = Buffer.from(JSON.stringify(l.map(([k, b]) => [k, b.length]))), len = Buffer.alloc(4), name = `b${++state.n}.bin`;
  len.writeUInt32LE(head.length);
  await writeFile(new URL(name, OUT ? `file:///${OUT.replace(/\\/g, '/').replace(/^\//, '')}/` : root), Buffer.concat([len, head, ...l.map((x) => x[1])]));
  for (const [k, b] of l) { state.keys.push(k); state.bytes += b.length; }
  if (OUT) return;
  gh('release', 'upload', REL, name, '--clobber');
  execFileSync('rm', [name]);
  if (state.n % 10 === 0) await save();
  if (seed.bytes + state.bytes > CAP) { stop = true; console.log('stopped: R2 free storage almost full'); }
}
async function save() { await writeFile('packed.json', JSON.stringify(state)); gh('release', 'upload', REL, 'packed.json', '--clobber'); await tidy(); console.log(`${new Date().toISOString().slice(11, 16)} ${done} images, ${(state.bytes / 1e9).toFixed(2)} GB, bundle ${state.n}`); }
await Promise.all(Object.entries(todo).map(async ([h, l]) => {
  let bad = 0, n = 0, miss = 0;
  for (const u of l) {
    if (stop || Date.now() > END || done >= MAX) break;
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA[h] || 'Mozilla/5.0 (compatible; hk-card-price-site/1.0)' }, signal: AbortSignal.timeout(30e3) });
      if (r.status === 404) { miss++; await sleep(GAP[h] || 500); continue; }
      if (!r.ok) throw new Error(r.status);
      box.push([imgKey(u), await sharp(Buffer.from(await r.arrayBuffer())).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 70 }).toBuffer()]);
      bad = 0; n++; done++;
      if (box.length >= PER) { busy = busy.then(flush); await busy; }
    } catch (e) { if (++bad >= 5) { console.log(`${h}: stopped (${e.message}) ${u}`); break; } await sleep(5000); }
    await sleep(GAP[h] || 500);
  }
  console.log(`${h}: ${n} done, ${miss} not found, ${l.length - n - miss} left`);
}));
await busy; await flush();
if (!OUT) await save();
console.log(`images packed: ${done}`);
