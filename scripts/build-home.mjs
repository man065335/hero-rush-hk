// 主頁同行情頁用嘅細檔（data/home.json）：每款遊戲嘅「升幅最大」「最高價」單卡、每週升跌榜、每間卡舖有幾多款卡報價，等唔使載入成個 prices.json
// 價格更新之後執行：node scripts/build-home.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { changes } from './shop-days.mjs';
import { unpackCards, unpackPrices } from './pack.mjs';
import { engineGames } from './games/list.mjs';

const root = new URL('..', import.meta.url);
const readJson = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const GAMES = [
  { id: 'hero-rush', dir: 'data/', langs: ['en', 'zh'], img: (c, lang) => (lang === 'zh' && c.imageUrlZh) || c.imageUrl },
  { id: 'one-piece', dir: 'data/one-piece/', langs: ['ja'], img: (c) => c.imageUrl },
  { id: 'gundam', dir: 'data/gundam/', langs: ['ja', 'en'], img: (c) => c.imageUrl },
  ...(await engineGames()).map((g) => ({ id: g.id, dir: g.dir, langs: g.langs, img: (c) => c.imageUrl, overseas: g.shops.some((s) => s.region === 'overseas') })),
];
const N = 12;
const WK = 10, WK_MIN = 20; // 每週升跌榜：升、跌各 10 張，HK$20 以上先計
const out = { updatedAt: new Date().toISOString(), fx: { HKD: 1 }, games: {}, shops: {} };
for (const g of GAMES) {
  const got = await Promise.all([readJson(g.dir + 'cards.json'), readJson(g.dir + 'prices.json')]).catch((e) => console.log(`${g.id}: skipped (${e.code || e.message})`));
  if (!got) continue; // 新遊戲第一次攞價之前未有檔案
  const cards = unpackCards(got[0]), p = unpackPrices(got[1]);
  for (const c of ['SGD', 'MYR', 'TWD', 'PHP', 'USD', 'JPY', 'CNY']) if (p.fx?.[c]) out.fx[c] ??= +p.fx[c].toFixed(6); // 主頁、行情頁轉貨幣用（js/ui.js 嘅 CURRENCIES）
  const byId = new Map(cards.map((c) => [c.id, c]));
  const pick = (id, lang, price, extra = {}) => {
    const c = byId.get(id);
    return { id, lang, price, number: c.number, rarity: c.rarity, nameEn: c.nameEn, nameZh: c.nameZh || '', img: g.img(c, lang), ...extra };
  };
  // 每張卡每個版本：香港卡舖有貨最低價
  const lows = [], shopRow = (o) => o.kind === 'shop' && o.region !== 'overseas' && o.inStock;
  const fresh = Object.values(p.prices).some((l) => l.some((o) => shopRow(o) && !o.stale)); // 今次一間都攞唔到就用上次嘅，好過成個榜空咗
  for (const [id, list] of Object.entries(p.prices)) {
    if (!byId.has(id)) continue;
    for (const lang of g.langs) {
      const hk = list.filter((o) => shopRow(o) && o.lang === lang && !(fresh && o.stale)).map((o) => o.price);
      if (hk.length) lows.push({ id, lang, price: Math.min(...hk) });
    }
  }
  // 減價通知用嘅細檔：{ s: { '卡|語言': [最平有貨價, 舖] }, shops: { 舖: 名 } }。寶可夢冇香港價就用海外參考價
  const min = {};
  for (const [id, list] of Object.entries(p.prices)) for (const lang of byId.has(id) ? g.langs : []) {
    const all = list.filter((o) => o.kind === 'shop' && o.lang === lang && o.inStock), hk = all.filter((o) => o.region !== 'overseas');
    const o = (hk.length ? hk : g.overseas ? all : []).sort((a, b) => a.price - b.price)[0];
    if (o) min[`${id}|${lang}`] = [Math.round(o.price * 10) / 10, o.shop];
  }
  await writeFile(new URL(g.dir + 'lows.json', root), JSON.stringify({ s: min, shops: Object.fromEntries(p.shops.map((s) => [s.id, s.name])) }));
  // 最高價：同一張卡只出一次（揀最貴嗰個版本）
  const seen = new Set();
  const top = lows.sort((a, b) => b.price - a.price).filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, N).map((x) => pick(x.id, x.lang, x.price));
  // 升幅最大：同上次記錄比較，最少 HK$10 先計，避免平卡 $1 → $3 變 200%
  const up = Object.entries(p.chg || {})
    .map(([k, [a, b]]) => { const [id, lang] = k.split('|'); return { id, lang, a, b, pct: (b - a) / a }; })
    .filter((x) => byId.has(x.id) && x.b >= 10 && x.b > x.a)
    .sort((x, y) => y.pct - x.pct).slice(0, N)
    .map((x) => pick(x.id, x.lang, x.b, { prev: x.a }));
  // 每週升跌榜：同最多 7 日前比較，只計兩日都有貨嘅同一間舖
  const days = await readJson(g.dir + 'shop-days.json').catch(() => ({ days: [], s: {} }));
  const mv = Object.entries(changes(days, p.prices, true)).map(([k, [a, b, d]]) => { const [id, lang] = k.split('|'); return { id, lang, a, b, d, pct: (b - a) / a }; })
    .filter((x) => byId.has(x.id) && x.a !== x.b && Math.max(x.a, x.b) >= WK_MIN);
  const list = (l) => l.slice(0, WK).map((x) => pick(x.id, x.lang, x.b, { prev: x.a, day: x.d }));
  const wk = { from: days.days[0], to: days.days.at(-1), up: list(mv.filter((x) => x.pct > 0).sort((x, y) => y.pct - x.pct)), down: list(mv.filter((x) => x.pct < 0).sort((x, y) => x.pct - y.pct)) };
  // 每間香港卡舖喺呢隻遊戲有幾多款卡報價
  const n = {};
  for (const [id, l] of Object.entries(p.prices)) if (byId.has(id)) for (const s of new Set(l.filter((o) => o.region !== 'overseas' && g.langs.includes(o.lang)).map((o) => o.shop))) n[s] = (n[s] || 0) + 1;
  for (const [s, c] of Object.entries(n)) (out.shops[s] ||= {})[g.id] = c;
  // 冇香港單卡價嘅遊戲，主頁要寫清楚有咩價睇
  const sealed = await readJson(g.dir + 'sealed.json').catch(() => null);
  const note = Object.values(p.prices).some((l) => l.some((o) => o.region === 'overseas')) ? '海外參考價' : Object.keys(p.buy?.p || {}).length ? '卡舖收卡價' : Object.keys(sealed?.sets || {}).length ? '原盒價' : '暫未有報價';
  out.games[g.id] = { cards: cards.length, priced: new Set(lows.map((x) => x.id)).size, note, updatedAt: p.updatedAt, top, up, wk };
  console.log(`${g.id}: top ${top.length}, up ${up.length}, week ${wk.from}~${wk.to} +${wk.up.length} -${wk.down.length}`);
}
await writeFile(new URL('data/home.json', root), JSON.stringify(out));
