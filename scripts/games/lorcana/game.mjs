// 迪士尼 Lorcana（英文版）。卡表同卡圖：Lorcast；海外參考價：TCGplayer
import { bySet, hk, page, tcgplayer, tcgSealed } from '../engine.mjs';

const CAT = 71, API = 'https://api.lorcast.com/v0/';
const NAMES = ['The First Chapter', 'Rise of the Floodborn', 'Into the Inklands', "Ursula's Return", 'Shimmering Skies', 'Azurite Sea', "Archazia's Island", 'Reign of Jafar', 'Fabled', 'Whispers in the Well', 'Winterspell', 'Wilds Unknown', 'Attack of the Vine', 'Hyperia City'];
const plain = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const find = (set, n, X) => X.byId.get(`${set}-${n.replace(/^0+/, '')}`)?.id || null;

export default {
  id: 'lorcana', dir: 'data/lorcana/', langs: ['en'],
  async catalog(old) {
    const { results } = await page(API + 'sets', { json: true });
    const main = (s) => /^\d+$/.test(s.code);
    const sets = results.map((s) => ({ key: s.code, name: s.name, date: s.released_at || '', main: main(s) })).sort((a, b) => b.main - a.main || (a.date < b.date ? 1 : -1));
    return bySet(old, sets, {
      newest: 6, gap: 1000,
      load: async (s) => (await page(`${API}sets/${s.key}/cards`, { json: true }) || []).filter((c) => c.lang === 'en').map((c) => ({
        id: `${s.key}-${c.collector_number}`, number: `${s.key}-${c.collector_number}`, lang: 'en', src: s.key, set: s.key, setName: s.name, rarity: c.rarity.replace(/_/g, ' '),
        nameEn: c.version ? `${c.name} - ${c.version}` : c.name, nameZh: '', imageUrl: (c.image_uris?.digital?.large || c.image_uris?.digital?.normal || '').split('?')[0], tp: c.tcgplayer_id || null,
      })).sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true })),
    });
  },
  shops: [
    hk('beehive', 'disney-lorcana-en-ver', 'en'),
    hk('bg', 'single-card-lorcana', 'en'),
    hk('cardslash', (n) => /^Disney Lorcana$/i.test(n), 'en'),
    hk('bravesoul', 'disney-lorcana-single', 'en'),
    hk('top3', (n) => /Lorcana\(Singles\)/i.test(n), 'en'),
    tcgplayer([CAT]),
  ],
  match,
  buy: { src: { beehive: [[2597, 'en']] }, match: (r, X) => match({ ...r, sku: r.sku || '' }, X) },
  sealed: {
    src: { beehive: 'disney-lorcana-tcg-en', bg: 'lorcana-products', championhall: (n) => /LORCANA/i.test(n), cardslash: (n) => /LORCANA/i.test(n) && /盒|box|補充|sealed|現貨/i.test(n) },
    set: (t, X) => { const n = t.match(/\bSet\s*(\d+)\b/i)?.[1] || String(NAMES.findIndex((x) => plain(t).includes(plain(x))) + 1); return X.cards.some((c) => c.set === n) ? n : null; },
    skip: /trove|playmat|遊戲墊|sleeve|quest|rescue|gift|日版|日文|collection starter|2-player|deck box|portfolio|album|卡冊/i, packs: () => 24,
    type: (t) => (/24\s*boost\w*\s*packs/i.test(t) ? 'box' : null),
    us: tcgSealed(CAT, 'en', (g, X) => { const n = String(NAMES.findIndex((x) => plain(g.name).endsWith(plain(x))) + 1); return X.cards.some((c) => c.set === n) ? n : null; }, { deck: /starter deck/i }),
  },
};
function match(r, X) {
  if (/日版|日文|\bJP\b|簡中|法文/.test(r.title)) return null;
  const s = r.sku.match(/^DL-EN-(\w+?)-(\d+)$/i), b = r.title.match(/^Set\s*(\d+)\s*-\s*(\d+)\b/i), e = r.title.match(/^(\d+)\/\d+\s*(?:·EN·|-\s?EN-)(\w+)/);
  // Brave Soul：「Hyperia City - 183/204 Chief Bogo – …」「Disney Lorcana Promo - 5/RPH EN 14 Nick Wilde」
  const v = r.title.match(/^(.+?) - (\d+)\/(\w+)\s/), vs = v && (/^\d+$/.test(v[3]) ? String(NAMES.findIndex((x) => plain(x) === plain(v[1])) + 1) : v[3]);
  const id = s ? find(s[1].replace(/^0+/, ''), s[2], X) : b ? find(b[1], b[2], X) : e ? find(e[2], e[1], X) : v ? find(vs, v[2], X) : null;
  // 普通罕貴度嘅閃卡係另一個價
  return id && /foil|閃/i.test(r.title) && !/non-?\s?foil|非閃/i.test(r.title) && !/enchanted|epic|iconic/i.test(X.byId.get(id).rarity) ? null : id;
}
