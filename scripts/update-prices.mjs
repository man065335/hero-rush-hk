// 抓取各卡店單卡價格 → 配對卡號 → 寫入 data/prices.json
// 用法：node scripts/update-prices.mjs            （全部重新抓取）
//       node scripts/update-prices.mjs --skip-heavy （跳過要逐頁抓嘅來源，沿用上次價格）
import { readFile, writeFile } from 'node:fs/promises';
import { shops } from './shops.mjs';
import { overseas, fetchFx } from './overseas.mjs';
import { buildSealed } from './sealed.mjs';

// 露天標題多數冇講係咩語言版本：只收有註明 英文版／簡中 嘅
const SOURCES = [
  ...shops.filter((s) => !s.disabled).map((s) => ({ ...s, region: 'hk', currency: 'HKD', country: 'HK' })),
  ...overseas.filter((s) => !s.disabled).map((s) => ({ ...s, region: 'overseas', defaultLang: s.id === 'ruten' ? null : 'en' })),
];
const COUNTRY = { SG: '新加坡', MY: '馬來西亞', TW: '台灣', PH: '菲律賓', HK: '香港' };

const root = new URL('..', import.meta.url);
const MIN_PRICE = 2, MAX_PRICE = 9999; // $1、$9,999 等佔位價會被過濾

const readJson = async (p, fallback) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch { return fallback; } };
const cards = await readJson('data/cards.json', []);
const old = await readJson('data/prices.json', { prices: {}, shops: [] });
const skipHeavy = process.argv.includes('--skip-heavy');

// ---------- title → card matching ----------
const byNumber = new Map();
for (const c of cards) {
  if (!byNumber.has(c.number)) byNumber.set(c.number, []);
  byNumber.get(c.number).push(c);
}
const RARITIES = [...new Set(cards.map((c) => c.rarity))].sort((a, b) => b.length - a.length); // SEC before C
const NUM_RE = /\b(BP|SP|LP|SD|CB|EB|TB|PB)\s*0?(\d{1,2})(-?[AB])?\s*[-_ ]?\s*(\d{3})\b/i;
const ZH_RE = /簡中|简中|簡體|简体|中文版|CN版|[(\[（【]CN[)\]）】]/i;

export function matchTitle(title, defaultLang = 'en') {
  const t = String(title).toUpperCase().replace(/[－–—]/g, '-');
  const m = t.match(NUM_RE);
  if (!m) return null;
  const set = m[1] + m[2].padStart(2, '0') + (m[3] ? '-' + m[3].replace('-', '') : '');
  const number = `${set}-${m[4]}`;
  const cands = byNumber.get(number);
  if (!cands) return null;
  // rarity: a standalone token anywhere in the title, e.g. "BP01-001 UR", "(MR)", "BP01-001MR"
  const rest = t.replace(m[0], ' ' + m[0] + ' ');
  const rar = RARITIES.find((r) => new RegExp(`(^|[^A-Z])${r}([^A-Z]|$)`).test(rest));
  let pick = rar ? cands.filter((c) => c.rarity === rar) : cands;
  if (!pick.length) return null;
  if (pick.length > 1 && !rar) return null; // 冇寫稀有度而有多個版本：唔估
  const lang = ZH_RE.test(title) ? 'zh' : defaultLang;
  return { id: pick[0].id, lang, ambiguousVariant: pick.length > 1 };
}

// Card Slash 等店的標題有時冇寫稀有度，但 SKU 有（例如 MHRBP01023R、BP01150C）
function withSku(r) {
  // 支援 MHRBP01023R、BP01150C、BP01-057-R、MHR-SP01-022-HR-12345
  const m = String(r.sku || '').toUpperCase().match(/(BP|SP|LP|SD|CB|EB|TB|PB)-?(\d{2})-?(\d{3})-?([A-Z]+)/);
  return m ? `${m[1]}${m[2]}-${m[3]} ${m[4]} ${r.title}` : r.title;
}

// ---------- scrape shops ----------
const prices = {};
const add = (id, o) => { (prices[id] ||= []).push(o); };
const report = [];
const unmatched = [];

let fx = { HKD: 1 };
{
  try { fx = await fetchFx(); report.push(`fx: ${fx._source || ''} ${fx._updated || ''}`); }
  catch (e) { fx = old.fx || fx; report.push(`fx: FAILED (${e.message}), using previous rates`); }
}
const keepOld = (shop, why) => {
  let kept = 0;
  for (const [id, list] of Object.entries(old.prices || {})) {
    for (const { url, ...o } of list) if (o.shop === shop.id) { add(id, { ...o, stale: true }); kept++; }
  }
  report.push(`${shop.id}: ${why} — kept ${kept} old prices`);
};

for (const shop of SOURCES) {
  if (skipHeavy && shop.heavy) { keepOld(shop, 'skipped (heavy)'); continue; }
  const t0 = Date.now();
  try {
    const rows = await shop.fetchListings();
    let matched = 0;
    for (const r of rows) {
      const orig = Number(r.price);
      const cur = r.currency || shop.currency || 'HKD';
      // 佔位價：香港店 $0／$1、任何貨幣 9999 以上。海外普卡可以低至 SGD 0.5，所以海外唔設下限
      if (!(orig > 0 && orig < 9999) || (cur === 'HKD' && orig < MIN_PRICE)) continue;
      const rate = fx[cur];
      if (!rate) continue;
      const price = Math.round(orig * rate * 10) / 10;
      if (!(price >= 0.5 && price < 50000)) continue;
      const m = matchTitle(withSku(r), shop.defaultLang === undefined ? 'en' : shop.defaultLang);
      if (!m) { if (unmatched.length < 40) unmatched.push(`${shop.id}: ${r.title} [${r.sku || ''}] ${cur} ${orig}`); continue; }
      // 統一做 en／zh（簡中）；繁中版或者語言不明就唔收
      const raw = r.lang || m.lang;
      const lang = raw === 'zh-CN' ? 'zh' : raw;
      if (lang !== 'en' && lang !== 'zh') continue;
      matched++;
      // 卡鋪價只作參考，唔附連結
      const o = { shop: shop.id, price, inStock: !!r.inStock, lang, kind: 'shop' };
      if (shop.region === 'overseas') Object.assign(o, { region: 'overseas', cur, orig });
      add(m.id, o);
    }
    report.push(`${shop.id}: ${rows.length} listings, ${matched} matched (${Date.now() - t0}ms)`);
  } catch (e) {
    // 抓取失敗就沿用上次的價格，避免一間店暫時壞咗就整間消失
    keepOld(shop, `FAILED (${e.message})`);
  }
}
for (const list of Object.values(prices)) list.sort((a, b) => a.price - b.price);

// ---------- 每日價格記錄（data/history.json） ----------
// days: ['2026-12-20', ...]；s['BP01-001_UR|en'] = [香港最低[], 香港中位數[], 海外最低[], 玩家放售最低[]]，同 days 對齊，冇資料 = null
// 每日（香港時間）一格；同一日再跑會覆蓋當日數值。保留 180 日。
const HIST_DAYS = 180;
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const hist = await readJson('data/history.json', { days: [], s: {} });
// 本站交易區嘅放售帖（public_listings，用公開 publishable key 讀）：每張卡每個版本最低放售價
const market = {};
try {
  const cfg = await readFile(new URL('js/config.js', root), 'utf8');
  const url = cfg.match(/supabaseUrl:\s*'([^']+)'/)?.[1], key = cfg.match(/supabaseAnonKey:\s*'([^']+)'/)?.[1];
  if (url && key) {
    const res = await fetch(`${url}/rest/v1/public_listings?select=type,card_id,lang,price,items&type=eq.sell&limit=5000`, { headers: { apikey: key } });
    if (!res.ok) throw new Error(res.status);
    const rows = await res.json();
    for (const l of rows) {
      const items = l.items && l.items.length ? l.items : [{ c: l.card_id, p: l.price }];
      for (const it of items) {
        const p = Number(it.p);
        if (!it.c || !(p > 0)) continue;
        const k = `${it.c}|${l.lang}`;
        market[k] = Math.min(market[k] ?? Infinity, p);
      }
    }
    report.push(`market: ${rows.length} sell listings, ${Object.keys(market).length} card prices`);
  }
} catch (e) { report.push(`market: FAILED (${e.message})`); }
const chg = {};
{
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  let idx = hist.days.indexOf(today);
  if (idx < 0) {
    hist.days.push(today);
    for (const ser of Object.values(hist.s)) ser.forEach((arr) => arr.push(null));
    idx = hist.days.length - 1;
  }
  const ids = new Set([...Object.keys(prices), ...Object.keys(market).map((k) => k.split('|')[0])]);
  for (const id of ids) {
    const list = prices[id] || [];
    for (const lang of ['en', 'zh']) {
      const shopOffers = list.filter((o) => o.kind === 'shop' && o.lang === lang && o.inStock);
      // 香港有貨就用有貨價；全部缺貨就用卡舖標價，等走勢唔會斷
      const hkAll = list.filter((o) => o.kind === 'shop' && o.lang === lang && o.region !== 'overseas');
      const hk = (hkAll.some((o) => o.inStock) ? hkAll.filter((o) => o.inStock) : hkAll).map((o) => o.price);
      const os = shopOffers.filter((o) => o.region === 'overseas').map((o) => o.price);
      const key = `${id}|${lang}`;
      const mk = market[key] ?? null;
      if (!hk.length && !os.length && mk == null && !hist.s[key]) continue;
      const ser = (hist.s[key] ||= [[], [], [], []]);
      if (ser.length < 4) ser.push([]);
      ser.forEach((arr) => { while (arr.length < hist.days.length) arr.push(null); });
      ser[0][idx] = hk.length ? r1(Math.min(...hk)) : null;
      ser[1][idx] = r1(median(hk));
      ser[2][idx] = os.length ? r1(Math.min(...os)) : null;
      ser[3][idx] = r1(mk);
    }
  }
  // 清走冇資料嘅舊日子
  while (hist.days.length > HIST_DAYS) { hist.days.shift(); for (const ser of Object.values(hist.s)) ser.forEach((arr) => arr.shift()); }
  for (const ser of Object.values(hist.s)) while (ser.length < 4) ser.push(hist.days.map(() => null));
  for (const [k, ser] of Object.entries(hist.s)) if (ser.every((arr) => arr.every((v) => v == null))) delete hist.s[k];
  await writeFile(new URL('data/history.json', root), JSON.stringify(hist));
}
// 同上一個有記錄嘅日子比較香港最低價：chg[key] = [之前, 今日]
for (const [k, ser] of Object.entries(hist.s)) {
  const lo = ser[0], last = lo.length - 1;
  if (lo[last] == null) continue;
  for (let i = last - 1; i >= 0; i--) if (lo[i] != null) { chg[k] = [lo[i], lo[last]]; break; }
}
report.push(`history: ${hist.days.length} day(s), ${Object.keys(hist.s).length} series, ${Object.keys(chg).length} with change`);

const out = {
  updatedAt: new Date().toISOString(),
  fx: { ...fx },
  chg,
  shops: [
    ...SOURCES.map((s) => ({ id: s.id, name: s.name, url: s.url, platform: s.platform, region: s.region, country: COUNTRY[s.country] || s.country, currency: s.currency })),
  ],
  prices,
};
await writeFile(new URL('data/prices.json', root), JSON.stringify(out));
// 每一彈原盒／單包價錢（data/sealed.json）；出錯都唔影響單卡價錢
try {
  const { data, report: rep } = await buildSealed(fx, await readJson('data/sealed.json', null));
  await writeFile(new URL('data/sealed.json', root), JSON.stringify(data));
  report.push(...rep);
} catch (e) { report.push(`sealed: FAILED (${e.message})`); }
console.log(report.join('\n'));
if (unmatched.length) console.log('unmatched samples:\n  ' + unmatched.join('\n  '));
console.log(`cards with prices: ${Object.keys(prices).length}`);
