// 寶可夢日文舊卡（朱&紫之前，同埋預組、禮盒卡）：官網全部卡清單 → 逐張開詳細頁攞卡號、稀有度、系列名。
// 一次過嘅工作，舊卡唔會再變；新卡由 build-catalog.mjs 每次更新。攞過嘅存喺 CACHE，中途停咗再行就由嗰度繼續。
// 用法：node scripts/games/pokemon/archive-ja.mjs <快取檔.json>          （攞資料，每 1.5 秒一張）
//       node scripts/games/pokemon/archive-ja.mjs <快取檔.json> merge   （將已攞到嘅併入 data/pokemon/cards.json）
import { readFile, writeFile } from 'node:fs/promises';
import { RAR_JA } from './rarity-ja.mjs';

const root = new URL('../../../', import.meta.url), PC = 'https://www.pokemon-card.com';
const [cacheFile, mode] = process.argv.slice(2);
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; hk-card-price-site/1.0)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (p, fb) => readFile(p, 'utf8').then(JSON.parse).catch(() => fb);
const cardsFile = new URL('data/pokemon/cards.json', root);
const cards = await readJson(cardsFile, []);
const cache = await readJson(cacheFile, { list: {}, cards: {} }); // list：頁 → [[cardID, 圖, 名]]
const save = () => writeFile(cacheFile, JSON.stringify(cache));

if (mode === 'merge') {
  const have = new Set(cards.filter((c) => c.lang === 'ja').map((c) => c.cid));
  const add = Object.values(cache.cards).filter((c) => !have.has(c.cid));
  // 同一系列放埋一齊，系列由新到舊（官方 cardID 越大越新），系列入面跟卡號
  const newest = new Map();
  for (const c of add) newest.set(c.set, Math.max(newest.get(c.set) || 0, Number(c.cid)));
  add.sort((a, b) => newest.get(b.set) - newest.get(a.set) || (a.set < b.set ? -1 : a.set > b.set ? 1 : 0) || a.localId.localeCompare(b.localId, 'en', { numeric: true }));
  const ja = cards.filter((c) => c.lang === 'ja'), rest = cards.filter((c) => c.lang !== 'ja');
  await writeFile(cardsFile, JSON.stringify([...ja, ...add, ...rest]));
  console.log(`merged ${add.length} old cards; ja ${ja.length + add.length}`);
  process.exit();
}

async function get(url, json) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) try { return await (json ? res.json() : res.text()); } catch (e) { if (i >= 5) throw e; await sleep(5000); continue; } // 傳到一半斷線：再試
    if (res.status === 404) return null;
    if (res.status === 403 || res.status === 429) { await save(); console.log(`blocked: HTTP ${res.status} — stopped`); process.exit(2); } // 人哋唔俾就即刻停
    if (i >= 5) throw new Error(`${url}: ${res.status}`);
    await sleep(10000 * (i + 1));
  }
}
for (let page = 1, max = 1; page <= max; page++) {
  if (cache.list[page]) { max = Math.max(max, cache.max); continue; }
  const d = await get(`${PC}/card-search/resultAPI.php?keyword=&se_ta=&regulation_sidebar_form=all&pg=&illust=&sm_and_keyword=true&page=${page}`, true);
  max = cache.max = d.maxPage;
  cache.list[page] = d.cardList.map((c) => [c.cardID, c.cardThumbFile, c.cardNameViewText]);
  if (page % 25 === 0) { await save(); console.log(`list ${page}/${max}`); }
  await sleep(1200);
}
await save();
const have = new Set(cards.filter((c) => c.lang === 'ja').map((c) => c.cid));
const todo = [...new Map(Object.values(cache.list).flat().map((r) => [r[0], r])).values()].filter(([id]) => !have.has(id) && !cache.cards[id]);
console.log(`details to fetch: ${todo.length}`);
let done = 0;
for (const [cid, thumb, name] of todo) {
  const html = (await get(`${PC}/card-search/details.php/card/${cid}/regu/all`)) || '';
  const sub = html.match(/class="subtext[^"]*">([\s\S]*?)<\/div>/)?.[1] || '';
  const set = sub.match(/alt="([^"]+)"/)?.[1] || thumb.split('/').at(-2);
  const num = sub.replace(/<[^>]+>|&nbsp;/g, ' ').match(/([0-9A-Z-]+)\s*\/\s*([0-9A-Z-]+)/);
  const icon = (sub.match(/rarity\/ic_rare_([a-z0-9_]+)\.gif/i)?.[1] || '').toLowerCase().replace(/_c$/, '');
  const key = !icon && /ACE SPECのカードは/.test(html) ? 'ace' : icon;
  const product = (html.match(/class="Link Link-arrow">\s*([^<]+?)\s*</)?.[1] || '').normalize('NFKC').replace(/^ポケモンカードゲーム\s*/, '');
  cache.cards[cid] = {
    id: `ja-${cid}`, cid, lang: 'ja', set, setName: product || set,
    number: num ? `${set}-${num[1]}` : `${set}-${cid}`, localId: num?.[1] || '', total: num?.[2] || '',
    rarity: RAR_JA[key] || (key ? key.toUpperCase() : ''), nameJa: name, nameZh: name, nameEn: '',
    dex: Number(html.match(/<h4>No\.(\d+)/)?.[1]) || null, imageUrl: PC + thumb,
  };
  if (++done % 100 === 0) { await save(); console.log(`${new Date().toTimeString().slice(0, 5)} ${done}/${todo.length}`); }
  await sleep(1500);
}
await save();
console.log('all done');
