// 慳位格式：大卡表（寶可夢、WS、遊戲王）用。網站 js/pack.js 同 App mobile/src/pack.js 有同一套「解開」程式，改呢度要三邊一齊改（scripts/pack-test.mjs 會核對）。
// 卡表：逐欄儲存。d = 重複多嘅欄用字典；c = 其他欄，每個值只記同上一行唔同嘅部分；o = 全部一樣嘅欄；e = 同另一欄完全一樣
export function packCards(cards) {
  const p = { v: 2, n: cards.length, k: [...new Set(cards.flatMap((x) => Object.keys(x)))], o: {}, e: {}, d: {}, c: {} };
  const col = {};
  for (const k of p.k) {
    const a = (col[k] = cards.map((x) => x[k] ?? null)), uniq = new Set(a);
    const twin = Object.keys(col).find((j) => j !== k && !(j in p.e) && a.every((v, i) => v === col[j][i]));
    if (twin) { p.e[k] = twin; continue; }
    if (uniq.size <= 1) { p.o[k] = a[0] ?? null; continue; }
    if (uniq.size < a.length / 3) { const l = [...uniq], at = new Map(l.map((v, i) => [v, i])); p.d[k] = l; p.c[k] = a.map((v) => at.get(v)); continue; }
    let prev = '';
    p.c[k] = a.map((v) => {
      if (typeof v !== 'string') return v;
      let n = 0;
      while (n < v.length && n < prev.length && n < 80 && v[n] === prev[n]) n++;
      prev = v;
      return String.fromCharCode(40 + n) + v.slice(n);
    });
  }
  return p;
}
export function unpackCards(p) {
  if (Array.isArray(p)) return p;
  const out = Array.from({ length: p.n }, () => ({}));
  for (const k of p.k) {
    if (k in p.e) { for (const x of out) x[k] = x[p.e[k]]; continue; }
    if (k in p.o) { for (const x of out) x[k] = p.o[k]; continue; }
    const c = p.c[k], d = p.d[k];
    let prev = '';
    for (let i = 0; i < p.n; i++) {
      const v = c[i];
      out[i][k] = d ? d[v] : typeof v === 'string' ? (prev = prev.slice(0, v.charCodeAt(0) - 40) + v.slice(1)) : v;
    }
  }
  return out;
}

// 價錢：每個報價 [舖嘅位置, HK$, 有貨 1 + 沿用上次 2 + 語言位置 × 4, 原本貨幣價]
export function packPrices(p) {
  const at = new Map(p.shops.map((s, i) => [s.id, i])), langs = [...new Set(Object.values(p.prices).flatMap((l) => l.map((o) => o.lang)))];
  return { ...p, v: 2, langs, prices: Object.fromEntries(Object.entries(p.prices).map(([id, l]) => [id, l.map((o) => {
    const a = [at.get(o.shop), o.price, (o.inStock ? 1 : 0) + (o.stale ? 2 : 0) + langs.indexOf(o.lang) * 4];
    if (o.orig != null) a.push(o.orig);
    return a;
  })])) };
}
export function unpackPrices(p) {
  if (p.v !== 2) return p;
  const prices = {};
  for (const id in p.prices) prices[id] = p.prices[id].map(([s, price, f, orig]) => {
    const { id: shop, region, currency } = p.shops[s], o = { shop, price, inStock: !!(f & 1), lang: p.langs[f >> 2], kind: 'shop' };
    if (region === 'overseas') { o.region = region; o.cur = currency; o.orig = orig; }
    if (f & 2) o.stale = true;
    return o;
  });
  return { ...p, prices };
}

// 走勢：每條線只記有變嘅日子 [日子位置, 價, …]。分 64 份（跟卡 id），開一張卡只需要攞一份
export const SHARDS = 64;
export const shardOf = (id) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return (h >>> 0) % SHARDS; };
export const packHist = (h) => ({ v: 2, days: h.days, s: Object.fromEntries(Object.entries(h.s).map(([k, l]) => [k, l.map((a) => {
  const out = [];
  let prev = null;
  a.forEach((v, i) => { v ??= null; if (v !== prev) out.push(i, v); prev = v; });
  return out;
})])) });
export function unpackHist(h) {
  if (h.v !== 2) return h;
  const n = h.days.length, s = {};
  for (const k in h.s) s[k] = h.s[k].map((a) => {
    const out = new Array(n).fill(null);
    for (let j = 0; j < a.length; j += 2) out.fill(a[j + 1], a[j], n);
    return out;
  });
  return { days: h.days, s };
}
