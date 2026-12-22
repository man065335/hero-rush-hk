// Cloudflare Worker（排程，冇公開網址），每分鐘：
// 1. 拆開一個圖片包（scripts/pack-images.mjs 放喺 GitHub Release，每包 200 張縮細咗嘅卡圖）放入 R2，進度記喺 _at.json
// 2. 讀網站一份 data/img-sync/<0–143>.json，將冇「~」（唔使縮細）而 R2 未有嘅圖抄上去，每次最多 40 張（免費計劃每次最多 50 個外部請求）
// 綁定：B = R2 bucket「card-images」，SITE = 網站網址。Cron：* * * * *
const PACKS = 'https://github.com/man065335/hero-rush-hk/releases/download/images-transfer/';
const META = { httpMetadata: { contentType: 'application/json', cacheControl: 'no-store' } };
const jobs = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await f(list[i++]); })); };
// 同 scripts/build-image-list.mjs、js/config.js、mobile/src/store.js 嘅 imgKey 一定要一樣
export const imgKey = (u) => {
  if (/^\/img\/(one-piece|gundam)\//.test(u)) return u.slice(5);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return 'x/' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
export async function unpack(env) {
  const at = (await (await env.B.get('_at.json'))?.json()) || { n: 0, i: 0 }, r = await fetch(`${PACKS}b${at.n + 1}.bin`);
  if (r.status === 404) return { pack: at.n, idle: true };
  if (!r.ok) throw new Error('pack ' + r.status);
  const buf = await r.arrayBuffer(), size = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)));
  let pos = 4 + size;
  const all = head.map(([key, len]) => { const x = [key, new Uint8Array(buf, pos, len)]; pos += len; return x; });
  if (pos !== buf.byteLength) throw new Error('pack size');
  // 每 50 張記一次進度：中途斷咗，下次由嗰度繼續
  for (let i = at.i; i < all.length; i += 50) {
    await jobs(all.slice(i, i + 50), 6, ([key, body]) => env.B.put(key, body, { httpMetadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000' } }));
    if (i + 50 < all.length) await env.B.put('_at.json', JSON.stringify({ n: at.n, i: i + 50 }), META);
  }
  await env.B.put('_at.json', JSON.stringify({ n: at.n + 1, i: 0 }), META);
  return { pack: at.n + 1, put: all.length - at.i };
}
export async function sync(env, shard) {
  const res = await fetch(`${env.SITE}/data/img-sync/${shard}.json`);
  if (!res.ok) throw new Error('list ' + res.status);
  const list = (await res.json()).filter((u) => u[0] !== '~').map((u) => [imgKey(u), u]), bad = [];
  if (!list.length) return { shard };
  // 每份嘅檔名係連續嘅，由頭列到尾就知邊張未有
  const have = new Set(), last = list.at(-1)[0];
  for (let at = { startAfter: list[0][0].slice(0, -1) }; at;) {
    const r = await env.B.list({ ...at, limit: 1000 });
    for (const o of r.objects) have.add(o.key);
    at = r.truncated && r.objects.at(-1).key < last ? { cursor: r.cursor } : null;
  }
  const missing = list.filter(([k]) => !have.has(k));
  // 由隨機位置開始補：有幾張來源壞咗嘅圖，唔會次次都霸住個位
  const from = missing.length > 40 ? Math.floor(Math.random() * (missing.length - 39)) : 0;
  let ok = 0;
  await jobs(missing.slice(from, from + 40), 6, async ([key, u]) => {
    try {
      const r = await fetch(u[0] === '/' ? env.SITE + u : u);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw new Error(`${r.status} ${type}`);
      await env.B.put(key, await r.arrayBuffer(), { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000' } });
      ok++;
    } catch (e) { bad.push([u, e.message]); }
  });
  return { shard, missing: missing.length, ok, bad };
}
export default {
  async scheduled(e, env) { for (const f of [unpack, (x) => sync(x, Math.floor(e.scheduledTime / 6e4) % 144)]) try { console.log(JSON.stringify(await f(env))); } catch (err) { console.log(JSON.stringify({ error: err.message })); } },
};
