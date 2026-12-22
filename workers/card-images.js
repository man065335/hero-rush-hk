// Cloudflare Worker（排程，冇公開網址）：每分鐘讀網站一份 data/img-sync/<0–143>.json，將 R2 未有嘅圖抄上去。
// 綁定：B = R2 bucket「card-images」，SITE = 網站網址。免費計劃每次最多 50 個外部請求、CPU 10ms，所以每次最多補 45 張（一日最多約 64,000 張）。Cron：* * * * *
const jobs = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await f(list[i++]); })); };
// 同 scripts/build-image-list.mjs、js/config.js、mobile/src/store.js 嘅 imgKey 一定要一樣
export const imgKey = (u) => {
  if (/^\/img\/(one-piece|gundam)\//.test(u)) return u.slice(5);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return 'x/' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
// 「~」開頭 = 縮細先放（400px 闊 WebP）
export const source = (u, site) => (u[0] === '~' ? `https://wsrv.nl/?url=${encodeURIComponent(u.slice(1).replace(/^https?:\/\//, ''))}&w=400&output=webp&q=70` : u[0] === '/' ? site + u : u);
export async function sync(env, shard) {
  const res = await fetch(`${env.SITE}/data/img-sync/${shard}.json`);
  if (!res.ok) throw new Error('list ' + res.status);
  const list = (await res.json()).map((u) => [imgKey(u[0] === '~' ? u.slice(1) : u), u]), bad = [];
  if (!list.length) return { shard };
  // 每份嘅檔名係連續嘅，由頭列到尾就知邊張未有
  const have = new Set(), last = list.at(-1)[0], src = new Map(list);
  for (let at = { startAfter: list[0][0].slice(0, -1) }; at;) {
    const r = await env.B.list({ ...at, limit: 1000 });
    for (const o of r.objects) if (!(o.size > 2e5 && src.get(o.key)?.[0] === '~')) have.add(o.key); // 以前放咗原圖（成 500 KB）嘅，當未有，重新放縮細版
    at = r.truncated && r.objects.at(-1).key < last ? { cursor: r.cursor } : null;
  }
  const missing = list.filter(([k]) => !have.has(k));
  // 由隨機位置開始補：有幾張來源壞咗嘅圖，唔會次次都霸住個位
  const from = missing.length > 45 ? Math.floor(Math.random() * (missing.length - 44)) : 0;
  let ok = 0;
  await jobs(missing.slice(from, from + 45), 6, async ([key, u]) => {
    try {
      const r = await fetch(source(u, env.SITE));
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw new Error(`${r.status} ${type}`);
      await env.B.put(key, await r.arrayBuffer(), { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000' } });
      ok++;
    } catch (e) { bad.push([u, e.message]); }
  });
  return { shard, missing: missing.length, ok, bad };
}
export default {
  async scheduled(e, env) { console.log(JSON.stringify(await sync(env, Math.floor(e.scheduledTime / 6e4) % 144))); },
};
