// 高達卡牌遊戲每一彈嘅原盒（box）、單包（pack）同預組（deck）價錢 → data/gundam/sealed.json
// 由 update-prices.mjs 呼叫；單獨試：node scripts/games/gundam/sealed.mjs（只印結果，唔寫檔）
// 規則：
//   1. 只收補充包（GD／EB）同預組（ST），唔收卡套、卡盒、Full set、單卡。
//   2. 「訂單／預訂」（訂金或未到貨）同「空炮」（吉盒）唔收。
//   3. ST = 一副預組；GD／EB 標題有「包／pack」而冇盒字眼 = 單包，否則當原盒。
// BG 嘅高達原盒分散喺每彈一個分類，佢解除限流之後再加。
import { pathToFileURL } from 'node:url';
import { shopage } from '../../shops.mjs';

// 系列名 → 彈號（標題冇寫彈號時用）
const SET_NAMES = [
  [/newtype rising/i, 'GD01'], [/dual impact/i, 'GD02'], [/steel requiem/i, 'GD03'], [/phantom aria/i, 'GD04'],
  [/freedom ascension/i, 'GD05'], [/stardust trails/i, 'GD06'], [/eternal nexus|SD高達G世代永恆/i, 'EB01'],
];
const SET_RE = /\b(GD|EB|ST)\s*-?\s*(\d{2})\b(?!\s*-\s*\d{3})/i;
const SKIP_RE = /訂單|预订|預訂|pre-?order|保單|空炮|吉盒|full\s*set|卡套|sleeve|playmat|卡墊|カードケース|ケースセット|收納盒|客製牌組盒|custom deck|\bcase\b|能源卡|EXリソース|EXベース|ASSEMBLE|原箱|イベント|各一|参加|記念/i;
const PACK_RE = /\bpack\b(?!.*\bbox\b)|單包|单包|(?<!擴充|补充|補充)\b1\s*包/i;
const BOX_RE = /\bbox\b|原盒|盒裝|一盒|\(\s*\d+\s*包\s*\)/i;

function setOf(title) {
  const m = title.match(SET_RE);
  if (m) return `${m[1].toUpperCase()}${m[2]}`;
  for (const [re, set] of SET_NAMES) if (re.test(title)) return set;
  return null;
}
function typeOf(title, set) {
  if (set.startsWith('ST')) return 'deck';
  if (BOX_RE.test(title)) return 'box';
  if (PACK_RE.test(title)) return 'pack';
  return 'box';
}
// 標題冇講就唔標語言（香港舖原盒有日版、繁中版、英文版，估錯會誤導）
function langOf(title) {
  if (/繁中|中文版|繁體/.test(title)) return 'tc';
  if (/日文|日版|日本版/.test(title)) return 'ja';
  if (/英文|英版|\bEN\b|english/i.test(title)) return 'en';
  return null;
}
const packsIn = (title) => Number((title.match(/\(\s*(\d+)\s*包\s*\)|(\d+)\s*packs?\b/i) || []).slice(1).find(Boolean)) || null;

export const SEALED_SHOPS = [
  { id: 'championhall', name: 'Champion Hall TCG', url: 'https://www.championhalltcg.com',
    fetch: () => shopage('www.championhalltcg.com', (n) => /gundam|高達/i.test(n)) },
  { id: 'cardslash', name: 'Card Slash', url: 'https://www.cardslash.com.hk',
    // Card Slash 高達分類大部分係單卡：有卡號嘅唔要
    fetch: async () => (await shopage('www.cardslash.com.hk', (n) => /gundam|高達|ガンダム|GCG/i.test(n)))
      .filter((r) => !/\b(GD|ST|EB)\d{2}-\d{3}\b/i.test(r.title)) },
];

// old = 上次 sealed.json（某間舖抓唔到就沿用佢上次嘅價）
export async function buildSealed(old = null) {
  const sets = {}, report = [];
  const put = (set, type, o) => ((sets[set] ||= { box: [], pack: [], deck: [], packsPerBox: null })[type]).push(o);
  for (const shop of SEALED_SHOPS) {
    try {
      const rows = await shop.fetch();
      let n = 0;
      for (const r of rows) {
        const title = String(r.title || '');
        const price = Number(r.price);
        if (SKIP_RE.test(title) || !(price > 0 && price < 99999)) continue;
        const set = setOf(title);
        if (!set) continue;
        const type = typeOf(title, set);
        const packs = packsIn(title);
        if (packs && type === 'box') sets[set] && (sets[set].packsPerBox = packs);
        put(set, type, { title, shop: shop.id, price, inStock: !!r.inStock, lang: langOf(title), img: r.imageUrl || null });
        n++;
      }
      report.push(`sealed ${shop.id}: ${rows.length} products, ${n} kept`);
    } catch (e) {
      let n = 0;
      for (const [set, s] of Object.entries(old?.sets || {})) for (const type of ['box', 'pack', 'deck']) for (const o of s[type] || []) if (o.shop === shop.id) { put(set, type, { ...o, stale: true }); n++; }
      report.push(`sealed ${shop.id}: FAILED (${e.message}) — kept ${n} old`);
    }
  }
  const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
  for (const [id, s] of Object.entries(sets)) {
    // 包價唔應該貴過盒價嘅五分一（防標題寫錯）
    const ref = median(s.box.map((o) => o.price));
    if (ref) s.pack = s.pack.filter((o) => o.price <= ref / 5);
    for (const t of ['box', 'pack', 'deck']) s[t].sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
    if (!s.deck.length) delete s.deck;
    // 補充包每盒 24 包（GD01 起官方規格）；EB 唔肯定，唔計
    s.packsPerBox ??= id.startsWith('GD') ? 24 : null;
    const pick = (list) => list.find((o) => o.img);
    s.img = (pick(s.box) || pick(s.deck || []) || pick(s.pack))?.img || null;
    for (const t of ['box', 'pack', 'deck']) for (const o of s[t] || []) delete o.img;
  }
  return {
    data: { updatedAt: new Date().toISOString(), shops: Object.fromEntries(SEALED_SHOPS.map((s) => [s.id, { name: s.name, url: s.url }])), sets },
    report,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { data, report } = await buildSealed();
  console.log(report.join('\n'));
  for (const [id, s] of Object.entries(data.sets).sort()) {
    console.log(`== ${id} (${s.packsPerBox ?? '?'} 包/盒)`);
    for (const t of ['box', 'deck', 'pack']) for (const o of s[t] || []) console.log(`  ${t} ${o.shop} $${o.price} ${o.inStock ? 'in' : 'out'} ${o.lang ?? '-'} | ${o.title}`);
  }
}
