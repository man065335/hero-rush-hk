// One Piece 每一彈嘅原盒（box）、單包（pack）同預組（deck）價錢 → data/one-piece/sealed.json
// 由 update-prices.mjs 呼叫；單獨試：node scripts/games/one-piece/sealed.mjs（只印結果，唔寫檔）
// 規則：
//   1. 只收日文版。官方冇出繁體中文版，標題冇寫英文就當日文版（同單卡做法一樣）。
//   2. 唔收原箱、訂單、保單、卡套、鐵盒、禮盒、套裝、雜誌、Full set 同單卡。
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { shopage, shoplineCategory, shopifyCollection, overtimeSealed } from '../../shops.mjs';

const root = new URL('../../../', import.meta.url);
const SKIP_RE = /英文|英版|\bEN\b|english|中文版|簡中|简中|簡體|箱|訂單|予訂|预订|預訂|預售|保單|pre-?order|卡套|sleeve|卡盒|鐵盒|迷你罐|\btin\b|禮盒|套裝|collection\s*(set|vol)|雜誌|magazine|full\s*set|卡墊|playmat|don!!|promo\s*pack|應募|空炮|吉盒|PSA|鑑定|single/i;
const CODE_RE = /(?<![A-Z0-9])(OP|EB|PRB|ST)\s*-?\s*(\d{2})(?!\d)(?!\s*-\s*\d{3})/i;
const norm = (s) => String(s).replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();

// ACard 有啲單卡標題冇寫齊卡號（例如「PRB02 - 馬可 - SR+」），所以一定要寫明係補充包、原盒或者預組先收
const SEALED_RE = /補充|补充|原盒|booster|\bbox\b|display|ブースター|牌組|卡組|\bdeck\b|デッキ/i;
const SINGLE_RE = /(OP|EB|PRB|ST)\s*-?\s*\d{2}\s*-\s*\d{3}|\bP\s*-\s*\d{3}/i;

function setOf(title, decks) {
  if (!SEALED_RE.test(title) || SINGLE_RE.test(title)) return null;
  const m = title.replace(/PRB\s*-?\s*/i, 'PRB').replace(/OP\s*-\s*(?=PRB|EB)/i, '').match(CODE_RE);
  if (m) return `${m[1].toUpperCase()}${m[2]}`;
  // ACard 有啲預組冇寫編號：成個預組名一樣先算（例如「起始牌組 (藍) 巴其」= ST25）
  const name = title.match(/起始牌組.*$/)?.[0];
  return (name && decks.get(norm(name))) || null;
}
// 盒同包價錢差成 20 倍，睇價錢最準；中間嗰段分唔到就唔要
const typeOf = (set, price) => (set.startsWith('ST') ? (price <= 1500 ? 'deck' : null) : price >= 200 ? 'box' : price <= 100 ? 'pack' : null);

const SHOPS = [
  { id: 'championhall', name: 'Champion Hall TCG', url: 'https://www.championhalltcg.com',
    fetch: () => shopage('www.championhalltcg.com', (n) => /one\s*piece/i.test(n)) },
  { id: 'acard', name: 'ACard TCG', url: 'https://www.acardtcg.com',
    fetch: () => shoplineCategory('https://www.acardtcg.com', encodeURIComponent('海賊王')) },
  { id: 'overtime', name: 'OverTime TCG', url: 'https://ottcg.hk', fetch: overtimeSealed },
  { id: 'bg', name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com',
    fetch: async () => (await shopifyCollection('bgtcg.com', 'one-piece-products')).filter((p) => !/single/i.test(p.product_type)).flatMap((p) => p.variants.map((v) => ({
      title: p.variants.length > 1 ? `${p.title} — ${v.title}` : p.title, price: Number(v.price), inStock: !!v.available,
      imageUrl: v.featured_image?.src || p.images?.[0]?.src || null }))) },
];

// old = 上次 sealed.json（某間舖抓唔到就沿用佢上次嘅價）
export async function buildSealed(old = null) {
  const cards = JSON.parse(await readFile(new URL('data/one-piece/cards.json', root), 'utf8'));
  const known = new Set(cards.map((c) => c.set));
  const decks = new Map(cards.filter((c) => c.set.startsWith('ST')).map((c) => [norm(c.setNameZh), c.set]));
  const sets = {}, report = [];
  const put = (set, type, o) => { const s = (sets[set] ||= { box: [], pack: [], packsPerBox: null, img: null }); (s[type] ||= []).push(o); };
  for (const shop of SHOPS) {
    try {
      const rows = await shop.fetch();
      let n = 0;
      for (const { title: raw, price, inStock, imageUrl } of rows) {
        const title = String(raw || '');
        if (SKIP_RE.test(title) || !(price > 0 && price < 99999) || price === 9999) continue;
        const set = setOf(title, decks), type = known.has(set) && typeOf(set, price);
        if (!type) continue;
        put(set, type, { title, shop: shop.id, price, inStock: !!inStock, lang: 'ja', img: imageUrl || null });
        n++;
      }
      report.push(`sealed ${shop.id}: ${rows.length} products, ${n} kept`);
    } catch (e) {
      let n = 0;
      for (const [set, s] of Object.entries(old?.sets || {})) for (const type of ['box', 'pack', 'deck']) for (const o of s[type] || []) if (o.shop === shop.id) { put(set, type, { ...o, stale: true, img: s.img }); n++; }
      report.push(`sealed ${shop.id}: FAILED (${e.message}) — kept ${n} old`);
    }
  }
  const clean = ({ img, ...o }) => o;
  for (const [id, s] of Object.entries(sets)) {
    // 官方規格：補充包同特殊補充包每盒 24 包；高級補充包（PRB）日文版 10 包
    if (s.box.length) s.packsPerBox = id.startsWith('PRB') ? 10 : 24;
    s.img = [...s.box, ...(s.deck || []), ...s.pack].find((o) => o.img)?.img || null;
    for (const t of ['box', 'pack', 'deck']) if (s[t]) s[t] = s[t].map(clean).sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
  }
  return { data: { updatedAt: new Date().toISOString(), shops: Object.fromEntries(SHOPS.map((s) => [s.id, { name: s.name, url: s.url }])), sets }, report };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { data, report } = await buildSealed();
  console.log(report.join('\n'));
  for (const [id, s] of Object.entries(data.sets).sort()) {
    console.log(`== ${id} (${s.packsPerBox ?? '?'} 包/盒) ${s.img ? '' : 'NO IMG'}`);
    for (const t of ['box', 'deck', 'pack']) for (const o of s[t] || []) console.log(`  ${t} ${o.shop} $${o.price} ${o.inStock ? 'in' : 'out'} | ${o.title}`);
  }
}
