// 主頁用嘅細檔（data/home.json）：每款遊戲嘅「升幅最大」同「最高價」單卡，等主頁唔使載入成個 prices.json
// 價格更新之後執行：node scripts/build-home.mjs
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const readJson = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const GAMES = [
  { id: 'hero-rush', dir: 'data/', langs: ['en', 'zh'], img: (c, lang) => (lang === 'zh' && c.imageUrlZh) || c.imageUrl },
  { id: 'one-piece', dir: 'data/one-piece/', langs: ['ja', 'tc', 'en'], img: (c) => c.imageUrl },
  { id: 'gundam', dir: 'data/gundam/', langs: ['ja', 'tc', 'en'], img: (c) => c.imageUrl },
  { id: 'pokemon', dir: 'data/pokemon/', langs: ['ja', 'en'], img: (c) => c.imageUrl },
];
const N = 12;
const out = { updatedAt: new Date().toISOString(), games: {} };
for (const g of GAMES) {
  const [cards, p] = await Promise.all([readJson(g.dir + 'cards.json'), readJson(g.dir + 'prices.json')]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const pick = (id, lang, price, extra = {}) => {
    const c = byId.get(id);
    return { id, lang, price, number: c.number, rarity: c.rarity, nameEn: c.nameEn, nameZh: c.nameZh || '', img: g.img(c, lang), ...extra };
  };
  // 每張卡每個版本：香港卡舖有貨最低價
  const lows = [];
  for (const [id, list] of Object.entries(p.prices)) {
    if (!byId.has(id)) continue;
    for (const lang of g.langs) {
      const hk = list.filter((o) => o.kind === 'shop' && o.lang === lang && o.region !== 'overseas' && o.inStock && !o.stale).map((o) => o.price);
      if (hk.length) lows.push({ id, lang, price: Math.min(...hk) });
    }
  }
  // 最高價：同一張卡只出一次（揀最貴嗰個版本）
  const seen = new Set();
  const top = lows.sort((a, b) => b.price - a.price).filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, N).map((x) => pick(x.id, x.lang, x.price));
  // 升幅最大：同上次記錄比較，最少 HK$10 先計，避免平卡 $1 → $3 變 200%
  const up = Object.entries(p.chg || {})
    .map(([k, [a, b]]) => { const [id, lang] = k.split('|'); return { id, lang, a, b, pct: (b - a) / a }; })
    .filter((x) => byId.has(x.id) && x.b >= 10 && x.b > x.a)
    .sort((x, y) => y.pct - x.pct).slice(0, N)
    .map((x) => pick(x.id, x.lang, x.b, { prev: x.a }));
  out.games[g.id] = { cards: cards.length, priced: new Set(lows.map((x) => x.id)).size, updatedAt: p.updatedAt, top, up };
  console.log(`${g.id}: top ${top.length}, up ${up.length}`);
}
await writeFile(new URL('data/home.json', root), JSON.stringify(out));
