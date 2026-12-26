// 防配錯：同一張卡嘅報價入面，明顯係另一個版本（異圖、特別版）嘅價錢唔收。各遊戲更新價錢時共用。
// list = 同一張卡嘅報價 [{ shop, price, lang, region? }]，返返留低嗰啲
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
export function sane(list) {
  let l = list;
  // 1. 同一間舖將同一張卡賣兩個價，貴嗰個係平嗰個 5 倍以上：貴嗰個係異圖版，只係卡名冇寫清楚
  const low = {}; for (const o of l) { const k = o.shop + '|' + o.lang; low[k] = Math.min(low[k] ?? Infinity, o.price); }
  l = l.filter((o) => o.price < 40 || o.price < low[o.shop + '|' + o.lang] * 5);
  // 2. 3 個或以上報價：貴過中位數 10 倍
  if (l.length >= 3) { const mid = median(l.map((o) => o.price)); l = l.filter((o) => o.price < 50 || o.price <= mid * 10); }
  // 3. 同地區、同語言有 4 間或以上其他舖比較：貴過佢哋中位數 6 倍
  return l.filter((o) => {
    if (o.price < 50) return true; const oth = new Map(); for (const x of l) if (x.shop !== o.shop && x.lang === o.lang && x.region === o.region) oth.set(x.shop, Math.min(oth.get(x.shop) ?? Infinity, x.price));
    return oth.size < 4 || o.price <= median(oth.values()) * 6;
  });
}
