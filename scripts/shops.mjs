// Hong Kong shops selling Marvel Hero Rush (超英擊戰) single cards.
// Node 18+ ESM, no deps. Each shop: fetchListings() -> [{title, price, inStock, url, imageUrl, lang, sku?}]
// Run: node shops.mjs            (all shops)
//      node shops.mjs acard bg   (subset by id)

import { pathToFileURL } from 'node:url';
import { unpackCards } from './pack.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Card-number pattern used to keep singles and drop sealed product (boxes, decks, sleeves).
const CARD_NO = /\b(BP|SP|LP|SD|PB|PR)\d{2}-\d{3}/i;

async function get(url, { json = false, headers = {}, retries = 2 } = {}) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'zh-HK,zh;q=0.9,en;q=0.8', ...headers } });
    if (res.ok) try { return await (json ? res.json() : res.text()); } catch (e) { if (i >= retries) throw e; await sleep(5000); continue; } // 傳到一半斷線：再試
    if (i >= retries || ![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`${res.status} ${url}`);
    await sleep(Number(res.headers.get('retry-after') || 5) * 1000);
  }
}

function guessLang(title, fallback = null) {
  if (/簡中|简中|簡體|简体|simplified/i.test(title)) return 'zh-CN';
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

// ---------- Shopify ----------
// IMPORTANT: Shopify Markets returns prices in the visitor's geo currency (e.g. TWD/USD on CI runners).
// Force HKD with ?currency=HKD&country=HK.
async function shopifyCollection(host, handle, gap = 1000) {
  const all = [];
  for (let page = 1; ; page++) {
    const j = await get(`https://${host}/collections/${handle}/products.json?limit=250&page=${page}&currency=HKD&country=HK`,
      { json: true, headers: { accept: 'application/json', cookie: 'cart_currency=HKD; localization=HK' } });
    all.push(...j.products);
    if (j.products.length < 250) break;
    await sleep(gap);
  }
  return all;
}

// ---------- 皇巢 Beehive（Shopify，單卡逐彈一個分類，全部日文版） ----------
// handles：分類名；skip：唔配嘅標題（超級異畫、再版異畫等，配唔準寧願唔要）
// 由卡表搵出有邊幾彈（例如 GD01…GD06），新彈出咗唔使改程式
async function setsOf(game, re) {
  const { readFile } = await import('node:fs/promises');
  const cards = unpackCards(JSON.parse(await readFile(new URL(`../data/${game}/cards.json`, import.meta.url), 'utf8')));
  return [...new Set(cards.map((c) => c.set).filter((s) => re.test(s)))].sort();
}
async function beehive(handles, skip) {
  const out = [];
  for (const h of handles) {
    for (const p of await shopifyCollection('beehivetcg.com', h)) {
      if (skip.test(p.title) || /PSA|BGS|CGC|鑑定/i.test(p.title)) continue;
      out.push({
        title: p.title, price: Number(p.variants[0]?.price), inStock: p.variants.some((v) => v.available),
        url: `https://beehivetcg.com/products/${p.handle}`, imageUrl: p.images?.[0]?.src || null, lang: 'ja',
      });
    }
    await sleep(1500);
  }
  return out;
}

// ---------- TCGCSV（TCGplayer 每日公開價）----------
// 佢嘅規則（tcgcsv.com/docs）：用自己嘅 User-Agent、每個請求停 100ms 以上、每日最多同步一次、先睇 last-updated.txt 有冇更新
const csvSeen = new Map(); // 同一次執行入面問過嘅唔再問
async function tcgcsv(path) {
  const txt = path.endsWith('.txt');
  if (csvSeen.has(path)) return csvSeen.get(path);
  const r = await get(`https://tcgcsv.com/${path}`, { json: !txt, headers: { 'user-agent': 'hk-card-price-site/1.0' } });
  await sleep(150);
  const out = txt ? r.trim() : r.results;
  if (!path.endsWith('/products')) csvSeen.set(path, out); // 貨品清單好大份，唔存
  return out;
}

// ---------- OverTime TCG 原盒分類（Storeberry，全部遊戲撈埋，得幾版）。佢好多缺貨品仲標住舊價，所以只要有貨嘅 ----------
async function overtimeSealed() {
  const rows = [];
  for (let page = 1; page < 15; page++) {
    const items = (await get(`https://ottcg.hk/categories/13/sealed-products?lang=zh-HK&page=${page}`)).split('<div class="grid-item">').slice(1);
    for (const b of items) {
      const title = (b.match(/class="product_name"[^>]*title="([^"]*)"/) || [])[1];
      const price = Number((b.match(/sale-price">\s*<span class="presentment">HKD \$([\d,.]+)/) || [])[1]?.replace(/,/g, ''));
      if (title && !/out_of_stock_tag/.test(b)) rows.push({ title: decodeEntities(title), price, inStock: true, imageUrl: (b.match(/data-src="([^"]+)"/) || [])[1] || null });
    }
    if (items.length < 24) break;
    await sleep(800);
  }
  return rows;
}

// ---------- Shopline (classic, server-rendered category pages) ----------
function parseShoplineCategoryHtml(html, origin) {
  const rows = [];
  for (const chunk of html.split('<product-item').slice(1)) {
    const block = chunk.split('</product-item>')[0];
    const title = (block.match(/class="title text-primary-color[^>]*>([^<]*)/) || [])[1]?.trim();
    if (!title) continue;
    const href = (block.match(/<a\s+href="([^"]+)"/) || [])[1];
    // sale price if present, else regular price
    const sale = block.match(/price-sale[^>]*>\s*HK\$([\d,.]+)/);
    const reg = block.match(/sl-price[^>]*>\s*HK\$([\d,.]+)/);
    const price = Number((sale || reg || [])[1]?.replace(/,/g, ''));
    const img = (block.match(/data-srcset="([^"\s?]+)/) || [])[1];
    rows.push({
      title: decodeEntities(title),
      price: Number.isFinite(price) ? price : null,
      inStock: !/sold-out-item/.test(block),
      url: href?.startsWith('http') ? href : origin + href,
      imageUrl: img || null,
    });
  }
  return rows;
}
const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function shoplineCategory(origin, slug) {
  const rows = [];
  for (let page = 1; page < 120; page++) {
    const html = await get(`${origin}/categories/${slug}?page=${page}&limit=72`);
    const got = parseShoplineCategoryHtml(html, origin);
    rows.push(...got);
    if (got.length < 72) break;
    await sleep(800);
  }
  return rows;
}

// ---------- Shopage (SPA; public JSON API at init-api.shopage.org) ----------
const SHOPAGE_API = 'https://init-api.shopage.org';
async function shopage(domain, categoryFilter) {
  const info = (await get(`${SHOPAGE_API}/shop/v1/buyer/?check=${domain}`, { json: true })).results;
  const shopId = info.shop.shop_id;
  const cats = info.category.filter((c) => categoryFilter(c.lang_data?.name || '')).map((c) => c.category_id);
  if (!cats.length) return [];
  // 間舖公告話暫停網上賣散卡（例如 TOP3 由 2026-05-01 起）：價錢照收做參考，但當缺貨，解除公告就自動恢復
  const paused = /散卡[^。]{0,12}(?:暫停|停止|暂停)/.test(JSON.stringify(info));
  const all = [];
  for (let page = 1; page < 20; page++) { // 每頁最多 2,000 件，大舖要攞幾頁
    const j = await get(`${SHOPAGE_API}/product/v1/buyer/?shop=${shopId}&category=${cats.join(',')}&page=${page}&psize=2000`, { json: true });
    all.push(...j.results);
    if (j.results.length < 2000 || all.length >= j.count) break;
    await sleep(1000);
  }
  return all.map((p) => {
    const qtys = (p.product_options || []).map((o) => o.quantity);
    // quantity -1 = not tracked (treated as in stock); 0 = sold out. is_in_stock is NOT reliable.
    const inStock = !paused && !!p.availability && (qtys.length === 0 || qtys.some((q) => q === -1 || q > 0));
    return {
      title: p.title,
      price: Number(p.display_price ?? p.price),
      inStock,
      url: `https://${domain}/product/${p.product_id}`,
      imageUrl: p.product_images?.[0]?.high_resolution || null,
      sku: p.code || null,
    };
  });
}

// ---------- ThePlace (HKTV mall-of-shops; product pages SSR, category pages client-side) ----------
async function thePlaceStore(storeCode) {
  const xml = await get(`https://www.theplace.shop/sitemap-${storeCode}-0.xml`);
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    .filter((u) => new RegExp(`/p/${storeCode}_S_(BP|SP|LP|SD|PB)\\d{2}-\\d{3}`, 'i').test(u));
  const rows = await mapLimit(urls, 4, async (url) => {
    try {
      const html = await get(url);
      const meta = (n) => (html.match(new RegExp(`<meta (?:name|property)="${n}" content="([^"]*)"`)) || [])[1];
      const title = decodeEntities(meta('og:product:name') || '');
      const skuId = url.split('/p/')[1];
      const qty = html.match(new RegExp(`\\\\"storeSkuId\\\\":\\\\"${skuId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\\\",\\\\"quantity\\\\":(-?\\d+)`));
      const avail = html.match(/\\"isAvailable\\":(true|false)/);
      const price = Number(meta('product:sale_price:amount') || meta('og:price:amount'));
      return {
        title, price, url,
        inStock: (qty ? Number(qty[1]) > 0 : true) && (avail ? avail[1] === 'true' : true),
        imageUrl: meta('og:image') || null,
        sku: skuId,
      };
    } catch (e) { return null; }
  });
  // Same store also sells Ultraman / Palworld BP01-xxx singles (Japanese titles). Hero Rush titles use 「」 + English names.
  return rows.filter((r) => r && /「/.test(r.title) && !/[぀-ヿ]/.test(r.title));
}

// ---------- Shop registry ----------
export const shops = [
  {
    id: 'acard', name: 'ACard TCG', nameZh: 'ACard TCG', url: 'https://www.acardtcg.com', platform: 'Shopline',
    async fetchListings() {
      // "Marvel Hero Rush 超英擊戰 (EN) 單卡專區" (parent of BP01 / SP01 / LP01 / SD / PB singles)
      const rows = await shoplineCategory('https://www.acardtcg.com', 'marvel-hero-rush-single-card');
      return rows.filter((r) => CARD_NO.test(r.title)).map((r) => ({ ...r, lang: guessLang(r.title, 'en') }));
    },
  },
  {
    id: 'bg', name: 'BATTLEGROUND (BG TCG)', nameZh: 'BG TCG 觀塘', url: 'https://bgtcg.com', platform: 'Shopify',
    async fetchListings() {
      const host = 'bgtcg.com';
      // per-set single-card collections; discover new ones (e.g. marvel-hero-rush-lp01) automatically
      const handles = [];
      for (let page = 1; page < 10; page++) {
        const j = await get(`https://${host}/collections.json?limit=250&page=${page}`, { json: true });
        handles.push(...j.collections.filter((c) => /^marvel-hero-rush-[a-z]{2}\d{2}$/.test(c.handle)).map((c) => c.handle));
        if (j.collections.length < 250) break;
        await sleep(800);
      }
      const seen = new Set(); const out = [];
      for (const h of handles) {
        for (const p of await shopifyCollection(host, h)) {
          if (seen.has(p.id) || !/single/i.test(p.product_type)) continue;
          seen.add(p.id);
          for (const v of p.variants) {
            const title = p.variants.length > 1 ? `${p.title} [${v.title}]` : p.title;
            out.push({
              title, price: Number(v.price), inStock: !!v.available,
              url: `https://${host}/products/${p.handle}`, imageUrl: p.images?.[0]?.src || null,
              lang: guessLang(title + ' ' + p.tags.join(' '), null),
            });
          }
        }
        await sleep(1000);
      }
      return out;
    },
  },
  {
    id: 'championhall', name: 'Champion Hall TCG', nameZh: 'Champion Hall TCG', url: 'https://www.championhalltcg.com', platform: 'Shopage',
    async fetchListings() {
      const rows = await shopage('www.championhalltcg.com', (n) => /marvel hero rush/i.test(n) && /散卡/.test(n));
      return rows.filter((r) => CARD_NO.test(r.title)).map((r) => ({ ...r, lang: guessLang(r.title, null) }));
    },
  },
  {
    id: 'cardslash', name: 'Card Slash', nameZh: 'Card Slash', url: 'https://www.cardslash.com.hk', platform: 'Shopage',
    async fetchListings() {
      const rows = await shopage('www.cardslash.com.hk', (n) => /marvel hero rush/i.test(n));
      const seen = new Set();
      return rows.filter((r) => CARD_NO.test(r.title) && !seen.has(r.url) && seen.add(r.url))
        .map((r) => ({ ...r, lang: guessLang(r.title, null) }));
    },
  },
  {
    id: 'top3', name: 'TOP3 Card Game', nameZh: 'TOP3 Card Game', url: 'https://top3tcg.com', platform: 'Shopage',
    async fetchListings() {
      const rows = await shopage('top3tcg.com', (n) => /hero ?rush/i.test(n));
      return rows.filter((r) => /^(BP|SP|CB|SD|LP)\d{2}-\d{3}/.test(r.title)).map((r) => ({ ...r, lang: 'en' })); // 佢淨係賣英文版
    },
  },
  {
    id: 'kkzone', name: 'KK zone tcg', nameZh: 'KK zone tcg (荔枝角)', url: 'https://www.theplace.shop/s/100029091S', platform: 'ThePlace (HKTV)',
    // DISABLED: ThePlace's WAF answers Node fetch with 403 (curl from a desktop got 200). The parser below was
    // verified against product pages fetched with curl, but the fetcher has not been run end-to-end.
    // Also ~500 product-page requests per run. Re-enable only if the owner agrees / an allowed route exists.
    disabled: true,
    async fetchListings() {
      const rows = await thePlaceStore('100029091S');
      return rows.map((r) => ({ ...r, lang: guessLang(r.title, null) }));
    },
  },
];

// ---------- runner ----------
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const want = process.argv.slice(2);
  for (const s of shops.filter((s) => (want.length ? want.includes(s.id) : !s.disabled))) {
    const t0 = Date.now();
    try {
      const rows = await s.fetchListings();
      console.log(`\n== ${s.name} [${s.platform}] ${rows.length} singles, in stock ${rows.filter((r) => r.inStock).length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      for (const r of rows.slice(0, 3)) console.log('  ', JSON.stringify(r));
    } catch (e) {
      console.log(`\n== ${s.name} FAILED: ${e.message}`);
    }
  }
}

export { get, sleep, guessLang, shopifyCollection, shoplineCategory, shopage, beehive, setsOf, overtimeSealed, tcgcsv, CARD_NO };
