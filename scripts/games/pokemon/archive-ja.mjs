// 寶可夢日文舊卡（朱&紫之前，同埋預組、禮盒卡）：官網全部卡清單 → 逐張開詳細頁攞卡號、稀有度、系列名。
// 一次過嘅工作，舊卡唔會再變；新卡由 game.mjs 每日更新。攞過嘅存喺 CACHE，中途停咗再行就由嗰度繼續。
// 用法：node scripts/games/pokemon/archive-ja.mjs <快取檔.json>          （攞資料，每 1.5 秒一張）
//       node scripts/games/pokemon/archive-ja.mjs <快取檔.json> merge   （將已攞到嘅併入 data/pokemon/cards.json）
//       node scripts/games/pokemon/archive-ja.mjs <快取檔.json> tcg     （攞一次 TCGplayer 日文產品清單，merge 用嚟認返舊系列）
import { readFile, writeFile } from 'node:fs/promises';
import { packCards, unpackCards } from '../../pack.mjs';
import { tcgcsv } from '../../shops.mjs';
import { jaCard, jaName, linkJa, plain, sortJa } from './game.mjs';
import { addZh } from './zh.mjs';

const root = new URL('../../../', import.meta.url), PC = 'https://www.pokemon-card.com';
const [cacheFile, mode] = process.argv.slice(2);
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; hk-card-price-site/1.0)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (p, fb) => readFile(p, 'utf8').then(JSON.parse).catch(() => fb);
const cardsFile = new URL('data/pokemon/cards.json', root);
const cards = unpackCards(await readJson(cardsFile, []));
const cache = await readJson(cacheFile, { list: {}, cards: {} }); // list：頁 → [[cardID, 圖, 名]]
const save = () => writeFile(cacheFile, JSON.stringify(cache));

const num = (s) => String(s || '').split('/')[0].trim().replace(/^0+(?=\d)/, ''), low = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
if (mode === 'tcg') {
  cache.tcg ??= {};
  for (const g of await tcgcsv('tcgplayer/85/groups')) if (!cache.tcg[g.groupId]?.[1].length) { // 有卡種類或者稀有度嘅先係單卡，其他係原盒
    cache.tcg[g.groupId] = [g.name, (await tcgcsv(`tcgplayer/85/${g.groupId}/products`)).filter((p) => p.extendedData.some((e) => /^(Number|Rarity|Card Type)$/.test(e.name))).map((p) => [p.productId, num(p.extendedData.find((e) => e.name === 'Number')?.value), p.name.replace(/\s+-\s+[\w/-]+$/, '')])];
  }
  await save(); console.log(`tcg groups ${Object.keys(cache.tcg).length}`);
  process.exit();
}
// 舊系列嘅官網編號同 TCGplayer 唔同（例如 BW5-Brz ↔ BW5），有啲官網連系列名、卡號都冇 → 用「邊隻寶可夢喺邊個卡號」認返係邊個系列
const EN = JSON.parse(await readFile(new URL('species-zh.json', import.meta.url), 'utf8')).map((x) => low(x[0]));
function matchOld(add) {
  const sets = Map.groupBy(add.filter((c) => c.dex && !c.tp), (c) => c.set), groups = Object.values(cache.tcg || {}).map(([name, ps]) => [name, ps.map(([id, n, p]) => [id, n, low(p), p])]), lvx = (s) => /lv\.? ?x\b/i.test(s);
  for (const g of [...Map.groupBy(groups.filter(([n]) => n.includes(':')), ([n]) => n.split(':')[0]).values()]) if (g.length > 1) groups.push([g.map(([n]) => n.replace(/^[^:]*:\s*/, '')).join(' / '), g.flatMap(([, ps]) => ps)]); // 官網將兩個同期系列當一個（DP4、DP5）
  for (const [set, l] of sets) {
    if (l.length < 5 || /(^|-)P$|^XYP$|^SMP$|^BWP$/.test(set)) continue; // 宣傳卡冇固定一套
    const numbered = l.filter((c) => c.localId).length > l.length / 2;
    const fit = groups.map(([name, ps]) => {
      const hit = l.map((c) => { const s = ps.filter(([, n, p]) => (!numbered || n === num(c.localId)) && ` ${p} `.includes(` ${EN[c.dex - 1]} `) && lvx(c.nameJa) === lvx(p)), base = s.filter(([, , , p]) => !/\(/.test(p)); return [c, s.length, base.length === 1 ? base[0] : s.length === 1 ? s[0] : null]; });
      return { name, hit, ok: hit.filter((x) => x[1]).length / l.length, size: ps.length };
    }).filter((x) => x.ok >= 0.85 && (numbered || x.size <= l.length * 4)).sort((a, b) => b.ok - a.ok || a.size - b.size);
    if (!fit.length || (fit[1] && fit[1].ok === fit[0].ok && fit[1].size === fit[0].size)) { console.log(`${set}: ? ${l.length} ${fit.slice(0, 3).map((x) => x.name + ' ' + x.ok.toFixed(2) + ' ' + x.size).join(' | ')}`); continue; }
    const solo = (c) => numbered || l.filter((x) => x.dex === c.dex && lvx(x.nameJa) === lvx(c.nameJa)).length === 1; // 冇卡號：同一套入面淨係得一張先敢配
    for (const [c, , p] of fit[0].hit) if (p && solo(c)) { c.tp = p[0]; c.nameEn = p[3]; }
    const zh = fit[0].name.replace(/^[^:]*:\s*/, '');
    for (const c of add) if (c.set === set && c.setName === set) c.setName = zh;
    console.log(`${set} → ${fit[0].name} (${Math.round(fit[0].ok * 100)}% of ${l.length}, linked ${l.filter((c) => c.tp).length}${fit[1] ? `, next ${fit[1].name} ${Math.round(fit[1].ok * 100)}%` : ''})`);
  }
}
if (mode === 'merge') {
  const have = new Set(cards.map((c) => c.id)), add = Object.values(cache.cards).filter((c) => !have.has(c.id)), ja = [...cards.filter((c) => c.lang === 'ja'), ...add];
  for (const c of ja) { c.nameJa = c.nameZh = jaName(c.nameJa); c.setName = plain(c.setName); }
  await linkJa(ja);
  matchOld(add);
  await writeFile(cardsFile, JSON.stringify(packCards(addZh([...sortJa(ja), ...cards.filter((c) => c.lang !== 'ja')]))));
  console.log(`merged ${add.length} old cards; ja ${ja.length}`);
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
  const product = (html.match(/class="Link Link-arrow">\s*([^<]+?)\s*</)?.[1] || '').normalize('NFKC').replace(/^ポケモンカードゲーム\s*/, '');
  cache.cards[cid] = jaCard(cid, html, thumb, name, product);
  if (++done % 100 === 0) { await save(); console.log(`${new Date().toTimeString().slice(0, 5)} ${done}/${todo.length}`); }
  await sleep(1500);
}
await save();
console.log('all done');
