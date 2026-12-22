// 香港賣 One Piece 單卡嘅卡舖。每間：fetchListings() -> [{title, price, inStock, url, imageUrl, lang}]
// 用法：node scripts/games/one-piece/shops.mjs [overtime acard bg]
// Card's Village 冇公開價錢（列表價錢係空），所以冇加。
import { pathToFileURL } from 'node:url';
import { get, sleep, shopifyCollection, shoplineCategory, beehive, setsOf } from '../../shops.mjs';

const CARD_NO = /\b(OP|ST|EB|PRB)\d{2}-\d{3}\b|\bP-\d{3}\b/i;
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// 標題冇講明就當日文版（香港卡舖散卡大部分係日版）
export function guessLang(title) {
  if (/繁中|中文版|繁體|\bTC\b|\(CN\)|簡中|简中/i.test(title)) return /簡中|简中/.test(title) ? null : 'tc';
  if (/英文|\bEN\b|english/i.test(title)) return 'en';
  return 'ja';
}

// ---------- OverTime TCG（Storeberry，伺服器出 HTML，每頁 24 件） ----------
async function overtime() {
  const rows = [];
  for (let page = 1; page < 400; page++) {
    const html = await get(`https://ottcg.hk/categories/4/one-piece-singles?lang=zh-HK&page=${page}`);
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
    id: 'acard', name: 'ACard TCG', url: 'https://www.acardtcg.com', platform: 'Shopline',
    async fetchListings() {
      const rows = await shoplineCategory('https://www.acardtcg.com', encodeURIComponent('海賊王'));
      return rows.filter((r) => CARD_NO.test(r.title)).map((r) => ({ ...r, lang: guessLang(r.title) }));
    },
  },
  {
    id: 'beehive', name: '皇巢卡店 Beehive', url: 'https://beehivetcg.com', platform: 'Shopify',
    async fetchListings() {
      // 每彈一個分類；超級異畫（P-SRP、P-LP）、開頭【OPxx】嘅再版異畫、DON 卡唔配
      const sets = (await setsOf('one-piece', /^(OP|EB|PRB)\d{2}$/)).map((s) => 'opcg' + s.toLowerCase());
      const rows = await beehive(sets, /P-SRP|P-LP|\bSRP\b|DON|^\s*【/);
      return rows.filter((r) => CARD_NO.test(r.title));
    },
  },
  {
    id: 'bg', name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com', platform: 'Shopify',
    async fetchListings() {
      const host = 'bgtcg.com', out = [];
      for (const p of await shopifyCollection(host, 'single-card-one-piece')) {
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
