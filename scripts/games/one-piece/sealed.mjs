// One Piece 每一彈嘅原盒（box）、單包（pack）同預組（deck）價錢 → data/one-piece/sealed.json
// 由 update-prices.mjs 呼叫；單獨試：node scripts/games/one-piece/sealed.mjs（只印結果，唔寫檔）
// 規則：
//   1. 香港舖標題多數冇寫日文定繁中：冇寫就唔標語言，日文同繁中兩邊都顯示；有寫就只放喺嗰個語言。
//   2. 英文版價錢差好遠，所以只放寫明英文嘅，另加 TCGCSV（TCGplayer 每日公開價）做海外參考。
//   3. 唔收原箱、訂單、保單、卡套、鐵盒、禮盒、套裝、雜誌、Full set 同單卡。
// sets = 日文版嗰份，俾 0.8.1 或之前嘅 App 用（佢哋唔識讀 byLang）。
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { tcgcsv, shopage, shoplineCategory, shopifyCollection, overtimeSealed } from '../../shops.mjs';

const root = new URL('../../../', import.meta.url);
const LANGS = ['ja', 'tc', 'en'];
const SKIP_RE = /箱|訂單|予訂|预订|預訂|預售|保單|pre-?order|卡套|sleeve|卡盒|鐵盒|迷你罐|\btin\b|禮盒|套裝|collection\s*(set|vol)|雜誌|magazine|full\s*set|卡墊|playmat|don!!|promo\s*pack|應募|空炮|吉盒|PSA|鑑定|single/i;
const CODE_RE = /(?<![A-Z0-9])(OP|EB|PRB|ST)\s*-?\s*(\d{2})(?!\d)(?!\s*-\s*\d{3})/i;
const norm = (s) => String(s).replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();

// ACard 有啲單卡標題冇寫齊卡號（例如「PRB02 - 馬可 - SR+」），所以一定要寫明係補充包、原盒或者預組先收
const SEALED_RE = /補充|补充|原盒|booster|\bbox\b|display|ブースター|牌組|卡組|\bdeck\b|デッキ/i;
const SINGLE_RE = /(OP|EB|PRB|ST)\s*-?\s*\d{2}\s*-\s*\d{3}|\bP\s*-\s*\d{3}/i;

function setOf(title, decks) {
  if (!SEALED_RE.test(title) || SINGLE_RE.test(title)) return null;
  const m = title.replace(/PRB\s*-?\s*/i, 'PRB').replace(/OP\s*-\s*(?=PRB|EB)/i, '').match(CODE_RE);
  if (m) return `${m[1].toUpperCase()}${m[2]}`;
  // ACard 有啲預組冇寫編號：成個預組名一樣先算（例如「起始牌組 (藍) 巴其」= ST25）
  const name = title.match(/起始牌組.*$/)?.[0];
  return (name && decks.get(norm(name))) || null;
}
function langOf(t) {
  if (/日文|日版|日本版/.test(t)) return 'ja';
  if (/繁中|中文版|繁體/.test(t)) return 'tc';
  if (/英文|英版|\bEN\b|english/i.test(t)) return 'en';
  return null;
}
// 盒同包價錢差成 20 倍，睇價錢最準；中間嗰段分唔到就唔要
const typeOf = (set, lang, price) => (set.startsWith('ST') ? (price <= 1500 ? 'deck' : null)
  : lang === 'en' ? (price >= 600 ? 'box' : price <= 300 ? 'pack' : null) : price >= 200 ? 'box' : price <= 100 ? 'pack' : null);

const HK = [
  { id: 'championhall', name: 'Champion Hall TCG', url: 'https://www.championhalltcg.com',
    fetch: () => shopage('www.championhalltcg.com', (n) => /one\s*piece/i.test(n)) },
  { id: 'acard', name: 'ACard TCG', url: 'https://www.acardtcg.com',
    fetch: () => shoplineCategory('https://www.acardtcg.com', encodeURIComponent('海賊王')) },
  { id: 'overtime', name: 'OverTime TCG', url: 'https://ottcg.hk', fetch: overtimeSealed },
  { id: 'bg', name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com',
    fetch: async () => (await shopifyCollection('bgtcg.com', 'one-piece-products')).filter((p) => !/single/i.test(p.product_type)).flatMap((p) => p.variants.map((v) => ({
      title: p.variants.length > 1 ? `${p.title} — ${v.title}` : p.title, price: Number(v.price), inStock: !!v.available,
      imageUrl: v.featured_image?.src || p.images?.[0]?.src || null }))) },
];

async function usPrices(sets, put, usd) {
  const J = (path) => tcgcsv(`tcgplayer/68/${path}`);
  let n = 0;
  for (const g of await J('groups')) {
    const m = String(g.abbreviation).match(/^(OP|EB|PRB|ST)-?(\d{2})(-EB\d{2})?$/); // 「OP15-EB04」英文版係同一盒，當 OP15
    const set = m && m[1] + m[2];
    if (!set || !sets.has(set)) continue;
    const products = (await J(`${g.groupId}/products`)).map((p) => {
      const t = p.name;
      if (/\bcase\b|display|set of|sleeved|bonus|release|pre-release|tournament|dash|don!!|double pack|promotion|revision|wave 1/i.test(t)) return null;
      const type = set.startsWith('ST') ? (/^(Starter|Ultra) Deck\b/.test(t) ? 'deck' : null) : /Box( \(Wave 2 - White\))?$/.test(t) ? 'box' : /Pack$/.test(t) ? 'pack' : null;
      return type && { ...p, type };
    }).filter(Boolean);
    if (!products.length) continue;
    const price = new Map((await J(`${g.groupId}/prices`)).map((x) => [x.productId, x.marketPrice]));
    for (const p of products) {
      const orig = price.get(p.productId);
      if (!(orig > 0)) continue;
      put('en', set, p.type, { title: p.name, shop: 'tcgplayer', price: Math.round(orig * usd * 10) / 10, inStock: true, region: 'overseas', cur: 'USD', orig, img: p.imageUrl?.replace('_200w', '_400w') || null });
      n++;
    }
  }
  if (!n) throw new Error('no products');
  return n;
}

// old = 上次 sealed.json：某個來源抓唔到（或者今次唔使抓）就沿用佢上次嘅價
export async function buildSealed(fx, old = null, skipHeavy = false) {
  const cards = JSON.parse(await readFile(new URL('data/one-piece/cards.json', root), 'utf8'));
  const sets = new Set(cards.map((c) => c.set));
  const decks = new Map(cards.filter((c) => c.set.startsWith('ST')).map((c) => [norm(c.setNameZh), c.set]));
  let byLang = { ja: {}, tc: {}, en: {} };
  const report = [];
  const put = (lang, set, type, o) => { const s = (byLang[lang][set] ||= { box: [], pack: [], img: null }); (s[type] ||= []).push(o); };
  const keepOld = (shop, why) => {
    let n = 0;
    for (const lang of LANGS) for (const [set, s] of Object.entries(old?.byLang?.[lang] || {})) for (const type of ['box', 'pack', 'deck']) for (const o of s[type] || []) {
      if (o.shop === shop) { put(lang, set, type, { ...o, stale: true, img: s.img }); n++; }
    }
    report.push(`sealed ${shop}: ${why} — kept ${n} old`);
  };
  let usAt = old?.usAt || null; // TCGCSV 上次嘅更新時間：佢一日更新一次，冇更新就唔再攞
  if (skipHeavy) keepOld('tcgplayer', 'skipped (heavy)');
  else try {
    if (!fx.USD) throw new Error('no USD rate');
    const stamp = await tcgcsv('last-updated.txt');
    if (stamp === usAt) keepOld('tcgplayer', 'no update since last run');
    else { report.push(`sealed tcgplayer: ${await usPrices(sets, put, fx.USD)} prices`); usAt = stamp; }
  } catch (e) { byLang = { ja: {}, tc: {}, en: {} }; keepOld('tcgplayer', `FAILED (${e.message})`); }

  for (const shop of HK) {
    try {
      const rows = await shop.fetch();
      let n = 0;
      for (const { title: raw, price, inStock, imageUrl } of rows) {
        const title = String(raw || '');
        if (SKIP_RE.test(title) || !(price > 0 && price < 99999) || price === 9999) continue;
        const set = setOf(title, decks), lang = langOf(title), type = set && sets.has(set) && typeOf(set, lang, price);
        if (!type) continue;
        for (const l of lang ? [lang] : ['ja', 'tc']) put(l, set, type, { title, shop: shop.id, price, inStock: !!inStock, ...(lang ? { lang } : {}), img: imageUrl || null });
        n++;
      }
      report.push(`sealed ${shop.id}: ${rows.length} products, ${n} kept`);
    } catch (e) { keepOld(shop.id, `FAILED (${e.message})`); }
  }
  const clean = ({ img, ...o }) => o;
  for (const lang of LANGS) for (const [id, s] of Object.entries(byLang[lang])) {
    // 官方規格：補充包同特殊補充包每盒 24 包；高級補充包（PRB）日文 10 包、英文 20 包，繁中未核實就唔計
    s.packsPerBox = !s.box.length || id.startsWith('ST') ? null : id.startsWith('PRB') ? { ja: 10, en: 20 }[lang] ?? null : 24;
    s.img = [...s.box, ...(s.deck || []), ...s.pack].find((o) => o.img)?.img || null;
    for (const t of ['box', 'pack', 'deck']) if (s[t]) s[t] = s[t].map(clean).sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
  }
  return { data: { updatedAt: new Date().toISOString(), usAt, shops: { ...Object.fromEntries(HK.map((s) => [s.id, { name: s.name, url: s.url }])), tcgplayer: { name: 'TCGplayer', url: 'https://www.tcgplayer.com', country: '美國' } }, byLang, sets: byLang.ja }, report };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { fetchFx } = await import('../../overseas.mjs');
  const { data, report } = await buildSealed(await fetchFx());
  console.log(report.join('\n'));
  for (const lang of LANGS) for (const [id, s] of Object.entries(data.byLang[lang]).sort()) {
    console.log(`== ${lang} ${id} (${s.packsPerBox ?? '?'} 包/盒) ${s.img ? '' : 'NO IMG'}`);
    for (const t of ['box', 'deck', 'pack']) for (const o of s[t] || []) console.log(`  ${t} ${o.shop} $${o.price} ${o.inStock ? 'in' : 'out'} ${o.lang ?? '-'} | ${o.title}`);
  }
}
