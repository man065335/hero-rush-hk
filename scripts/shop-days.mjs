// 升跌只可以用同一間舖前後兩日嘅價錢比較：加咗間平啲嘅新舖，最低價會跌，但張卡其實冇跌價。
// 每隻遊戲一個 shop-days.json，記最近 8 日每間香港舖嘅有貨價（畀更新程式用，網站同 App 唔會載入）：
// { days: ['2026-12-22', …], s: { 'BP01-001_UR|en': { bg: [價, null, …] } } }
import { readFile, writeFile } from 'node:fs/promises';

const KEEP = 8;
export const hkDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

// 記低今日嘅價，回傳升跌 { 'BP01-001_UR|en': [之前, 今日] }
export async function shopDays(file, prices, langs, day = hkDay()) {
  let d;
  try { d = JSON.parse(await readFile(file, 'utf8')); } catch { d = { days: [], s: {} }; }
  if (!d.days.includes(day)) d.days.push(day);
  const at = d.days.indexOf(day), today = {};
  for (const [id, list] of Object.entries(prices)) {
    for (const o of list) {
      if ((o.kind || 'shop') !== 'shop' || o.region === 'overseas' || !o.inStock || !langs.includes(o.lang)) continue;
      const k = `${id}|${o.lang}`;
      // 今次攞唔到（沿用上次）嘅舖：今日早啲記低過就留返，唔當係今日嘅新價
      const p = o.stale ? d.s[k]?.[o.shop]?.[at] : Math.round(o.price * 10) / 10;
      if (p == null) continue;
      const row = (today[k] ||= {});
      row[o.shop] = Math.min(row[o.shop] ?? Infinity, p);
    }
  }
  for (const [k, row] of Object.entries(today)) for (const shop of Object.keys(row)) ((d.s[k] ||= {})[shop] ||= []);
  const drop = Math.max(0, d.days.length - KEEP);
  for (const [k, shops] of Object.entries(d.s)) {
    for (const [shop, a] of Object.entries(shops)) {
      while (a.length < d.days.length) a.push(null);
      a[at] = today[k]?.[shop] ?? null;
      a.splice(0, drop);
      if (a.every((v) => v == null)) delete shops[shop];
    }
    if (!Object.keys(shops).length) delete d.s[k];
  }
  d.days.splice(0, drop);
  await writeFile(file, JSON.stringify(d));

  return Object.fromEntries(Object.entries(changes(d, prices)).map(([k, [a, b]]) => [k, [a, b]]));
}

// 每張卡由之前到今日嘅變化：{ 'BP01-001_UR|en': [之前, 今日, 之前嗰日] }。oldest = 同最早嗰日比（每週升跌榜），唔係就同最近嗰日比
export function changes(d, prices, oldest = false) {
  const out = {}, last = d.days.length - 1, order = [...Array(last).keys()];
  if (!oldest) order.reverse();
  for (const [k, shops] of Object.entries(d.s)) {
    const [id, lang] = k.split('|');
    const i = order.find((n) => Object.values(shops).some((a) => a[n] != null && a[last] != null));
    if (i == null) continue;
    const pairs = Object.entries(shops).filter(([, a]) => a[i] != null && a[last] != null).map(([shop, a]) => {
      // 同一間舖仲有人賣緊之前個價，即係只係多咗另一張平啲嘅（例如唔同圖嘅宣傳卡），唔算跌價
      const same = (prices[id] || []).some((o) => o.shop === shop && o.lang === lang && o.inStock && Math.abs(o.price - a[i]) < 0.06);
      return [a[i], same ? a[i] : a[last]];
    });
    out[k] = [Math.min(...pairs.map((p) => p[0])), Math.min(...pairs.map((p) => p[1])), d.days[i]];
  }
  return out;
}
