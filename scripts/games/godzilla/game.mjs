// 哥斯拉 Godzilla Card Game（日文版、英文版）。卡表同卡圖：官方卡表 API；英文版海外參考價：TCGplayer。
// 香港暫時未搵到卡舖喺網上賣單卡，淨係有原盒同預組
import { page, tcgplayer, tcgSealed } from '../engine.mjs';
import { sleep, tcgcsv } from '../../shops.mjs';

const CAT = 88, SITE = { ja: 'https://godzilla-cardgame.com', en: 'https://en.godzilla-cardgame.com' };
// 怪獸中文名：跟維基百科中文版，ゴジラ 用香港叫法「哥斯拉」。成個名對得上先換，其他照留日文
const ZH = { ゴジラ: '哥斯拉', キングギドラ: '王者基多拉', スペースゴジラ: '太空哥斯拉', メカゴジラ: '機械哥斯拉', ガイガン: '蓋剛', ビオランテ: '碧奧蘭蒂', デストロイア: '戴斯特洛伊亞', モスラ: '摩斯拉', ヘドラ: '黑多拉', アンギラス: '安基拉斯', ラドン: '拉頓', メガギラス: '美加基拉斯', ミニラ: '迷你拉', エビラ: '伊比拉', クモンガ: '庫蒙加', カマキラス: '卡馬奇拉斯', キングシーサー: '西薩王', ジェットジャガー: '噴射傑格', チタノザウルス: '泰坦龍', メカキングギドラ: '機械王者基多拉' };
const FORM = { 成虫: '成蟲', 幼虫: '幼蟲', 完全体: '完全體', 集合体: '集合體', 飛翔体: '飛翔體', 飛行形態: '飛行形態', 植獣形態: '植獸形態', 花獣形態: '花獸形態' };
const zhName = (s) => { const [, a, f, b] = s.match(new RegExp(`^([^(（]*?)\\s*(${Object.keys(FORM).join('|')})?([(（].*)?$`, 's')) || []; return ZH[a?.trim()] ? ZH[a.trim()] + (f ? ` ${FORM[f]}` : '') + (b || '') : s; };
// 日文「BP01-001+」「Rage-GZ30」= 英文「EBP01-001+」「Rage-EGZ30」
const pair = (n) => n.replace(/^(Rage-)?E(?=[A-Z\d])/, '$1');
const setName = (s) => s.replace(/^ブースターパック『(.+)』$/, '$1').replace(/^Booster Set #\d+ "(.+)"$/, '$1').replace(/"/g, '');

async function official(lang) {
  const api = `${SITE[lang]}/manage/card-list-user/`, raw = [];
  const { products } = await page(api + 'products', { json: true }), sets = products.flatMap((y) => y.items);
  for (let p = 1, total = 1; raw.length < total; p++) {
    await sleep(1000);
    const j = await page(`${api}list?status=published&per_page=100&page=${p}`, { json: true });
    if (!j.items.length) break;
    total = j.total; raw.push(...j.items);
  }
  const day = (s) => (s.date.match(/\d+/g) || []).map((x) => x.padStart(2, '0')).join('') || '0', at = new Map([...sets].sort((a, b) => (day(a) < day(b) ? 1 : -1)).map((s, i) => [s.code, i])), names = new Map(sets.map((s) => [s.code, setName(s.name)]));
  return raw.map((c) => {
    // 怒り卡冇名；官網有時未填好卡名（「?」），跟返同一張卡嘅普通版
    const number = c.card_number.trim(), own = (x) => (x && !/^\?*$|^Rage-/.test(x.card_name.trim()) ? x.card_name.trim() : ''), name = /^Rage/.test(number) ? (lang === 'en' ? 'Rage' : '怒り') : own(c) || own(raw.find((x) => own(x) && x.card_number.replace(/\++$/, '') === number.replace(/\++$/, ''))) || number;
    return { id: `${number.replace(/\++[A-Z]?$/, '')}_${c.id}`, number, lang, set: c.expansion, setName: names.get(c.expansion) || setName(c.expansion_name), rarity: (c.rare || '').trim(), nameJa: lang === 'ja' ? name : '', nameZh: lang === 'ja' ? zhName(name) : '', nameEn: lang === 'en' ? name : '', imageUrl: `${SITE[lang]}/wordpress/wp-content/images/cardlist/${c.picture}`, tp: null };
  }).sort((a, b) => (at.get(a.set) ?? -1) - (at.get(b.set) ?? -1) || order(a) - order(b) || a.number.localeCompare(b.number, 'en', { numeric: true }));
}
// 每一彈：自己編號嘅卡行先，跟住係舊卡再版，怒り卡排最後
const order = (c) => (/^Rage/.test(c.number) ? 2 : c.number.startsWith(c.set) ? 0 : 1);
// TCGplayer 嘅系列有啲冇編號
const setOf = (g) => (/^E(BP|SD)\d\d$/.test(g.abbreviation) ? g.abbreviation : /^Promo/.test(g.name) ? 'PR' : /Booster Set (\d+)/.test(g.name) ? 'EBP' + g.name.match(/Booster Set (\d+)/)[1].padStart(2, '0') : /Ink-Brushed/.test(g.name) ? 'SCS01' : null);
// 同一個卡號可以喺幾個系列、幾種罕貴度出過：系列同罕貴度都要對得上，仲分唔開就唔收
function pickCard(l, set, p) {
  const f = (k) => p.extendedData.find((e) => e.name === k)?.value.trim(), r = f('Rarity') || '';
  const by = (a, t) => { const x = a.filter(t); return x.length ? x : a; };
  l = by(by(l, (c) => c.rarity === (p.name.match(/\((PR[A-Z]*|ReSP)\)$/)?.[1] || r)), (c) => c.set === set);
  const side = p.name.match(/\(([AB])\)$/)?.[1];
  if (l.length > 1 && side) l = l.filter((c) => c.imageUrl.includes(`-${side}`));
  return l.length === 1 ? l[0] : null;
}

export default {
  id: 'godzilla', dir: 'data/godzilla/', langs: ['ja', 'en'], byLang: true,
  async catalog() {
    const ja = await official('ja'), en = await official('en');
    const jaBy = new Map(ja.map((c) => [c.number, c])), enBy = new Map(en.map((c) => [pair(c.number), c]));
    for (const c of ja) c.nameEn = enBy.get(c.number)?.nameEn || '';
    for (const c of en) { const x = jaBy.get(pair(c.number)); c.nameJa = x?.nameJa || ''; c.nameZh = x?.nameZh || ''; }
    const byNo = new Map(), used = new Set();
    for (const c of en) (byNo.get(c.number) || byNo.set(c.number, []).get(c.number)).push(c);
    for (const g of await tcgcsv(`tcgplayer/${CAT}/groups`)) for (const p of await tcgcsv(`tcgplayer/${CAT}/${g.groupId}/products`)) {
      const n = p.extendedData.find((e) => e.name === 'Number')?.value.trim(), c = n && pickCard(byNo.get(n) || byNo.get('Rage-' + n) || [], setOf(g), p);
      if (c && !used.has(c.id)) { used.add(c.id); c.tp = p.productId; }
    }
    return [...ja, ...en];
  },
  shops: [tcgplayer([CAT])],
  match: () => null,
  sealed: {
    src: { beehive: 'gcg-jp' }, lang: () => 'ja',
    set: (t, X) => { const s = t.match(/(?<![A-Z\d])((?:BP|SDS|SD)\d\d)(?!\d)/i)?.[1].toUpperCase(); return s && X.cards.some((c) => c.lang === 'ja' && c.set === s) ? s : null; },
    type: (t, s) => (/^SD/.test(s) ? 'deck' : null), packs: (s) => (/^E?BP/.test(s) ? 12 : null), // 官網：一盒 12 包，一包 7 張
    us: tcgSealed(CAT, 'en', (g) => setOf(g)),
  },
};
