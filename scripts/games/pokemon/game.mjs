// 寶可夢（日文版＋英文版，全部年代）。日文卡表同卡圖：日本官網；英文：TCGdex。
// 日文同英文嘅系列、卡號唔同，所以每張卡有 lang，網站淨係顯示揀咗嗰個語言（byLang）。
// 1999 年起嘅舊卡由 archive-ja.mjs 一次過攞好，呢度每日只補新系列。
import { cardmarket, hk, norm, page, tcgplayer, tcgSealed } from '../engine.mjs';
import { sleep, tcgcsv } from '../../shops.mjs';
import { RAR_JA } from './rarity-ja.mjs';
import { addZh } from './zh.mjs';

const PC = 'https://www.pokemon-card.com', TD = 'https://api.tcgdex.net/v2/en';
const RAR_EN = {
  'Common': 'C', 'Uncommon': 'U', 'Rare': 'R', 'Rare Holo': 'R', 'Holo Rare': 'R', 'Double rare': 'DR', 'Triple Rare': 'TR',
  'Illustration rare': 'IR', 'Special illustration rare': 'SIR', 'Ultra Rare': 'UR', 'Hyper rare': 'HR', 'Secret Rare': 'SR',
  'ACE SPEC Rare': 'ACE', 'Shiny rare': 'SHR', 'Shiny Ultra Rare': 'SUR', 'Radiant Rare': 'RAD', 'Promo': 'PR', 'Black White Rare': 'BWR',
  'Mega Hyper Rare': 'MHR', 'Mega Attack Rare': 'MAR', 'None': '',
};
const most = (l) => { const n = new Map(); for (const x of l) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };

// ---------- 日文：官網商品清單最新 10 款，逐張新卡開詳細頁（每 2 秒一張，每日最多 400 張） ----------
// 官網用圖示代替嘅字：M 進化、稜鏡之星
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#039': "'" };
export const plain = (s) => s.replace(/&(amp|lt|gt|quot|#039);/g, (_, e) => ENT[e]);
export const jaName = (s) => plain(s.replace(/<span class="pcg pcg-megamark"><\/span>/g, 'M').replace(/<span class="pcg pcg-prismstar"><\/span>/g, '◇').replace(/<[^>]+>/g, ''));
export function jaCard(cid, html, thumb, name, product) {
  const sub = html.match(/class="subtext[^"]*">([\s\S]*?)<\/div>/)?.[1] || '';
  const set = sub.match(/alt="([^"]+)"/)?.[1] || thumb.split('/').at(-2);
  const num = sub.replace(/<[^>]+>|&nbsp;/g, ' ').match(/([0-9A-Z-]+)\s*\/\s*([0-9A-Z-]+)/);
  const icon = (sub.match(/rarity\/ic_rare_([a-z0-9_]+)\.gif/i)?.[1] || '').toLowerCase().replace(/_c$/, '');
  const key = !icon && /ACE SPECのカードは/.test(html) ? 'ace' : icon; // ACE SPEC 官網冇稀有度圖示
  return {
    id: `ja-${cid}`, cid, lang: 'ja', set, setName: plain(product || set), number: num ? `${set}-${num[1]}` : `${set}-${cid}`, localId: num?.[1] || '', total: num?.[2] || '',
    rarity: RAR_JA[key] || (key ? key.toUpperCase() : ''), nameJa: jaName(name), nameZh: jaName(name), nameEn: '', dex: Number(html.match(/<h4>No\.(\d+)/)?.[1]) || null, imageUrl: PC + thumb,
  };
}
async function newJa(old) {
  const have = new Set(old.map((c) => c.cid)), add = [], top = await page(`${PC}/card-search/`);
  const products = [...top.matchAll(/\{ name: "pg", value: "([^"]+)", group: "[^"]*", label: "([^"]*)" \}/g)].slice(0, 10).map((m) => ({ pg: m[1], name: m[2].normalize('NFKC') }));
  if (products.length < 10) throw new Error('official product list changed');
  for (const p of products) for (let n = 1; ; n++) {
    const d = await page(`${PC}/card-search/resultAPI.php?keyword=&se_ta=&regulation_sidebar_form=all&pg=${encodeURIComponent(p.pg)}&illust=&sm_and_keyword=true&page=${n}`, { json: true });
    await sleep(1500);
    for (const c of d?.cardList || []) if (!have.has(c.cardID) && add.length < 400) {
      have.add(c.cardID);
      add.push(jaCard(c.cardID, await page(`${PC}/card-search/details.php/card/${c.cardID}/regu/all`) || '', c.cardThumbFile, c.cardNameViewText, p.name));
      await sleep(2000);
    }
    if (!d || n >= d.maxPage) break;
  }
  return add;
}

// ---------- 英文：最新 8 個系列再睇一次，其他有晒嘅唔再攞 ----------
async function newEn(old) {
  const by = new Map(); for (const c of old) (by.get(c.set) || by.set(c.set, []).get(c.set)).push(c);
  const sets = [], out = [];
  for (const { id } of await page(`${TD}/series`, { json: true })) if (id !== 'tcgp') { sets.push(...((await page(`${TD}/series/${id}`, { json: true }))?.sets || [])); await sleep(200); } // tcgp 係手機遊戲
  const fresh = new Set([...by.keys()].slice(0, 8));
  for (const s of sets.filter((x) => !by.has(x.id.toUpperCase()) || fresh.has(x.id.toUpperCase()))) {
    const d = await page(`${TD}/sets/${encodeURIComponent(s.id)}`, { json: true }), code = s.id.toUpperCase(), have = new Map((by.get(code) || []).map((c) => [c.tid, c]));
    const l = [];
    for (const c of d?.cards || []) {
      if (have.has(c.id)) { l.push({ ...have.get(c.id), imageUrl: c.image ? `${c.image}/high.webp` : have.get(c.id).imageUrl }); continue; }
      const x = (await page(`${TD}/cards/${encodeURIComponent(c.id)}`, { json: true })) || {};
      await sleep(200);
      l.push({
        id: `en-${c.id}`.replace(/[^\w-]/g, '-'), tid: c.id, lang: 'en', set: code, setName: d.name, number: `${code}-${c.localId}`, localId: c.localId, total: d.cardCount?.official ? String(d.cardCount.official).padStart(3, '0') : '',
        rarity: x.rarity in RAR_EN ? RAR_EN[x.rarity] : (x.rarity || ''), nameEn: c.name, nameZh: '', nameJa: '', dex: x.dexId?.[0] || null,
        ...((p) => p && { tp: p })(Object.values(x.pricing?.tcgplayer || {}).find((v) => v?.productId)?.productId), cm: x.pricing?.cardmarket?.idProduct || null, imageUrl: c.image ? `${c.image}/high.webp` : '',
      });
    }
    if (l.length) { l.date = d.releaseDate || ''; by.set(code, l); }
  }
  for (const l of [...by.values()].sort((a, b) => ((b.date || '') > (a.date || '') ? 1 : (b.date || '') < (a.date || '') ? -1 : 0))) out.push(...l); // 新系列排先，舊嘅次序不變
  return out;
}

// ---------- 日文卡喺 TCGplayer 嘅產品編號（海外參考價）同英文名：系列編號 + 卡號 ----------
const tidy = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export async function linkJa(ja, all = false) {
  const todo = new Map();
  for (const c of ja) if (c.localId && (all || !('tp' in c) || c.tp === undefined)) (todo.get(tidy(c.set)) || todo.set(tidy(c.set), []).get(tidy(c.set))).push(c);
  if (!todo.size) return;
  for (const g of await tcgcsv('tcgplayer/85/groups')) {
    const l = todo.get(tidy(g.abbreviation));
    if (!l) continue;
    const by = new Map();
    for (const p of await tcgcsv(`tcgplayer/85/${g.groupId}/products`)) {
      const n = p.extendedData.find((e) => e.name === 'Number')?.value?.split('/')[0].trim().replace(/^0+(?=\d)/, '');
      if (n) (by.get(n) || by.set(n, []).get(n)).push(p);
    }
    for (const c of l) {
      if (l.some((x) => x.localId === c.localId && x.nameJa !== c.nameJa)) continue; // 幾副預組共用卡號：淨靠卡號會配錯
      const ps = by.get(c.localId.replace(/^0+(?=\d)/, '')) || [], p = ps.find((x) => !/\(/.test(x.name)) || (ps.length === 1 ? ps[0] : null); // 有括號嘅係大師球閃等特別版
      if (p) { c.tp = p.productId; c.nameEn = p.name.replace(/\s+-\s+[\w/-]+$/, ''); }
    }
  }
  for (const l of todo.values()) for (const c of l) c.tp ??= null;
}

// 英文：TCGdex 有啲系列（Trainer Gallery、麥當勞、能量…）冇產品編號，亦冇圖 → 用系列名 + 卡號 + 卡名喺 TCGplayer 搵返，圖都用佢嘅
const bits = (s) => new Set(String(s).toLowerCase().normalize('NFKD').replace(/[’']/g, '').replace(/energies/g, 'energy').replace(/25th anniversary/, '2021').replace(/black star/, '').split(/[^a-z0-9]+/).filter((x) => x && !/^(collection|promos?|and|the)$/.test(x)));
export async function linkEn(en, all = false) {
  const by = new Map(); for (const c of en) if (all || !('tp' in c)) (by.get(c.set) || by.set(c.set, []).get(c.set)).push(c);
  for (const [k, l] of by) if (l.every((c) => c.tp)) by.delete(k);
  if (by.size) {
    const groups = (await tcgcsv('tcgplayer/3/groups')).map((g) => ({ ...g, bits: bits(g.name) }));
    for (const [code, l] of by) {
      const want = [...bits(l[0].setName)], g = groups.find((x) => tidy(x.abbreviation) === tidy(code) && !/^PR$/.test(x.abbreviation)) || groups.find((x) => x.name.includes(':') && tidy(x.name.split(':')[0]) === tidy(code) && !/gallery|vault/i.test(x.name)) || groups.filter((x) => want.length && want.every((w) => x.bits.has(w))).sort((x, y) => x.bits.size - y.bits.size)[0];
      if (!g) continue;
      const ps = (await tcgcsv(`tcgplayer/3/${g.groupId}/products`)).map((p) => ({ id: p.productId, n: num(p.extendedData.find((e) => e.name === 'Number')?.value?.split('/')[0].trim()), name: word(p.name.replace(/\s+-\s+[\w/-]+$/, '').replace(/\s*[[(].*$/, '')), plain: !/[[(]/.test(p.name) }));
      for (const c of l) if (!c.tp) {
        const same = ps.filter((p) => p.n && p.n === num(c.localId)), name = word(c.nameEn), hit = same.filter((p) => p.name && (p.name.includes(name) || name.includes(p.name))), byName = ps.filter((p) => p.name === name);
        c.tp = (hit.find((p) => p.plain) || hit[0] || (!same.length && byName.length === 1 && byName[0]) || {}).id || null;
      }
    }
  }
  for (const c of en) { c.tp ??= null; if (!c.imageUrl && c.tp) c.imageUrl = `https://tcgplayer-cdn.tcgplayer.com/product/${c.tp}_400w.jpg`; }
}

// 同一系列放埋一齊，由新到舊（官網編號越大越新）；宣傳卡、基本能量排最尾
export function sortJa(ja) {
  const top = new Map(), names = new Map(), late = (s) => /(^|-)P$|^ENE$|^PROMO/i.test(s);
  for (const c of ja) { top.set(c.set, Math.max(top.get(c.set) || 0, Number(c.cid))); (names.get(c.set) || names.set(c.set, []).get(c.set)).push(c.setName); }
  for (const [s, l] of names) {
    let p = l[0]; for (const x of new Set(l)) while (!x.startsWith(p)) p = p.slice(0, -1);
    names.set(s, s === 'ENE' ? '基本エネルギー' : new Set(l).size > 2 && p.trim().length >= 6 ? p.replace(/[\s「(]+$/, '') : most(l)); // 一個系列有好多副預組：用共同嗰截名
  }
  for (const c of ja) c.setName = names.get(c.set);
  return ja.sort((a, b) => late(a.set) - late(b.set) || top.get(b.set) - top.get(a.set) || (a.set < b.set ? -1 : a.set > b.set ? 1 : 0) || !a.localId - !b.localId || a.localId.localeCompare(b.localId, 'en', { numeric: true }) || a.cid - b.cid);
}

// Brave Soul：日文「M5 アビスアイ - 116/081 グラジオの決戦 (格拉吉歐的決戰) SAR」、英文「Mega Evolution [MEG EN 094/132] - Mega Mawile Ex」→ 改做同其他舖一樣嘅寫法。球閃、反閃唔收
const brave = hk('bravesoul', ['pokemon-tcg-single-cardsjp', 'pokemon-tcg-english-single-card'], 'ja');
function braveRow(r) {
  if (/閃|pattern|holo|promo|特典|\bset\b/i.test(r.title)) return null;
  const e = r.title.match(/\[([A-Z0-9]+) EN (\w+\/\w+)\] - (.+)$/), j = r.title.match(/^([A-Za-z0-9]+)\s.*?(?<![\w/])([A-Z0-9-]+\/[A-Z0-9-]+)\s+(.+)$/);
  if (e) return { ...r, lang: 'en', title: `${e[1]} ${e[2]} ${e[3]}` };
  return j && { ...r, title: `${j[1]} ${j[2]} ${j[3].replace(/\s*[([（<][^)\]）]*\p{Script=Han}[^)\]）]*[)\]）]/gu, ' ').replace(/\s+/g, ' ').trim()}` };
}

// Topdraw：「【SV11W 096／086 AR】ポカブ」。球閃、特別仕樣唔收
const topdraw = hk('topdraw', 'pokémon-tcg-japanese-1', 'ja');
function topdrawRow(r) {
  const m = r.title.match(/^【(\S+)\s+([0-9A-Z-]+)[／/]([0-9A-Z-]+)\s*([A-Z-]*)】(.+)$/);
  return m && !/仕様|ミラー|ボール|閃|傷|狀態|未開封/.test(m[5]) ? { ...r, title: `${m[1]} ${m[2]}/${m[3]} ${m[5].trim()} ${m[4]}`.trim() } : null;
}

export default {
  id: 'pokemon', dir: 'data/pokemon/', langs: ['ja', 'en'], byLang: true,
  async catalog(old) {
    let ja = old.filter((c) => c.lang === 'ja'), en = old.filter((c) => c.lang === 'en');
    // 官網封咗或者改版：照用舊卡表，唔好阻到另一邊
    try { ja = [...ja, ...await newJa(ja)]; await linkJa(ja); ja = sortJa(ja); } catch (e) { console.log(`  pokemon ja: ${e.message}`); }
    try { en = await newEn(en); await linkEn(en); } catch (e) { console.log(`  pokemon en: ${e.message}`); }
    return addZh([...ja, ...en]);
  },
  index(X) {
    X.at = new Map(); X.any = new Map(); X.vote = new Map(); X.map = new Map();
    const push = (m, k, c) => (m.get(k) || m.set(k, []).get(k)).push(c);
    for (const c of X.cards) if (c.localId) { push(X.at, `${c.lang}|${tidy(c.set)}|${num(c.localId)}`, c); push(X.any, `${c.lang}|${num(c.localId)}|${tot(c.total)}`, c); }
  },
  prepare, match,
  shops: [
    { ...hk('beehive', ['pkmjp', 'pkmen'], 'ja'), fetchListings: async () => (await hk('beehive', ['pkmjp', 'pkmen'], 'ja').fetchListings()).map(lang) },
    { ...hk('hktcg', ['pokemon-jp-all', 'pokemon-en-all'], 'ja'), fetchListings: async () => (await hk('hktcg', ['pokemon-jp-all', 'pokemon-en-all'], 'ja').fetchListings()).map(lang) },
    { ...hk('bg', 'single-card-pokemon-bao-ke-meng', 'ja'), fetchListings: async () => (await hk('bg', 'single-card-pokemon-bao-ke-meng', 'ja').fetchListings()).filter((r) => /\|\s*(JP|EN)\b/i.test(r.title)).map(lang) }, // 其餘係繁中版
    { ...brave, fetchListings: async () => (await brave.fetchListings()).map(braveRow).filter(Boolean) },
    { ...topdraw, fetchListings: async () => (await topdraw.fetchListings()).map(topdrawRow).filter(Boolean) },
    tcgplayer([3, 85]),
    cardmarket(6),
  ],
  buy: { src: { beehive: [[1451, 'ja'], [1499, 'en']], hktcg: 'ptcgja' }, match: (r, X) => match({ ...r, title: norm(r.title), sku: r.sku || '' }, X) },
  sealed: {
    src: { beehive: ['pokemon-tcg-日文版', 'pokemon-tcg-english-version'], hktcg: ['sealed-pokemon-jp', 'sealed-pokemon-en'], bg: 'products-pokemon-bao-ke-meng', championhall: (n) => /寶可夢|pok[eé]mon/i.test(n), overtime: /pok[eé]mon/i },
    skip: /elite|trainer|訓練師|\btin\b|鐵盒|collection(?! (?:sun|moon))|bundle|組合|禮盒|futuristic|poster|空炮|\bhalf\b|enhanced|deluxe|build|blister|single|^6\s*-|鑰匙|桌墊/i,
    lang: langOf, set: setOf,
    type: (t) => (/1\s*pack\b|一包/i.test(t) ? 'pack' : /^36\s*-|\(\s*\d+\s*包\s*\)/.test(t) ? 'box' : null), // OverTime：「Booster Box 1Pack (一包)」
    packs: (s, l) => (l === 'en' ? 36 : null),
    us: async (X) => {
      // 組別 → 系列：睇組入面嘅單卡屬於我哋邊個系列
      const tp = new Map(X.cards.filter((c) => c.tp).map((c) => [c.tp, c])), out = [];
      for (const [cat, l] of [[3, 'en'], [85, 'ja']]) out.push(...await tcgSealed(cat, l, async (g) => {
        const hit = (await tcgcsv(`tcgplayer/${cat}/${g.groupId}/prices`)).map((p) => tp.get(p.productId)?.set).filter(Boolean);
        return hit.length ? most(hit) : null;
      })(X));
      return out;
    },
  },
};

// ---------- 卡舖單卡標題 ----------
// 皇巢：S10a 097/071 ヒスイ ゾロアークVSTAR UR；SS4 199/185 Pikachu RS（貨號 SWSH4_EN_199）
// HKTCG：M7 108/078 メガアブソルZex SAR（貨號 ptcg_ja_M7_108_SAR）；[1st Edition] GC 130/132 Lightning Energy C
// BG：s12a 124/172 レジギガスV | RR | JP
const num = (s) => String(s || '').toUpperCase().replace(/^0+(?=\d)/, '').replace(/([A-Z])0+(?=\d)/, '$1');
const tot = (s) => num(String(s || '').replace(/\D/g, '')); // TG30、SV94 嘅總數我哋記做 30、94
const word = (s) => norm(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
const TITLE = /^([A-Za-z0-9.+&-]+)\s+([0-9A-Z-]{1,6})\s*\/\s*([0-9A-Z-]{1,6})(?:\s+|(?=[^\x00-\x7f]))(.+?)$/;
const SPECIAL = /[(（\s](?:\S*ボール)?(?:ミラー|リバース)|mirror|reverse|未開封|セット|jumbo|\bRH\b|^\[/i; // 同號嘅閃卡、紀念版、初版係另一個價
function lang(r) { return { ...r, lang: /_en_|-EN-|_EN_|\|\s*EN\b/i.test(`${r.sku} ${r.title}`) || (!/_ja_/.test(r.sku) && !/[\u3040-\u30ff\u3400-\u9fff]/.test(r.title) && / (RS|[A-Z]{1,3})$/.test(r.title) && /pt\d|SWSH|SM\d|SV\d|XY|CEL|ME/i.test(r.sku)) ? 'en' : 'ja' }; }
function read(r) {
  const [main, tag] = r.title.split('|').map((s) => s.trim()), m = main.match(TITLE);
  if (!m) return null;
  const e = m[4].match(/^(.*?)\s+([A-Z]{1,4})$/);
  return { code: tidy(m[1]), n: num(m[2]), total: tot(m[3]), name: word(e ? e[1] : m[4]), rar: tag || e?.[2] || '' };
}
const nameOf = (c) => word(c.lang === 'en' ? c.nameEn : c.nameJa);
// 卡舖嘅系列簡寫（SS4、GC、PAF）→ 我哋嘅系列：睇卡號、總數、卡名都啱嘅卡，最多落喺邊個系列
function prepare(rows, X) {
  for (const r of rows) {
    const t = read(r); if (!t) continue;
    for (const c of X.any.get(`${r.lang}|${t.n}|${t.total}`) || []) if (nameOf(c) === t.name) { const k = `${r.lang}|${t.code}`, v = X.vote.get(k) || X.vote.set(k, new Map()).get(k); v.set(c.set, (v.get(c.set) || 0) + 1); }
  }
  for (const [k, v] of X.vote) { const l = [...v].sort((a, b) => b[1] - a[1]); if (l[0][1] > (l[1]?.[1] || 0)) X.map.set(k, l[0][0]); }
}
function match(r, X) {
  if (SPECIAL.test(r.title)) return null;
  const t = read(r); if (!t) return null;
  const set = X.at.has(`${r.lang}|${t.code}|${t.n}`) ? t.code : tidy(X.map.get(`${r.lang}|${t.code}`));
  let l = (set && X.at.get(`${r.lang}|${set}|${t.n}`)) || [];
  // 分支系列（TG、GG、SV 編號）或者未認到嘅簡寫：卡號、總數、卡名三樣都啱先收
  if (!l.some((c) => tot(c.total) === t.total || nameOf(c) === t.name)) l = (X.any.get(`${r.lang}|${t.n}|${t.total}`) || []).filter((c) => nameOf(c) === t.name);
  if (l.length > 1) l = l.filter((c) => c.rarity && c.rarity === t.rar);
  return l.length === 1 ? l[0].id : null;
}

// ---------- 原盒標題 ----------
function langOf(t) {
  if (/日文|日版|日板|日本版|\bJP\b/.test(t)) return 'ja';
  if (/英文|英語|美版|\bEN\b/i.test(t)) return 'en';
  return /[\u3400-\u9fff\u3040-\u30ff]/.test(t.replace(/散包|單包|一包|原盒/g, '')) ? null : 'en'; // 有中日文又冇寫語言：多數係繁中版，唔收
}
function setOf(t, X, l) {
  const S = ((X.names ||= {})[l] ||= [...new Map(X.cards.filter((c) => c.lang === l).map((c) => [c.set, c.setName]))]);
  if (l === 'ja') {
    const codes = [...t.matchAll(/(?<![A-Za-z0-9])((?:SV|SM|XY|BW|S|M)\d{1,2}[A-Z+]?)(?![A-Za-z0-9])/gi)].map((m) => m[1].toUpperCase());
    return S.find(([s]) => codes.includes(s.toUpperCase()))?.[0] || S.find(([s, n]) => { const k = n.match(/「(.+?)」/)?.[1]; return k && k.length > 3 && !/プロモ/.test(n) && t.includes(k); })?.[0] || null;
  }
  const s = t.toLowerCase().replace(/[^a-z0-9&]+/g, ' ');
  const generic = /^(mega evolution|scarlet & violet|sword & shield|sun & moon|xy|black & white|base set)$/i; // 同時係世代名，要成個標題淨返佢先算
  const hit = S.filter(([, n]) => !generic.test(n)).sort((a, b) => b[1].length - a[1].length).find(([, n]) => ` ${s} `.includes(` ${n.toLowerCase().replace(/[^a-z0-9&]+/g, ' ')} `));
  if (hit) return hit[0];
  if (/\bphantasmal\b/.test(s)) return 'ME02'; // Champion Hall 簡寫
  const rest = s.replace(/\b(pok mon|pokemon|tcg|ptcg|trading card game|booster|display|box|pack|36)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return S.find(([, n]) => n.toLowerCase() === rest)?.[0] || null;
}
