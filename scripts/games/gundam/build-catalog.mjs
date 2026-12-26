// 高達卡牌遊戲（GUNDAM CARD GAME）卡表：由官方網站抓日文、繁中、英文，寫入 data/gundam/cards.json 同 effects.json
// 三個語言嘅卡號一樣（GD01-001、GD01-001_p1 異畫…），系列代號後三位一樣（JP 615xxx／EN 616xxx／TC 618xxx）
// 卡名：三個語言嘅卡表頁；稀有度、數值、效果：繁中同英文嘅卡牌詳細頁（每張卡一頁）
// 用法：node scripts/games/gundam/build-catalog.mjs
import { fixHant } from '../../zh-hant.mjs';
import { writeFile, mkdir } from 'node:fs/promises';

const root = new URL('../../../', import.meta.url);
const BASE = 'https://www.gundam-gcg.com';
const SITES = { ja: { path: 'jp', pre: '615' }, tc: { path: 'zh-tw', pre: '618' }, en: { path: 'en', pre: '616' } };
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; card-price-bot)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, body) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, body ? { method: 'POST', headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' }, body } : { headers: UA });
      if (r.ok) return await r.text();
      if (r.status === 404) return '';
    } catch {}
    await sleep(2000 * (i + 1));
  }
  throw new Error('fetch failed ' + url);
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k]); await sleep(150); } }));
}
const decode = (s) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim();

// 系列：{ key: 後三位, label, code }
const packages = (html) => [...new Map([...html.matchAll(/data-val="(\d{6})"[^>]*>([^<]*)</g)]
  .map(([, v, t]) => [v.slice(3), { key: v.slice(3), value: v, label: decode(t), code: t.match(/\[([A-Z]+\d+)\]/)?.[1] || null }])).values()];
// 卡表頁：[{ id, name }]
const listCards = (html) => [...html.matchAll(/detailSearch=([\w-]+)"[^>]*>\s*<img[^>]*alt="([^"]*)"/g)].map(([, id, name]) => ({ id, name: decode(name) }));
// 詳細頁
function detail(html) {
  const dl = {};
  for (const [, k, v] of html.matchAll(/<dt class="dataTit">([^<]*)<\/dt>\s*<dd class="dataTxt[^"]*">([\s\S]*?)<\/dd>/g)) dl[decode(k)] = decode(v);
  return {
    rarity: decode(html.match(/<div class="rarity">([\s\S]*?)<\/div>/)?.[1] || '').replace(/\s+/g, ''),
    effect: decode(html.match(/<div class="cardDataRow overview">\s*<div class="dataTxt[^"]*">([\s\S]*?)<\/div>/)?.[1] || ''),
    dl,
  };
}

const homes = {};
for (const [l, s] of Object.entries(SITES)) homes[l] = packages(await get(`${BASE}/${s.path}/cards/`));
const keys = homes.ja.map((p) => p.key);
// 補充包 → 起始牌組 → 擴充包 → 其他
const rank = (c) => (!c ? 9 : /^GD/.test(c) ? 0 : /^ST/.test(c) ? 1 : /^EB/.test(c) ? 2 : 3);
keys.sort((a, b) => { const A = homes.ja.find((p) => p.key === a), B = homes.ja.find((p) => p.key === b); return rank(A.code) - rank(B.code) || (A.code || A.label).localeCompare(B.code || B.label, 'en', { numeric: true }); });

const byId = new Map();
for (const key of keys) {
  const names = {};
  for (const [l, s] of Object.entries(SITES)) {
    const p = homes[l].find((x) => x.key === key);
    names[l] = p ? Object.fromEntries(listCards(await get(`${BASE}/${s.path}/cards/index.php`, `package=${p.value}&freeword=`)).map((c) => [c.id, c.name])) : {};
    await sleep(500);
  }
  const ja = homes.ja.find((p) => p.key === key), en = homes.en.find((p) => p.key === key), tc = homes.tc.find((p) => p.key === key);
  const set = ja.code || { '701': 'LTD', '000': 'BETA', '801': 'BASIC', '901': 'P' }[key] || key;
  let added = 0;
  for (const id of new Set([...Object.keys(names.ja), ...Object.keys(names.tc), ...Object.keys(names.en)])) {
    if (byId.has(id)) continue; // 再版：保留最早出現嘅系列
    byId.set(id, {
      id, number: id.replace(/_.*/, ''), set,
      setName: (en?.label || ja.label).replace(/\s*\[[^\]]*\]$/, ''), setNameZh: (tc?.label || ja.label).replace(/\s*\[[^\]]*\]$/, ''),
      rarity: '', variant: Number(id.match(/_p(\d+)$/)?.[1] || 0),
      nameEn: names.en[id] || '', nameZh: fixHant(names.tc[id]) || names.ja[id] || '', nameJa: names.ja[id] || '',
      imageUrl: `/img/gundam/${id}.webp`,
    });
    added++;
  }
  console.log(`${set.padEnd(6)} ja ${Object.keys(names.ja).length} tc ${Object.keys(names.tc).length} en ${Object.keys(names.en).length} → ${added} new`);
}

// 詳細頁：繁中（稀有度、數值、中文效果）＋英文（英文效果）
const cards = [...byId.values()];
const effects = {};
let done = 0;
await pool(cards, 3, async (c) => {
  const tc = detail(await get(`${BASE}/zh-tw/cards/detail.php?detailSearch=${c.id}`));
  const en = detail(await get(`${BASE}/en/cards/detail.php?detailSearch=${c.id}`));
  const d = tc.rarity ? tc : en;
  c.rarity = (d.rarity || en.rarity).replace(/\+$/, '+');
  c.type = en.dl.TYPE || d.dl['類型'] || '';
  c.color = en.dl.COLOR || '';
  c.level = Number(en.dl['Lv.'] || d.dl['Lv.']) || null;
  c.cost = Number(en.dl.COST || d.dl.COST) || null;
  if (tc.effect || en.effect) effects[c.id] = [fixHant(tc.effect), en.effect];
  if (++done % 200 === 0) console.log(`detail ${done}/${cards.length}`);
});
await mkdir(new URL('data/gundam/', root), { recursive: true });
await writeFile(new URL('data/gundam/cards.json', root), JSON.stringify(cards));
await writeFile(new URL('data/gundam/effects.json', root), JSON.stringify(effects));
const rar = {}; cards.forEach((c) => { rar[c.rarity] = (rar[c.rarity] || 0) + 1; });
console.log(`total ${cards.length} cards; rarities ${JSON.stringify(rar)}`);
