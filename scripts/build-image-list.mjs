// R2 圖片清單：全部卡圖、原盒、散包、預組圖 → data/img-sync/0.json … 143.json（[來源網址, …]，跟 R2 名排好次序）
// 網址前面有「~」= 縮細先放上 R2（400px 闊 WebP，一張約 25–60 KB）；R2 名一定係用原本網址計
// 有「~」嘅由 scripts/pack-images.mjs 每日縮細同打包；冇「~」嘅由 workers/card-images.js 直接抄。新卡、新盒最遲一日內會自動有圖。
// 卡表或者盒價更新之後執行：node scripts/build-image-list.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unpackCards } from './pack.mjs';
import { engineGames } from './games/list.mjs';
import { imgKey } from './img-key.mjs';

const root = new URL('..', import.meta.url);
const readJson = async (p) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch { return null; } };

const list = new Map();
const add = (u, small) => { if (u) list.set(imgKey(u), small && !u.includes('//tcgplayer-cdn.') ? '~' + u : u); }; // TCGplayer 本身已經係 400px
const small = new Set(['data/pokemon/', ...(await engineGames()).map((g) => g.dir)]);
for (const dir of new Set(['data/', 'data/one-piece/', 'data/gundam/', ...small])) {
  for (const c of unpackCards((await readJson(dir + 'cards.json')) || [])) { add(c.imageUrl, small.has(dir)); add(c.imageUrlZh); }
  const sealed = await readJson(dir + 'sealed.json');
  for (const sets of [sealed?.sets, ...Object.values(sealed?.byLang || {})]) for (const s of Object.values(sets || {})) add(s.img);
}
for (const x of (await readJson('data/releases.json'))?.items || []) add(x.img); // 發售日曆
// 每份係一段連續嘅檔名，worker 列一次 R2 就知邊張未有
const sorted = [...list].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, u]) => u), size = Math.ceil(sorted.length / 144);
const shards = Array.from({ length: 144 }, (_, i) => sorted.slice(i * size, (i + 1) * size));
await mkdir(new URL('data/img-sync/', root), { recursive: true });
await Promise.all(shards.map((s, i) => writeFile(new URL(`data/img-sync/${i}.json`, root), JSON.stringify(s))));
console.log(`images: ${list.size}`);
