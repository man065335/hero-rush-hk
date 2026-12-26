// 奧特曼 Ultraman Card Game（日文版）。卡表同卡圖：官方 API。單卡價：闘卡魂 Brave Soul
import { hk, norm, page } from '../engine.mjs';
import { sleep } from '../../shops.mjs';

const API = 'https://api.ultraman-cardgame.com/api/v1/jp/cards?page=';

export default {
  id: 'ultraman', dir: 'data/ultraman/', langs: ['ja'],
  async catalog() {
    const raw = [];
    for (let p = 1, last = 1; p <= last; p++) { const j = await page(API + p, { json: true }); last = j.meta.last_page; raw.push(...j.data); await sleep(1000); }
    const n = new Map(), cards = raw.sort((a, b) => a.id - b.id).map((c) => {
      const name = c.display_card_bundle_names[0] || '', set = /^PR/.test(name) || /^\((?:PR|Y\d+-P)/.test(c.number) ? 'PR' : name.match(/【([^】]+)】/)?.[1] || (c.section === 'PR' ? 'PR' : c.section + c.bundle_version), k = (n.get(c.number) || 0) + 1;
      n.set(c.number, k);
      const id = c.number.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, ''); // 「AP(01/20) BP01-001」入面嘅空格同括號會整壞連結
      return { id: k > 1 ? `${id}_${k}` : id, number: c.number.replace(/^(LTP\d+-\d+)(?=[A-Z])/, '$1 / '), lang: 'ja', set, setName: name.replace(/【[^】]+】\s*/, '').replace(/^ウルトラマン カードゲーム\s*/, '') || (set === 'PR' ? 'PRカード' : set), rarity: c.rarity?.description || '', variant: k, nameJa: c.detail.name, nameZh: c.detail.name, nameEn: '', imageUrl: c.detail.image_url, seq: c.id };
    });
    const at = new Map(); for (const c of cards) at.set(c.set, Math.max(at.get(c.set) || 0, c.seq));
    return cards.sort((a, b) => (a.set === 'PR') - (b.set === 'PR') || at.get(b.set) - at.get(a.set) || a.number.localeCompare(b.number, 'en', { numeric: true }) || a.variant - b.variant).map(({ seq, ...c }) => c);
  },
  shops: [hk('bravesoul', 'ultraman-tcg-single', 'ja')],
  index(X) { X.at = new Map(); for (const c of X.cards) { const k = verOf(c.number); if (k) (X.at.get(k) || X.at.set(k, []).get(k)).push(c); } },
  match(r, X) {
    if (/WINNER|full set|優勝|簽名/i.test(r.title)) return null;
    const l = X.at.get(verOf(r.title)) || [];
    return l.length === 1 ? l[0].id : null;
  },
  sealed: {
    src: { beehive: 'ultraman-tcg', championhall: (n) => /Ultraman/i.test(n) }, skip: /英文|-EN\]|US\]|collection|extra set/i,
    set: (t, X) => { const s = t.match(/(?<![A-Z\d])((?:EXB|EXD|EXS|EXC|EX|BP|SD|LTP)\d{2})(?!\d)/i)?.[1].toUpperCase(); return s && X.cards.some((c) => c.set === s) ? s : null; }, packs: () => null,
    type: (t, s) => (/^(SD|EXD)/.test(s) ? 'deck' : null), // SD、EXD = 預組
  },
};
// 「AP(17/20)BP09-092」「(PR-099)BP02-043」「LTP01-001 / BP01-007」→ 版本|原卡號。「(17/20)」只係異畫第幾張，唔使理
function verOf(t) {
  const m = norm(t).toUpperCase().match(/^(?:.*? - ?)??((?:[A-Z]*SP|AP-S|AP|UR|GR|EXP|[([]?(?:PR|LTP\d\d|EXS\d\d|UD\d\d|Y\d\d)-P?\d+[)\]]?|[([]?BP\d\d-?RE[)\]]?|\(EXP\))?)\s*(?:\(\d+\/\d+\))?\s*\/?\s*((?:BP|EXB|SD|UD|EXD|EX)\d\d-\d{3}|PR-\d{3})/);
  return m && `${m[1].replace(/[^A-Z0-9]/g, '')}|${m[2]}`;
}
