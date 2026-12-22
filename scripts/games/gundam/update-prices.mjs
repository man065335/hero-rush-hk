// 高達卡牌遊戲：抓各卡舖單卡價 → 配對卡號同版本 → 寫 data/gundam/prices.json 同 history.json
// 用法：node scripts/games/gundam/update-prices.mjs [--skip-heavy]
// 同一卡號有原版同異畫（稀有度後面加「+」）；活動贈品、特別收錄、狀態卡等配唔到把握嘅寧願唔配。
import { readFile, writeFile } from 'node:fs/promises';
import { shops as hkShops } from './shops.mjs';
import { yuyutei, kyo } from '../../overseas-games.mjs';
import { fetchFx } from '../../overseas.mjs';
import { marketPrices } from '../../market-prices.mjs';
import { shopDays } from '../../shop-days.mjs';
import { buyPrices } from '../../buy-prices.mjs';
import { buildSealed } from './sealed.mjs';

const root = new URL('../../../', import.meta.url);
const DIR = 'data/gundam/';
const LANGS = ['ja', 'en']; // 官方冇出繁體中文版，香港賣嘅係日文版同英文版
const readJson = async (p, fb) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch { return fb; } };
const cards = await readJson(DIR + 'cards.json', []);
const old = await readJson(DIR + 'prices.json', { prices: {} });
const skipHeavy = process.argv.includes('--skip-heavy');
// 測試用：--only=yuyutei,kyo 只抓呢幾間，其餘沿用上次價錢
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');

// ---------- 標題 → 卡 ----------
const byId = new Map(cards.map((c) => [c.id, c]));
const byNumber = new Map();
for (const c of cards) (byNumber.get(c.number) || byNumber.set(c.number, []).get(c.number)).push(c);

const NUM_RE = /\b(GD|ST|EB)\s*(\d{2})\s*-\s*(\d{3})\b/i;
// 稀有度後面嘅「+」數目 = 第幾款異畫（官方：LR、LR+、LR++…）
// 卡舖會將 LK 異畫（LKC+）寫成 C+，所以比較時唔理 LK；卡名後面括號都可能寫稀有度，例如「ガンダム(LR++)」
const RAR_RE = /(?:^|[\s|【\]\(])(?:LK)?(LR|SR|R|U|C|P)(\+*)(?=[\s|】\)]|$)/g;
const normRar = (r) => r.replace(/^LK/, '');
const PARALLEL = /異畫|異圖|异画|パラレル|parallel/i;
// 活動贈品、特別收錄、鑑定卡、狀態卡等：同一卡號但係另一個版本，唔配
const SKIP = /参加|參加|記念|紀念|来場|入場者|プレゼント|プレミアム|premium|PCC|CHAMPIONSHIP|大会|大會|優勝|プロモ|PROMO|ガンダムエース|\d+月号|\d+月號|PSA|BGS|CGC|鑑定|サイン|簽名|状態[A-D：:]|狀態[A-D：:]|傷あり|有傷|小傷|\([A-D][+-]?\)|^\s*[A-D][+-]?\s|福袋|スリーブ|プレイマット|BOX|ボックス|パック|セット|入場賞|\bSP\b|一套|全套|発売|發售|BEGINNER|リンクユニット/i;

export function matchTitle(title) {
  const t = String(title).replace(/[－–—]/g, '-').replace(/[Ａ-Ｚ０-９＋]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  const m = t.match(NUM_RE);
  if (!m || SKIP.test(t)) return null;
  const number = `${m[1].toUpperCase()}${m[2]}-${m[3]}`;
  const cands = byNumber.get(number);
  if (!cands) return null;
  const rest = t.replace(m[0], ' ');
  // 標題有幾個稀有度就用「+」最多嗰個
  const r = [...rest.matchAll(RAR_RE)].sort((a, b) => b[2].length - a[2].length)[0];
  if (r) {
    const want = r[1] + r[2];
    const hit = cands.filter((c) => normRar(c.rarity) === want);
    if (hit.length === 1) return hit[0].id;
    // 同一稀有度有幾款：標題冇講異畫就揀原版
    if (hit.length > 1 && !PARALLEL.test(t)) return hit.find((c) => !c.variant)?.id || null;
    return null;
  }
  if (PARALLEL.test(t)) return null; // 冇稀有度又話異畫：唔知邊款
  return cands.find((c) => !c.variant)?.id || null;
}

// ---------- 卡舖收卡表 → 卡 ----------
// 有官方版本編號就用佢，但稀有度同系列要對得上先信。SP = 舊卡號喺新一彈再出嘅特別版（官方寫 R+、LR+ 等）
function matchBuy(r) {
  if (r.img) return byId.has(r.img) ? r.img : null; // HKTCG
  if (r.sku == null) return matchTitle(r.title);
  const sku = r.sku.replace(/^GCG/, ''), c = byId.get(sku), from = r.title.match(/^【([A-Z]{2}\d{2})】/)?.[1];
  if (c) return (!from || c.set === from) && (r.rar === 'SP' ? !!from && /\+$/.test(c.rarity) : c.rarity === r.rar) ? c.id : null;
  return r.rar === 'SP' && from ? pick(sku.split('_')[0], from, 'SP') : null;
}

// ---------- 海外：罕貴度同系列都分開列明 ----------
function pick(number, set, rarity) {
  // 遊遊亭嘅「LK」= 官方 LKR+／LKU+／LKC+；「SP」= 舊卡號喺新一彈再出嘅特別版
  const same = { LK: (x) => /^LK/.test(x.rarity), SP: () => !number.startsWith(set) }[rarity] || ((x) => normRar(x.rarity) === normRar(rarity));
  const c = (byNumber.get(number) || []).filter((x) => x.set === set && same(x));
  return c.length === 1 ? c[0].id : null;
}
const YY_SKIP = /スーパーパラレル|サイン|箔押し|記念|付録|大会|優勝|参加|プレミアム(?:グッズ|カード)|キャンペーン/;
const KYO_RAR = { Common: 'C', Uncommon: 'U', Rare: 'R', 'Legend Rare': 'LR' };
const shops = [
  ...hkShops,
  yuyutei({
    game: 'gcg', first: 'gd01', sets: /^(gd|st|eb|sc)\d{2}$/,
    match: (r) => (YY_SKIP.test(r.name) ? null : pick(r.number, r.set, r.rarity)),
  }),
  kyo({
    productLine: 'GDM',
    match: (r) => {
      const [, rar, plus] = r.rarity.replace(/\s*\(GD\)$/, '').match(/^(.*?)\s*(\+*)$/);
      if (!KYO_RAR[rar] || /limited|promo|beta/i.test(r.set)) return null;
      return pick(r.number, r.number.split('-')[0], KYO_RAR[rar] + plus);
    },
  }),
];

// ---------- 抓價 ----------
const prices = {}, report = [], unmatched = [];
const add = (id, o) => (prices[id] ||= []).push(o);
let fx = { HKD: 1 };
try { fx = await fetchFx(); } catch (e) { fx = old.fx || fx; report.push(`fx: FAILED (${e.message})`); }

// 測試用：ROWS=<shops.mjs DUMP 出嚟嘅 JSON> 就唔再上網抓
const saved = process.env.ROWS ? JSON.parse(await readFile(process.env.ROWS, 'utf8')) : null;
if (saved) for (const s of shops) s.fetchListings = async () => saved[s.id] || [];
for (const shop of shops.filter((s) => !s.disabled)) {
  const keepOld = (why) => {
    let n = 0;
    for (const [id, list] of Object.entries(old.prices || {})) for (const o of list) if (o.shop === shop.id) { add(id, { ...o, stale: true }); n++; }
    report.push(`${shop.id}: ${why} — kept ${n} old prices`);
  };
  if (only && !only.includes(shop.id)) { keepOld('not selected'); continue; }
  if (skipHeavy && shop.heavy) { keepOld('skipped (heavy)'); continue; }
  const t0 = Date.now();
  try {
    const rows = await shop.fetchListings();
    let matched = 0;
    for (const r of rows) {
      const os = shop.region === 'overseas', rate = os ? fx[shop.currency] : 1;
      if (!rate) throw new Error(`no ${shop.currency} rate`);
      const price = os ? Math.round(r.price * rate * 10) / 10 : Number(r.price);
      if (!(price >= (os ? 0.1 : 1) && price < 99999) || !LANGS.includes(r.lang)) continue;
      const id = os ? r.id : matchTitle(r.title);
      if (!id) { unmatched.push(`${shop.id}: ${r.title} $${price}`); continue; }
      matched++;
      add(id, { shop: shop.id, price, inStock: !!r.inStock, lang: r.lang, kind: 'shop', ...(os && { region: 'overseas', cur: shop.currency, orig: r.price }) });
    }
    report.push(`${shop.id}: ${rows.length} listings, ${matched} matched (${Date.now() - t0}ms)`);
  } catch (e) { keepOld(`FAILED (${e.message})`); }
}
// 防配錯：同一張卡有 3 個或以上報價時，貴過中位數 10 倍嗰啲多數係特別版，唔收
let dropped = 0;
for (const [id, list] of Object.entries(prices)) {
  list.sort((a, b) => a.price - b.price);
  if (list.length < 3) continue;
  const mid = list[list.length >> 1].price;
  prices[id] = list.filter((o) => o.price < 50 || o.price <= mid * 10);
  dropped += list.length - prices[id].length;
}
report.push(`outliers dropped: ${dropped}`);

// ---------- 每日價格記錄（同 Hero Rush 一樣格式） ----------
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; };
const hist = await readJson(DIR + 'history.json', { days: [], s: {} });
// 第四欄：本站玩家放售最低價
let market = {};
try { const r = await marketPrices(root, 'gundam'); market = r.market; console.log(`market: ${r.n} sell listings`); } catch (e) { console.log(`market: FAILED (${e.message})`); }
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
let idx = hist.days.indexOf(today);
if (idx < 0) { hist.days.push(today); for (const ser of Object.values(hist.s)) ser.forEach((a) => a.push(null)); idx = hist.days.length - 1; }
for (const id of new Set([...Object.keys(prices), ...Object.keys(market).map((k) => k.split('|')[0])])) {
  const list = prices[id] || [];
  for (const lang of LANGS) {
    // 有貨就用有貨價；全部缺貨就用卡舖標價，等走勢唔會斷
    const all = list.filter((o) => o.lang === lang && o.region !== 'overseas');
    const os = list.filter((o) => o.lang === lang && o.region === 'overseas');
    const osP = (os.some((o) => o.inStock) ? os.filter((o) => o.inStock) : os).map((o) => o.price);
    const hk = (all.some((o) => o.inStock) ? all.filter((o) => o.inStock) : all).map((o) => o.price);
    const key = `${id}|${lang}`;
    const mk = market[key] ?? null;
    if (!hk.length && !osP.length && mk == null && !hist.s[key]) continue;
    const ser = (hist.s[key] ||= [[], [], [], []]);
    while (ser.length < 4) ser.push([]);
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

// 卡舖收卡價：每日一次。有官方版本編號就直接用，冇就跟卡舖標題配
const { buy, report: buyRep, unmatched: buyUn } = await buyPrices({ beehive: [[2612, 'ja']], hktcg: 'gundam' }, matchBuy, old.buy, prices, only ? !only.includes('buy') : skipHeavy);
report.push(...buyRep); unmatched.push(...buyUn);

await writeFile(new URL(DIR + 'prices.json', root), JSON.stringify({
  updatedAt: new Date().toISOString(), fx, chg,
  shops: shops.filter((s) => !s.disabled).map((s) => ({ id: s.id, name: s.name, url: s.url, platform: s.platform, region: s.region || 'hk', country: s.country || '香港', currency: s.currency || 'HKD' })),
  prices, buy,
}));
// 每一彈原盒／單包／預組價錢；出錯都唔影響單卡價錢
if (!process.env.ROWS && !only) try {
  const { data, report: rep } = await buildSealed(await readJson(DIR + 'sealed.json', null));
  await writeFile(new URL(DIR + 'sealed.json', root), JSON.stringify(data));
  report.push(...rep);
} catch (e) { report.push(`sealed: FAILED (${e.message})`); }
console.log(report.join('\n'));
console.log(`cards with prices: ${Object.keys(prices).length}, unmatched listings: ${unmatched.length}`);
if (process.env.UNMATCHED) await writeFile(process.env.UNMATCHED, unmatched.join('\n'));
