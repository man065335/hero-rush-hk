// UNION ARENA（日文版）。卡表同卡圖：官方卡牌清單；罕貴度靠官方「レアリティ」篩選
import { bySet, hk, page, text } from '../engine.mjs';
import { sleep } from '../../shops.mjs';

const LIST = 'https://www.unionarena-tcg.com/jp/cardlist/', RARS = ['SR', 'R', 'U', 'C', 'UR', 'SP', 'PcSR', 'PcR', 'PcC', 'OBC', 'PR'];
const cardsIn = (html) => [...html.matchAll(/detail_iframe\.php\?card_no=([^"&]+)[^>]*><img[^>]*data-src="([^"]+)" alt="([^"]*)"/g)].map(([, id, img, alt]) => ({ id: text(id), img: img.split('?')[0], name: text(alt).replace(/^\S+\s*/, '') }));

export default {
  id: 'union-arena', dir: 'data/union-arena/', langs: ['ja'],
  async catalog(old) {
    const top = await page(LIST);
    const sets = [...new Map([...top.matchAll(/<option value="(57\d{4})"[^>]*>([^<]+)</g)].map((m) => [m[1], text(m[2])])).entries()]
      .map(([key, name]) => ({ key, set: name.match(/【([^】]+)】/)?.[1] || { 570901: 'PROMO', 570801: 'LIMITED' }[key] || key, name: name.replace(/\s*【[^】]+】/, '') }))
      .sort((a, b) => (/^(PROMO|LIMITED)$/.test(a.set) - /^(PROMO|LIMITED)$/.test(b.set)) || rank(b.set) - rank(a.set) || b.key - a.key);
    const rar = new Map(old.filter((c) => c.rarity).map((c) => [c.id, c.rarity]));
    for (const r of RARS) { for (const c of cardsIn((await page(`${LIST}?search=true&${encodeURIComponent('rare[]')}=${r}`)) || '')) rar.set(c.id, r); await sleep(2000); }
    const l = await bySet(old, sets, {
      newest: 8,
      load: async (s) => {
        const got = cardsIn(await page(`${LIST}?search=true&series=${s.key}`));
        // 全部系列一齊問會俾官網截短，所以 C、U、R 逐個系列問
        for (const r of ['C', 'U', 'R']) if (got.some((c) => !rar.has(c.id) && !/AP\d+[★_p\d]*$/.test(c.id))) { await sleep(1500); for (const c of cardsIn((await page(`${LIST}?search=true&series=${s.key}&${encodeURIComponent('rare[]')}=${r}`)) || '')) rar.set(c.id, r); }
        return got.map((c) => ({
        id: c.id, number: c.id.replace(/_p\d+$/, ''), lang: 'ja', src: s.key, set: s.set, setName: s.name, rarity: rar.get(c.id) || (/AP\d+[★_p\d]*$/.test(c.id) ? 'AP' : ''), variant: Number(c.id.match(/_p(\d+)$/)?.[1] || 0), nameJa: c.name, nameZh: c.name, nameEn: '', imageUrl: 'https://www.unionarena-tcg.com' + c.img }));
      },
    });
    const seen = new Set();
    return l.filter((c) => !seen.has(c.id) && seen.add(c.id));
  },
  shops: [
    hk('beehive', 'union-arena-單卡', 'ja'),
    hk('hktcg', 'unionarena-all', 'ja'),
    hk('bg', 'single-card-union-arena', 'ja'),
    hk('cardslash', (n) => /^UNION ARENA/i.test(n), 'ja'),
  ],
  match,
  buy: { src: { beehive: [[2001, 'ja']], hktcg: 'unionarena' }, match: (r, X) => match({ ...r, sku: r.sku || '', file: '' }, X) },
  sealed: {
    src: { beehive: ['union-arena', 'ua單包'], hktcg: 'sealed-union-arena', bg: 'union-arena-products', cardslash: (n) => /UA現貸/.test(n) },
    set: (t, X) => { const s = t.match(/\b((?:UA|EX|PC)\d{2}(?:BT|ST|NC|PB|DC|PC))\b/i)?.[1].toUpperCase(); return s && X.cards.some((c) => c.set === s) ? s : null; },
    packs: (s) => (/BT$/.test(s) ? 16 : null),
  },
};
function rank(s) { const m = s.match(/^([A-Z]+)(\d+)/); return m ? Number(m[2]) + (m[1] === 'UA' ? 0 : -0.5) : 0; }
const ID = /\b((?:UA|EX|PC)\d{2}[A-Z]{2}|UAPR|UAPB|URPR)[/_]([A-Z0-9]{2,4}-\d-(?:AP)?\d{2,3})(_p\d+)?/;
function match(r, X) {
  // 皇巢貨號、BG 圖檔名都係官方編號（UA01BT_CGH-1-017_p3）；HKTCG 就係 ua_ja_UA59BT_UPD-1-065_U
  const m = [r.sku, r.file, r.title].map((s) => String(s || '').replace(/^ua_ja_/, '').match(ID)).find(Boolean);
  if (!m) return null;
  const number = `${m[1]}/${m[2]}`, l = X.byNumber.get(number), stars = (r.title.match(/★/g) || []).length || Number((r.sku || '').match(/star(\d)/)?.[1] || 0);
  if (!l) return null;
  if (m[3]) return X.byId.has(number + m[3]) ? number + m[3] : null;
  if (!stars) return /異圖|パラレル/.test(r.title) ? null : l.find((c) => !c.variant)?.id || null;
  // 冇編號、淨係得星：異畫總數同星數對得返先收
  const p = l.filter((c) => c.variant).sort((a, b) => a.variant - b.variant);
  return p.length === 1 || p.length === 3 ? p[p.length === 1 ? 0 : stars - 1]?.id || null : null;
}
