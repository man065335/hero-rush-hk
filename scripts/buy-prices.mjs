// 卡舖收卡價（買取）：卡舖公開喺自己網站嘅收卡表 → prices.json 入面嘅 buy
// 格式：{ shops: [{ id, name, url, item, at }], p: { '卡 id|語言': [[舖嘅位置, HK$, 仲收幾多張（冇講 = null）, 貨品 id], …由高至低] } }
// 每間每日最多抓一次；失敗就沿用上次。鑑定卡（PSA 等）唔計，唔肯定係邊個版本就唔配。
// 收卡表嘅價係全新無瑕嘅參考價，實際以舖面驗卡為準。
import { readFile } from 'node:fs/promises';
import { get, sleep } from './shops.mjs';

const H = { headers: { 'user-agent': 'hk-card-price-site/1.0' } };
const GRADED = /PSA|BGS|CGC|ARS|鑑定/i;
const text = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&').replace(/\s*[(（]回收[)）]\s*/, ' ').trim();

const SHOPS = {
  // 皇巢：WooCommerce 公開貨品 API。is_in_stock = 仲收緊；maximum = 仲收幾多張（9999 = 冇講）；貨號 OP09-004_p6 = 官方版本編號
  beehive: {
    name: '皇巢卡店 Beehive', url: 'https://beehivetcgbuylist.com', item: 'https://beehivetcgbuylist.com/?p={id}',
    async rows(cats) {
      const out = [];
      for (const [cat, lang] of cats) {
        for (let page = 1; page < 60; page++) {
          const j = await get(`https://beehivetcgbuylist.com/wp-json/wc/store/v1/products?category=${cat}&per_page=100&page=${page}&orderby=id`, { json: true, ...H });
          for (const p of j) {
            if (!p.is_in_stock || p.prices.currency_code !== 'HKD') continue;
            const left = p.add_to_cart?.maximum;
            out.push({ id: p.id, title: text(p.name), sku: p.sku, rar: p.attributes.find((a) => a.name === '稀有度')?.terms[0]?.name || '', price: p.prices.price / 10 ** p.prices.currency_minor_unit, left: left > 0 && left < 9999 ? left : null, lang });
          }
          if (j.length < 100) break;
          await sleep(1000);
        }
      }
      return out;
    },
  },
  // BG：收卡表頁面用嘅公開目錄，每版 24 張
  bg: {
    name: 'BATTLEGROUND (BG TCG)', url: 'https://bgtcg.com/?view=bg-buylist',
    async rows(game) {
      const out = [];
      for (let page = 1; page < 20; page++) {
        const j = await get(`https://battleground-buyback.battlegroundhk.workers.dev/v1/public/catalog?page=${page}&game=${encodeURIComponent(game)}`, { json: true, ...H });
        for (const c of j.cards) if (c.remaining > 0) out.push({ title: c.title, price: Number(c.cash), left: c.remaining, lang: 'ja' });
        if (page * j.pageSize >= j.total) break;
        await sleep(1500);
      }
      return out;
    },
  },
  // HKTCG：收卡表成張 JSON 喺頁面入面。圖檔名（OP18-065_p2.png）就係官方版本編號
  hktcg: {
    name: 'HKTCG', url: 'https://www.hktcg.com/pages/buylist/catalog',
    async rows(ip) {
      const html = await get('https://www.hktcg.com/pages/buylist/catalog', H);
      return hktcgRows(html, ip);
    },
  },
};

export function hktcgRows(html, ip) {
  const list = JSON.parse(html.match(/id="hktcg-buylist-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
  return list.filter((r) => r.ip === ip && !/^psa/.test(r.id)).map((r) => ({
    title: r.name, price: r.price, left: null, lang: r.lang,
    special: /_(?:v\d+|super)$/.test(r.id), // 特別異畫：冇官方編號就唔配
    img: r.img.split('/').pop().match(/^([A-Z]{1,3}\d{2}-\d{3}(?:_p\d+)?)(?:_[A-Za-z0-9]{4})?\.\w+(?:\?|$)/)?.[1],
  }));
}

// src = { beehive: 分類, bg: 遊戲名, hktcg: 遊戲代號 }；match(row) → 卡 id 或者 null；prices = 今次嘅售價（防呆用）
export async function buyPrices(src, match, old, prices, skip = false) {
  const shops = [], p = {}, report = [], unmatched = [];
  // 測試用：BUY_ROWS=<每間舖嘅 rows JSON> 就唔上網抓
  const saved = process.env.BUY_ROWS ? JSON.parse(await readFile(process.env.BUY_ROWS, 'utf8')) : null;
  for (const [id, arg] of Object.entries(src)) {
    const { name, url, item, rows } = SHOPS[id];
    const oi = old?.shops ? old.shops.findIndex((s) => s.id === id) : -1;
    let list = [], at = new Date().toISOString();
    try {
      if (skip) throw new Error('skipped');
      const all = saved ? saved[id] || [] : await rows(arg);
      if (!all.length) throw new Error('empty list');
      for (const r of all) {
        const c = r.price > 0 && !GRADED.test(r.title) && match(r);
        if (c) list.push([`${c}|${r.lang}`, r.price, r.left, r.id, !r.sku && !r.img]);
        else unmatched.push(`buy ${id}: ${r.title} $${r.price}`);
      }
      report.push(`buy ${id}: ${all.length} listings, ${list.length} matched`);
    } catch (e) {
      if (oi >= 0) {
        at = old.shops[oi].at;
        list = Object.entries(old.p).flatMap(([k, l]) => l.filter((x) => x[0] === oi).map((x) => [k, ...x.slice(1)]));
      }
      report.push(`buy ${id}: ${e.message}, kept ${list.length} old prices`);
    }
    if (!list.length) continue;
    const n = shops.push({ id, name, url, item, at }) - 1;
    // 同一張卡有幾個 listing 就用最高價嗰個。淨係得標題、冇版本編號嘅（BG），價錢高得太離譜就係另一個版本（超級異畫），唔要
    const best = new Map();
    for (const [k, price, left, ref, loose] of list) {
      if (loose && price > 20) {
        const [cid, lang] = k.split('|'), other = Math.max(0, ...(p[k] || []).map((x) => x[1]));
        const sell = Math.max(0, ...(prices[cid] || []).filter((o) => o.lang === lang && o.region !== 'overseas' && o.shop !== id).map((o) => o.price));
        if (price > (Math.max(other * 3, sell * 1.2) || 300)) { unmatched.push(`buy ${id}: ${k} $${price} (too high)`); continue; }
      }
      if (!best.has(k) || best.get(k)[1] < price) best.set(k, [n, price, left ?? null, ...(ref ? [ref] : [])]);
    }
    for (const [k, v] of best) (p[k] ||= []).push(v);
  }
  Object.values(p).forEach((l) => l.sort((a, b) => b[1] - a[1]));
  return { buy: { shops, p }, report, unmatched };
}
