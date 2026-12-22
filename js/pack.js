'use strict';
// 解開慳位格式嘅大卡表、價錢同走勢。由 scripts/pack.mjs 抄過嚟，三邊要一樣（格式說明睇嗰邊）。
const Pack = (() => {
  function unpackCards(p) {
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

  function unpackPrices(p) {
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

  function unpackHist(h) {
    if (h.v !== 2) return h;
    const n = h.days.length, s = {};
    for (const k in h.s) s[k] = h.s[k].map((a) => {
      const out = new Array(n).fill(null);
      for (let j = 0; j < a.length; j += 2) out.fill(a[j + 1], a[j], n);
      return out;
    });
    return { days: h.days, s };
  }
  const shardOf = (id) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return (h >>> 0) % 64; };
  // 走勢：大遊戲分 64 份（GAMES 嘅 shards），開一張卡只攞一份
  const files = {}, none = { days: [], s: {} };
  const history = (conf, id) => {
    const url = conf.data + (conf.shards ? `history/${shardOf(id)}.json` : 'history.json');
    return (files[url] ||= fetch(url).then((r) => (r.ok ? r.json() : none)).then(unpackHist).catch(() => { delete files[url]; return none; }));
  };
  return { cards: unpackCards, prices: unpackPrices, history };
})();
