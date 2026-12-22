// 寶可夢卡表 → data/pokemon/cards.json
// 日文：日本官方卡牌網站（pokemon-card.com）。佢搜尋頁嘅「商品名」清單啱啱好係朱&紫同 MEGA 年代嘅產品，
//       逐款攞卡，再逐張開詳細頁攞卡號同稀有度（上次攞過嘅唔再攞）。
// 英文：TCGdex（https://tcgdex.dev，免費公開），1999 年起全部系列。舊日文卡：archive-ja.mjs。
// 日文同英文嘅卡號、系列唔同，所以每張卡有 lang，網站淨係顯示揀咗嗰個語言嘅卡。
// 執行：node scripts/games/pokemon/build-catalog.mjs [ja] [en]
// 日文詳細頁好慢咁攞（每 2 秒一張）；JA_CACHE=檔案 會每 50 張儲低一次，中途停咗下次由嗰度繼續；JA_MAX=數目 限制今次攞幾多張
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { RAR_JA } from './rarity-ja.mjs';

const root = new URL('../../../', import.meta.url);
const OUT = process.env.OUT ? new URL('file:///' + process.env.OUT.replace(/\\/g, '/')) : new URL('data/pokemon/cards.json', root);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; hk-card-price-site/1.0)' };
const want = process.argv.slice(2);
const doLang = (l) => !want.length || want.includes(l);
const old = await readFile(OUT, 'utf8').then(JSON.parse).catch(() => []);

async function get(url, json = true) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: UA }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) try { return await (json ? res.json() : res.text()); } catch (e) { if (i >= 3) throw e; } // 傳到一半斷線：再試
    if (res.status === 404) return null;
    if (res.status === 403) throw Object.assign(new Error(`${url}: HTTP 403`), { blocked: true }); // 人哋封咗就即刻停，唔好再試
    if (i >= 3) throw new Error(`${url}: HTTP ${res.status}`);
    await sleep(3000 * (i + 1));
  }
}
// 同時最多 n 個，每個請求之間停 gap 毫秒（唔好煩到人哋）
async function pool(items, n, gap, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); await sleep(gap); }
  }));
  return out;
}

// ---------- 日文 ----------
const PC = 'https://www.pokemon-card.com';
async function buildJa() {
  const page = await get(`${PC}/card-search/`, false);
  const all = [...page.matchAll(/\{ name: "pg", value: "([^"]+)", group: "[^"]*", label: "([^"]*)" \}/g)].map((m) => ({ pg: m[1], name: m[2].normalize('NFKC') }));
  // 只要擴充包、強化包、高級包同宣傳卡；預組、禮盒入面多數係重印卡，卡舖散卡都係賣擴充包嘅
  const products = all.filter((p) => /パック|プロモ/.test(p.name));
  if (all.length < 50) throw new Error(`only ${products.length} products on the official search page`);
  const CACHE = process.env.JA_CACHE;
  const cached = CACHE ? await readFile(CACHE, 'utf8').then(JSON.parse).catch(() => []) : [];
  const known = new Map([...old, ...cached].filter((c) => c.lang === 'ja').map((c) => [c.cid, c]));
  const saveCache = () => CACHE && writeFile(CACHE, JSON.stringify([...known.values()]));
  const LIST = CACHE && CACHE.replace(/\.json$/, '') + '.list.json';
  const listed = LIST ? new Map(await readFile(LIST, 'utf8').then(JSON.parse).catch(() => [])) : new Map(); // 產品 → 卡清單（今次行過就唔再攞）
  const seen = new Map(); // cardID → { product, thumb, name }
  for (const p of products) {
    if (listed.has(p.pg)) { for (const [id, v] of listed.get(p.pg)) if (!seen.has(id)) seen.set(id, { ...v, product: p }); continue; }
    const mine = [];
    for (let pageNo = 1; ; pageNo++) {
      const d = await get(`${PC}/card-search/resultAPI.php?keyword=&se_ta=&regulation_sidebar_form=all&pg=${encodeURIComponent(p.pg)}&illust=&sm_and_keyword=true&page=${pageNo}`);
      for (const c of d?.cardList || []) {
        mine.push([c.cardID, { thumb: c.cardThumbFile, name: c.cardNameViewText }]);
        if (!seen.has(c.cardID)) seen.set(c.cardID, { product: p, thumb: c.cardThumbFile, name: c.cardNameViewText });
      }
      await sleep(1500);
      if (!d || pageNo >= d.maxPage) break;
    }
    listed.set(p.pg, mine);
    if (LIST) await writeFile(LIST, JSON.stringify([...listed]));
  }
  const ids = [...seen.keys()];
  const todo = ids.filter((id) => !known.has(id)).slice(0, Number(process.env.JA_MAX) || Infinity);
  console.log(`ja: ${products.length} of ${all.length} products, ${ids.length} cards, ${todo.length} new`);
  const icons = new Map();
  let done = 0;
  for (const cid of todo) {
    const s = seen.get(cid);
    let html;
    try { html = await get(`${PC}/card-search/details.php/card/${cid}/regu/all`, false); } catch (e) {
      if (!e.blocked) throw e;
      console.log(`ja: blocked after ${done} cards — stopped, will continue next run`); break;
    }
    const sub = (html || '').match(/class="subtext[^"]*">([\s\S]*?)<\/div>/)?.[1] || '';
    const set = sub.match(/alt="([^"]+)"/)?.[1] || s.thumb.split('/').at(-2);
    const num = sub.replace(/<[^>]+>|&nbsp;/g, ' ').match(/([0-9A-Z-]+)\s*\/\s*([0-9A-Z-]+)/);
    const icon = sub.match(/rarity\/ic_rare_([a-z0-9_]+)\.gif/i)?.[1].toLowerCase() || ''; // MUR、ACE 嘅檔名係大寫
    icons.set(icon, (icons.get(icon) || 0) + 1);
    const key = !icon && /ACE SPECのカードは/.test(html || '') ? 'ace' : icon.replace(/_c$/, ''); // ACE SPEC 官網冇稀有度圖示
    known.set(cid, {
      id: `ja-${cid}`, cid, lang: 'ja', set, setName: s.product.name, pg: s.product.pg,
      number: num ? `${set}-${num[1]}` : `${set}-${cid}`, localId: num?.[1] || '', total: num?.[2] || '',
      rarity: RAR_JA[key] || (key ? key.toUpperCase() : ''), nameJa: s.name, nameZh: s.name, nameEn: '',
      dex: Number(html?.match(/<h4>No\.(\d+)/)?.[1]) || null,
      imageUrl: PC + s.thumb,
    });
    if (++done % 50 === 0) { await saveCache(); console.log(`ja: ${done}/${todo.length}`); }
    await sleep(2000);
  }
  await saveCache();
  if (icons.size) console.log('ja rarity icons:', Object.fromEntries(icons));
  // 新產品排先（官方清單本身係新到舊）
  const order = new Map(products.map((p, i) => [p.pg, /プロモ/.test(p.name) ? 1000 + i : i])); // 宣傳卡排最尾
  // 未攞到詳細資料（卡號、稀有度）嘅卡今次唔放入，下次再攞
  const now = ids.filter((id) => known.has(id)).map((id) => known.get(id)).sort((a, b) => order.get(a.pg) - order.get(b.pg) || a.localId.localeCompare(b.localId, 'en', { numeric: true }));
  return [...now, ...old.filter((c) => c.lang === 'ja' && !seen.has(c.cid))]; // 舊系列（archive-ja.mjs）照留
}

// ---------- 英文 ----------
const TD = 'https://api.tcgdex.net/v2/en';
const SKIP_SERIES = ['tcgp']; // Pokémon TCG Pocket 係手機遊戲，冇實體卡
const RAR_EN = {
  'Common': 'C', 'Uncommon': 'U', 'Rare': 'R', 'Rare Holo': 'R', 'Holo Rare': 'R', 'Double rare': 'DR', 'Triple Rare': 'TR',
  'Illustration rare': 'IR', 'Special illustration rare': 'SIR', 'Ultra Rare': 'UR', 'Hyper rare': 'HR', 'Secret Rare': 'SR',
  'ACE SPEC Rare': 'ACE', 'Shiny rare': 'SHR', 'Shiny Ultra Rare': 'SUR', 'Radiant Rare': 'RAD', 'Promo': 'PR', 'Black White Rare': 'BWR',
  'Mega Hyper Rare': 'MHR', 'Mega Attack Rare': 'MAR', 'None': '',
};
async function buildEn() {
  const sets = [];
  for (const { id: s } of (await get(`${TD}/series`)).filter((x) => !SKIP_SERIES.includes(x.id))) sets.push(...((await get(`${TD}/series/${s}`))?.sets || []));
  const details = (await pool(sets, 3, 200, (s) => get(`${TD}/sets/${encodeURIComponent(s.id)}`))).filter(Boolean);
  details.sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
  const list = details.flatMap((s) => (s.cards || []).map((c) => ({ s, c })));
  console.log(`en: ${details.length} sets, ${list.length} cards`);
  const rars = new Map();
  // 攞過嘅卡唔再逐張問；EN_CACHE=檔案 會每 500 張儲低一次，中途停咗下次由嗰度繼續
  const CACHE = process.env.EN_CACHE, cached = CACHE ? await readFile(CACHE, 'utf8').then(JSON.parse).catch(() => []) : [];
  const known = new Map([...old, ...cached].filter((c) => c.lang === 'en' && 'tp' in c).map((c) => [c.tid, c]));
  let done = 0;
  const cards = await pool(list.filter(({ c }) => !known.has(c.id)), 3, 120, async ({ s, c }) => {
    if (++done % 500 === 0) { console.log(`en: ${done}`); if (CACHE) await writeFile(CACHE, JSON.stringify([...known.values()])); }
    const d = (await get(`${TD}/cards/${encodeURIComponent(c.id)}`)) || {};
    rars.set(d.rarity, (rars.get(d.rarity) || 0) + 1);
    const code = s.id.toUpperCase();
    const tp = Object.values(d.pricing?.tcgplayer || {}).find((v) => v?.productId)?.productId || null; // 每日價錢用：TCGplayer、Cardmarket 產品編號
    const card = {
      id: `en-${c.id}`.replace(/[^\w-]/g, '-'), tid: c.id, lang: 'en', set: code, setName: s.name,
      number: `${code}-${c.localId}`, localId: c.localId, total: s.cardCount?.official ? String(s.cardCount.official).padStart(3, '0') : '',
      rarity: d.rarity in RAR_EN ? RAR_EN[d.rarity] : (d.rarity || ''), nameEn: c.name, nameZh: '', nameJa: '',
      dex: d.dexId?.[0] || null, tp, cm: d.pricing?.cardmarket?.idProduct || null,
      imageUrl: c.image ? `${c.image}/high.webp` : '',
    };
    known.set(c.id, card);
    return card;
  });
  if (CACHE) await writeFile(CACHE, JSON.stringify([...known.values()]));
  console.log('en rarities:', Object.fromEntries(rars));
  console.log(`en: ${cards.length} new`);
  return list.map(({ c }) => known.get(c.id)).filter(Boolean);
}

const ja = doLang('ja') ? await buildJa() : old.filter((c) => c.lang === 'ja');
const en = doLang('en') ? await buildEn() : old.filter((c) => c.lang === 'en');
await mkdir(new URL('data/pokemon/', root), { recursive: true });
await writeFile(OUT, JSON.stringify([...ja, ...en]));
console.log(`cards.json: ${ja.length} ja + ${en.length} en, ${[...ja, ...en].filter((c) => !c.imageUrl).length} without image`);
