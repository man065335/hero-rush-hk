// 香港賣寶可夢日文單卡嘅卡舖。每間：fetchListings() -> [{title, price, inStock, url, imageUrl, lang, set, localId}]
// 用法：node scripts/games/pokemon/shops.mjs  （印出每間抓到幾多件同頭幾個標題）
// BG 嘅寶可夢單卡係繁中版（標題有「CT」），網站未有繁中卡表，所以暫時冇加。
import { pathToFileURL } from 'node:url';
import { shopifyCollection } from '../../shops.mjs';

// 皇巢標題：「S10a 097/071 ヒスイ ゾロアークVSTAR UR」＝ 系列 卡號/總數 卡名 稀有度
const TITLE = /^\s*([A-Za-z0-9-]+)\s+([0-9A-Z-]{1,4})\s*\/\s*([0-9A-Z-]{1,4})\s+(.+?)(?:\s+([A-Z]{1,4}))?\s*$/;
export function parseTitle(t) {
  const m = String(t).replace(/[／]/g, '/').match(TITLE);
  return m ? { set: m[1].toUpperCase(), localId: m[2], total: m[3], name: m[4], rarity: m[5] || '' } : null;
}

export const shops = [
  {
    id: 'beehive', name: '皇巢卡店 Beehive', url: 'https://beehivetcg.com', platform: 'Shopify',
    async fetchListings() {
      const out = [];
      for (const p of await shopifyCollection('beehivetcg.com', 'pkmjp')) {
        const t = parseTitle(p.title);
        if (!t || /PSA|BGS|CGC|鑑定/i.test(p.title)) continue;
        const v = p.variants.find((x) => x.available) || p.variants[0];
        if (!v) continue;
        out.push({
          title: p.title, price: Number(v.price), inStock: p.variants.some((x) => x.available),
          url: `https://beehivetcg.com/products/${p.handle}`, imageUrl: p.images?.[0]?.src || null, lang: 'ja', ...t,
        });
      }
      return out;
    },
  },
];

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  for (const s of shops) {
    const t0 = Date.now(), rows = await s.fetchListings();
    console.log(`${s.id}: ${rows.length} listings (${Date.now() - t0}ms)`);
    for (const r of rows.slice(0, 8)) console.log(' ', r.title, '$' + r.price, r.inStock ? '有貨' : '缺貨', r.set, r.localId, r.rarity);
    if (process.env.DUMP) await (await import('node:fs/promises')).writeFile(process.env.DUMP, JSON.stringify(rows));
  }
}
