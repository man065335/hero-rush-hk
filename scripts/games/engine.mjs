// 新遊戲共用引擎。每隻遊戲只需要喺 scripts/games/<遊戲>/game.mjs 寫：點攞官方卡表（catalog）、點由卡舖標題配返張卡（match）、原盒標題點認系列（sealed）。
// 輸出全部用慳位格式（scripts/pack.mjs）：cards.json、prices.json、history/<0–63>.json、sealed.json、shop-days.json
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { sleep, shopifyCollection, shopage, shoplineCategory, tcgcsv, overtimeSealed } from '../shops.mjs';
import { fetchFx } from '../overseas.mjs';
import { marketPrices } from '../market-prices.mjs';
import { shopDays } from '../shop-days.mjs';
import { buyPrices } from '../buy-prices.mjs';
import { sane } from '../sane-prices.mjs';
import { packCards, unpackCards, packPrices, unpackPrices, packHist, unpackHist, SHARDS, shardOf } from '../pack.mjs';

const root = new URL('../../', import.meta.url);
const readJson = async (p, fb) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch { return fb; } };
const write = (p, d) => writeFile(new URL(p, root), JSON.stringify(d));
export const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; hk-card-price-site/1.0)' };

// ---------- 攞網頁：慢慢嚟；403／429 即係人哋唔俾，立即停 ----------
export async function page(url, { json = false, headers = {}, tries = 4 } = {}) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(60000) }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) try { return await (json ? res.json() : res.text()); } catch (e) { if (i >= tries) throw e; } // 傳到一半斷線：再試
    if (res.status === 404) return null;
    if (i >= tries || res.status === 403 || res.status === 429) throw new Error(`${url}: HTTP ${res.status}`);
    await sleep(5000 * (i + 1));
  }
}
const SUIT = { hearts: '♥', clubs: '♣', spades: '♠', diams: '♦' };
export const text = (s) => String(s ?? '').replace(/<\/?[a-z!][^>]*>/gi, '').replace(/&amp;/g, '&').replace(/&(hearts|clubs|spades|diams);/g, (_, n) => SUIT[n]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
// 全形英數、各款橫線、星星統一寫法
export const norm = (s) => String(s ?? '').replace(/[－–—‐−]/g, '-').replace(/[Ａ-Ｚａ-ｚ０-９＋／]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/☆/g, '★').replace(/\s+/g, ' ').trim();
export const GRADED = /\bPSA\b|\bBGS\b|\bCGC\b|\bHGA\b|\bARS\b|鑑定|\bSAMPLE\b/i;

// ---------- 香港卡舖 ----------
const META = {
  beehive: { id: 'beehive', name: '皇巢卡店 Beehive', url: 'https://beehivetcg.com', platform: 'Shopify', host: 'beehivetcg.com', gap: 4000 },
  hktcg: { id: 'hktcg', name: 'HKTCG', url: 'https://www.hktcg.com', platform: 'Shopify', host: 'www.hktcg.com', gap: 4000 },
  bg: { id: 'bg', name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com', platform: 'Shopify', host: 'bgtcg.com', gap: 4000 },
  cardslash: { id: 'cardslash', name: 'Card Slash', url: 'https://www.cardslash.com.hk', platform: 'Shopage', domain: 'www.cardslash.com.hk' },
  championhall: { id: 'championhall', name: 'Champion Hall TCG', url: 'https://www.championhalltcg.com', platform: 'Shopage', domain: 'www.championhalltcg.com' },
  mycard: { id: 'mycard', name: 'MY咭', url: 'https://www.mycard113hk.com', platform: 'Shopage', domain: 'www.mycard113hk.com' },
  top3: { id: 'top3', name: 'TOP3 Card Game', url: 'https://top3tcg.com', platform: 'Shopage', domain: 'top3tcg.com' },
  bravesoul: { id: 'bravesoul', name: '闘卡魂 Brave Soul', url: 'https://www.bravesoulcard.com', platform: 'Shopline', origin: 'https://www.bravesoulcard.com' },
  logicdream: { id: 'logicdream', name: 'Logic Dream', url: 'https://www.logicdreamhk.com', platform: 'Shopline', origin: 'https://www.logicdreamhk.com' },
  topdraw: { id: 'topdraw', name: 'Topdraw', url: 'https://www.topdraw.hk', platform: 'Shopline', origin: 'https://www.topdraw.hk' },
  overtime: { id: 'overtime', name: 'OverTime TCG', url: 'https://ottcg.hk', platform: 'Storeberry' }, // 淨係原盒
};
// 圖檔名好多時就係官方編號，例如 BT27-104_P2.png、UA59BT_UPD-1-081_p2_c777….png
const fileOf = (src) => decodeURIComponent((src || '').split('/').at(-1).split('?')[0]).replace(/_[0-9a-f]{8}-[0-9a-f-]{27}(?=\.)/, '');
// 測試用：ROWS_DIR=資料夾 會存低攞過嘅貨品，再行唔使再問卡舖
const blocked = new Set(); // 今次有舖話請求太多：其他遊戲都唔好再敲佢門，用返上次價錢
async function rowsOf(id, src) {
  const dir = process.env.ROWS_DIR, f = dir && `${dir}/${id}-${[src].flat().map(String).join('+').replace(/[^\p{L}\p{N}-]+/gu, '_').slice(0, 80)}.json`;
  if (f) try { return JSON.parse(await readFile(f, 'utf8')); } catch {}
  if (blocked.has(id)) throw new Error('blocked earlier in this run');
  const rows = await fetchRows(id, src).catch((e) => { if (/^(403|429) /.test(e.message)) blocked.add(id); throw e; });
  if (f) await writeFile(f, JSON.stringify(rows));
  return rows;
}
async function fetchRows(id, src) {
  const m = META[id];
  if (process.env.SKIP_SHOPS?.split(',').includes(id)) throw new Error('skipped for this run');
  if (id === 'overtime') return (await overtimeSealed()).filter((r) => src.test(r.title)).map((r) => ({ ...r, sku: '', img: r.imageUrl, file: '', tags: '', type: '' }));
  if (m.domain) return (await shopage(m.domain, src)).map((r) => ({ title: r.title, price: r.price, inStock: r.inStock, sku: r.sku || '', img: r.imageUrl, file: fileOf(r.imageUrl), tags: '', type: '' }));
  if (m.origin) {
    const l = [];
    for (const c of [src].flat()) l.push(...await shoplineCategory(m.origin, encodeURIComponent(c)));
    return l.filter((r) => r.price > 0).map((r) => ({ title: r.title, price: r.price, inStock: r.inStock, sku: '', img: r.imageUrl, file: '', tags: '', type: '' })); // 售罄嘅冇標價
  }
  const out = [], seen = new Set();
  for (const h of [src].flat()) {
    for (const p of await shopifyCollection(m.host, encodeURIComponent(h), m.gap)) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      for (const v of p.variants) {
        const img = v.featured_image?.src || p.images?.[0]?.src || null;
        out.push({ title: p.variants.length > 1 ? `${p.title} [${v.title}]` : p.title, price: Number(v.price), inStock: !!v.available, sku: v.sku || '', img, file: fileOf(img), tags: p.tags.join(','), type: p.product_type || '' });
      }
    }
    await sleep(1500);
  }
  return out;
}
// 單卡：hk('beehive', 分類（可以多個）, 語言)。Shopage 兩間舖 src = 分類名嘅篩選函數
export const hk = (id, src, lang) => ({ ...META[id], fetchListings: async () => (await rowsOf(id, src)).filter((r) => !GRADED.test(r.title)).map((r) => ({ ...r, title: norm(r.title), raw: r.title, lang })) });

// ---------- 海外參考價（只用於英文版等美國有得買嘅卡） ----------
// TCGplayer：經 TCGCSV 每日公開檔。卡表入面 tp = TCGplayer 產品編號
const SUB = ['Normal', 'Holofoil', 'Unlimited', 'Unlimited Holofoil', '1st Edition', '1st Edition Holofoil', 'Foil', 'Cold Foil', 'Reverse Holofoil'];
export const tcgplayer = (cats) => ({
  id: 'tcgplayer', name: 'TCGplayer', url: 'https://www.tcgplayer.com', platform: 'TCGCSV', region: 'overseas', country: '美國', currency: 'USD', heavy: true,
  stamp: () => tcgcsv('last-updated.txt'),
  async fetchListings(cards) {
    const by = new Map(cards.filter((c) => c.tp).map((c) => [c.tp, c])), best = new Map();
    for (const cat of cats) for (const g of await tcgcsv(`tcgplayer/${cat}/groups`)) for (const x of await tcgcsv(`tcgplayer/${cat}/${g.groupId}/prices`)) {
      const c = by.get(x.productId), price = x.marketPrice ?? x.midPrice, r = (SUB.indexOf(x.subTypeName) + 99) % 99;
      if (c && price > 0 && !(best.get(c.id)?.r <= r)) best.set(c.id, { r, id: c.id, title: x.subTypeName, price, inStock: true, lang: c.lang });
    }
    return [...best.values()];
  },
});
// Cardmarket：官方每日公開價錢檔（一個檔一隻遊戲）。cm = Cardmarket 產品編號
export const cardmarket = (n) => ({
  id: 'cardmarket', name: 'Cardmarket', url: 'https://www.cardmarket.com', platform: 'Cardmarket price guide', region: 'overseas', country: '歐洲', currency: 'EUR', heavy: true,
  async fetchListings(cards) {
    const { priceGuides } = await page(`https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_${n}.json`, { json: true });
    const by = new Map(priceGuides.map((p) => [p.idProduct, p.trend > 0 ? p.trend : p.avg]));
    return cards.filter((c) => by.get(c.cm) > 0).map((c) => ({ id: c.id, title: c.number, price: by.get(c.cm), inStock: true, lang: c.lang }));
  },
});

// ---------- 卡表 ----------
export async function runCatalog(G) {
  const old = unpackCards(await readJson(G.dir + 'cards.json', []));
  const cards = await G.catalog(old);
  const ids = new Set(cards.map((c) => c.id));
  if (ids.size !== cards.length) throw new Error(`${G.id}: ${cards.length - ids.size} duplicate ids`);
  if (cards.length < old.length * 0.95) throw new Error(`${G.id}: only ${cards.length} cards (had ${old.length}), not saved`); // 官網改版或者攞漏咗，唔覆蓋
  await mkdir(new URL(G.dir, root), { recursive: true });
  if (G.zh) applyZh(cards, await readJson(G.dir + 'names-zh.json', {}));
  await write(G.dir + 'cards.json', packCards(cards));
  console.log(`${G.id}: ${cards.length} cards (${cards.length - old.length >= 0 ? '+' : ''}${cards.length - old.length}), ${new Set(cards.map((c) => c.set)).size} sets`);
  return cards;
}
// 逐個系列攞卡：已經有嘅舊系列唔再攞，只更新最新 n 個同未見過嘅。sets = [{ key, … }] 由新到舊；load(set) → 卡
export async function bySet(old, sets, { load, keyOf = (c) => c.src, newest = 3, gap = 2000, full = process.env.FULL, save }) {
  const have = new Map(), out = [];
  for (const c of old) (have.get(keyOf(c)) || have.set(keyOf(c), []).get(keyOf(c))).push(c);
  let i = 0, got = 0;
  for (const s of sets) {
    const was = have.get(s.key);
    if (was && !full && i++ >= newest) { out.push(...was); continue; }
    try {
      const l = await load(s);
      // 忽然少咗好多張，多數係攞漏咗，用返舊嘅
      if (was && l.length < was.length * 0.9) { out.push(...was); console.log(`  ${s.key}: ${l.length} < ${was.length}, kept old`); } else out.push(...l);
      if (++got % 10 === 0) { console.log(`  ${got} sets, ${out.length} cards`); await save?.(out); }
    } catch (e) { if (!was) throw e; out.push(...was); console.log(`  ${s.key}: ${e.message}, kept old`); }
    await sleep(gap);
  }
  return out;
}

// ---------- 價錢 ----------
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; };
// 中文卡名（卡舖標題學返嚟）：data/<遊戲>/names-zh.json = { 日文名: 中文名 }；圖款說明「（擴圖）」照跟
const bare = (s) => s.replace(/（[^（）]*）$/, '');
function applyZh(cards, zh) { let n = 0; for (const c of cards) { const z = zh[bare(c.nameJa)], v = z ? z + c.nameJa.slice(bare(c.nameJa).length) : c.nameZh; if (v !== c.nameZh) { c.nameZh = v; n++; } } return n; }

// 清走信唔過嘅價，回傳清走咗幾多個
export function dropOdd(prices, byId) {
  let n = 0;
  const keep = (id, f) => { const l = prices[id].filter(f); n += prices[id].length - l.length; if (l.length) prices[id] = l; else delete prices[id]; };
  // 佔位價：新系列未定價，間舖成套寫同一個價（例如全部 $999）。同舖同系列 5 張或以上同價（$500 起），而且貴到離譜、貴過其他舖 4 倍，或者普通卡同頂級卡都係呢個價，就當係
  const same = {};
  for (const [id, l] of Object.entries(prices)) for (const o of l) if (o.region !== 'overseas' && o.price >= 500) (same[`${o.shop}|${byId.get(id)?.set}|${o.price}`] ||= []).push([id, o]);
  const fake = new Set();
  for (const g of Object.values(same)) {
    if (g.length < 5) continue;
    const gap = median(g.flatMap(([id, o]) => { const x = prices[id].filter((y) => y.shop !== o.shop).map((y) => y.price); return x.length ? [o.price / Math.min(...x)] : []; }));
    if (g[0][1].price >= 10000 || gap >= 4 || (g.length >= 10 && new Set(g.map(([id]) => byId.get(id)?.rarity)).size >= 4)) for (const [id, o] of g) fake.add(o);
  }
  for (const id of new Set(Object.keys(prices))) keep(id, (o) => !fake.has(o));
  // 防配錯：明顯係另一個版本嘅價錢唔收（sane-prices.mjs）；3 個或以上報價時，香港舖平過中位數 8 倍嘅多數係攞咗普通版嘅價
  for (const [id, l] of Object.entries(prices)) {
    const mid = [...l].sort((a, b) => a.price - b.price)[l.length >> 1].price, ok = new Set(sane(l));
    keep(id, (o) => ok.has(o) && !(l.length >= 3 && mid >= 200 && o.region !== 'overseas' && o.price * 8 < mid));
  }
  return n;
}

export async function runPrices(G, skipHeavy = false) {
  const cards = unpackCards(await readJson(G.dir + 'cards.json', [])), old = unpackPrices(await readJson(G.dir + 'prices.json', { prices: {} }));
  const X = { cards, byId: new Map(cards.map((c) => [c.id, c])), byNumber: new Map() };
  for (const c of cards) (X.byNumber.get(c.number) || X.byNumber.set(c.number, []).get(c.number)).push(c);
  G.index?.(X);
  const prices = {}, unmatched = [], stamps = { ...old.stamps }, t00 = Date.now();
  const report = { push: (...l) => l.forEach((x) => console.log(`[${G.id} ${Math.round((Date.now() - t00) / 1000)}s] ${x}`)) }; // 即時印，邊間舖慢一眼睇到
  const add = (id, o) => (prices[id] ||= []).push(o);
  let fx = old.fx || { HKD: 1 };
  try { fx = await fetchFx(); } catch (e) { report.push(`fx: FAILED (${e.message})`); }
  for (const shop of G.shops) {
    const keepOld = (why, fresh) => {
      let n = 0;
      for (const [id, l] of Object.entries(old.prices)) for (const o of l) if (o.shop === shop.id && X.byId.has(id)) { const { stale, ...x } = o; add(id, fresh ? x : { ...x, stale: true }); n++; }
      report.push(`${shop.id}: ${why}, kept ${n} old prices`);
    };
    if (skipHeavy && shop.heavy) { keepOld('skipped (heavy)'); continue; }
    const t0 = Date.now(), os = shop.region === 'overseas';
    try {
      const stamp = await shop.stamp?.();
      if (stamp && stamp === stamps[shop.id]) { keepOld('no update since last run', true); continue; }
      const rate = os ? fx[shop.currency] : 1;
      if (!rate) throw new Error(`no ${shop.currency} rate`);
      const rows = await shop.fetchListings(cards);
      if (!rows.length) throw new Error('empty');
      G.prepare?.(rows, X);
      let n = 0;
      const zh = G.zh && await readJson(G.dir + 'names-zh.json', {});
      const lowest = new Map(); // 同一間舖同一張卡有幾個 listing：有貨先，再揀最平
      for (const r of rows) {
        const price = os ? r1(r.price * rate) : r.price;
        // $0、$9,999、$99,999… 係「未定價／缺貨」佔位價；HKTCG 嘅價睇落係原價乘 1.4，所以佢嘅 9999 會變 13999
        if (!(price >= (os ? 0.1 : 1)) || price >= 99999 || r.price === 9999 || r.price === 13999) continue;
        const id = r.id || G.match(r, X, shop.id);
        if (!id) { unmatched.push(`${shop.id}: ${r.title} $${price} [${r.sku || ''} ${r.file || ''}]`); continue; }
        n++;
        if (zh) { const z = G.zh(r, shop.id), b = bare(X.byId.get(id).nameJa); if (z) zh[b] ||= z; }
        const k = `${id}|${r.lang}`, was = lowest.get(k), o = { shop: shop.id, price, inStock: !!r.inStock, lang: r.lang, kind: 'shop', ...(os && { region: 'overseas', cur: shop.currency, orig: r.price }) };
        if (!was || (o.inStock && !was.inStock) || (o.inStock === was.inStock && price < was.price)) lowest.set(k, o);
      }
      for (const [k, o] of lowest) add(k.slice(0, k.lastIndexOf('|')), o);
      if (stamp) stamps[shop.id] = stamp;
      if (zh) { await write(G.dir + 'names-zh.json', zh); const c = applyZh(cards, zh); if (c) { await write(G.dir + 'cards.json', packCards(cards)); report.push(`Chinese names: ${Object.keys(zh).length}, cards updated ${c}`); } }
      report.push(`${shop.id}: ${rows.length} listings, ${n} matched, ${lowest.size} cards (${Date.now() - t0}ms)`);
    } catch (e) { keepOld(`FAILED (${e.message})`); }
  }
  for (const l of Object.values(prices)) l.sort((a, b) => a.price - b.price);
  const dropped = dropOdd(prices, X.byId);
  report.push(`outliers dropped: ${dropped}`);

  await saveHistory(G, prices);
  const chg = await shopDays(new URL(G.dir + 'shop-days.json', root), prices, G.langs);
  const { buy, report: rep, unmatched: un } = G.buy ? await buyPrices(G.buy.src, (r) => G.buy.match(r, X), old.buy, prices, skipHeavy) : { report: [], unmatched: [] };
  report.push(...rep); unmatched.push(...un);
  await write(G.dir + 'prices.json', packPrices({
    updatedAt: new Date().toISOString(), fx, chg, stamps,
    shops: G.shops.map((s) => ({ id: s.id, name: s.name, url: s.url, platform: s.platform, region: s.region || 'hk', country: s.country || '香港', currency: s.currency || 'HKD' })),
    prices, buy,
  }));
  if (G.sealed) try {
    const { data, report: r } = await buildSealed(G, X, await readJson(G.dir + 'sealed.json', null), fx, skipHeavy);
    await write(G.dir + 'sealed.json', data);
    report.push(...r);
  } catch (e) { report.push(`sealed: FAILED (${e.message})`); }
  report.push(`cards with prices: ${Object.keys(prices).length} / ${cards.length}, unmatched listings: ${unmatched.length}`);
  if (process.env.UNMATCHED) await writeFile(`${process.env.UNMATCHED}-${G.id}.txt`, unmatched.join('\n'));
}

// 每日價格記錄（香港最低、香港中位數、海外最低、本站玩家放售最低）。分 64 份，只記變動；海外價郁少過 2% 唔記，免得日日都寫
async function saveHistory(G, prices) {
  const hist = { days: [], s: {} };
  for (let i = 0; i < SHARDS; i++) {
    const h = await readJson(`${G.dir}history/${i}.json`, null);
    if (h) { const u = unpackHist(h); hist.days = u.days; Object.assign(hist.s, u.s); }
  }
  let market = {};
  try { market = (await marketPrices(root, G.id)).market; } catch (e) { console.log(`market: FAILED (${e.message})`); }
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  let idx = hist.days.indexOf(today);
  if (idx < 0) { hist.days.push(today); for (const ser of Object.values(hist.s)) ser.forEach((a) => a.push(null)); idx = hist.days.length - 1; }
  const min = (l) => (l.length ? r1(Math.min(...l)) : null);
  for (const id of new Set([...Object.keys(prices), ...Object.keys(market).map((k) => k.slice(0, k.lastIndexOf('|'))), ...Object.keys(hist.s).map((k) => k.slice(0, k.lastIndexOf('|')))])) for (const lang of G.langs) {
    const key = `${id}|${lang}`, l = (prices[id] || []).filter((o) => o.lang === lang), pick = (a) => (a.some((o) => o.inStock) ? a.filter((o) => o.inStock) : a).map((o) => o.price);
    const local = pick(l.filter((o) => o.region !== 'overseas')), os = pick(l.filter((o) => o.region === 'overseas')), mk = market[key] ?? null;
    if (!local.length && !os.length && mk == null && !hist.s[key]) continue;
    const ser = (hist.s[key] ||= [[], [], [], []]), n = hist.days.length;
    ser.forEach((a) => { while (a.length < n) a.push(null); });
    const was = ser[2].slice(0, idx).findLast((v) => v != null), now = min(os);
    ser[0][idx] = min(local); ser[1][idx] = r1(median(local)); ser[3][idx] = r1(mk);
    ser[2][idx] = now != null && was != null && Math.abs(now - was) < was * 0.02 ? was : now;
  }
  while (hist.days.length > 180) { hist.days.shift(); for (const ser of Object.values(hist.s)) ser.forEach((a) => a.shift()); }
  const parts = Array.from({ length: SHARDS }, () => ({}));
  for (const [k, ser] of Object.entries(hist.s)) if (ser.some((a) => a.some((v) => v != null))) parts[shardOf(k.slice(0, k.lastIndexOf('|')))][k] = ser;
  await mkdir(new URL(`${G.dir}history/`, root), { recursive: true });
  await Promise.all(parts.map((s, i) => write(`${G.dir}history/${i}.json`, packHist({ days: hist.days, s }))));
}

// ---------- 原盒／單包／預組 ----------
// G.sealed = { src: { 舖: 分類 }, set(標題, X, 語言) → 系列編號, skip?, lang?(標題) → 語言或 null（唔收）, packs?(系列) → 每盒包數, us? }
const SKIP = /卡套|sleeve|playmat|卡墊|卡墊|\bmat\b|ケース|卡盒|收納|storage|\bcase\b|空盒|空炮|吉盒|full\s*set|訂單|预订|預訂|pre-?order|簡中|简中|簡體|简体|繁中|中文版|official card|官方卡套|\bset of\b|sticker|binder|album|卡冊|championship|championships/i;
const DECK = /預組|牌組|基本組|起始|構築|スターター|スタート|starter|\bdeck\b|structure/i, PACK = /\bpacks?\b(?!.*\b(?:box|display)\b)|單包|单包|散包|一包|(?<!\d)1\s*包/i, BOX = /\bbox\b|\bdisplay\b|原盒|一盒|補充盒|booster(?!\s*pack)|補充包|擴充包/i;
export async function buildSealed(G, X, old, fx, skipHeavy) {
  const by = {}, report = [], byLang = G.byLang;
  const put = (lang, set, type, o) => (((by[lang] ||= {})[set] ||= { box: [], pack: [], deck: [], packsPerBox: null, img: null })[type]).push(o);
  const keepOld = (shop, why) => {
    let n = 0;
    for (const [lang, sets] of Object.entries(old?.byLang || { [G.langs[0]]: old?.sets || {} })) for (const [set, s] of Object.entries(sets)) for (const type of ['box', 'pack', 'deck']) for (const o of s[type] || []) if (o.shop === shop) { put(lang, set, type, { ...o, stale: true, img: s.img }); n++; }
    report.push(`sealed ${shop}: ${why}, kept ${n} old`);
  };
  const S = G.sealed, deckSets = new Set(X.cards.filter((c) => /デッキ|\bdeck\b/i.test(c.setName || '')).map((c) => c.set));
  if (S.us) {
    if (skipHeavy) keepOld('tcgplayer', 'skipped (heavy)');
    else try { let n = 0; for (const { lang, set, type, orig, ...o } of await S.us(X)) if (orig > 0) { put(lang, set, type, { ...o, shop: 'tcgplayer', price: r1(orig * fx.USD), inStock: true, region: 'overseas', cur: 'USD', orig }); n++; } report.push(`sealed tcgplayer: ${n} prices`); } catch (e) { keepOld('tcgplayer', `FAILED (${e.message})`); }
  }
  const lost = [];
  for (const [id, src] of Object.entries(S.src)) try {
    const rows = await rowsOf(id, src);
    let n = 0;
    for (const r of rows) {
      const title = norm(r.title), lang = S.lang ? S.lang(title) : G.langs[0];
      if (!lang || SKIP.test(title) || S.skip?.test(title) || !(r.price > 0 && r.price < 99999) || r.price === 9999) continue;
      const set = S.set(title, X, lang, r);
      let type = set && (S.type?.(title, set, r) || (DECK.test(title) ? 'deck' : PACK.test(title) ? 'pack' : BOX.test(title) ? 'box' : null));
      if (type === 'box' && deckSets.has(set)) type = 'deck'; // 系列本身係預組，標題寫「原盒」都係一副
      if (!type) { if (!set) lost.push(`sealed ${id}: ${title} $${r.price}`); continue; }
      // 同海外參考價差太遠，多數唔係同一樣嘢
      const ref = by[lang]?.[set]?.[type].find((o) => o.shop === 'tcgplayer')?.price;
      if (ref && (r.price < ref * 0.3 || r.price > ref * 5)) { report.push(`  sealed dropped: ${title} $${r.price} (ref $${ref})`); continue; }
      put(lang, set, type, { title: r.title, shop: id, price: r.price, inStock: r.inStock, lang, img: r.img });
      n++;
    }
    report.push(`sealed ${id}: ${rows.length} products, ${n} kept`);
  } catch (e) { keepOld(id, `FAILED (${e.message})`); }
  // 缺貨、冇第二間舖對得返、又貴過同一隻遊戲原盒中位數 8 倍：多數係成箱價或者亂標，唔收
  for (const [lang, sets] of Object.entries(by)) {
    const mid = median(Object.values(sets).flatMap((s) => s.box.map((o) => o.price)));
    for (const [set, s] of Object.entries(sets)) if (s.box.length === 1 && !s.box[0].inStock && s.box[0].price > mid * 8) { report.push(`  sealed dropped: ${set} ${lang} ${s.box[0].title} $${s.box[0].price} (median $${mid})`); s.box = []; }
    by[lang] = Object.fromEntries(Object.entries(sets).filter(([, s]) => s.box.length || s.pack.length || s.deck.length));
  }
  for (const [lang, sets] of Object.entries(by)) for (const [set, s] of Object.entries(sets)) {
    // 一包唔會貴過一盒嘅三分一（標題寫錯）；一盒唔會平過 5 包
    const box = median(s.box.map((o) => o.price)), pack = median(s.pack.map((o) => o.price));
    if (box) s.pack = s.pack.filter((o) => o.price <= box / 3);
    if (pack && s.box.length > 1) s.box = s.box.filter((o) => o.price > pack * 3);
    s.packsPerBox = s.box.find((o) => o.packs)?.packs || S.packs?.(set, lang) || null;
    const all = [...s.box, ...s.deck, ...s.pack];
    s.img = (all.find((o) => o.img && o.shop === 'tcgplayer') || all.find((o) => o.img))?.img || null;
    for (const t of ['box', 'pack', 'deck']) s[t] = s[t].map(({ img, packs, ...o }) => o).sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
    if (!s.deck.length) delete s.deck;
  }
  if (process.env.UNMATCHED) await writeFile(`${process.env.UNMATCHED}-${G.id}-sealed.txt`, lost.join('\n'));
  const shops = Object.fromEntries(Object.keys(S.src).map((id) => [id, { name: META[id].name, url: META[id].url }]));
  return { data: { updatedAt: new Date().toISOString(), shops, ...(byLang ? { byLang: by } : { sets: by[G.langs[0]] || {} }) }, report };
}

// TCGplayer 原盒／單包／預組參考價（英文版遊戲）。setOf(group) → 系列編號
export const tcgSealed = (cat, lang, setOf, { box = /Booster (?:Box|Display)$/i, pack = /Booster Pack$/i, deck = /Deck\b(?!.*(?:Case|Display|Set of))/i } = {}) => async (X) => {
  const out = [];
  for (const g of await tcgcsv(`tcgplayer/${cat}/groups`)) {
    const set = await setOf(g, X);
    if (!set) continue;
    const items = (await tcgcsv(`tcgplayer/${cat}/${g.groupId}/products`)).filter((p) => !p.extendedData.some((e) => e.name === 'Number') && !/\bcase\b|sleeved|half|enhanced|deluxe|code card|\bset of\b/i.test(p.name));
    if (!items.length) continue;
    const price = new Map((await tcgcsv(`tcgplayer/${cat}/${g.groupId}/prices`)).map((x) => [x.productId, x.marketPrice ?? x.midPrice]));
    for (const p of items) {
      const type = box.test(p.name) ? 'box' : pack.test(p.name) ? 'pack' : deck.test(p.name) ? 'deck' : null;
      if (!type) continue;
      const desc = p.extendedData.map((e) => e.value).join(' ').replace(/<[^>]+>/g, ' ');
      out.push({ lang, set, type, orig: price.get(p.productId), title: p.name, img: p.imageUrl?.replace('_200w', '_400w') || null, packs: type === 'box' ? Number(desc.match(/(\d+)\s+(?:\w+\s+){0,3}booster packs/i)?.[1]) || null : null });
    }
  }
  return out;
};
