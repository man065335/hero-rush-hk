// 寶可夢每個系列嘅原盒（box）同單包（pack）價錢 → data/pokemon/sealed.json
// 由 update-prices.mjs 呼叫；單獨試：node scripts/games/pokemon/sealed.mjs（只印結果，唔寫檔）
// 日文同英文卡表分開，系列編號會撞（兩邊都有 SV10），所以分 byLang.ja／byLang.en 儲存。
// 規則：
//   1. 香港舖標題要寫明日文或英文；繁中、簡中盒唔收（卡表冇呢兩個版本，放埋一齊會令人以為係日文盒價）。
//   2. 只收補充包原盒同單包，唔收 ETB、Bundle（6 包）、禮盒、牌組、鐵盒、卡套。
//   3. 海外參考：TCGCSV（TCGplayer 每日公開價），每盒包數同盒圖都由佢嚟。
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { tcgcsv, shopage, shopifyCollection, overtimeSealed } from '../../shops.mjs';

const root = new URL('../../../', import.meta.url);
const SKIP_RE = /elite|trainer|訓練師|\btin\b|鐵盒|collection|bundle|組合|禮盒|牌組|\bdeck|卡組|卡套|卡盒|收納|sleeve|full\s*set|futuristic|poster|\bcase\b|訂單|预订|預訂|pre-?order|空炮|吉盒|\bhalf\b|enhanced|deluxe|build|blister|single|鑑定|PSA|^6\s*-|鑰匙|桌墊/i;
const PACK_RE = /散包|單包|单包|booster pack|\bpack\b|\b1\s*包/i;
const BOX_RE = /^36\s*-|booster (display )?box|display|原盒|一盒|\bbox\b|\(\s*\d+\s*包\s*\)/i;

function langOf(t) {
  if (/日文|日版|日板|日本版/.test(t)) return 'ja';
  if (/英文|英語|美版|\bEN\b/i.test(t)) return 'en';
  return /[\u3400-\u9fff\u3040-\u30ff]/.test(t.replace(/散包|單包|一包|原盒/g, '')) ? null : 'en';
}
// 日文：標題有系列編號（SV8A、M1L…）；英文：標題有系列名
function setOf(t, lang, sets) {
  if (lang === 'ja') {
    const codes = [...t.matchAll(/(?<![A-Za-z0-9])(SV\d{1,2}[A-Z]?|M\d{1,2}[A-Z]?)(?![A-Za-z0-9])/gi)].map((m) => m[1].toUpperCase());
    return [...sets.keys()].find((s) => codes.includes(s.toUpperCase())) || null;
  }
  const s = t.toLowerCase().replace(/[^a-z0-9&]+/g, ' ');
  const generic = /^(mega evolution|scarlet & violet)$/i; // 呢兩個同時係世代名，要成個標題淨返佢先算
  const hit = [...sets].filter(([, n]) => !generic.test(n)).sort((a, b) => b[1].length - a[1].length).find(([, n]) => ` ${s} `.includes(` ${n.toLowerCase()} `));
  if (hit) return hit[0];
  if (/\bphantasmal\b/.test(s)) return 'ME02'; // Champion Hall 簡寫
  const rest = s.replace(/\b(pok mon|pokemon|tcg|ptcg|trading card game|booster|display|box|pack|36)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return [...sets].find(([, n]) => n.toLowerCase() === rest)?.[0] || null;
}
function typeOf(t, lang, price) {
  if (/1\s*pack\b|一包/i.test(t)) return 'pack'; // OverTime：「Booster Box 1Pack (一包)」
  if (PACK_RE.test(t) && !/^36\s*-|\bbox\b|原盒/i.test(t)) return 'pack';
  if (BOX_RE.test(t)) return 'box';
  // 標題冇講：睇價錢，中間嗰段分唔到就唔要
  const [pack, box] = lang === 'ja' ? [100, 200] : [200, 800];
  return price <= pack ? 'pack' : price >= box ? 'box' : null;
}

const HK = [
  { id: 'championhall', name: 'Champion Hall TCG', url: 'https://www.championhalltcg.com',
    fetch: () => shopage('www.championhalltcg.com', (n) => /寶可夢|pok[eé]mon/i.test(n)) },
  { id: 'overtime', name: 'OverTime TCG', url: 'https://ottcg.hk', fetch: async () => (await overtimeSealed()).filter((r) => /pok[eé]mon/i.test(r.title)) },
  { id: 'bg', name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com',
    fetch: async () => (await shopifyCollection('bgtcg.com', 'products-pokemon-bao-ke-meng')).flatMap((p) => p.variants.map((v) => ({
      title: p.variants.length > 1 ? `${p.title} — ${v.title}` : p.title, price: Number(v.price), inStock: !!v.available,
      imageUrl: v.featured_image?.src || p.images?.[0]?.src || null }))) },
];

async function usPrices(sets, put, usd) {
  const J = (path) => tcgcsv(`tcgplayer/${path}`);
  let n = 0;
  for (const [cat, lang] of [[3, 'en'], [85, 'ja']]) {
    for (const g of await J(`${cat}/groups`)) {
      if (g.publishedOn < '2022-12') continue; // 朱紫之前
      const [, code, name] = g.name.match(/^([^:]+):\s*(.+)$/) || [null, '', g.name];
      const set = [...sets[lang].keys()].find((s) => s.toUpperCase() === code.toUpperCase())
        || (lang === 'en' && [...sets.en].find(([, x]) => x.toLowerCase() === name.toLowerCase().replace(/^scarlet & violet (?=151)/, ''))?.[0]);
      if (!set) continue;
      const products = (await J(`${cat}/${g.groupId}/products`)).filter((p) => /Booster (Box|Pack)$/.test(p.name) && !/half|enhanced|deluxe|sleeved|code card/i.test(p.name));
      if (!products.length) continue;
      const price = new Map((await J(`${cat}/${g.groupId}/prices`)).map((x) => [x.productId, x.marketPrice]));
      for (const p of products) {
        const orig = price.get(p.productId);
        if (!(orig > 0)) continue;
        const desc = p.extendedData.map((e) => e.value).join(' ').replace(/<[^>]+>/g, ' ');
        put(lang, set, /Box$/.test(p.name) ? 'box' : 'pack', {
          title: p.name, shop: 'tcgplayer', price: Math.round(orig * usd * 10) / 10, inStock: true, region: 'overseas', cur: 'USD', orig,
          img: p.imageUrl?.replace('_200w', '_400w') || null, packs: Number(desc.match(/contains\s+(\d+)\s+booster packs/i)?.[1]) || null });
        n++;
      }
    }
  }
  if (!n) throw new Error('no products');
  return n;
}

// old = 上次 sealed.json：某個來源抓唔到（或者今次唔使抓）就沿用佢上次嘅價
export async function buildSealed(fx, old = null, skipHeavy = false) {
  const cards = JSON.parse(await readFile(new URL('data/pokemon/cards.json', root), 'utf8'));
  const sets = { ja: new Map(), en: new Map() };
  for (const c of cards) sets[c.lang].set(c.set, c.setName);
  let byLang = { ja: {}, en: {} };
  const report = [];
  const put = (lang, set, type, o) => (byLang[lang][set] ||= { box: [], pack: [], packsPerBox: null, img: null })[type].push(o);
  const keepOld = (shop, why) => {
    let n = 0;
    for (const lang of ['ja', 'en']) for (const [set, s] of Object.entries(old?.byLang?.[lang] || {})) {
      for (const type of ['box', 'pack']) for (const o of s[type]) if (o.shop === shop) { put(lang, set, type, { ...o, stale: true }); n++; }
      if (shop === 'tcgplayer' && byLang[lang][set]) Object.assign(byLang[lang][set], { packsPerBox: s.packsPerBox, img: s.img });
    }
    report.push(`sealed ${shop}: ${why} — kept ${n} old`);
  };
  let usAt = old?.usAt || null; // TCGCSV 上次嘅更新時間：佢一日更新一次，冇更新就唔再攞
  if (skipHeavy) keepOld('tcgplayer', 'skipped (heavy)');
  else try {
    if (!fx.USD) throw new Error('no USD rate');
    const stamp = await tcgcsv('last-updated.txt');
    if (stamp === usAt) keepOld('tcgplayer', 'no update since last run');
    else { report.push(`sealed tcgplayer: ${await usPrices(sets, put, fx.USD)} prices`); usAt = stamp; }
  } catch (e) { byLang = { ja: {}, en: {} }; keepOld('tcgplayer', `FAILED (${e.message})`); }

  for (const shop of HK) {
    try {
      const rows = await shop.fetch();
      let n = 0;
      for (const { title: raw, price, inStock, imageUrl } of rows) {
        const title = String(raw || '');
        if (SKIP_RE.test(title) || !(price > 0 && price < 99999) || price === 9999) continue;
        const lang = langOf(title), set = lang && setOf(title, lang, sets[lang]), type = set && typeOf(title, lang, price);
        if (!type) continue;
        // 同美國參考價差太遠，多數係標題寫錯或者唔係同一樣嘢
        const ref = byLang[lang][set]?.[type].find((o) => o.shop === 'tcgplayer')?.price;
        if (ref && (price < ref * 0.35 || price > ref * 4)) { report.push(`  sealed dropped: ${title} $${price} (ref $${ref})`); continue; }
        put(lang, set, type, { title, shop: shop.id, price, inStock: !!inStock, img: imageUrl || null });
        n++;
      }
      report.push(`sealed ${shop.id}: ${rows.length} products, ${n} kept`);
    } catch (e) { keepOld(shop.id, `FAILED (${e.message})`); }
  }
  const clean = ({ img, packs, ...o }) => o;
  for (const lang of ['ja', 'en']) for (const s of Object.values(byLang[lang])) {
    const all = [...s.box, ...s.pack];
    s.packsPerBox ||= s.box.find((o) => o.packs)?.packs || (lang === 'en' && s.box.length ? 36 : null); // 英文補充包每盒 36 包
    s.img ||= (all.find((o) => o.img && o.shop === 'tcgplayer') || all.find((o) => o.img))?.img || null;
    for (const t of ['box', 'pack']) s[t] = s[t].map(clean).sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
  }
  return { data: { updatedAt: new Date().toISOString(), usAt, shops: Object.fromEntries(HK.map((s) => [s.id, { name: s.name, url: s.url }])), byLang }, report };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { fetchFx } = await import('../../overseas.mjs');
  const { data, report } = await buildSealed(await fetchFx());
  console.log(report.join('\n'));
  for (const lang of ['ja', 'en']) for (const [id, s] of Object.entries(data.byLang[lang])) {
    console.log(`== ${lang} ${id} (${s.packsPerBox ?? '?'} 包/盒) ${s.img ? '' : 'NO IMG'}`);
    for (const t of ['box', 'pack']) for (const o of s[t]) console.log(`  ${t} ${o.shop} $${o.price} ${o.inStock ? 'in' : 'out'} | ${o.title}`);
  }
}
