// 核對三份「解開」程式（網站、App、更新程式）結果一樣，而且冇走漏資料。用法：node scripts/pack-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from './pack.mjs';

const root = new URL('..', import.meta.url), text = (p) => readFileSync(new URL(p, root), 'utf8');
const app = await import('data:text/javascript,' + encodeURIComponent(text('mobile/src/pack.js')));
const site = new Function(text('js/pack.js').replace("'use strict';", '') + ';return Pack;')();
const cards = [{ id: 'A-1', set: 'A', rarity: 'R', nameJa: '龍', nameZh: '龍', tp: 5, imageUrl: 'https://x/1.png' }, { id: 'A-2', set: 'A', rarity: 'R', nameJa: '', nameZh: '', tp: null, imageUrl: 'https://x/2.png' }, ...Array.from({ length: 200 }, (_, i) => ({ id: `B-${i}`, set: i % 2 ? 'B' : 'C', rarity: 'U', nameJa: `卡${i}`, nameZh: `卡${i}`, tp: i, imageUrl: `https://x/b/${i}.png` }))];
const prices = { shops: [{ id: 'bg', region: 'hk' }, { id: 'tcg', region: 'overseas', currency: 'USD' }], prices: { 'A-1': [{ shop: 'bg', price: 12.5, inStock: true, lang: 'ja', kind: 'shop' }, { shop: 'tcg', price: 80, inStock: false, lang: 'en', kind: 'shop', region: 'overseas', cur: 'USD', orig: 10.3, stale: true }] } };
const hist = { days: ['1', '2', '3', '4'], s: { 'A-1|ja': [[null, 5, 5, null], [1, 1, 2, 2], [null, null, null, null], [null, null, null, 9]] } };
const js = (x) => JSON.parse(JSON.stringify(x));
for (const [name, u] of [['scripts', P], ['app', app], ['site', { unpackCards: site.cards, unpackPrices: site.prices }]]) {
  assert.deepEqual(u.unpackCards(js(P.packCards(cards))), cards, name);
  assert.deepEqual(u.unpackCards(cards), cards, name); // 舊格式照用得
  assert.deepEqual(u.unpackPrices(js(P.packPrices(prices))).prices, prices.prices, name);
  if (u.unpackHist) assert.deepEqual(u.unpackHist(js(P.packHist(hist))), hist, name);
}
for (const id of ['A-1', 'UA01BT/CGH-1-017_p3', '卡']) assert.equal(app.shardOf(id), P.shardOf(id));
assert.ok(text('js/pack.js').includes('(h >>> 0) % 64'));
// 網站嘅走勢讀取
globalThis.fetch = async (url) => ({ ok: url === `/d/history/${P.shardOf('A-1')}.json`, json: async () => js(P.packHist(hist)) });
assert.deepEqual(await site.history({ data: '/d/', shards: true }, 'A-1'), hist);
console.log('pack: ok');
