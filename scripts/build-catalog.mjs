// Builds cards.json for Marvel Hero Rush TCG from the official card database
// (https://www.marvelherorush.com/en/cards, API https://server.marvelherorush.com).
// Usage: node build-catalog.mjs [outFile]   (Node 18+, no deps)
import { toHant } from './zh-hant.mjs';
import { writeFileSync } from 'node:fs';

const API = 'https://server.marvelherorush.com/marvel';
const LANGS = { en: 'en', zh: 'zh-CN' };
const out = process.argv[2] || new URL('./cards.json', import.meta.url);

async function get(path, params) {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const j = await res.json();
  if (!Array.isArray(j.list)) throw new Error(`${url} -> ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

// Single request: paging the API with small page sizes returns duplicates/omissions (unstable sort).
async function allCards(language) {
  const j = await get('/card/list', { page: 1, page_size: 5000, language });
  if (j.list.length !== j.total) throw new Error(`${language}: got ${j.list.length} of ${j.total}`);
  return j.list;
}

const clean = (s) => {
  if (s == null) return null;
  const t = String(s).replace(/\s+/g, ' ').replace(/」 /g, '」').trim();
  return t === '' || t === '-' ? null : t;
};
const num = (s) => (clean(s) != null && !isNaN(+clean(s)) ? +clean(s) : null);
const img = (c, size = 'medium') => c?.image?.variants?.[size]?.url || c?.image?.url || null;

const [productsEn, productsZh, cardsEn, cardsZh] = await Promise.all([
  get('/product/list', { language: LANGS.en, page: 1, page_size: 500 }),
  get('/product/list', { language: LANGS.zh, page: 1, page_size: 500 }),
  allCards(LANGS.en),
  allCards(LANGS.zh),
]);

// product_series id -> { code, name } (ids differ per language; join on series code)
const products = {};
for (const [lang, p] of [['en', productsEn], ['zh', productsZh]])
  for (const x of p.list) {
    const code = clean(x.series);
    products[x.id] = { code };
    (products[code] ||= { category: x.category, releaseTime: x.start_time || null })[lang] = clean(x.name);
  }

// Group each language by print key (card_no + rarity); within a key, order by record id
// (Mongo ObjectId = creation order) so duplicate-rarity variants (e.g. CB01 CR x2, SP01 HR x2) pair up.
function group(cards) {
  const g = new Map();
  for (const c of cards) {
    const k = `${clean(c.card_no)}_${clean(c.rarity)}`;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(c);
  }
  for (const v of g.values()) v.sort((a, b) => (a.id < b.id ? -1 : 1));
  return g;
}
const gEn = group(cardsEn), gZh = group(cardsZh);

const ZH_COLOR = { 红色: 'Red', 黄色: 'Yellow', 蓝色: 'Blue', 绿色: 'Green', 橙色: 'Orange', 紫色: 'Purple' };
const result = [];
const mismatches = [];
for (const key of new Set([...gEn.keys(), ...gZh.keys()])) {
  const en = gEn.get(key) || [], zh = gZh.get(key) || [];
  for (let i = 0; i < Math.max(en.length, zh.length); i++) {
    const e = en[i], z = zh[i], b = e || z;
    const number = clean(b.card_no);
    const ps = clean(b.product_series); // series code, e.g. "BP01", "PB01-A"
    const set = products[ps]?.code || ps || number.split('-')[0];
    if (e && z && (clean(e.level) !== clean(z.level) || clean(e.power) !== clean(z.power)))
      mismatches.push(key);
    result.push({
      id: i === 0 ? key : `${key}_${i + 1}`,
      number,
      set,
      setName: products[set]?.en ?? null,
      setNameZh: toHant(products[set]?.zh ?? null), // 官方只有簡中，全部轉繁體
      rarity: clean(b.rarity),
      variant: i + 1,
      nameEn: clean(e?.name),
      nameZh: toHant(clean(z?.name)),
      cardType: clean(b.card_type),            // character | impact
      color: clean(e?.attribute) ?? ZH_COLOR[clean(z?.attribute)] ?? null,              // Red/Yellow/Blue/Green/Orange/Purple
      colorZh: toHant(clean(z?.attribute)),
      level: num(b.level),                     // cost
      power: num(b.power),
      attackRange: num(b.attack_range),
      environment: clean(b.environment),
      traitsEn: clean(e?.feature),
      traitsZh: toHant(clean(z?.feature)),
      effectEn: clean(e?.effect),
      effectZh: toHant(clean(z?.effect)),
      imageUrl: img(e) || img(z),              // EN print, 640px webp
      imageUrlZh: img(z),                      // Simplified Chinese print, 640px webp
      imageUrlLarge: img(e, 'xlarge') || img(z, 'xlarge'),
      imageUrlOriginal: e?.image?.url || null,
      langs: [e && 'en', z && 'zh-CN'].filter(Boolean),
      officialId: { en: e?.id || null, zh: z?.id || null },
    });
  }
}

// 官方卡表漏咗、但卡店有賣嘅版本（例如 BP01 RUSH POINT 異圖 MR／SEC）：data/extra-prints.json
// 每項 { number, rarity, base }：複製 base 稀有度嗰張嘅資料，圖片暫用 base 嘅圖，並標記 unofficial。
import { readFileSync as _read } from 'node:fs';
let extras = [];
try { extras = JSON.parse(_read(new URL('../data/extra-prints.json', import.meta.url), 'utf8')); } catch {}
for (const x of extras) {
  const id = `${x.number}_${x.rarity}`;
  if (result.some((c) => c.id === id)) { console.log('extra already official, skip:', id); continue; }
  const base = result.find((c) => c.number === x.number && c.rarity === x.base);
  if (!base) { console.log('extra base not found:', x); continue; }
  result.push({ ...base, id, rarity: x.rarity, variant: 1, officialId: { en: null, zh: null }, unofficial: true });
}
console.log('extra prints added:', extras.length);

const setOrder = Object.fromEntries(productsEn.list.map((x, i) => [clean(x.series), -(x.start_time || 0)]));
const rarOrder = ['C', 'R', 'SR', 'UR', 'MR', 'SEC', 'GR', 'HR', 'PR', 'ER', 'CR', 'TR'];
result.sort((a, b) =>
  (setOrder[a.set] ?? 0) - (setOrder[b.set] ?? 0) || a.set.localeCompare(b.set) ||
  a.number.localeCompare(b.number) || rarOrder.indexOf(a.rarity) - rarOrder.indexOf(b.rarity) || a.variant - b.variant);

writeFileSync(out, JSON.stringify(result, null, 1));
const counts = {};
for (const c of result) counts[c.set] = (counts[c.set] || 0) + 1;
console.log(`wrote ${result.length} prints (en ${cardsEn.length}, zh-CN ${cardsZh.length})`);
console.log('per set:', counts);
console.log('with nameZh:', result.filter((c) => c.nameZh).length, 'with nameEn:', result.filter((c) => c.nameEn).length);
if (mismatches.length) console.log('en/zh stat mismatches (check pairing):', mismatches);
