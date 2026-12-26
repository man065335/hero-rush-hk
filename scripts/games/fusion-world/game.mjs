// 龍珠超 Dragon Ball Super Card Game Fusion World（日文版）。卡表同卡圖：官方卡牌清單；罕貴度靠官方篩選
import { bySet, hk, page, text } from '../engine.mjs';
import { sleep } from '../../shops.mjs';

const LIST = 'https://www.dbs-cardgame.com/fw/jp/cardlist/', Q = (k, v) => `${encodeURIComponent(k)}=${v}`;
const cardsIn = (html) => html.split('<li class="cardItem').slice(1).map((b) => {
  const file = b.match(/images\/cards\/card\/jp\/([^"?]+)/)?.[1];
  return { file, id: file?.replace(/\.\w+$/, '').replace(/_f(?=_|$)/, ''), name: text(b.match(/alt="([^"]*)"/)?.[1]).replace(/^\S+\s*/, '') };
}).filter((c) => c.id);
const NUM = /\b((?:FB|FS|SB|ST|FP|E|EB)\d{0,2}-\d{2,3})\b/;

export default {
  id: 'fusion-world', dir: 'data/fusion-world/', langs: ['ja'],
  async catalog(old) {
    const top = await page(LIST);
    const sets = [...new Map([...top.matchAll(/data-val="(58\d{4})"[^>]*>([^<]+)</g)].map((m) => [m[1], text(m[2])])).entries()]
      .map(([key, name]) => ({ key, set: name.match(/[[【［]([^\]】］]+)[\]】］]/)?.[1] || (/プロモ/.test(name) ? 'PROMO' : key), name: name.replace(/\s*[[【［][^\]】］]+[\]】］]/, '') }));
    const rar = new Map(), rars = [...new Set([...top.matchAll(/name="rarity\[\]"[^>]*value="([^"]+)"/g)].map((m) => m[1]))];
    for (const r of rars) { for (const c of cardsIn((await page(`${LIST}?search=true&${Q('rarity[0]', encodeURIComponent(r))}`)) || '')) rar.set(c.id, r); await sleep(2000); }
    const l = await bySet(old, sets, {
      newest: 3,
      load: async (s) => {
        const url = `${LIST}?search=true&${Q('category[0]', s.key)}`, list = cardsIn(await page(url));
        // C 卡太多，官網唔肯一次過列晒，要逐彈問
        if (list.some((c) => !rar.has(c.id))) { await sleep(1500); for (const c of cardsIn((await page(`${url}&${Q('rarity[0]', 'C')}`)) || '')) rar.set(c.id, 'C'); }
        return list.map((c) => ({
        id: c.id, number: c.id.replace(/_p\d+$/, ''), lang: 'ja', src: s.key, set: s.set, setName: s.name, rarity: rar.get(c.id) || '', variant: Number(c.id.match(/_p(\d+)$/)?.[1] || 0), nameJa: c.name, nameZh: c.name, nameEn: '', imageUrl: `https://www.dbs-cardgame.com/fw/images/cards/card/jp/${c.file}` }));
      },
    });
    const seen = new Set();
    return l.filter((c) => !seen.has(c.id) && seen.add(c.id));
  },
  shops: [
    hk('beehive', 'dbsfw-1', 'ja'),
    hk('hktcg', 'dragon-ball-super-card-game-fusion-world', 'ja'),
    hk('bg', 'single-card-dragon-ball-super-fusion-world-long-zhu-chao-rong-he-shi-jie', 'ja'),
  ],
  match,
  buy: { src: { beehive: [[2183, 'ja']] }, match: (r, X) => match({ ...r, sku: r.sku || '', file: '' }, X) },
  sealed: {
    src: { beehive: 'dbsfw', hktcg: 'sealed-dragon-ball', bg: 'dragon-ball-super-fusion-world-long-zhu-chao-rong-he-shi-jie-products', championhall: (n) => /Fusion World/i.test(n) },
    set: (t, X) => { const m = t.match(/\b(FB|FS|SB|ST)-?(\d{2})\b(?!-\d)/i), s = m && (m[1] + m[2]).toUpperCase(); return s && X.cards.some((c) => c.set === s) ? s : null; },
    lang: (t) => (/英文|美版|english|\(EN\)/i.test(t) ? null : 'ja'), packs: (s) => (/^(FB|SB)/.test(s) ? 24 : null),
  },
};
function match(r, X) {
  if (/記念|優勝|大会|championship/i.test(r.title)) return null;
  // 皇巢貨號 FB01-139_p2、HKTCG 圖檔 FB04-109_p1.webp = 官方編號
  const m = [r.sku, r.file].map((s) => String(s || '').match(/^((?:FB|FS|SB|ST|FP|E|EB)\d{0,2}-\d{2,3})(_p\d+)?(?:\.|$)/)).find(Boolean), n = [...r.title.matchAll(new RegExp(NUM, 'g'))].at(-1)?.[1];
  if (m && m[1] === n) return X.byId.has(m[1] + (m[2] || '')) ? m[1] + (m[2] || '') : null;
  const l = X.byNumber.get(n), stars = (r.title.match(/★/g) || []).length || (/パラレル|異圖/.test(r.title) ? 1 : 0);
  if (!l) return null;
  return l.find((c) => c.variant === stars)?.id || null;
}
