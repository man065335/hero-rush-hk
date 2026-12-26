// Overseas (non-HK) sources of Marvel Hero Rush (漫威超英擊戰) single-card prices.
// Node 18+ ESM, no deps. Same shape as hero-rush-hk/scripts/shops.mjs, plus country/currency.
//
// Each source: fetchListings() -> [{title, price, currency, inStock, url, imageUrl, sku?, lang?}]
//   price is in the source's ORIGINAL currency (see `currency`); convert with fetchFx().
// fetchFx() -> { HKD: 1, SGD: 5.8, ... }  meaning "HKD per 1 unit of that currency"
//   i.e. priceHKD = price * fx[currency].
//
// Run: node overseas.mjs                 (all enabled sources + FX)
//      node overseas.mjs kyo ruten fx    (subset by id; "fx" prints FX table)

import { pathToFileURL } from 'node:url';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Card number (e.g. BP01-001, SP01-090, LP01-005, SD05-001, PB01-001, EB01-013, TB01-001, CB01-...).
const CARD_NO = /\b(BP|SP|LP|SD|PB|EB|TB|CB)\d{2}-\d{3}/i;

async function get(url, { json = false, headers = {}, retries = 3 } = {}) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en;q=0.9,zh;q=0.8', ...headers } });
    if (res.ok) return json ? res.json() : res.text();
    if (i >= retries || ![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`${res.status} ${url}`);
    // Shopify answers 429 "local_rate_limited" without retry-after; back off progressively.
    await sleep(Number(res.headers.get('retry-after') || 10 * (i + 1)) * 1000);
  }
}

function guessLang(title, fallback = null) {
  if (/簡中|简中|簡體|简体|simplified/i.test(title)) return 'zh-CN';
  if (/繁中|繁體/i.test(title)) return 'zh-TW';
  if (/英文|\(EN\)|\bEN\b|english/i.test(title)) return 'en';
  return fallback;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// ---------- Shopify (force the shop's home currency; Shopify Markets otherwise geo-converts) ----------
async function shopifyCollection(host, handle, currency, country) {
  const all = [];
  for (let page = 1; page < 20; page++) {
    const j = await get(`https://${host}/collections/${handle}/products.json?limit=250&page=${page}&currency=${currency}&country=${country}`,
      { json: true, headers: { accept: 'application/json', cookie: `cart_currency=${currency}; localization=${country}` } });
    all.push(...j.products);
    if (j.products.length < 250) break;
    await sleep(1500);
  }
  return all;
}

function shopifyRows(host, products, currency, { keep = () => true, lang = null } = {}) {
  const out = [];
  for (const p of products) {
    if (!keep(p)) continue;
    for (const v of p.variants) {
      const title = p.variants.length > 1 ? `${p.title} [${v.title}]` : p.title;
      out.push({
        title, price: Number(v.price), currency, inStock: !!v.available,
        url: `https://${host}/products/${p.handle}`, imageUrl: (v.featured_image?.src || p.images?.[0]?.src) || null,
        sku: v.sku || null, lang: guessLang(title + ' ' + (p.tags || []).join(' '), lang),
      });
    }
  }
  return out;
}

// ---------- FX ----------
// open.er-api.com (ExchangeRate-API open access): free, no key, updated once a day; attribution required
// ("Rates By Exchange Rate API" link to https://www.exchangerate-api.com); rate-limited if polled too often
// (once per day/hour is fine). Covers TWD/PHP/IDR which frankfurter (ECB) lacks (no TWD).
export async function fetchFx(base = 'HKD') {
  const j = await get(`https://open.er-api.com/v6/latest/${base}`, { json: true });
  if (j.result !== 'success') throw new Error('FX fetch failed: ' + JSON.stringify(j).slice(0, 200));
  const want = ['HKD', 'SGD', 'MYR', 'TWD', 'PHP', 'USD', 'CNY', 'IDR', 'JPY', 'THB', 'EUR'];
  const fx = { _source: 'open.er-api.com', _updated: j.time_last_update_utc };
  for (const c of want) if (j.rates[c]) fx[c] = 1 / j.rates[c]; // rates[c] = units of c per 1 HKD -> invert
  fx.HKD = 1;
  return fx;
}

// ---------- Source registry ----------
export const overseas = [
  {
    id: 'kyo', name: 'Kyo Cards', country: 'SG', currency: 'SGD', url: 'https://kyocards.com', platform: 'Kyo Cards marketplace (JSON API)',
    // P2P marketplace (multiple sellers). card-queries returns the MHR catalogue (~890 cards, 5 requests of 200);
    // `price` = lowest ask in SGD (condition NM). Alt-art printings carry "(Alternate Art)" in the name.
    async fetchListings() {
      const out = [];
      for (let skip = 0; skip < 5000; skip += 200) {
        const j = await get(`https://kyocards.com/shopping-cards/v2/card-queries?productLine=MHR&productType=SING&order=low-to-high&take=200&skip=${skip}`,
          { json: true, headers: { accept: 'application/json' } });
        for (const c of j.data) {
          // Catalogue entries without an active listing come back with price 0 / listingQuantity 0: skip them.
          if (!(c.listingQuantity > 0 && Number(c.price) > 0)) continue;
          const rarity = String(c.rarity || '').replace(/\s*\(MHR\)\s*$/, '');
          out.push({
            title: `${c.name} [${c.number} ${rarity}]`,
            price: Number(c.price), currency: 'SGD', inStock: (c.listingQuantity || 0) > 0,
            url: `https://kyocards.com/en/cards/${c.id}`, imageUrl: c.imageUrl || null,
            sku: `${c.number}-${rarity}`,
            lang: c.languageCode === 'EN' ? 'en' : /CN|ZH/i.test(c.languageCode || '') ? 'zh-CN' : (c.languageCode || null),
          });
        }
        if (j.data.length < 200 || skip + 200 >= j.totalRecords) break;
        await sleep(1500);
      }
      return out;
    },
  },
  {
    id: 'hobbycollect', name: 'Hobby Collect', country: 'PH', currency: 'PHP', url: 'https://hobbycollect.co/singles/marvel', platform: 'Custom (JSON /api/singles, allowed in robots.txt)',
    // Philippine distributor "singles price guide" (prices they sell at). No per-card stock field for Marvel:
    // inStock = a price is listed (null price = not offered). Rarity uses suffixes like MR-C, SEC-RP, MR-RP.
    async fetchListings() {
      const out = [];
      for (let page = 1; page < 30; page++) {
        const j = await get(`https://hobbycollect.co/api/singles?game=marvel&page=${page}&pageSize=100`, { json: true });
        for (const c of j.items) {
          if (c.price == null) continue;
          out.push({
            title: `${c.name} ${c.card_number} ${c.rarity}`,
            price: Number(c.price), currency: 'PHP', inStock: true,
            url: 'https://hobbycollect.co/singles/marvel', imageUrl: c.image_url || null,
            sku: `${c.card_number}-${c.rarity}`, lang: 'en',
          });
        }
        if (page * j.pageSize >= j.total || j.items.length === 0) break;
        await sleep(1200);
      }
      return out;
    },
  },
  {
    id: 'imaginarium', name: 'The Imaginarium SG', country: 'SG', currency: 'SGD', url: 'https://theimaginariumsg.com/collections/marvel-hero-rush', platform: 'Shopify',
    // Title e.g. "Marvel Hero Rush BP01-110 R 「God of Lies」Loki", SKU "MHR-BP01-110-R".
    async fetchListings() {
      const host = 'theimaginariumsg.com';
      const ps = await shopifyCollection(host, 'marvel-hero-rush', 'SGD', 'SG');
      return shopifyRows(host, ps, 'SGD', { keep: (p) => /single/i.test(p.product_type) || CARD_NO.test(p.title), lang: 'en' })
        .filter((r) => CARD_NO.test(r.title + ' ' + (r.sku || '')));
    },
  },
  {
    id: 'spectre', name: 'Spectre', country: 'MY', currency: 'MYR', url: 'https://spectremy.com/collections/marvel-hero-rush-singles', platform: 'Shopify',
    // Title e.g. "[SP01] Phantom Strike - Ghost-Spider - HR" (NO card number in title);
    // card number + rarity are in the SKU: "MHR-SP01-022-HR-<id>". Matcher must read sku.
    async fetchListings() {
      const host = 'spectremy.com';
      const ps = await shopifyCollection(host, 'marvel-hero-rush-singles', 'MYR', 'MY');
      return shopifyRows(host, ps, 'MYR', { keep: (p) => /single/i.test(p.product_type), lang: 'en' })
        .filter((r) => CARD_NO.test(r.title + ' ' + (r.sku || '')));
    },
  },
  {
    id: 'secretbase', name: 'SecretBase TCG', country: 'MY', currency: 'MYR', url: 'https://www.secretbasetcg.com', platform: 'EasyStore',
    // No Hero Rush collection and no JSON API: product URLs from sitemap_products_*.xml, then each product page
    // (~230 pages, 2 at a time with pauses, ~2 min). Bulk products ("BP01 Single R Card") have one variant per
    // card number; variant prices in the embedded JSON are in sen (cents).
    heavy: true,
    async fetchListings() {
      const origin = 'https://www.secretbasetcg.com';
      const idx = await get(`${origin}/sitemap_products.xml`);
      const maps = [...idx.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      const urls = [];
      for (const m of maps) {
        const xml = await get(m);
        urls.push(...[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]).filter((u) => /marvel-hero-rush/i.test(u)));
        await sleep(700);
      }
      const rows = await mapLimit(urls, 2, async (url) => {
        await sleep(500);
        try {
          const html = await get(url);
          const atc = html.match(/data-addtocart='([^']+)'/);
          const name = decodeEntities(atc ? JSON.parse(atc[1]).name : (html.match(/<title>([^<]*)/) || [])[1] || '').trim();
          const vm = html.match(/var variants = (\[.*?\]);\s*\n/s);
          const variants = vm ? JSON.parse(vm[1]) : [];
          const img = (html.match(/<meta property="og:image" content="([^"]+)"/) || [])[1] || null;
          return variants.filter((v) => v.is_enabled !== false).map((v) => {
            const title = variants.length > 1 || v.title !== 'Default Title' ? `${name} [${v.title}]` : name;
            return {
              title, price: Number(v.price) / 100, currency: 'MYR',
              inStock: !!v.available && (v.infinite_stock || v.inventory_quantity > 0),
              url, imageUrl: v.featured_image?.src || img, sku: v.sku || null, lang: guessLang(title, 'en'),
            };
          });
        } catch (e) { return []; }
      });
      return rows.flat().filter((r) => CARD_NO.test(r.title));
    },
  },
  {
    id: 'ruten', name: '露天拍賣 Ruten', country: 'TW', currency: 'TWD', url: 'https://www.ruten.com.tw/find/?q=%E8%B6%85%E8%8B%B1%E6%93%8A%E6%88%B0', platform: 'Ruten public JSON (rtapi)',
    // Marketplace of many sellers. Search "超英擊戰" (~700 items; ~20% singles with card numbers), then product
    // details in batches of 50. Titles are free text, e.g. "APP STORE ~ 漫威：超英擊戰（MR）LP01-103 RUSH POINT".
    // Multi-spec items have a price range -> we use the minimum. Language mostly unstated.
    async fetchListings() {
      const q = encodeURIComponent('超英擊戰');
      const ids = [];
      for (let offset = 1; offset < 1500; offset += 100) {
        const s = await get(`https://rtapi.ruten.com.tw/api/search/v3/index.php/core/prod?q=${q}&type=direct&sort=rnk%2Fdc&offset=${offset}&limit=100`, { json: true });
        ids.push(...s.Rows.map((r) => r.Id));
        if (s.Rows.length < 100 || offset + 100 > s.TotalRows) break;
        await sleep(1500);
      }
      const out = [];
      for (let i = 0; i < ids.length; i += 50) {
        await sleep(1500);
        const prods = await get(`https://rtapi.ruten.com.tw/api/prod/v2/index.php/prod?id=${ids.slice(i, i + 50).join(',')}`, { json: true });
        for (const p of prods) {
          const title = (p.ProdName || '').trim();
          // Ruten titles sometimes write "BP-01-001"; normalise for the matcher.
          const norm = title.replace(/\b(BP|SP|LP|SD|PB|EB|TB|CB)-(\d{2})-(\d{3})/gi, '$1$2-$3');
          if (!CARD_NO.test(norm)) continue;
          const img = p.Image ? (p.Image.startsWith('http') ? p.Image : `https://gcs.rimg.com.tw${p.Image.startsWith('/') ? '' : '/'}${p.Image}`) : null;
          out.push({
            title: norm, price: Number(Array.isArray(p.PriceRange) ? Math.min(...p.PriceRange) : p.PriceRange),
            currency: p.Currency || 'TWD', inStock: (p.StockQty ?? 1) > 0,
            url: `https://www.ruten.com.tw/item/show?${p.ProdId}`, imageUrl: img, sku: null, lang: guessLang(title, null),
          });
        }
      }
      return out;
    },
  },
];

// ---------- runner ----------
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const want = process.argv.slice(2);
  if (!want.length || want.includes('fx')) {
    try { console.log('FX (HKD per 1 unit):', await fetchFx()); } catch (e) { console.log('FX FAILED:', e.message); }
  }
  for (const s of overseas.filter((s) => (want.length ? want.includes(s.id) : !s.disabled))) {
    const t0 = Date.now();
    try {
      const rows = await s.fetchListings();
      console.log(`\n== ${s.name} [${s.country} ${s.currency} ${s.platform}] ${rows.length} singles, in stock ${rows.filter((r) => r.inStock).length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      for (const r of rows.slice(0, 3)) console.log('  ', JSON.stringify(r));
    } catch (e) {
      console.log(`\n== ${s.name} FAILED: ${e.message}`);
    }
  }
}
