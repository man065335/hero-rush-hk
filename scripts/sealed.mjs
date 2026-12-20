// 每一彈嘅原盒（box）同單包（pack）價錢。由 update-prices.mjs 呼叫，寫入 data/sealed.json。
// 單獨試：node scripts/sealed.mjs   （只印結果，唔寫檔）
//
// 分類規則（卡舖標題好亂，所以分幾步）：
//   1. 收 Hero Rush 補充包系列（BP／SP／LP／EB／CB／TB）同預組（SD，一副 = deck），唔收卡套、卡墊、Case。
//      冇寫明係邊副嘅預組（例如 "Starter Deck"）同「空炮」唔收。
//   2. 「訂單／預訂／pre-order」通常係訂金或者未定價，唔收；「First Edition」價錢差好遠，唔收。
//   3. 標題有「原盒／盒裝／box／(20包)」= 盒；有「pack／包」而冇盒字眼 = 包。
//   4. 兩樣都冇講：同一彈其他卡舖嘅盒價比較，夠 40% 當盒，否則當包；冇得比就按價錢大概估。
import { pathToFileURL } from 'node:url';
import { get, sleep, shopifyCollection, shoplineCategory, shopage, guessLang } from './shops.mjs';

// 標題入面嘅系列名 → 彈號（有啲卡舖彈號寫錯，例如 "LP-01 Era of Spiders" 其實係 SP01，所以名優先）
const SET_NAMES = [
  // 預組名（避免 "SD05-06" 呢類組合標題）
  [/\bSD-?0?1\b.*reality|reality.*\bSD-?0?1\b/i, 'SD01'],
  [/era of spiders|蜘蛛紀元|蜘蛛纪元/i, 'SP01'],
  [/spider sense|蜘蛛感應|蜘蛛感应/i, 'LP01'],
  [/doomsday|毀滅日|毁灭日/i, 'BP02'],
  [/avengers|復仇者聯盟|复仇者联盟/i, 'BP01'],
  [/destined convergence|命運相會|命运相会/i, 'CB01'],
];
const SET_RE = /\b(BP|SP|LP|EB|CB|TB|SD)\s*-?\s*0?(\d{1,2})\b/i;
const BOX_RE = /原盒|盒裝|盒装|booster box|collector box|\bbox\b|\(\s*\d+\s*包\s*\)/i;
const PACK_RE = /\bpack\b|單包|单包|補充包|补充包|寶藏包|宝藏包|\b1\s*包/i;
const SKIP_RE = /訂單|预订|預訂|pre-?order|first edition|\bcase\b|sleeve|卡套|playmat|卡墊|deck box|空炮/i;

function setOf(title) {
  for (const [re, set] of SET_NAMES) if (re.test(title)) return set;
  const m = title.match(SET_RE);
  return m ? `${m[1].toUpperCase()}${m[2].padStart(2, '0')}` : null;
}
function typeOf(title, set) {
  if (set.startsWith('SD')) return 'deck';
  if (BOX_RE.test(title)) return 'box';
  if (PACK_RE.test(title)) return 'pack';
  return null;
}
const packsIn = (title) => Number((title.match(/\(\s*(\d+)\s*包\s*\)|(\d+)\s*packs?\b/i) || []).slice(1).find(Boolean)) || null;

// ---------- 每間卡舖：[{ title, price, inStock, lang? }]，價錢係該店貨幣 ----------
async function shopifySealed(host, handle, currency, country, keep) {
  const out = [];
  for (let page = 1; page < 10; page++) {
    const j = await get(`https://${host}/collections/${handle}/products.json?limit=250&page=${page}&currency=${currency}&country=${country}`,
      { json: true, headers: { accept: 'application/json' } });
    for (const p of j.products) {
      if (!keep(p)) continue;
      const v = p.variants.find((x) => x.available) || p.variants[0];
      out.push({ title: p.title, price: Number(v.price), inStock: p.variants.some((x) => x.available), imageUrl: p.images?.[0]?.src || null });
    }
    if (j.products.length < 250) break;
    await sleep(800);
  }
  return out;
}

export const SEALED_SOURCES = [
  { id: 'acard', region: 'hk', currency: 'HKD',
    fetch: async () => [
      ...await shoplineCategory('https://www.acardtcg.com', 'marvel-herorush-booster-sealed-box'),
      ...await shoplineCategory('https://www.acardtcg.com', 'marvel-herorush-starterdeck'),
    ].filter((r) => /hero rush|MHR/i.test(r.title)) },
  { id: 'bg', region: 'hk', currency: 'HKD',
    fetch: async () => (await shopifyCollection('bgtcg.com', 'products-marvel-hero-rush'))
      .filter((p) => !/single/i.test(p.product_type))
      .flatMap((p) => p.variants.map((v) => ({
        title: p.variants.length > 1 ? `${v.title} — ${p.title}` : p.title, price: Number(v.price), inStock: !!v.available,
        imageUrl: (v.featured_image?.src || p.images?.[0]?.src) || null,
      }))) },
  { id: 'championhall', region: 'hk', currency: 'HKD',
    fetch: async () => (await shopage('www.championhalltcg.com', (n) => /marvel|hero rush|超英/i.test(n))).filter((r) => /hero rush/i.test(r.title)) },
  { id: 'cardslash', region: 'hk', currency: 'HKD',
    fetch: async () => (await shopage('www.cardslash.com.hk', (n) => /marvel|hero rush|超英/i.test(n))).filter((r) => /hero rush/i.test(r.title)) },
  { id: 'imaginarium', region: 'overseas', currency: 'SGD',
    fetch: () => shopifySealed('theimaginariumsg.com', 'marvel-hero-rush', 'SGD', 'SG', (p) => /booster|box|pack/i.test(p.product_type + ' ' + p.title) && !/single/i.test(p.product_type)) },
  { id: 'spectre', region: 'overseas', currency: 'MYR',
    fetch: () => shopifySealed('spectremy.com', 'marvel-hero-rush-sealed', 'MYR', 'MY', () => true) },
];

// fx: { HKD: 1, SGD: 5.8, ... } = 每 1 單位外幣值幾多港幣。old = 上次 sealed.json（抓唔到就沿用）
export async function buildSealed(fx, old = null) {
  const raw = []; // { set, type|null, title, priceHKD, ... }
  const report = [];
  for (const src of SEALED_SOURCES) {
    try {
      const rows = await src.fetch();
      let n = 0;
      for (const r of rows) {
        const title = String(r.title || '');
        if (SKIP_RE.test(title)) continue;
        const set = setOf(title);
        if (set && set.startsWith('SD') && /SD-?\s*0?\d+\s*[-~～至]\s*(SD)?-?\s*0?\d+/i.test(title.split(' — ')[0])) continue; // "SD05-06" 合併標題分唔到邊副
        if (!set) continue;
        const orig = Number(r.price), rate = fx[src.currency];
        if (!(orig > 0 && orig < 99999) || !rate) continue;
        const lang = (r.lang || guessLang(title, 'en')) === 'zh-CN' ? 'zh' : 'en';
        raw.push({ set, type: typeOf(title, set), title, shop: src.id, price: Math.round(orig * rate * 10) / 10, inStock: !!r.inStock, lang, img: r.imageUrl || null,
          ...(src.region === 'overseas' ? { region: 'overseas', cur: src.currency, orig } : {}), packs: packsIn(title) });
        n++;
      }
      report.push(`sealed ${src.id}: ${rows.length} products, ${n} kept`);
    } catch (e) {
      const kept = [];
      for (const [set, s] of Object.entries(old?.sets || {})) for (const type of ['box', 'pack', 'deck']) for (const o of s[type] || []) if (o.shop === src.id) kept.push({ ...o, set, type, stale: true });
      raw.push(...kept);
      report.push(`sealed ${src.id}: FAILED (${e.message}) — kept ${kept.length} old`);
    }
  }
  // 未知盒定包：同一彈已知盒價比較
  const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
  const boxRef = {};
  for (const r of raw) if (r.type === 'box') (boxRef[r.set] ||= []).push(r.price);
  for (const r of raw) {
    if (r.type) continue;
    const ref = median(boxRef[r.set] || []);
    r.type = ref ? (r.price >= ref * 0.4 ? 'box' : 'pack') : r.price >= 100 ? 'box' : r.price <= 40 ? 'pack' : null;
  }
  // 包價唔應該貴過盒價嘅五分一（防標題寫錯）
  const sets = {};
  for (const r of raw) {
    if (!r.type) continue;
    const ref = median(boxRef[r.set] || []);
    if (r.type === 'pack' && ref && r.price > ref / 5) continue;
    const s = (sets[r.set] ||= { box: [], pack: [], deck: [], packsPerBox: null });
    if (r.packs && r.type === 'box') s.packsPerBox = r.packs;
    const { set, type, packs, ...o } = r;
    s[type].push(o);
  }
  const DEFAULT_PACKS = { BP: 20, SP: 20, LP: 30 };
  for (const [id, s] of Object.entries(sets)) {
    for (const t of ['box', 'pack', 'deck']) s[t].sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
    if (!s.deck.length) delete s.deck;
    s.packsPerBox ??= DEFAULT_PACKS[id.slice(0, 2)] ?? null;
    // 盒圖：原盒產品相，按 IMG_PREF 次序揀（ACard 嘅相係正面盒相；BG 部分係單包相）
    const IMG_PREF = ['acard', 'imaginarium', 'spectre', 'championhall', 'cardslash', 'bg'];
    const pick = (list) => list.filter((o) => o.img).sort((x, y) => IMG_PREF.indexOf(x.shop) - IMG_PREF.indexOf(y.shop))[0];
    s.img = (pick(s.box) || pick(s.deck || []) || pick(s.pack))?.img || null;
    for (const t of ['box', 'pack', 'deck']) for (const o of s[t] || []) delete o.img;
  }
  return { data: { updatedAt: new Date().toISOString(), sets }, report };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { fetchFx } = await import('./overseas.mjs');
  const { data, report } = await buildSealed(await fetchFx());
  console.log(report.join('\n'));
  for (const [set, s] of Object.entries(data.sets).sort()) {
    console.log(`\n${set}  (packs/box: ${s.packsPerBox ?? '?'})`);
    for (const t of ['box', 'pack', 'deck']) for (const o of s[t] || []) console.log(`  ${t.padEnd(4)} ${String(o.price).padStart(7)} ${o.inStock ? 'Y' : 'N'} ${o.lang} ${o.shop.padEnd(12)} ${o.title}`);
  }
}
