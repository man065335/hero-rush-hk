// 香港賣高達卡牌遊戲（GUNDAM CARD GAME）單卡嘅卡舖。每間：fetchListings() -> [{title, price, inStock, url, imageUrl, lang}]
// 用法：node scripts/games/gundam/shops.mjs [overtime bg playersclub cardslash]
import { pathToFileURL } from 'node:url';
import { get, sleep, shopifyCollection, shopage, beehive, setsOf } from '../../shops.mjs';

const CARD_NO = /\b(GD|ST|EB|PR|EXB?R?P?)\d{2}-\d{3}\b|\bEX[A-Z]{1,3}-\d{3}\b/i;
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// 標題冇講明就用 fallback（大部分舖係日文版；Players Club 用中文卡名，係繁中版）
export function guessLang(title, fallback = 'ja') {
  if (/繁中|中文版|繁體|\bTC\b|簡中|简中/i.test(title)) return /簡中|简中/.test(title) ? null : 'tc';
  if (/英文|\bEN\b|english/i.test(title)) return 'en';
  // 有日文假名（唔計「・」）= 日文版
  if (/日文|日版|[ぁ-ゖァ-ヺ]/.test(title)) return 'ja';
  return fallback;
}

// ---------- OverTime TCG（Storeberry，伺服器出 HTML，每頁 24 件） ----------
async function overtime() {
  const rows = [];
  for (let page = 1; page < 200; page++) {
    const html = await get(`https://ottcg.hk/categories/728/gundam-card-game-singles?lang=zh-HK&page=${page}`);
    const items = html.split('<div class="grid-item">').slice(1);
    for (const b of items) {
      const title = (b.match(/class="product_name"[^>]*title="([^"]*)"/) || [])[1];
      if (!title) continue;
      const price = Number((b.match(/sale-price">\s*<span class="presentment">HKD \$([\d,.]+)/) || [])[1]?.replace(/,/g, ''));
      rows.push({
        title: decode(title), price,
        inStock: !/out_of_stock_tag/.test(b),
        url: (b.match(/class="product_name" href="([^"]+)"/) || [])[1] || null,
        imageUrl: (b.match(/data-src="([^"]+)"/) || [])[1] || null,
      });
    }
    if (items.length < 24) break;
    await sleep(700);
  }
  return rows;
}

export const shops = [
  {
    id: 'overtime', name: 'OverTime TCG', url: 'https://ottcg.hk', platform: 'Storeberry', heavy: true,
    async fetchListings() {
      return (await overtime()).filter((r) => CARD_NO.test(r.title)).map((r) => ({ ...r, lang: guessLang(r.title) }));
    },
  },
  {
    id: 'bg', name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com', platform: 'Shopify',
    async fetchListings() {
      const host = 'bgtcg.com', out = [];
      for (const p of await shopifyCollection(host, 'single-card-gundam-gao-da')) {
        if (!/single/i.test(p.product_type)) continue;
        for (const v of p.variants) {
          const title = p.variants.length > 1 ? `${p.title} [${v.title}]` : p.title;
          if (!CARD_NO.test(title)) continue;
          out.push({
            title, price: Number(v.price), inStock: !!v.available,
            url: `https://${host}/products/${p.handle}`, imageUrl: p.images?.[0]?.src || null,
            lang: guessLang(title + ' ' + p.tags.join(' ')),
          });
        }
      }
      return out;
    },
  },
  {
    id: 'beehive', name: '皇巢卡店 Beehive', url: 'https://beehivetcg.com', platform: 'Shopify',
    async fetchListings() {
      // 每彈一個分類（gd01…）；TOKEN、SP 卡唔配
      const sets = (await setsOf('gundam', /^GD\d{2}$/)).map((s) => s.toLowerCase());
      return (await beehive(sets, /TOKEN|\bSP\b|^【/)).filter((r) => CARD_NO.test(r.title));
    },
  },
  {
    id: 'playersclub', name: 'Players Club TCG', url: 'https://playersclubhk.com', platform: 'Shopify',
    async fetchListings() {
      const host = 'playersclubhk.com', out = [];
      for (const p of await shopifyCollection(host, 'gundam-tcg')) {
        for (const v of p.variants) {
          const title = p.variants.length > 1 ? `${p.title} [${v.title}]` : p.title;
          if (!CARD_NO.test(title)) continue;
          out.push({
            title, price: Number(v.price), inStock: !!v.available,
            url: `https://${host}/products/${p.handle}`, imageUrl: p.images?.[0]?.src || null,
            lang: guessLang(title, 'tc'),
          });
        }
      }
      return out;
    },
  },
  {
    id: 'cardslash', name: 'Card Slash', url: 'https://www.cardslash.com.hk', platform: 'Shopage',
    async fetchListings() {
      const rows = await shopage('www.cardslash.com.hk', (n) => /gundam|高達|ガンダム|GCG/i.test(n));
      return rows.filter((r) => CARD_NO.test(r.title)).map((r) => ({ ...r, lang: guessLang(r.title) }));
    },
  },
];

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const want = process.argv.slice(2);
  const all = {};
  for (const s of shops.filter((s) => !want.length || want.includes(s.id))) {
    const t0 = Date.now();
    try {
      const rows = await s.fetchListings();
      all[s.id] = rows;
      console.log(`== ${s.name}: ${rows.length} singles, in stock ${rows.filter((r) => r.inStock).length} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    } catch (e) { console.log(`== ${s.name} FAILED: ${e.message}`); }
  }
  if (process.env.DUMP) (await import('node:fs')).writeFileSync(process.env.DUMP, JSON.stringify(all));
}
