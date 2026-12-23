// One Piece：抓各卡舖單卡價 → 配對卡號同版本 → 寫 data/one-piece/prices.json 同 history.json
// 用法：node scripts/games/one-piece/update-prices.mjs [--skip-heavy]
// 同一卡號有普通、異畫、SP、再版等版本；配唔到把握嘅（再版、特別異畫、漫畫、狀態卡等）寧願唔配。
import { readFile, writeFile } from 'node:fs/promises';
import { shops as hkShops } from './shops.mjs';
import { buildSealed } from './sealed.mjs';
import { yuyutei, kyo } from '../../overseas-games.mjs';
import { fetchFx } from '../../overseas.mjs';
import { marketPrices } from '../../market-prices.mjs';
import { shopDays } from '../../shop-days.mjs';
import { buyPrices } from '../../buy-prices.mjs';

const root = new URL('../../../', import.meta.url);
const DIR = 'data/one-piece/';
const LANGS = ['ja']; // One Piece 淨係做日文版（官方冇出繁體中文版）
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

const NUM_RE = /\b(OP|ST|EB|PRB)\s*(\d{2})\s*-\s*(\d{3})\b|\bP\s*-\s*(\d{3})\b/i;
const PARALLEL = /異畫|異圖|异画|パラレル|parallel|\bP\s*-\s*(L|C|UC|R|SR|SEC)\b/i;
const SP = /SP卡|\bSP\b|スペシャル/i;
// 呢啲版本太多變化，唔配
const SKIP = /再録|爆框|PROMO|プロモ|キャンペーン|特別|漫畫|漫画|コミック|manga|金字|金框|銀異|銀框|海賊旗|有紋|紋|狀態|状態|簽名|サイン|PSA|BGS|CGC|鑑定|宝箱|トレジャー|treasure|プレミアム|premium|Tournament|大会|フラッグシップ|優勝|\bDON\b|ドン!!|SECRET|FILE|\bver\b|Asia|比賽|セット|パック|L\+|\([^)]*版|閃|異圖卡\s*\d|\|\s*(?:P-?\s*)?(?:L|C|UC|R|SR|SEC|P)\s+\d\b/i;

export function matchTitle(title) {
  const t = String(title).replace(/[－–—]/g, '-').replace(/[Ａ-Ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  const m = t.match(NUM_RE);
  if (!m) return null;
  const number = m[4] ? `P-${m[4]}` : `${m[1].toUpperCase()}${m[2]}-${m[3]}`;
  const cands = byNumber.get(number);
  if (!cands || SKIP.test(t)) return null;
  const base = byId.get(number);
  // 「(PRB01収録)」= 喺 PRB01 再版嘅普通版；再版嘅異畫有幾款，唔配
  const re = t.match(/\(?(OP|EB|ST|PRB)(\d{2})\s*(?:收錄|収録)/i);
  if (re) {
    if (PARALLEL.test(t) || SP.test(t.replace(m[0], ''))) return null;
    const r = cands.filter((c) => /_r\d+$/.test(c.id) && c.set === (re[1] + re[2]).toUpperCase());
    return r.length === 1 ? r[0].id : null;
  }
  // ACard 會寫【 [OP09] OP05-067 SP 】、BG 會寫「OP14-041 … P-L 異圖卡(EB05)」：用佢揀邊一彈出嘅版本
  const set = (t.match(/[[(](OP|EB|ST|PRB)(\d{2})[\])]/i) || []).slice(1).join('').toUpperCase();
  if (/(?:^|[\s|【\]])TR(?=[\s|】]|$)/.test(t)) {
    const tr = cands.filter((c) => c.rarity === 'TR' && (!set || c.set === set));
    return tr.length === 1 ? tr[0].id : null;
  }
  if (SP.test(t.replace(m[0], ''))) {
    const sp = cands.filter((c) => c.rarity === 'SP卡' && (!set || c.set === set));
    return sp.length === 1 ? sp[0].id : null;
  }
  if (PARALLEL.test(t)) {
    if (!base) return null;
    if (set && set !== base.set) {
      const v = cands.filter((c) => /_p\d+$/.test(c.id) && c.set === set && c.rarity === base.rarity);
      return v.length === 1 ? v[0].id : null;
    }
    // 原本嗰彈最細號碼嘅異畫（_p1）；同彈第二張異畫通常係特別異畫／漫畫，價錢差好遠
    const p = cands.filter((c) => /_p\d+$/.test(c.id) && c.set === base.set && c.rarity === base.rarity)
      .sort((a, b) => Number(a.id.split('_p')[1]) - Number(b.id.split('_p')[1]));
    return p[0]?.id || null;
  }
  if (!base || base.rarity === 'SP卡') return null;
  // 標題寫咗稀有度就要對得上（L 卡 BG 會寫 L）
  const rar = t.replace(m[0], ' ').match(/(?:^|[\s|【\]])(L|C|UC|R|SR|SEC)(?=[\s|】]|$)/);
  if (rar && rar[1] !== base.rarity) return null;
  return base.id;
}

// ---------- 卡舖收卡表 → 卡 ----------
// 有官方版本編號就用佢，但稀有度同系列要對得上先信；冇編號就跟標題配（超級異畫 P-SRP 呢類冇編號就唔配）
function matchBuy(r) {
  if (r.img || r.special) return byId.has(r.img) ? r.img : null; // HKTCG
  const rar = (r.rar || '').match(/^(P-)?(L|C|UC|R|SR|SEC|SP|TR|P)(P?)$/), set = r.title.match(/^【(OP|EB|ST|PRB)-?(\d{2})】/);
  if (r.sku == null) return matchTitle(r.title);
  if (!rar) return null;
  const c = byId.get(r.sku), from = set && set[1] + set[2], n = Number(r.sku.split('_p')[1] || 0);
  const same = c && (!from || c.set === from) && (rar[2] === 'SP' ? c.rarity === 'SP卡' : c.rarity === rar[2] && (rar[1] ? n >= (rar[3] ? 2 : 1) : !n || !!from || rar[2] === 'TR'));
  if (same) return c.id;
  if (rar[3] || (from && rar[2] !== 'SP')) return null;
  return matchTitle(r.title.replace(/^【([^】]+)】/, '[$1] '));
}

// ---------- 海外：罕貴度同系列都分開列明 ----------
// set = 'OP05'；kind = '' 普通、'P' 異畫、'SP'／'TR'
function pick(number, set, rarity, kind) {
  const c = (byNumber.get(number) || []).filter((x) => x.set === set && (kind === 'SP' ? x.rarity === 'SP卡' : kind === 'TR' ? x.rarity === 'TR' : x.rarity === rarity && /_p\d+$/.test(x.id) === (kind === 'P')));
  // 補充包同彈第二張異畫通常係特別異畫，所以揀最細號碼；PRB 每張卡有幾款閃卡，分唔到就唔配
  if (kind === 'P' && !/^PRB/.test(set)) c.sort((a, b) => a.variant - b.variant).splice(1);
  return c.length === 1 ? c[0].id : null;
}
const YY_SKIP = /スーパーパラレル|サイン|箔押し|描き下ろし|左側|中央|右側|エラッタ|ホロ|記念|付録|大会|優勝/;
const KYO_RAR = { Common: 'C', Uncommon: 'UC', Rare: 'R', 'Super Rare': 'SR', 'Secret Rare': 'SEC', Leader: 'L' };
const KYO_SKIP = /foil|full art|gold|silver|reprint|topper|heroine leader|wanted|manga|gem|diamond|navy|metal|alternate|yabuki|special|signed/i;
const shops = [
  ...hkShops,
  yuyutei({
    game: 'opc', first: 'op01', sets: /^(op|eb|prb|st)\d{2}$/,
    match: (r) => (YY_SKIP.test(r.name) ? null : pick(r.number, r.set, r.rarity.replace(/^P-/, ''), /^(SP|TR)$/.test(r.rarity) ? r.rarity : /^P-/.test(r.rarity) ? 'P' : '')),
  }),
  kyo({
    productLine: 'OPJP',
    match: (r) => {
      const set = (r.set.match(/^(OP|EB|PRB|ST)\d{2}(?=:)/) || [])[0], rar = r.rarity.replace(/\s*\(OP\)$/, '');
      const ver = (r.name.match(/\([^)]*\)/g) || []).join('');
      if (!set || KYO_SKIP.test(ver)) return null;
      if (rar === 'Special Parallel' || /\(SP\)/.test(ver)) return pick(r.number, set, null, 'SP');
      return KYO_RAR[rar] ? pick(r.number, set, KYO_RAR[rar], /par[ae]llel/i.test(ver) ? 'P' : '') : null;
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
// 防配錯：同一張卡有 3 個或以上報價時，貴過中位數 10 倍嗰啲多數係特別版，唔收（同高達一樣）
let dropped = 0;
for (const [id, list] of Object.entries(prices)) {
  list.sort((a, b) => a.price - b.price);
  if (list.length < 3) continue;
  const mid = list[list.length >> 1].price;
  prices[id] = list.filter((o) => o.price < 50 || o.price <= mid * 10);
  dropped += list.length - prices[id].length;
}
report.push(`outliers dropped: ${dropped}`);

// 卡舖收卡價：每日一次。有官方版本編號就直接用，冇就跟卡舖標題配
const { buy, report: buyRep, unmatched: buyUn } = await buyPrices({ beehive: [[1599, 'ja']], hktcg: 'onepiece', bg: 'One Piece' }, matchBuy, old.buy, prices, only ? !only.includes('buy') : skipHeavy);
report.push(...buyRep); unmatched.push(...buyUn);
// BG 嘅超級異畫（OP18-065_p2）標題同普通異畫（_p1）一模一樣：售價貴過其他報價 5 倍，又去到收卡表嗰張超級異畫嘅價位，就搬返去 _p2
for (const [id, list] of Object.entries(prices)) {
  const c = byId.get(id), up = /_p1$/.test(id) && byId.get(id.replace(/_p1$/, '_p2')), top = up && up.set === c.set && up.rarity === c.rarity && buy.p[`${up.id}|ja`]?.[0][1];
  if (!top) continue;
  const low = Math.min(...list.map((o) => o.price)), far = list.filter((o) => o.price > low * 5 && o.price >= top * 0.8);
  if (far.length) { prices[id] = list.filter((o) => !far.includes(o)); far.forEach((o) => add(up.id, o)); }
}

// ---------- 每日價格記錄（同 Hero Rush 一樣格式） ----------
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; };
const hist = await readJson(DIR + 'history.json', { days: [], s: {} });
// 第四欄：本站玩家放售最低價
let market = {};
try { const r = await marketPrices(root, 'one-piece'); market = r.market; console.log(`market: ${r.n} sell listings`); } catch (e) { console.log(`market: FAILED (${e.message})`); }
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

await writeFile(new URL(DIR + 'prices.json', root), JSON.stringify({
  updatedAt: new Date().toISOString(), fx, chg,
  shops: shops.filter((s) => !s.disabled).map((s) => ({ id: s.id, name: s.name, url: s.url, platform: s.platform, region: s.region || 'hk', country: s.country || '香港', currency: s.currency || 'HKD' })),
  prices, buy,
}));
// 每一彈原盒／單包／預組價錢；出錯都唔影響單卡價錢
if (!only) try {
  const { data, report: rep } = await buildSealed(await readJson(DIR + 'sealed.json', null));
  await writeFile(new URL(DIR + 'sealed.json', root), JSON.stringify(data));
  report.push(...rep);
} catch (e) { report.push(`sealed: FAILED (${e.message})`); }
console.log(report.join('\n'));
console.log(`cards with prices: ${Object.keys(prices).length}, unmatched listings: ${unmatched.length}`);
if (process.env.UNMATCHED) await writeFile(process.env.UNMATCHED, unmatched.join('\n'));
