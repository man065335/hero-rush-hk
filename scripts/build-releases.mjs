// 新彈發售日曆 → data/releases.json：未出同最近 60 日出咗嘅卡包、原盒、預組（唔包卡套、桌墊呢啲周邊）。
// 每日行一次。邊個來源攞唔到就沿用上次嘅，唔影響其他遊戲。
//   One Piece 日文版、高達日文版／英文版、寶可夢日文版：官網商品頁
//   寶可夢英文版：TCGCSV（TCGplayer 嘅系列資料）；Hero Rush 簡中版：官方 API（官方冇公布英文版發售日）
import { readFile, writeFile } from 'node:fs/promises';
import { sleep, tcgcsv } from './shops.mjs';
import { toHant } from './zh-hant.mjs';

const OUT = new URL('../data/releases.json', import.meta.url);
const UA = { 'User-Agent': 'hk-card-price-site/1.0' };
const hkDay = (t = Date.now()) => new Date(t + 8 * 3600e3).toISOString().slice(0, 10);
const FROM = hkDay(Date.now() - 60 * 864e5);
async function page(url) {
  await sleep(1500); // 同一個官網逐頁慢慢攞
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.text();
}
const text = (s) => (s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
const two = (n) => String(n).padStart(2, '0');
// 「2027.07.31」「2026年 9月16日」「January 29,2027」→ 2027-07-31；淨係有年月就 2027-07
const MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function toDate(s) {
  let m = /(20\d\d)\s*[.年\/-]\s*(\d{1,2})(?:\s*[.月\/-]\s*(\d{1,2}))?/.exec(s);
  if (m) return `${m[1]}-${two(m[2])}` + (m[3] ? `-${two(m[3])}` : '');
  m = /([A-Za-z]+)\.?\s*(?:(\d{1,2})\s*,)?\s*(20\d\d)/.exec(s);
  const i = m ? MONTH.findIndex((x) => x.startsWith(m[1].toLowerCase())) : -1;
  return i < 0 ? null : `${m[3]}-${two(i + 1)}` + (m[2] ? `-${two(m[2])}` : '');
}
const noImg = (u) => (!u || /no_?img|noimage/i.test(u) ? null : u);

const SOURCES = {
  async 'one-piece|ja'() {
    const site = 'https://www.onepiece-cardgame.com', out = [];
    for (const [cat, t] of [['boosters', 'pack'], ['decks', 'deck']]) {
      const h = await page(`${site}/products/?subcategory=${cat}&page=1&view=normal`);
      for (const b of h.split(/(?=<a[^>]+href="[^"]*\/products\/[^"]+\.html")/).slice(1)) {
        const n = text(/linkListColTitle">([\s\S]*?)<\/h4>/.exec(b)?.[1]), d = /datetime="([\d-]+)"/.exec(b)?.[1];
        if (!n || !d) continue;
        out.push({ t, d, n: n.replace(/【[^】]*】$/, ''), c: /【([^】]+)】/.exec(n)?.[1], p: text(/linkListColPrice">[\s\S]*?class="data">([\s\S]*?)<\/span>/.exec(b)?.[1]),
          img: noImg(new URL(/data-src="([^"]+)"/.exec(b)?.[1].split('?')[0] || '', site).pathname) && new URL(/data-src="([^"]+)"/.exec(b)[1].split('?')[0], site).href, url: new URL(/href="([^"]+)"/.exec(b)[1], site).href });
      }
    }
    return out;
  },
  'gundam|ja': () => gundam('jp'),
  'gundam|en': () => gundam('en'),
  async 'pokemon|ja'() {
    const site = 'https://www.pokemon-card.com', out = [];
    for (const [type, t] of [['expansion', 'pack'], ['construction', 'deck']]) {
      const j = JSON.parse(await page(`${site}/products/resultAPI.php?productType=${type}&page=1`));
      for (const x of j.products) out.push({ t, d: toDate(x.releaseDate), n: text(x.productTitle).replace(/^ポケモンカードゲーム /, ''), p: text(x.priceTxt), img: x.tumbsImg && new URL(x.tumbsImg, site).href, url: new URL(x.link_detailPage || '/products/', site).href });
    }
    return out;
  },
  async 'pokemon|en'() {
    const stamp = await tcgcsv('last-updated.txt');
    if (stamp === old.tcg) return old.items.filter((x) => x.g === 'pokemon' && x.l === 'en'); // 佢未更新就唔使再攞
    tcg = stamp;
    // 冇發售日嘅舊系列會寫住當日日期，所以淨係要「ME07: …」呢種正式系列名
    return (await tcgcsv('tcgplayer/3/groups')).filter((g) => /^[A-Z]{2,3}\d+[a-z]*: /.test(g.name))
      .map((g) => ({ t: 'pack', d: g.publishedOn.slice(0, 10), n: g.name.replace(/^\S+ /, ''), c: g.name.split(':')[0], url: null }));
  },
  async 'hero-rush|zh'() {
    const j = JSON.parse(await page('https://server.marvelherorush.com/marvel/product/list?language=zh-CN&page=1&page_size=500'));
    return j.list.filter((x) => Number(x.sale_time)).map((x) => ({ t: x.category === 'base' ? 'deck' : 'pack', d: hkDay(Number(x.sale_time)), n: toHant(x.name.trim()), c: x.series.trim(), img: x.cover_image?.variants?.medium?.url, url: null }));
  },
};
async function gundam(lang) {
  const site = 'https://www.gundam-gcg.com', h = await page(`${site}/${lang}/products/list.php?page=1&subcategory=product&tag=all`);
  return h.split('<div class="productsDetail" data-tags="').slice(1).flatMap((b) => {
    const t = { BOOSTERPACK: 'pack', STARTERDECK: 'deck' }[b.slice(0, b.indexOf('"'))], n = text(/cardTit">([\s\S]*?)<\/div>/.exec(b)?.[1]);
    if (!t || !n) return [];
    const c = /\[([^\]]+)\]/.exec(n)?.[1];
    const [d, p] = [...b.matchAll(/cardInfoTxt">([\s\S]*?)<\/dd>/g)].map((m) => text(m[1])), src = noImg(/<img src="([^"]+)"/.exec(b)?.[1]);
    return [{ t, d: toDate(d || ''), n: n.replace(/\s*\[[^\]]*\]$/, '') || c, c, p, img: src && new URL(src, site).href, url: /href="([^"]+)"/.exec(b)?.[1] }];
  });
}

let old = { items: [] };
try { old = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
let tcg = old.tcg;
const items = [];
for (const [key, load] of Object.entries(SOURCES)) {
  const [g, l] = key.split('|');
  let list;
  try {
    list = (await load()).filter((x) => x.d);
    if (!list.length && key !== 'hero-rush|zh') throw new Error('no products');
    console.log(`${key}: ${list.length} products`);
  } catch (e) { list = old.items.filter((x) => x.g === g && x.l === l); console.log(`${key}: FAILED (${e.message}), kept ${list.length} old`); }
  items.push(...list.map((x) => ({ g, l, ...x })));
}
// 「2027-07」呢種淨係得年月嘅，當係月尾，留到嗰個月完
// 同一彈有幾種包裝（例如 4 包裝）：淨係留名最短嗰個
const same = (x, y) => x.c && x.g === y.g && x.l === y.l && x.c === y.c && x.d === y.d;
const out = items.filter((x) => (x.d + '-31').slice(0, 10) >= FROM && !items.some((y) => y !== x && same(x, y) && y.n.length < x.n.length)).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), tcg, items: out }));
console.log(`releases: ${out.length} (${out.filter((x) => x.d >= hkDay()).length} upcoming)`);
