// 為每張卡產生一個靜態網頁（hero-rush/card/<卡號>.html）＋全部卡牌列表（card/index.html）＋ sitemap.xml
// 目的：等 Google 可以收錄每張卡（例如搜尋「BP01-001 price」）。每次抓價之後自動執行。
// 用法：node scripts/build-pages.mjs
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SITE = 'https://herorushcardprice-hk.pages.dev/';
const read = async (f) => JSON.parse(await readFile(root + f, 'utf8'));

const cards = await read('data/cards.json');
const { prices = {}, shops = [], updatedAt } = await read('data/prices.json');
const shopById = Object.fromEntries(shops.map((s) => [s.id, s]));
const COUNTRY_EN = { 香港: 'Hong Kong', 新加坡: 'Singapore', 馬來西亞: 'Malaysia', 台灣: 'Taiwan', 菲律賓: 'Philippines' };
const LANG = { en: ['英文版', 'English'], zh: ['簡中版', 'S. Chinese'] };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => 'HK$' + (Math.round(n * 10) / 10).toLocaleString('en-US');
const updated = updatedAt ? new Date(updatedAt) : new Date();
const day = updated.toISOString().slice(0, 10);

// 底色跟主站（css/theme.css 嘅變數，js/theme.js 決定用邊款）
const CSS = `body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI","Noto Sans TC","Microsoft JhengHei",sans-serif;line-height:1.5}
a{color:var(--price)}header{background:linear-gradient(90deg,#b31217,#e23636);border-bottom:4px solid #f5c518;padding:10px 16px}
header a{color:#fff;text-decoration:none;font-weight:800}.logo{font-style:italic;font-weight:900;letter-spacing:1px}
main{max-width:960px;margin:0 auto;padding:16px}.top{display:flex;gap:20px;flex-wrap:wrap}.top img{width:260px;max-width:100%;border-radius:10px;align-self:flex-start}
.info{flex:1;min-width:260px}h1{font-size:24px;margin:0 0 4px}.sub{color:var(--muted);margin:0 0 12px}.big{font-size:28px;font-weight:800;color:var(--price)}
.box{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}th{color:var(--muted);font-weight:600}.ok{color:var(--ok)}.no{color:var(--muted)}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:9px 16px;border-radius:8px;text-decoration:none;font-weight:700;margin:6px 8px 0 0}
.btn.g{background:var(--panel2);color:var(--text)}.hint{color:var(--muted);font-size:13px}footer{color:var(--muted);font-size:12px;text-align:center;padding:24px 16px}
.list a{display:block;padding:4px 0;color:var(--text);text-decoration:none}.list a:hover{color:var(--price)}.list b{color:var(--price);font-weight:600}
.sets{columns:2 320px}h2{font-size:18px;margin:18px 0 6px;color:var(--price)}`;

const page = ({ title, desc, path, image, body, jsonld, lang = 'zh-HK' }) => `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image || SITE + 'img/og.jpg')}">
<link rel="icon" type="image/png" sizes="192x192" href="/img/icon-192.png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#b31217">
<meta name="twitter:card" content="${image ? 'summary' : 'summary_large_image'}">
<script src="/js/theme.js"></script>
<link rel="stylesheet" href="/css/theme.css">
<style>${CSS}</style>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header style="display:flex;align-items:center;gap:10px"><a href="/" title="返主頁" aria-label="返主頁" style="line-height:0"><img src="/img/icon-192.png" width="36" height="36" alt=""></a><a href="/hero-rush/"><span class="logo">MARVEL HERO RUSH</span> 單卡格價網 · Card Prices</a></header>
<main>
${body}
</main>
<footer>價格每日自動更新，只供參考，海外價以當日匯率換算港幣、未計運費。Prices update daily and are for reference only; overseas prices are converted to HKD without shipping.<br>
卡圖及卡名版權屬 Marvel / Jason Entertainment。本網站與任何卡店無關。Card images and names © Marvel / Jason Entertainment. Not affiliated with any shop.</footer>
</body>
</html>
`;

function offersOf(id) {
  return (prices[id] || []).filter((o) => o.kind === 'shop' && o.price > 0);
}

const outDir = root + 'hero-rush/card/';
await mkdir(outDir, { recursive: true });
const written = new Set();
const summary = [];

for (const c of cards) {
  const all = offersOf(c.id);
  const byLang = {};
  for (const o of all) (byLang[o.lang] ||= []).push(o);
  const hkIn = all.filter((o) => o.region !== 'overseas' && o.inStock).map((o) => o.price);
  const anyIn = all.filter((o) => o.inStock).map((o) => o.price);
  const low = hkIn.length ? Math.min(...hkIn) : anyIn.length ? Math.min(...anyIn) : null;
  summary.push({ c, low });

  const nameZh = c.nameZh && c.nameZh !== c.nameEn ? c.nameZh : '';
  const label = `${c.number} ${c.nameEn}${c.rarity ? ` (${c.rarity})` : ''}`;
  const title = `${label} 價錢 Price｜Marvel Hero Rush 單卡格價網`;
  const desc = (low != null
    ? `${label}${nameZh ? ' ' + nameZh : ''} 最平 ${money(low)}，比較 ${new Set(all.map((o) => o.shop)).size} 間香港及海外卡舖價錢，每日更新。Lowest ${money(low)}, compare Hong Kong and overseas shop prices, updated daily.`
    : `${label}${nameZh ? ' ' + nameZh : ''} 暫時未有公開報價。No public prices yet for this Marvel Hero Rush card. 查看香港及海外卡舖最新價錢。`);

  const tables = Object.keys(LANG).filter((l) => byLang[l]).map((l) => {
    const rows = byLang[l].sort((a, b) => (b.inStock - a.inStock) || a.price - b.price).map((o) => {
      const s = shopById[o.shop] || { name: o.shop };
      const where = o.region === 'overseas' ? `${esc(s.country || '')} ${esc(COUNTRY_EN[s.country] || '')}` : '香港 Hong Kong';
      return `<tr><td>${esc(s.name)}</td><td>${where}</td><td><b>${money(o.price)}</b>${o.cur && o.cur !== 'HKD' ? ` <span class="hint">(${esc(o.cur)} ${o.orig})</span>` : ''}</td><td class="${o.inStock ? 'ok' : 'no'}">${o.inStock ? '有貨 In stock' : '缺貨 Sold out'}</td></tr>`;
    }).join('');
    return `<div class="box"><h2>${LANG[l][0]} ${LANG[l][1]}</h2><table><thead><tr><th>卡舖 Shop</th><th>地區 Region</th><th>價錢 Price</th><th>狀態 Stock</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('') || '<div class="box"><p class="no">暫時未有公開報價。No public prices yet.</p></div>';

  const facts = [
    ['系列 Set', `${c.set}${c.setName ? ' · ' + c.setName : ''}`],
    ['稀有度 Rarity', c.rarity],
    ['類型 Type', c.cardType],
    ['顏色 Color', [c.colorZh, c.color].filter(Boolean).join(' / ')],
    ['等級 Level', c.level],
    ['力量 Power', c.power],
    ['特徵 Traits', c.traitsEn],
  ].filter(([, v]) => v != null && v !== '').map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('');

  const jsonld = low != null ? {
    '@context': 'https://schema.org', '@type': 'Product', name: `${c.nameEn} ${c.number}${c.rarity ? ' ' + c.rarity : ''}`,
    image: c.imageUrlLarge || c.imageUrl, sku: c.id, brand: { '@type': 'Brand', name: 'Marvel Hero Rush' },
    category: 'Trading card',
    offers: { '@type': 'AggregateOffer', priceCurrency: 'HKD', lowPrice: low, highPrice: Math.max(...anyIn, low), offerCount: anyIn.length || 1, availability: 'https://schema.org/InStock' },
  } : null;

  const body = `<div class="top">
<img src="${esc(c.imageUrl)}" alt="${esc(c.nameEn)} ${esc(c.number)}" width="260" height="364" loading="eager">
<div class="info">
<h1>${esc(c.nameEn)}</h1>
<p class="sub">${esc(c.number)} · ${esc(c.rarity || '')}${nameZh ? ' · ' + esc(nameZh) : ''}${c.unofficial ? ' · 官方卡表未收錄此版本 Not in official list yet' : ''}</p>
<div class="box">香港最平（有貨）Lowest in stock<div class="big">${low != null ? money(low) : '—'}</div><span class="hint">每日自動更新 Updated daily</span></div>
<a class="btn" href="/hero-rush/#card=${encodeURIComponent(c.id)}">價格走勢、加入牌組 Price history &amp; deck</a><a class="btn g" href="/hero-rush/card/">全部卡牌 All cards</a>
<table style="margin-top:12px">${facts}</table>
</div></div>
${tables}
${c.effectEn ? `<div class="box"><h2>效果 Effect</h2><p>${esc(c.effectEn)}</p>${c.effectZh ? `<p class="hint">${esc(c.effectZh)}</p>` : ''}</div>` : ''}`;

  const file = `${c.id}.html`;
  written.add(file);
  await writeFile(outDir + file, page({ title, desc, path: `hero-rush/card/${encodeURIComponent(c.id)}`, image: c.imageUrl, body, jsonld }));
}

// 全部卡牌列表
const bySet = {};
for (const s of summary) (bySet[s.c.set] ||= []).push(s);
const setOrder = Object.keys(bySet).sort();
const indexBody = `<h1>全部卡牌 All Marvel Hero Rush cards</h1>
<p class="sub">${cards.length} 張卡，按系列排列。撳卡名睇各卡舖價錢。${cards.length} cards by set — tap a card for shop prices.</p>
${setOrder.map((set) => `<h2>${esc(set)}${bySet[set][0].c.setName ? ' · ' + esc(bySet[set][0].c.setName) : ''}</h2>
<div class="list sets">${bySet[set].sort((a, b) => a.c.id.localeCompare(b.c.id)).map(({ c, low }) => `<a href="/hero-rush/card/${encodeURIComponent(c.id)}">${esc(c.number)} ${esc(c.rarity || '')} ${esc(c.nameEn)}${low != null ? ` <b>${money(low)}</b>` : ''}</a>`).join('')}</div>`).join('')}`;
written.add('index.html');
await writeFile(outDir + 'index.html', page({
  title: '全部卡牌價錢 All card prices｜Marvel Hero Rush 單卡格價網',
  desc: `Marvel Hero Rush 全部 ${cards.length} 張卡嘅香港及海外最平價錢，每日更新。Prices for all ${cards.length} Marvel Hero Rush cards from Hong Kong and overseas shops, updated daily.`,
  path: 'hero-rush/card/', body: indexBody,
}));

// 清走已經唔存在嘅卡頁
for (const f of await readdir(outDir)) if (f.endsWith('.html') && !written.has(f)) await unlink(outDir + f);

// sitemap
const urls = [
  `  <url><loc>${SITE}</loc><lastmod>${day}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
  `  <url><loc>${SITE}hero-rush/</loc><xhtml:link rel="alternate" hreflang="zh-HK" href="${SITE}hero-rush/"/><xhtml:link rel="alternate" hreflang="en" href="${SITE}hero-rush/?ui=en"/><lastmod>${day}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
  `  <url><loc>${SITE}hero-rush/?ui=en</loc><xhtml:link rel="alternate" hreflang="zh-HK" href="${SITE}hero-rush/"/><xhtml:link rel="alternate" hreflang="en" href="${SITE}hero-rush/?ui=en"/><lastmod>${day}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>`,
  `  <url><loc>${SITE}hero-rush/card/</loc><lastmod>${day}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`,
  ...cards.map((c) => `  <url><loc>${SITE}hero-rush/card/${encodeURIComponent(c.id)}</loc><lastmod>${day}</lastmod><changefreq>daily</changefreq></url>`),
];
await writeFile(root + 'sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`);
console.log(`card pages: ${cards.length}, sitemap urls: ${urls.length}`);
