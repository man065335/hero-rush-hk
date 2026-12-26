// 新彈發售日曆 → data/releases.json：未出同最近 60 日出咗嘅卡包、原盒、預組（唔包卡套、桌墊呢啲周邊）。
// 每日行一次。邊個來源攞唔到就沿用上次嘅，唔影響其他遊戲。
//   One Piece 日文版、高達日文版／英文版、寶可夢日文版：官網商品頁
//   Digimon、Union Arena、龍珠、WS、遊戲王、Godzilla、Naruto：官網商品頁
//   寶可夢英文版、符文戰場、Lorcana：TCGCSV（TCGplayer 嘅系列資料）；Hero Rush 簡中版：官方 API（官方冇公布英文版發售日）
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
const text = (s) => (s || '').replace(/<[^>]+>/g, ' ').replace(/&(amp|#0?38);/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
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
  // 冇發售日嘅舊系列會寫住當日日期，所以淨係要「ME07: …」呢種正式系列名
  'pokemon|en': () => tcgSets('pokemon', 3, (g) => /^[A-Z]{2,3}\d+[a-z]*: /.test(g.name) && { n: g.name.replace(/^\S+ /, ''), c: g.name.split(':')[0] }),
  'riftbound|en': () => tcgSets('riftbound', 89, (g) => !/promo|judge|organized/i.test(g.name) && { n: g.name.replace(/^Riftbound:\s*/, ''), c: g.abbreviation }),
  'lorcana|en': () => tcgSets('lorcana', 71, (g) => /^\d+$/.test(g.abbreviation) && { n: g.name, c: g.abbreviation }),
  async 'digimon|ja'() {
    const site = 'https://digimoncard.com';
    return (await page(`${site}/products/`)).split('<article class="genrecol-').slice(1).flatMap((b) => {
      const t = { pack: 'pack', deck: 'deck' }[/^\w+/.exec(b)[0]], n = text(/prodname">([\s\S]*?)<\/h4>/.exec(b)?.[1]).replace(/^デジモンカードゲーム\s*/, '');
      return t && n ? [{ t, d: toDate(/発売日[\s\S]*?<dd>([\s\S]*?)<\/dd>/.exec(b)?.[1] || ''), n: n.replace(/\s*【[^】]*】$/, ''), c: /【([^】]+)】$/.exec(n)?.[1], p: text(/希望小売価格[\s\S]*?<dd>([\s\S]*?)<\/dd>/.exec(b)?.[1]), img: pic(b, /<img src="([^"]+)"/, site), url: site + (/data-url="([^"]+)"/.exec(b)?.[1] || '/products/') }] : [];
    });
  },
  async 'union-arena|ja'() {
    const site = 'https://www.unionarena-tcg.com/jp/products/';
    return (await page(site)).split('<li class="productsDetail" data-tags="').slice(1).flatMap((b) => {
      const t = { boosters: 'pack', decks: 'deck' }[/^\w+/.exec(b)[0]], n = text(/js_productsTit">([\s\S]*?)<\/span>/.exec(b)?.[1]);
      return t && n ? [{ t, d: toDate(/発売日<\/span>([\s\S]*?)<\/dd>/.exec(b)?.[1] || ''), n, p: text(/希望小売価格<\/span>([\s\S]*?)<\/dd>/.exec(b)?.[1]), img: pic(b, /<img src="([^"?]+)/, site), url: new URL(/<a href="([^"]+)"/.exec(b)[1], site).href }] : [];
    });
  },
  async 'fusion-world|ja'() {
    const site = 'https://www.dbs-cardgame.com';
    return (await page(`${site}/fw/jp/products/`)).split('<li class="prpductListItem').slice(1).flatMap((b) => {
      const n = text(/cardText">([\s\S]*?)<\/h3>/.exec(b)?.[1]), c = /\[((?:FB|FS|SB|ST)\d+)\]/.exec(n)?.[1]; // 有編號先係卡包／預組，其他係周邊
      return c ? [{ t: /^F?S/.test(c) && !/BOOSTER/i.test(n) ? 'deck' : 'pack', d: toDate(/発売日[\s\S]*?cardInfoTxt">([\s\S]*?)<\/dd>/.exec(b)?.[1] || ''), n: n.replace(/\s*\[[^\]]*\]/, ''), c, p: text(/希望小売価格[\s\S]*?cardInfoTxt">([\s\S]*?)<\/dd>/.exec(b)?.[1]), img: pic(b, /data-src="([^"]+)"/, site), url: /<a href="([^"]+)"/.exec(b)?.[1] }] : [];
    });
  },
  async 'weiss-schwarz|ja'() {
    return (await page('https://ws-tcg.com/products/')).split('<li class="products__item">').slice(1).flatMap((b) => {
      const cat = text(/products__catItem">([\s\S]*?)<\/li>/.exec(b)?.[1]), t = /デッキ/.test(cat) ? 'deck' : /ブースター/.test(cat) ? 'pack' : null;
      return t ? [{ t, d: toDate(/発売日：([^<]+)/.exec(b)?.[1] || ''), n: `${cat} ${text(/products__name">([\s\S]*?)<\/p>/.exec(b)?.[1])}`, img: pic(b, /<img src="([^"]+)"/, 'https://ws-tcg.com'), url: /<a href="([^"]+)"/.exec(b)?.[1] }] : [];
    });
  },
  async 'yugioh|ja'() {
    const site = 'https://www.yugioh-card.com/japan/';
    return [...(await page(`${site}products/`)).matchAll(/p\[\d+\]=\{([\s\S]*?)\};/g)].flatMap(([, b]) => {
      const f = (k) => new RegExp(`"${k}":\\s*["']([^"']*)["']`).exec(b)?.[1] || '', kind = f('class-name'), t = /デッキ/.test(kind) ? 'deck' : /パック|セット/.test(kind) ? 'pack' : null, im = f('thumbnail');
      return t ? [{ t, d: toDate(f('release-date')), n: text(`${kind} ${f('title')}`), p: f('price-intax'), img: !im || /nowprinting/.test(im) ? null : `https://img.yugioh-card.com/japan/products/${im}`, url: f('url') ? new URL(f('url'), `${site}products/`).href : `${site}products/` }] : [];
    });
  },
  'godzilla|ja': () => godzilla('https://godzilla-cardgame.com'),
  'godzilla|en': () => godzilla('https://en.godzilla-cardgame.com'),
  'naruto|ja': () => naruto('jp'), // 2027 年先推出
  'naruto|en': () => naruto('en'),
  async 'hero-rush|zh'() {
    const j = JSON.parse(await page('https://server.marvelherorush.com/marvel/product/list?language=zh-CN&page=1&page_size=500'));
    return j.list.filter((x) => Number(x.sale_time)).map((x) => ({ t: x.category === 'base' ? 'deck' : 'pack', d: hkDay(Number(x.sale_time)), n: toHant(x.name.trim()), c: x.series.trim(), img: x.cover_image?.variants?.medium?.url, url: null }));
  },
};
const pic = (b, re, site) => { const u = re.exec(b)?.[1]; return noImg(u) && new URL(u, site).href; };
// TCGCSV 一日更新一次；佢未更新就沿用上次嘅
async function tcgSets(g, cat, pick) {
  stamp ||= await tcgcsv('last-updated.txt');
  const was = old.items.filter((x) => x.g === g && x.l === 'en');
  if (stamp === old.tcg && was.length) return was;
  tcg = stamp;
  return (await tcgcsv(`tcgplayer/${cat}/groups`)).flatMap((x) => { const o = pick(x); return o ? [{ t: 'pack', d: x.publishedOn.slice(0, 10), url: null, ...o }] : []; });
}
async function godzilla(site) {
  return (await page(`${site}/products/`)).split('<li class="products__list">').slice(1).flatMap((b) => {
    const t = { 拡張パック: 'pack', 'Booster Set': 'pack', 構築デッキ: 'deck', 'Starter Deck': 'deck' }[text(/listCategory">([\s\S]*?)<\/p>/.exec(b)?.[1])], url = /href="([^"]+)"/.exec(b)?.[1];
    const [d, p] = [...b.matchAll(/<dd>([\s\S]*?)<\/dd>/g)].map((m) => text(m[1]));
    return t ? [{ t, d: toDate(d || ''), n: text(/listTitle">([\s\S]*?)<\/p>/.exec(b)?.[1]).replace(/^ブースターパック『(.+)』$|^Booster Set #\d+ "(.+)"$/, '$1$2'), c: /products\/(e?(?:bp|sd)\d+)\//.exec(url)?.[1].toUpperCase(), p, img: pic(b, /<img src="([^"]+)"/, site), url }] : [];
  });
}
async function naruto(lang) {
  const site = 'https://www.naruto-cardgame.com';
  return (await page(`${site}/${lang}/products/`)).split('<li class="productsListItem').slice(1).flatMap((b) => {
    const t = { boosters: 'pack', decks: 'deck' }[/data-tags="(\w+)/.exec(b)?.[1]], n = text(/cardTitle">([\s\S]*?)<\/div>/.exec(b)?.[1]), p = text(/cardInfoItem price">[\s\S]*?<dd[^>]*>([\s\S]*?)<\/dd>/.exec(b)?.[1]);
    return t && n ? [{ t, d: /datetime="([\d-]+)"/.exec(b)?.[1], n: n.replace(/^(?:ブースターパック|BOOSTER PACK) |\s*[【[][^】\]]*[】\]]$/g, ''), c: /[【[]([^】\]]+)[】\]]$/.exec(n)?.[1], p: /\d/.test(p) ? p : undefined, img: pic(b, /<img src="([^"?]+)/, site), url: new URL(/href="([^"]+)"/.exec(b)[1], site).href }] : [];
  });
}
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
let tcg = old.tcg, stamp;
const items = [];
for (const [key, load] of Object.entries(SOURCES)) {
  const [g, l] = key.split('|');
  let list;
  try {
    list = (await load()).filter((x) => x.d && !/スリーブ|プロテクター|プレイマット|バインダー|カードケース/.test(x.n));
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
