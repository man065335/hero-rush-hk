// 本站交易區嘅放售帖（public_listings，用 js/config.js 入面嘅公開 publishable key 讀）
// 回傳 { 'card|lang': 最低放售價 }，只計指定遊戲嘅帖（舊帖冇 game 欄位當 hero-rush）
import { readFile } from 'node:fs/promises';

export async function marketPrices(root, game) {
  const cfg = await readFile(new URL('js/config.js', root), 'utf8');
  const url = cfg.match(/supabaseUrl:\s*'([^']+)'/)?.[1], key = cfg.match(/supabaseAnonKey:\s*'([^']+)'/)?.[1];
  if (!url || !key) return { market: {}, n: 0 };
  const res = await fetch(`${url}/rest/v1/public_listings?select=*&type=eq.sell&limit=5000`, { headers: { apikey: key } });
  if (!res.ok) throw new Error(res.status);
  const rows = (await res.json()).filter((l) => (l.game ?? 'hero-rush') === game);
  const market = {};
  for (const l of rows) {
    const items = l.items && l.items.length ? l.items : [{ c: l.card_id, p: l.price }];
    for (const it of items) {
      const p = Number(it.p);
      if (!it.c || !(p > 0)) continue;
      const k = `${it.c}|${l.lang}`;
      market[k] = Math.min(market[k] ?? Infinity, p);
    }
  }
  return { market, n: rows.length };
}
