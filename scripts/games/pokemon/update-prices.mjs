// 寶可夢價錢 → data/pokemon/prices.json 同 history.json
// 英文版：TCGdex 逐張卡提供美國 TCGplayer（USD，市價）同歐洲 Cardmarket（EUR，走勢價），當海外參考價。
//         要逐張問，所以只喺朝早嗰次（或者手動）抓；其餘沿用上次價錢。
// 日文版：香港卡舖（shops.mjs，而家有皇巢）；標題嘅系列 + 卡號對返卡表。BG 嘅寶可夢單卡係繁中版，未加。
// 用法：node scripts/games/pokemon/update-prices.mjs [--skip-heavy]
import { readFile, writeFile } from 'node:fs/promises';
import { fetchFx } from '../../overseas.mjs';
import { marketPrices } from '../../market-prices.mjs';
import { shopDays } from '../../shop-days.mjs';
import { buyPrices } from '../../buy-prices.mjs';
import { parseTitle, shops as hkShops } from './shops.mjs';
import { buildSealed } from './sealed.mjs';

const root = new URL('../../../', import.meta.url);
const DIR = 'data/pokemon/';
const LANGS = ['ja', 'en'];
const readJson = async (p, fb) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch { return fb; } };
const cards = await readJson(DIR + 'cards.json', []);
const old = await readJson(DIR + 'prices.json', { prices: {} });
const onlyBuy = process.argv.includes('--only=buy'); // 淨係更新收卡價，其餘沿用上次
const skipHeavy = onlyBuy || process.argv.includes('--skip-heavy');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'hk-card-price-site/1.0' } }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (i >= 3) throw new Error(`${url}: HTTP ${res.status}`);
    await sleep(3000 * (i + 1));
  }
}
async function pool(items, n, gap, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { await fn(items[i++]); await sleep(gap); } }));
}

// TCGplayer：有幾個版本（普通、閃、反閃）就揀非反閃嗰個嘅市價
function tcgplayer(p) {
  if (!p) return null;
  for (const k of ['holofoil', 'normal', '1st-edition-holofoil', 'unlimited-holofoil', 'reverse-holofoil']) {
    const v = p[k]?.marketPrice ?? p[k]?.midPrice;
    if (v > 0) return v;
  }
  return null;
}
const cardmarket = (p) => (p?.trend > 0 ? p.trend : p?.avg > 0 ? p.avg : null);

const SHOPS = [
  ...hkShops,
  { id: 'tcgplayer', name: 'TCGplayer', url: 'https://www.tcgplayer.com', platform: 'TCGdex', region: 'overseas', country: '美國', currency: 'USD', heavy: true },
  { id: 'cardmarket', name: 'Cardmarket', url: 'https://www.cardmarket.com', platform: 'TCGdex', region: 'overseas', country: '歐洲', currency: 'EUR', heavy: true },
];

const prices = {}, report = [];
const add = (id, o) => (prices[id] ||= []).push(o);
let fx = old.fx || { HKD: 1 };
try { fx = await fetchFx(); } catch (e) { report.push(`fx: FAILED (${e.message})`); }
const keepOld = (ids, why) => {
  let n = 0;
  for (const [id, list] of Object.entries(old.prices || {})) for (const o of list) if (ids.includes(o.shop)) { add(id, { ...o, stale: true }); n++; }
  report.push(`${ids.join('+')}: ${why} — kept ${n} old prices`);
};

// ---------- 香港卡舖（日文版） ----------
const byNum = new Map();
for (const c of cards) if (c.lang === 'ja') (byNum.get(`${c.set.toUpperCase()}|${c.localId}`) || byNum.set(`${c.set.toUpperCase()}|${c.localId}`, []).get(`${c.set.toUpperCase()}|${c.localId}`)).push(c);
const unmatched = [];
for (const shop of hkShops) {
  if (onlyBuy) { keepOld([shop.id], 'not selected'); continue; }
  const t0 = Date.now();
  try {
    const rows = await shop.fetchListings();
    let matched = 0;
    for (const r of rows) {
      const cands = byNum.get(`${r.set}|${r.localId}`) || [];
      // 同一系列同一卡號得一張先配；有幾張就要稀有度一樣
      const hit = cands.length === 1 ? cands[0] : cands.find((c) => c.rarity && c.rarity === r.rarity);
      if (!hit || !(r.price >= 1 && r.price < 99999) || r.price === 9999) { // $9,999 係缺貨佔位價
        unmatched.push(`${shop.id}: ${r.title} $${r.price}`); continue; }
      add(hit.id, { shop: shop.id, price: r.price, inStock: !!r.inStock, lang: 'ja', kind: 'shop' });
      matched++;
    }
    report.push(`${shop.id}: ${rows.length} listings, ${matched} matched (${Date.now() - t0}ms)`);
  } catch (e) { keepOld([shop.id], `FAILED (${e.message})`); }
}

if (skipHeavy) keepOld(['tcgplayer', 'cardmarket'], 'skipped (heavy)');
else {
  const t0 = Date.now(), en = cards.filter((c) => c.lang === 'en' && c.tid);
  let n = 0, fail = 0;
  try {
    if (!fx.USD || !fx.EUR) throw new Error('no USD/EUR rate');
    await pool(en, 4, 100, async (c) => {
      let d;
      try { d = await get(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(c.tid)}`); } catch { fail++; return; }
      const usd = tcgplayer(d?.pricing?.tcgplayer), eur = cardmarket(d?.pricing?.cardmarket);
      const o = (shop, cur, orig) => ({ shop, price: Math.round(orig * fx[cur] * 10) / 10, inStock: true, lang: 'en', kind: 'shop', region: 'overseas', cur, orig });
      if (usd) { add(c.id, o('tcgplayer', 'USD', usd)); n++; }
      if (eur) { add(c.id, o('cardmarket', 'EUR', eur)); n++; }
    });
    if (fail > en.length / 4) throw new Error(`${fail} of ${en.length} cards failed`);
    report.push(`tcgdex: ${en.length} cards, ${n} prices, ${fail} failed (${Date.now() - t0}ms)`);
  } catch (e) { for (const [k, l] of Object.entries(prices)) { prices[k] = l.filter((o) => o.region !== 'overseas'); if (!prices[k].length) delete prices[k]; } keepOld(['tcgplayer', 'cardmarket'], `FAILED (${e.message})`); }
}

// ---------- 每日價格記錄（同其他遊戲一樣格式：香港最低、香港中位數、海外最低、本站玩家放售最低） ----------
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; };
const hist = await readJson(DIR + 'history.json', { days: [], s: {} });
let market = {};
try { const r = await marketPrices(root, 'pokemon'); market = r.market; console.log(`market: ${r.n} sell listings`); } catch (e) { console.log(`market: FAILED (${e.message})`); }
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
let idx = hist.days.indexOf(today);
if (idx < 0) { hist.days.push(today); for (const ser of Object.values(hist.s)) ser.forEach((a) => a.push(null)); idx = hist.days.length - 1; }
for (const id of new Set([...Object.keys(prices), ...Object.keys(market).map((k) => k.split('|')[0])])) {
  const list = prices[id] || [];
  for (const lang of LANGS) {
    const all = list.filter((o) => o.lang === lang && o.region !== 'overseas');
    const os = list.filter((o) => o.lang === lang && o.region === 'overseas');
    const osP = os.map((o) => o.price);
    const hk = (all.some((o) => o.inStock) ? all.filter((o) => o.inStock) : all).map((o) => o.price);
    const key = `${id}|${lang}`;
    const mk = market[key] ?? null;
    if (!hk.length && !osP.length && mk == null && !hist.s[key]) continue;
    const ser = (hist.s[key] ||= [[], [], [], []]);
    ser.forEach((a) => { while (a.length < hist.days.length) a.push(null); });
    ser[0][idx] = hk.length ? r1(Math.min(...hk)) : null;
    ser[1][idx] = r1(median(hk));
    ser[2][idx] = osP.length ? r1(Math.min(...osP)) : null;
    ser[3][idx] = r1(mk);
  }
}
while (hist.days.length > 180) { hist.days.shift(); for (const ser of Object.values(hist.s)) ser.forEach((a) => a.shift()); }
for (const [k, ser] of Object.entries(hist.s)) if (ser.every((a) => a.every((v) => v == null))) delete hist.s[k];
await writeFile(new URL(DIR + 'history.json', root), JSON.stringify(hist));
// 升跌：只計兩日都有貨嘅同一批香港舖，加新舖唔會當成跌價
const chg = await shopDays(new URL(DIR + 'shop-days.json', root), prices, LANGS);
// 卡舖收卡價：每日一次。日文版跟標題「系列 卡號/總數」；英文版標題用 PAF、TEF 呢類簡稱，所以睇貨號（SV5-EN-204）
const enNum = new Map(cards.filter((c) => c.lang === 'en').map((c) => [`${c.set}|${c.localId}`, c]));
function matchBuy(r) {
  if (/[(（\s](?:\S*ボール)?(?:ミラー|リバース)|mirror|reverse|プロモ|promo|未開封|セット|^\[/i.test(r.title)) return null; // 同號嘅特別版本
  if (r.lang === 'en') {
    const m = r.sku?.match(/^SV(\d+)(\.5)?-EN-(\w+)$/);
    return (m && enNum.get(`SV${m[1].padStart(2, '0')}${m[2] || ''}|${m[3]}`)?.id) || null;
  }
  const t = parseTitle(r.title), l = (t && byNum.get(`${t.set}|${t.localId}`)) || [];
  return (l.length === 1 ? l[0] : l.find((c) => c.rarity && c.rarity === t.rarity))?.id || null;
}
const { buy, report: buyRep, unmatched: buyUn } = await buyPrices({ beehive: [[1451, 'ja'], [1499, 'en']], hktcg: 'ptcgja' }, matchBuy, old.buy, prices, skipHeavy && !onlyBuy);
report.push(...buyRep); unmatched.push(...buyUn);
await writeFile(new URL(DIR + 'prices.json', root), JSON.stringify({
  updatedAt: new Date().toISOString(), fx, chg,
  shops: SHOPS.map(({ heavy, fetchListings, ...s }) => ({ region: 'hk', country: '香港', currency: 'HKD', ...s })),
  prices, buy,
}));
// ---------- 每個系列嘅原盒／單包價（失敗唔影響單卡價） ----------
if (!onlyBuy) try {
  const { data, report: rep } = await buildSealed(fx, await readJson(DIR + 'sealed.json', null), skipHeavy);
  await writeFile(new URL(DIR + 'sealed.json', root), JSON.stringify(data));
  report.push(...rep);
} catch (e) { report.push(`sealed: FAILED (${e.message})`); }
console.log(report.join('\n'));
console.log(`cards with prices: ${Object.keys(prices).length}, unmatched listings: ${unmatched.length}`);
if (process.env.UNMATCHED) await writeFile(process.env.UNMATCHED, unmatched.join('\n'));
