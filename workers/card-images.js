// Cloudflare Worker（排程，冇公開網址）：每 10 分鐘讀網站一份 data/img-sync/<0–143>.json，將 R2 未有嘅圖抄上去。
// 綁定：B = R2 bucket「card-images」，SITE = 網站網址。免費計劃每次最多 50 個外部請求，CPU 10ms，所以每份得 64 張左右，每次最多補 40 張。
const jobs = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await f(list[i++]); })); };
export async function sync(env, shard) {
  const res = await fetch(`${env.SITE}/data/img-sync/${shard}.json`);
  if (!res.ok) throw new Error('list ' + res.status);
  const missing = [], bad = [];
  let ok = 0;
  await jobs(await res.json(), 6, async (x) => { if (!(await env.B.head(x[0]))) missing.push(x); });
  await jobs(missing.slice(0, 40), 6, async ([key, src]) => {
    try {
      const r = await fetch(src.startsWith('/') ? env.SITE + src : src);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw new Error(`${r.status} ${type}`);
      await env.B.put(key, await r.arrayBuffer(), { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000' } });
      ok++;
    } catch (e) { bad.push([src, e.message]); }
  });
  return { shard, missing: missing.length, ok, bad };
}
export default {
  async scheduled(e, env) { console.log(JSON.stringify(await sync(env, Math.floor(e.scheduledTime / 6e5) % 144))); },
};
