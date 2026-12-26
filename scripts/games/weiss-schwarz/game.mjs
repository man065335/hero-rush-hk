// WS 黑白雙翼 Weiß Schwarz（日文版）。卡表同卡圖：官方カードリスト
import { bySet, hk, norm, page, text } from '../engine.mjs';
import { sleep } from '../../shops.mjs';
import NAMES from './names.mjs';

const API = 'https://ws-tcg.com/manage/CardListUser/', IMG = 'https://ws-tcg.com/wordpress/wp-content/images/cardlist/';
const NUM = /^([A-Z0-9]{1,4}\/(?:[A-Z]{1,2}\d{1,3}|[A-Z0-9]+)-[A-Z]*\d+[A-Za-z+]*)/;
// 系列編號：W01、SE37…；預組加 TD；撞咗就加官方編號
const codes = (cards) => {
  const by = new Map(), used = new Set();
  for (const c of cards) (by.get(c.src) || by.set(c.src, []).get(c.src)).push(c);
  for (const [k, l] of [...by].sort((a, b) => (/^\[TD/.test(a[1][0].setName) - /^\[TD/.test(b[1][0].setName)) || a[0] - b[0])) {
    const n = {}; for (const c of l) { const s = c.number.split('/')[1]?.split('-')[0] || c.number.split('-')[0]; n[s] = (n[s] || 0) + 1; }
    let s = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0] + (/^\[TD/.test(l[0].setName) ? 'TD' : '');
    if (/^PRカード/.test(l[0].setName)) s = `PR${k}`;
    if (used.has(s)) s += `-${k}`;
    used.add(s); for (const c of l) c.set = s;
  }
  return cards;
};

const topdraw = hk('topdraw', 'weiß-schwarz', 'ja'); // 「【GIM/W124-032 CR】…」
const brave = hk('bravesoul', 'weiss-schwarz-single-cards', 'ja'); // 卡號前面有作品名
export default {
  id: 'weiss-schwarz', dir: 'data/weiss-schwarz/', langs: ['ja'],
  async catalog(old) {
    const o = await page(API + 'filter-options', { json: true });
    const sets = o.expansions.map((e) => ({ key: String(e.id), cat: e.category, name: text(String(e.name).replace(/<[^>]+>/g, '')) })).sort((a, b) => ((a.cat === '5') - (b.cat === '5')) || b.key - a.key);
    const l = await bySet(old, sets, {
      newest: 6, gap: 1200,
      load: async (s) => {
        const out = [];
        for (let p = 1; ; p++) {
          const j = await page(`${API}searchJson?show_page_count=120&page=${p}&expansion=${s.key}`, { json: true });
          for (const c of j.items || []) { const n = c.card_number.replace(/\s+/g, ''); if (n !== c.card_number && (j.items.some((x) => x.card_number === n) || out.some((x) => x.id === n))) c.variation ||= 'b'; c.card_number = n; } // 官網有幾張卡號多咗空格，淨係靠空格分開兩個版本
          for (const c of j.items || []) out.push({ id: c.card_number + (c.variation ? `_v${c.variation}` : ''), number: c.card_number, lang: 'ja', src: s.key, set: '', setName: s.name, kind: s.cat, rarity: c.rare.trim(), nameJa: text(c.card_name), nameZh: text(c.card_name), nameEn: '', imageUrl: c.picture ? IMG + c.picture : '' });
          if (p >= (j.page_count || 1)) return out;
          await sleep(1200);
        }
      },
    });
    const seen = new Set();
    return codes(l.filter((c) => !seen.has(c.id) && seen.add(c.id)));
  },
  index(X) { X.up = new Map(X.cards.map((c) => [c.number.toUpperCase(), c.id])); X.sets = [...new Map(X.cards.map((c) => [c.set, { set: c.set, kind: c.kind, name: c.setName }])).values()].map((s) => ({ ...s, vol: volOf(s.name), key: clean(s.name) })); },
  shops: [hk('beehive', 'ws單卡', 'ja'), { ...topdraw, fetchListings: async () => (await topdraw.fetchListings()).map((r) => ({ ...r, title: r.title.replace(/^【([^】]+)】/, '$1 ') })) }, { ...brave, fetchListings: async () => (await brave.fetchListings()).map((r) => ({ ...r, title: r.title.replace(/^.* - ?(?=[A-Za-z0-9]+\/)|^.*?(?=[A-Z0-9]+\/WE?\d)/, '') })) }],
  match: (r, X) => X.up.get(r.title.toUpperCase().match(NUM)?.[1]) || null,
  sealed: { src: { beehive: ['weiβ-schwarz', 'ws單包'] }, set: setOf, skip: /英文版|Vol\.1[＆&]Vol\.2|Rose|WSR|Blau|WSB|先攻後攻|已開封|Chronicle|禮盒|套裝/i, packs: () => null },
};
function volOf(s) { const m = norm(s).match(/vol\.?\s*(\d+|Ⅱ)/i)?.[1]; return m === 'Ⅱ' ? 2 : Number(m) || 1; }
function clean(s) {
  return norm(s).replace(/^\[[^\]]*\]/, '').replace(/プレミアムブースター|ブースターパック|ポートレートブースター|コレクションパック|TVアニメ|アニメ|TV動畫|動畫|映画|劇場版|補充包|補充盒|再版|預組|預訂|PACK|BOX/gi, '').replace(/vol\.?\s*(\d+|Ⅱ)/i, '').toLowerCase().replace(/[^\p{L}\p{N}Δ∽∬♭]/gu, '');
}
const form = (s) => (/映画|劇場版/.test(s) ? 'm' : /動畫|アニメ/.test(s) ? 'a' : ''); // 同名嘅電影版、動畫版、原版
function setOf(title, X) {
  const t = norm(title).replace(/[～〜]/g, '~').replace(/，/g, ',');
  let n = t.includes('「') ? t.slice(t.indexOf('「') - (/劇場版\s*$/.test(t.slice(0, t.indexOf('「'))) ? 3 : 0)).replace(/PACK|Premium|預組|補充包.*$/gi, '') : t.replace(/^WS |PACK|預組|補充包.*$/gi, '');
  for (const [zh, ja] of NAMES) { const i = n.toLowerCase().indexOf(norm(zh).replace(/[～〜]/g, '~').toLowerCase()); if (i >= 0) n = n.slice(0, i) + ja + n.slice(i + norm(zh).length); }
  const kinds = /預組/.test(t) ? [3] : /Premium/i.test(t) ? [6] : /額外/.test(t) ? [2] : /實寫/.test(t) ? [4] : /Collection/.test(t) && /世界計畫/.test(t) ? [4] : [1, 2, 6], vol = volOf(t), k = clean(n);
  if (k.length < 2) return null;
  for (const kind of kinds) {
    const l = X.sets.filter((s) => Number(s.kind) === kind && s.vol === vol && (s.key.includes(k) || k.includes(s.key)) && s.key.length > 1).map((s) => ({ s, r: Math.min(k.length, s.key.length) / Math.max(k.length, s.key.length) + (form(t) === form(s.name) ? 0.01 : 0) })).sort((a, b) => b.r - a.r);
    if (l[0]?.r > 0.5) return l[0].r > (l[1]?.r || 0) ? l[0].s.set : null; // 分唔清就唔要，唔好跌落去第二類
  }
  return null;
}
