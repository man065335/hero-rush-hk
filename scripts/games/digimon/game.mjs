// 數碼暴龍卡牌遊戲 Digimon Card Game（日文版）。卡表同卡圖：官方卡牌清單
import { bySet, hk, page, text } from '../engine.mjs';

const SITE = 'https://digimoncard.com';
const NUM = /\b((?:BT|EX|ST|RB|LM|AD|P)\d*-\d{2,3})\b/;
const code = (s) => s.replace(/^([A-Z]+)-?(\d+)$/, (_, a, n) => `${a}-${n.padStart(2, '0')}`);

export default {
  id: 'digimon', dir: 'data/digimon/', langs: ['ja'],
  async catalog(old) {
    const top = await page(`${SITE}/cards/`);
    const sets = [...new Map([...top.matchAll(/<option value="(\d{6})"[^>]*>([^<]+)</g)].map((m) => [m[1], text(m[2])])).entries()].map(([key, name]) => {
      const c = name.match(/【([^】]+)】/)?.[1];
      return { key, set: c ? code(c) : { 503901: 'PROMO', 503904: 'EVENT', 503905: 'SHOP', 503902: 'PB', 503903: 'GOODS' }[key] || key, name: name.replace(/【[^】]+】/, '').trim() };
    });
    const l = await bySet(old, sets, {
      newest: 4,
      load: async (s) => {
        const html = await page(`${SITE}/cards/?search=true&category=${s.key}`);
        return html.split(/<li class="image_lists_item/).slice(1).map((b) => {
          const id = b.match(/data-src="#([^"]+)"/)?.[1], file = b.match(/src="\.\.\/(images\/cardlist\/card\/(?!noimage)[^"?]+)/)?.[1];
          return { id, number: text(b.match(/class="cardNo"[^>]*>([\s\S]*?)</)?.[1]), lang: 'ja', src: s.key, set: s.set, setName: s.name, rarity: text(b.match(/class="cardRarity"[^>]*>([\s\S]*?)</)?.[1]), variant: Number(id?.match(/_P(\d+)$/i)?.[1] || 0), nameJa: text(b.match(/class="cardTitle"[^>]*>([\s\S]*?)<\/div>/)?.[1]), imageUrl: file ? `${SITE}/${file}` : '' };
        }).filter((c) => c.id && c.number).map((c) => ({ ...c, nameZh: c.nameJa, nameEn: '' }));
      },
    });
    const seen = new Set(); // 同一張卡會喺幾個清單出現，用最先（最新嗰彈）嗰個
    return l.filter((c) => !seen.has(c.id) && seen.add(c.id));
  },
  shops: [
    hk('beehive', '數碼暴龍tcg單卡', 'ja'),
    hk('hktcg', 'digimon-all', 'ja'),
    hk('bg', 'single-card-digimon-shu-ma-bao-long', 'ja'),
  ],
  match(r, X, shop) {
    if (/TOKEN|BCG Fest|記念|優勝|大会|參加|参加/i.test(r.title)) return null;
    const f = r.file.match(/^((?:BT|EX|ST|RB|LM|AD|P)\d*-\d{2,3})(_P\d+)?\.\w+$/i), n = r.title.match(NUM)?.[1];
    if (f && f[1] === n && shop !== 'beehive') return X.byId.has(f[1] + (f[2] || '').toUpperCase()) ? f[1] + (f[2] || '').toUpperCase() : null;
    return byTitle(r, X, n);
  },
  buy: { src: { beehive: [[1444, 'ja']] }, match: (r, X) => byTitle(r, X, r.title.match(NUM)?.[1]) },
  sealed: {
    src: { beehive: 'dgmcgjp', hktcg: 'sealed-digimon', bg: 'digimon-shu-ma-bao-long-products' },
    set: (t, X) => { const m = t.match(/\b(BT|EX|ST|RB|LM|AD)-?\s?(\d{1,2})\b(?!-?\d{3})/i), s = m && `${m[1].toUpperCase()}-${m[2].padStart(2, '0')}`; return s && X.cards.some((c) => c.set === s) ? s : null; },
    lang: (t) => (/英文|美版|english|\(EN\)/i.test(t) ? null : 'ja'), packs: (s) => (/^(BT|EX|RB)/.test(s) ? 24 : null),
  },
};
// 皇巢貨號：DGMBT12-111 = 原版，…P = 第 1 款異畫，…PP = 第 2 款；後面 _rb01 = 喺嗰彈再出嘅版本
function byTitle(r, X, n) {
  const l = X.byNumber.get(n);
  if (!l) return null;
  const sku = (r.sku || '').replace(/^DGM/, '').slice(n.length), re = sku.match(/_([a-z]{2})(\d{2})$/i);
  const stars = (r.title.match(/★/g) || []).length || (/\bP-[A-Z]+P$/.test(r.title) || /^_?P(P|2)/i.test(sku) ? 2 : /\bP-[A-Z]+\b/.test(r.title) || /^_?P/i.test(sku) ? 1 : 0);
  if (re) { const c = l.filter((x) => x.set === `${re[1].toUpperCase()}-${re[2]}` && !!x.variant === true); return c.length === 1 ? c[0].id : null; }
  if (/\bSP\b/.test(r.title)) return null; // SP 版冇講係第幾款
  return l.find((c) => c.variant === stars)?.id || null;
}
