// 符文戰場 Riftbound（英文版）。卡表同卡圖：官方卡牌庫；海外參考價：TCGplayer
import { hk, page, tcgplayer, tcgSealed } from '../engine.mjs';
import { tcgcsv } from '../../shops.mjs';

const CAT = 89, SETS = { OGN: 'Origins', OGS: 'Origins: Proving Grounds', SFD: 'Spiritforged', UNL: 'Unleashed', VEN: 'Vendetta', RAD: 'Radiance' };
const RAR = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', showcase: 'Showcase', promo: 'Promo' };
const NUM = /\b([A-Z]{3})-(\d{3}[a-z]?\*?)(?:\/\d+)?/;
const setOfTitle = (t, X) => { const k = Object.entries(X.setNames).sort((a, b) => b[1].length - a[1].length).find(([, n]) => t.toLowerCase().includes(n.toLowerCase().split(':')[0])); return k?.[0] || null; };
const gallery = async (lang) => JSON.parse((await page(`https://playriftbound.com/${lang}/card-gallery/`)).match(/id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1]).props.pageProps.page.blades.find((b) => b.cards).cards.items;

export default {
  id: 'riftbound', dir: 'data/riftbound/', langs: ['en'],
  async catalog() {
    const items = await gallery('en-us'), zh = await gallery('zh-tw').catch(() => []);
    // 官方繁體中文名（同一套卡號）；未有中文版嘅新系列，同名角色就跟舊系列嘅譯名
    const zhNo = new Map(zh.filter((c) => /\p{Script=Han}/u.test(c.name)).map((c) => [c.publicCode, c.name])), zhName = new Map(items.filter((c) => zhNo.has(c.publicCode)).map((c) => [c.name, zhNo.get(c.publicCode)]));
    const tp = new Map();
    for (const g of await tcgcsv(`tcgplayer/${CAT}/groups`)) for (const p of await tcgcsv(`tcgplayer/${CAT}/${g.groupId}/products`)) {
      const n = p.extendedData.find((e) => e.name === 'Number')?.value;
      if (n) tp.set(`${g.abbreviation}-${n.split('/')[0]}`, p.productId);
    }
    const order = ['RAD', 'VEN', 'UNL', 'SFD', 'OGN', 'OGS'], rank = (s) => (order.indexOf(s) + 99) % 99; // 新彈未入 order 就排最前
    const uniq = [...new Map(items.map((c) => [c.publicCode, c])).values()]; // 官網有時同一張卡列兩次
    return uniq.map((c) => {
      const number = c.publicCode.split('/')[0], set = c.set.value.id;
      return { id: number, number, lang: 'en', set, setName: c.set.value.label || SETS[set] || set, rarity: RAR[c.rarity?.value?.id] || c.rarity?.value?.label || '', nameEn: c.name, nameZh: zhNo.get(c.publicCode) || zhName.get(c.name) || '', imageUrl: c.cardImage.url.split('?')[0], tp: tp.get(number) || null };
    }).sort((a, b) => (rank(a.set) === rank(b.set) ? 0 : rank(a.set) === 98 ? -1 : rank(b.set) === 98 ? 1 : rank(a.set) - rank(b.set)) || a.number.localeCompare(b.number, 'en', { numeric: true }));
  },
  index(X) { X.setNames = Object.fromEntries(X.cards.map((c) => [c.set, c.setName])); },
  shops: [
    hk('hktcg', 'riftbound-en-all', 'en'),
    hk('bg', 'single-card-riftbound-league-of-legends-fu-wen-zhan-chang', 'en'),
    hk('bravesoul', 'riftbound-single-eng', 'en'),
    tcgplayer([CAT]),
  ],
  match(r, X) {
    if (/[\u3400-\u9fff]|\bTC\b|\bSC\b/.test(r.title)) return null; // 中文版，唔係呢個卡表
    const m = r.title.match(NUM), c = m && X.byId.get(`${m[1]}-${m[2]}`);
    if (!c || (/foil/i.test(r.title) && /^(?:Common|Uncommon)$/.test(c.rarity))) return null; // 普卡嘅閃版係另一個版本
    return c.id;
  },
  buy: {
    src: { hktcg: 'riftbound', bg: 'Riftbound' },
    match: (r, X) => (r.lang === 'en' || /^[\x20-\x7e]+$/.test(r.title) ? X.byId.get(r.title.match(NUM)?.slice(1, 3).join('-'))?.id || null : null),
  },
  sealed: {
    src: { hktcg: 'sealed-riftbound', beehive: 'riftbound', bg: 'riftbound-league-of-legends-fu-wen-zhan-chang-products', championhall: (n) => /^Riftbound$/i.test(n) },
    lang: (t) => (/eng|英文|\(EN\)/i.test(t) || !/[\u3400-\u9fff]/.test(t) ? 'en' : null),
    set: setOfTitle, skip: /faker|proving grounds.*set|bundle|vault|pre-?rift/i,
    type: (t) => (/booster box|booster display|補充盒|vol\.\d+ english version/i.test(t) ? 'box' : null),
    us: tcgSealed(CAT, 'en', (g, X) => (X.setNames[g.abbreviation] ? g.abbreviation : null), { deck: /champion deck/i }),
  },
};
