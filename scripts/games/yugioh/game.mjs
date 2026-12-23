// 遊戲王 OCG（日文版）。每個「卡號 × 罕貴度」當一張卡。卡表、日文名、出版日期同實卡圖：Yugipedia（官方資料庫啲圖有 SAMPLE 水印，用唔到）
import { hk, norm, page, text } from '../engine.mjs';
import { sleep } from '../../shops.mjs';

const API = 'https://yugipedia.com/api.php?format=json&';
const api = async (q) => { await sleep(2500); const j = await page(API + new URLSearchParams(q), { json: true, headers: { 'User-Agent': 'hk-card-price-site/1.0' } }); if (j.error) throw new Error(`yugipedia: ${j.error.info || JSON.stringify(j.error).slice(0, 200)}`); return j; };
const ask = async (cond, props) => {
  const out = {};
  for (let o = 0; o != null;) { const j = await api({ action: 'ask', query: `${cond}|${props.map((p) => '?' + p).join('|')}|limit=500|offset=${o}` }); Object.assign(out, j.query.results); const next = j['query-continue-offset']; o = next > o ? next : null; } // 第 5,500 項之後佢會跳返去頭，所以要分類問
  return out;
};
const plain = (s) => text(String(s || '').replace(/<rp>.*?<\/rp>|<rt>.*?<\/rt>/g, '')); // 去走讀音
const day = (d) => (d?.timestamp ? new Date(d.timestamp * 1000).toISOString().slice(0, 10) : '');
const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
// Yugipedia 罕貴度名 → [香港卡舖寫法, Yugipedia 圖檔簡寫]
const RAR = {
  Common: ['N', 'C'], 'Normal Rare': ['NR', 'NR'], Rare: ['R', 'R'], 'Super Rare': ['SR', 'SR'], 'Ultra Rare': ['UR', 'UR'], 'Secret Rare': ['SE', 'ScR'], 'Ultimate Rare': ['UL', 'UtR'], 'Ghost Rare': ['HR', 'GR'], 'Holographic Rare': ['HR', 'HGR'],
  '20th Secret Rare': ['20SE', '20ScR'], 'Quarter Century Secret Rare': ['QSE', 'QCScR'], 'Prismatic Secret Rare': ['PSE', 'PScR'], 'Extra Secret Rare': ['EXSE', 'EScR'], "Collector's Rare": ['CR', 'CR'], 'Gold Rare': ['GR', 'GUR'], 'Gold Secret Rare': ['GSE', 'GScR'], 'Premium Gold Rare': ['PG', 'PGR'],
  'Millennium Rare': ['MIL', 'MLR'], 'Normal Parallel Rare': ['NPR', 'NPR'], 'Super Parallel Rare': ['SPR', 'SPR'], 'Ultra Parallel Rare': ['UPR', 'UPR'], 'Secret Parallel Rare': ['SEPR', 'ScPR'], 'Extra Secret Parallel Rare': ['ESPR', 'EScPR'], 'Kaiba Corporation Rare': ['KC', 'KCR'], 'Kaiba Corporation Ultra Rare': ['KCUR', 'KCUR'], 'Grand Master Rare': ['GMR', 'GMR'], 'Rush Rare': ['RR', 'RR'], 'Over Rush Rare': ['ORR', 'ORR'],
};
const rarOf = (n) => RAR[n]?.[0] || n.replace(/\b(\w)\w*\s*/g, '$1').toUpperCase();
const ALIAS = { C: 'Common', N: 'Common', NR: 'Normal Rare', R: 'Rare', SR: 'Super Rare', UR: 'Ultra Rare', ScR: 'Secret Rare', UtR: 'Ultimate Rare', GR: 'Ghost Rare', HGR: 'Holographic Rare', QCScR: 'Quarter Century Secret Rare', PScR: 'Prismatic Secret Rare', EScR: 'Extra Secret Rare', CR: "Collector's Rare", '20ScR': '20th Secret Rare', NPR: 'Normal Parallel Rare', SPR: 'Super Parallel Rare', UPR: 'Ultra Parallel Rare', GUR: 'Gold Rare', GScR: 'Gold Secret Rare', PGR: 'Premium Gold Rare', MLR: 'Millennium Rare' };
const rars = (s) => s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => ALIAS[x] || x);

// {{Set list|region=JP|rarities=預設|\n卡號; 英文名; 罕貴度… // 附註}}
export function parseList(wt) {
  const out = [];
  for (const m of wt.matchAll(/\{\{Set list\s*\|([\s\S]*?)\n\}\}/g)) {
    const lines = m[1].split('\n'), head = lines.shift(), opt = (k) => head.match(new RegExp(`(?:^|\\|)\\s*${k}\\s*=\\s*([^|]*)`))?.[1].trim() || '';
    const noabbr = /noabbr/.test(opt('options')), def = rars(opt('rarities'));
    for (const line of lines) {
      const [main, note = ''] = line.replace(/<!--.*?-->/g, '').split('//'), f = main.split(';').map((x) => x.trim());
      if (!main.trim() || /^[|}]/.test(main)) continue;
      const number = noabbr ? '' : f.shift(), name = (f[0] || '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1');
      if (name && !/\?/.test(number) && !RUSH.test(number)) out.push({ number, name, rars: rars(f[1] || '').length ? rars(f[1]) : def.length ? def : ['Common'], alt: note.match(/description::\s*\(?([^;)]*)/)?.[1]?.trim() || '' });
    }
  }
  return out;
}

// 卡嘅編號：淨係用英數同「-」，最長 30 個字（資料庫上限），撞咗先加 ~2
const clean = (s) => s.replace(/[^\w/.]+/g, '-').replace(/^-|-$/g, '');
export const idOf = (base, rar, ids) => { const r = clean(rar), b = `${clean(base).slice(0, 26 - r.length)}-${r}`; let id = b; for (let i = 2; ids.has(id); i++) id = `${b}~${i}`; ids.add(id); return id; };
// 官方名用全形英數，轉返半形先好睇同搵得到；圖款說明轉中文
const half = (s) => s.replace(/[Ａ-Ｚａ-ｚ０-９．，＋＆：／－＃＠％＿]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').trim();
const ALT = { 'alternate artwork': '新繪', 'alternate art': '新繪', 'new artwork': '新繪', 'extended art': '擴圖', 'extended alternate artwork': '新繪擴圖', 'international artwork': '國際版繪圖', 'edited artwork': '修改繪圖', 'Manga-Style': '漫畫風', 'Manga-Style Monochrome Version': '漫畫風黑白', 'Manga-Style Color Version': '漫畫風彩色', 'Asian-English': '亞英', Chinese: '中文' };
export const altOf = (a) => ALT[a] || half(a.replace(/^(\d+)(?:st|nd|rd|th) artwork$/, '第 $1 款繪圖'));
export const jaOf = half;
const RUSH = /^RD\//; // Rush Duel 係另一隻遊戲

export default {
  id: 'yugioh', dir: 'data/yugioh/', langs: ['ja'],
  async catalog(old) {
    // 有邊啲日文系列
    const pages = [];
    for (let c = ''; c != null;) { const j = await api({ action: 'query', list: 'allpages', apnamespace: 3006, aplimit: 500, ...(c && { apcontinue: c }) }); pages.push(...j.query.allpages.map((p) => p.title).filter((t) => t.endsWith(' (OCG-JP)'))); c = j.continue?.apcontinue ?? null; }
    const meta = await ask('[[Japanese release date::+]]', ['Japanese name', 'Japanese release date', 'Japanese set prefix']);
    const sets = pages.map((title) => { const name = title.slice(15, -9), m = meta[name]?.printouts || {}, pre = m['Japanese set prefix']?.[0]; return { title, name, pre: pre?.fulltext ?? pre ?? '', ja: plain(m['Japanese name']?.[0]) || name, date: day(m['Japanese release date']?.[0]) }; }).filter((s) => !RUSH.test(s.pre)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name < b.name ? -1 : 1));
    // 已經有嘅舊系列唔再攞；最近 90 日出嘅先更新
    const have = new Map(); for (const c of old) (have.get(c.src) || have.set(c.src, []).get(c.src)).push(c);
    const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), todo = sets.filter((s) => process.env.FULL || !have.has(s.name) || s.date >= since);
    console.log(`  yugioh: ${sets.length} sets, ${todo.length} to fetch`);
    const cards = {};
    for (const k of ['Attribute::DARK', 'Attribute::LIGHT', 'Attribute::EARTH', 'Attribute::WATER', 'Attribute::FIRE', 'Attribute::WIND', 'Attribute::DIVINE', 'Card type::Spell Card', 'Card type::Trap Card']) Object.assign(cards, await ask(`[[${k}]][[Japanese name::+]][[Card image name::+]]`, ['Japanese name', 'Card image name']));
    console.log(`  yugioh: ${Object.keys(cards).length} card names`);
    const info = (n) => cards[n]?.printouts;
    const list = new Map(), files = new Map(); // files：圖名-系列 → { 罕貴度簡寫: 網址 }
    for (const part of chunk(todo, 50)) for (const p of Object.values((await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: part.map((s) => s.title).join('|') })).query.pages)) list.set(p.title, parseList(p.revisions?.[0]?.slots.main['*'] || ''));
    let n = 0;
    for (const part of chunk(todo, 20)) {
      for (let c = null; ;) {
        const j = await api({ action: 'query', generator: 'images', gimlimit: 500, prop: 'imageinfo', iiprop: 'url', titles: part.map((s) => s.title.replace('Set Card Lists:', 'Set Card Galleries:')).join('|'), ...c });
        for (const p of Object.values(j.query?.pages || {})) { const m = p.title.match(/^File:(.+?)-([A-Z0-9]+)-JP-([A-Za-z0-9]+)(?:-(.+))?\.(?:png|jpg)$/), u = p.imageinfo?.[0]?.url; if (m && u) { const k = `${m[1]}-${m[2]}`; (files.get(k) || files.set(k, {}).get(k))[m[3] + (m[4] ? '-' + m[4] : '')] = u; n++; } }
        if (!j.continue) break; c = j.continue;
      }
    }
    console.log(`  yugioh: ${n} card images found`);
    const byName = new Map(); for (const [k, v] of files) { const nm = k.slice(0, k.lastIndexOf('-')); if (!byName.has(nm)) byName.set(nm, Object.values(v)[0]); }
    const used = new Set(), ids = new Set(), out = new Map();
    // 由舊到新編系列代號，舊嘅代號唔會變；同日出嘅，大嗰個（主系列）先攞代號，贈品包先加 ~2
    const size = (x) => list.get(x.title)?.length || 0;
    for (const s of [...sets].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : size(b) - size(a)))) {
      if (!list.has(s.title)) { const l = have.get(s.name) || []; for (const c of l) { ids.add(c.id); used.add(c.set); } out.set(s.name, l); continue; }
      const l = list.get(s.title), n2 = {}; for (const c of l) { const p = c.number.split('-')[0]; if (p) n2[p] = (n2[p] || 0) + 1; }
      let set = have.get(s.name)?.[0]?.set || Object.entries(n2).sort((a, b) => b[1] - a[1])[0]?.[0] || s.name.replace(/[^\p{L}\p{N}.]+/gu, ' ').trim().slice(0, 24);
      if (!have.has(s.name)) for (let i = 2, b = set; used.has(set); i++) set = `${b}~${i}`;
      used.add(set);
      out.set(s.name, l.flatMap((c) => {
        const p = info(c.name), img = p?.['Card image name']?.[0] || c.name.replace(/[^\p{L}\p{N}]/gu, ''), pre = c.number.split('-')[0], f = files.get(`${img}-${pre}`) || {};
        const any = Object.values(f)[0] || byName.get(img) || '';
        return c.rars.map((r) => {
          const id = idOf(c.number || `${set}-${img}`, rarOf(r), ids), nameJa = half(plain(p?.['Japanese name']?.[0]) || c.name) + (c.alt ? `（${altOf(c.alt)}）` : '');
          return { id, number: c.number || set.replace(/~\d+$/, ''), lang: 'ja', src: s.name, set, setName: half(s.ja), rarity: rarOf(r), nameJa, nameZh: nameJa, nameEn: c.name, imageUrl: any };
        });
      }));
    }
    // 新系列多數未有卡圖：過半冇圖嘅排後面，免得一開頁成版「未有卡圖」
    const pics = (s) => { const l = out.get(s.name) || []; return l.filter((c) => c.imageUrl).length * 2 >= l.length; };
    return [...sets.filter(pics), ...sets.filter((s) => !pics(s))].flatMap((s) => out.get(s.name) || []);
  },
  index(X) {
    const l = [...new Map(X.cards.map((c) => [c.set, c])).values()].reverse(); // 同名就用最新嗰個
    X.en = new Map(l.map((c) => [key(c.src), c.set])); X.loose = new Map(l.map((c) => [loose(c.src), c.set])); X.codes = new Set(l.map((c) => c.set));
    X.jp = l.map((c) => [key(c.setName), c.set]).sort((a, b) => a[0].length - b[0].length); // 短名先：主系列排喺「＋１ボーナスパック」前面
  },
  shops: [hk('beehive', '遊戲王單卡', 'ja'), hk('hktcg', '遊戲王-yu-gi-oh', 'ja'), hk('bg', 'single-card-yu-gi-oh-you-xi-wang', 'ja'), hk('mycard', (n) => /^遊戲王 單卡 \(日文\)/.test(n), 'ja')],
  match,
  // BG 嘅標題有香港中文名：「YAC1-JP088 復活史萊姆 | UR | 黑白」。同名嘅卡全部跟用，等人可以打中文搵
  // MY咭：「MVB1-JP055 (UR)機動要塞 メタル・ホールド(機動要塞 金屬據點)」
  zh: (r, shop) => { const n = shop === 'mycard' ? r.title.match(/-JP\w+\s*(?:\([A-Z0-9/]+\))?[^()]+\(([^()]+)\)/)?.[1].trim().replace(SIMP, (ch) => HANT[HANT.indexOf(ch) + 1]) : shop === 'bg' && r.title.match(/^\S+-JP\S*\s+([^|]+?)\s*(?:\||$)/)?.[1].replace(/\s*[(（].*$/, ''); return n && /\p{Script=Han}/u.test(n) && !/[\u3040-\u30ff]/.test(n) ? n : null; },
  buy: { src: { beehive: [[2482, 'ja']] }, match },
  sealed: {
    src: { beehive: ['遊戲王', '遊戲王-單包'], bg: 'products-yu-gi-oh' }, skip: /\bAE\b|亞英|亞洲|港版|catalog|book|duel set|artwork series/i, packs: () => null,
    set: (t, X) => {
      const code = [...t.matchAll(/\b([A-Z0-9]{4})\b/g)].map((m) => m[1]).find((c) => X.codes.has(c));
      if (code) return code;
      const q = t.match(/「([^」]+)」/)?.[1] || t.replace(/遊戲王|遊戯王|OCG|\bDM\b|CG\d+-\w+-?|(?<!\d)1[0-3]\d{2}(?!\d)|補充盒|booster box|booster|原盒|PACK$|\|/gi, ' '), k = key(q);
      return X.en.get(k) || X.loose.get(loose(q)) || (k.length > 4 && X.jp.find(([n]) => n.includes(k))?.[1]) || [...X.en].find(([n]) => n.length > 8 && key(t).includes(n))?.[1] || null;
    },
    type: (t) => (/deck|預組|基本組|牌組/i.test(t) && !/build pack|結構包/i.test(t) ? 'deck' : /\bPACK$/i.test(t.trim()) && !/PACK」/.test(t.trim().slice(-6)) ? 'pack' : 'box'),
  },
};
const loose = (s) => key(s).replace(/^the/, '').replace('lighting', 'lightning').replace(/s/g, ''); // 卡舖標題成日漏咗 The 同 ’s
function key(s) { return norm(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
const SHOP = { SER: 'SE', SCR: 'SE', SE: 'SE', PSER: 'PSE', PSE: 'PSE', QCSE: 'QSE', QSER: 'QSE', QSE: 'QSE', '20TH': '20SE', '20SER': '20SE', '20SE': '20SE', UTR: 'UL', ULR: 'UL', UL: 'UL', GHR: 'HR', HR: 'HR', EXSE: 'EXSE', EXSER: 'EXSE', ESR: 'EXSE', NP: 'NPR', NPR: 'NPR', GMR: 'GMR', GSE: 'GSE', GSER: 'GSE', PGR: 'PG' };
// 舖頭打錯嘅簡體字（單數位 = 簡體，跟住嗰個 = 繁體）；淨係收肯定係簡體嘅，「征」「里」呢啲繁體都有用，唔郁
const HANT = [...'黄黃刹剎猫貓鲉鮋装裝双雙恒恆叠疊赑贔屃屓猪豬枢樞静靜眦眥蛮蠻堕墮'], SIMP = new RegExp(`[${HANT.filter((_, i) => i % 2 === 0).join('')}]`, 'g');
function match(r, X, shop) {
  const n = r.title.match(/\b([A-Z0-9]{3,4}-JP[A-Z]?\d{2,3})\b/)?.[1], l = X.byNumber.get(n);
  if (!l) return null;
  if (/黑白/.test(r.title)) return null; // 同號同罕貴度嘅漫畫黑白版，卡表冇分
  if (shop === 'mycard') { // 寫幾個罕貴度（UR/SER）但得一個價嘅唔知係邊款，唔收；冇寫嘅要張卡得一款先收
    if (/瑕疵|傷|異圖|亞英/.test(r.title)) return null;
    const k = r.title.match(/-JP\w+\s*\(([A-Z0-9/]+)\)/)?.[1], c = k ? l.filter((x) => x.rarity === (SHOP[k] || k)) : l;
    return c.length === 1 ? c[0].id : null;
  }
  const w = r.title.includes('|') ? r.title.split('|')[1].trim().split(' ')[0] : r.title.trim().split(' ').at(-1), k = SHOP[w.toUpperCase()] || w.toUpperCase();
  const c = l.filter((x) => x.rarity === k);
  return c.length === 1 || c.length > 1 && !/新|異/.test(r.title) ? c[0].id : null;
}
