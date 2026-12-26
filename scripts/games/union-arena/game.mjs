// UNION ARENA（日文版）。卡表同卡圖：官方卡牌清單；罕貴度靠官方「レアリティ」篩選
import { bySet, hk, page, text } from '../engine.mjs';
import { sleep } from '../../shops.mjs';

const LIST = 'https://www.unionarena-tcg.com/jp/cardlist/', RARS = ['SR', 'R', 'U', 'C', 'UR', 'SP', 'PcSR', 'PcR', 'PcC', 'OBC', 'PR'];
const cardsIn = (html) => [...html.matchAll(/detail_iframe\.php\?card_no=([^"&]+)[^>]*><img[^>]*data-src="([^"]+)" alt="([^>]*?)"\s*(?:\/?>|[\w-]+=)/g)].map(([, id, img, alt]) => ({ id: text(id), img: img.split('?')[0], name: text(alt).replace(/^\S+\s*/, '') }));

// Card Slash 缺貨嘅卡（連 SR★★）全部寫 $10，係佔位價，唔係真價
const cardslash = hk('cardslash', (n) => /^UNION ARENA/i.test(n), 'ja');
const brave = hk('bravesoul', 'union-arena-single-card', 'ja');
export default {
  id: 'union-arena', dir: 'data/union-arena/', langs: ['ja'],
  async catalog(old) {
    const top = await page(LIST);
    const sets = [...new Map([...top.matchAll(/<option value="(57\d{4})"[^>]*>([^<]+)</g)].map((m) => [m[1], text(m[2])])).entries()]
      .map(([key, name]) => ({ key, set: name.match(/【([^】]+)】/)?.[1] || { 570901: 'PROMO', 570801: 'LIMITED' }[key] || key, name: name.replace(/\s*【[^】]+】/, '') }))
      .sort((a, b) => (/^(PROMO|LIMITED)$/.test(a.set) - /^(PROMO|LIMITED)$/.test(b.set)) || rank(b.set) - rank(a.set) || b.key - a.key);
    const rar = new Map(old.filter((c) => c.rarity).map((c) => [c.id, c.rarity]));
    const setR = (id, r) => { if (!rar.get(id)?.startsWith(r + '★')) rar.set(id, r); }; // 已經知道幾多粒星就唔好蓋走
    for (const r of RARS) { for (const c of cardsIn((await page(`${LIST}?search=true&${encodeURIComponent('rare[]')}=${r}`)) || '')) setR(c.id, r); await sleep(2000); }
    const l = await bySet(old, sets, {
      newest: 8,
      load: async (s) => {
        const got = cardsIn(await page(`${LIST}?search=true&series=${s.key}`));
        // 全部系列一齊問會俾官網截短，所以 C、U、R 逐個系列問
        for (const r of ['C', 'U', 'R']) if (got.some((c) => !rar.has(c.id) && !/AP\d+[★_p\d]*$/.test(c.id))) { await sleep(1500); for (const c of cardsIn((await page(`${LIST}?search=true&series=${s.key}&${encodeURIComponent('rare[]')}=${r}`)) || '')) setR(c.id, r); }
        return got.map((c) => ({
        id: c.id, number: c.id.replace(/_p\d+$/, ''), lang: 'ja', src: s.key, set: s.set, setName: s.name, rarity: rar.get(c.id) || (/AP\d+[★_p\d]*$/.test(c.id) ? 'AP' : ''), variant: Number(c.id.match(/_p(\d+)$/)?.[1] || 0), nameJa: c.name, nameZh: c.name, nameEn: '', imageUrl: 'https://www.unionarena-tcg.com' + c.img }));
      },
    });
    const seen = new Set(), out = l.filter((c) => !seen.has(c.id) && seen.add(c.id));
    // 篩選器冇分星數（R 同 R★ 一齊出），異圖卡要逐張睇。平時淨係補最新 8 個系列；STARS=all 就全部補
    const fresh = new Set(sets.slice(0, 8).map((s) => s.key));
    let n = 0;
    for (const c of out) if (c.variant && c.set !== 'PROMO' && !/★/.test(c.rarity) && (process.env.STARS || fresh.has(c.src))) try {
      await sleep(1200);
      const t = (await page(`${LIST.replace('index.php', '')}detail_iframe.php?card_no=${c.id}`))?.match(/rareData">([^<]*)</)?.[1];
      if (t) c.rarity = text(t).trim();
      if (++n % 200 === 0) console.log(`  union-arena stars: ${n}`);
    } catch (e) { console.log(`  union-arena stars: stopped at ${n} (${e.message}), rest next time`); break; }
    return out;
  },
  shops: [
    hk('beehive', 'union-arena-單卡', 'ja'),
    hk('hktcg', 'unionarena-all', 'ja'),
    hk('bg', 'single-card-union-arena', 'ja'),
    { ...brave, fetchListings: async () => (await brave.fetchListings()).map((r) => ({ ...r, title: r.title.replace(/^.* - ?(?=[A-Z0-9]+\/)/, '') })) }, // 作品名都有 ★（幽★遊★白書），剪走先
    hk('logicdream', ['union-arena', '單卡'], 'ja'),
    { ...cardslash, fetchListings: async () => (await cardslash.fetchListings()).filter((r) => r.inStock || r.price !== 10) },
  ],
  prepare, match,
  buy: { src: { beehive: [[2001, 'ja']], hktcg: 'unionarena' }, match: (r, X) => match({ ...r, sku: r.sku || '', file: '' }, X) },
  sealed: {
    src: { beehive: ['union-arena', 'ua單包'], hktcg: 'sealed-union-arena', bg: 'union-arena-products', cardslash: (n) => /UA現貸/.test(n) },
    set: (t, X) => { const s = t.match(/\b((?:UA|EX|PC)\d{2}(?:BT|ST|NC|PB|DC|PC))\b/i)?.[1].toUpperCase(); return s && X.cards.some((c) => c.set === s) ? s : null; },
    packs: (s) => (/BT$/.test(s) ? 16 : null),
  },
};
function rank(s) { const m = s.match(/^([A-Z]+)(\d+)/); return m ? Number(m[2]) + (m[1] === 'UA' ? 0 : -0.5) : 0; }
const ID = /\b((?:UA|EX|PC)\d{2}[A-Z]{2}|UAPR|UAPB|URPR)[/_]([A-Z0-9]{2,4}-\d-(?:AP)?\d{2,3})(_p\d+)?/;
const idIn = (s) => String(s || '').replace(/^ua_ja_/, '').match(ID), starsIn = (r) => (r.title.match(/★/g) || []).length || Number((r.sku || '').match(/(?:star|_p)(\d)$/)?.[1] || 0);
const numOf = (r) => { const m = [r.sku, r.file, r.title].map(idIn).find(Boolean); return m && `${m[1]}/${m[2]}`; };
// 每個卡號喺各卡舖見過邊幾種星（★／★★／★★★），用嚟估官方第幾款
function prepare(rows, X) { X.stars ||= new Map(); for (const r of rows) { const n = numOf(r), k = n && starsIn(r); if (k) (X.stars.get(n) || X.stars.set(n, new Set()).get(n)).add(k); } }
function match(r, X) {
  if (/記念|紀念|優勝|大会/.test(r.title)) return null;
  // BG 圖檔名先係官方版本編號（UA59BT_UPD-1-085_p1.png）；皇巢貨號嘅 _p2 係指兩粒星；HKTCG 就係 ua_ja_UA59BT_UPD-1-065_U
  const f = idIn(r.file), stars = starsIn(r);
  if (f?.[3]) { const id = `${f[1]}/${f[2]}${f[3]}`; return X.byId.has(id) ? id : null; }
  let number = numOf(r);
  if (!number) { // HKTCG 買取表冇卡號：[UA57BT] 桐生 萌郁 · SR★★，要同一彈、同名、同罕貴度得一個卡號先收
    const m = r.title.match(/^\[(\w+)\]\s*(.+?)\s*·\s*([A-Za-z]+)★*$/), plain = (t) => t.replace(/\s+/g, '');
    const l = m ? [...new Set(X.cards.filter((c) => c.set === m[1] && !c.variant && c.rarity === m[3] && plain(c.nameJa) === plain(m[2])).map((c) => c.number))] : [];
    if (l.length !== 1) return null;
    number = l[0];
  }
  const l = X.byNumber.get(number);
  if (!l) return null;
  if (!stars) return /異圖|パラレル/.test(r.title) ? null : l.find((c) => !c.variant)?.id || null;
  if (l.some((c) => /★/.test(c.rarity))) { const m = l.filter((c) => (c.rarity.match(/★/g) || []).length === stars); return m.length === 1 ? m[0].id : null; } // 官方有寫幾多粒星，直接對
  const p = l.filter((c) => c.variant).sort((a, b) => a.variant - b.variant), seen = [...(X.stars?.get(number) || [stars])].sort();
  if (p.length === 1) return seen.length <= 1 ? p[0].id : null; // 得一款特別版，但舖頭有兩種星：分唔到，唔收
  if (p.length === 3) return p[stars - 1]?.id || null;
  if (p.length === 2) return (stars === 1 || (stars === 2 && seen.includes(3)) ? p[0] : stars === 3 || (stars === 2 && seen.includes(1)) ? p[1] : null)?.id || null;
  return null;
}
