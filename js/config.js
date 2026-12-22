window.HR_CONFIG = {
  // 交易區：填入 Supabase 的 Project URL 及 anon public key（Settings → API）。
  // 留空 = 示範模式，帖子只會儲存喺各自的瀏覽器。
  supabaseUrl: 'https://epszrgeioeamhtoimhiv.supabase.co',
  supabaseAnonKey: 'sb_publishable_k40MMeJrPHl1nO-SVIQWFw_rJZttH0X', // publishable key，可以公開
  // 防洗版：Cloudflare Turnstile 嘅 site key（可以公開）。留空 = 唔用。
  turnstileSiteKey: '0x4AAAAAAG4e2xNXCyebupIJ',
  // 卡圖放喺 R2 嘅網址；留空 = 用本站 /img/ 入面嘅圖
  imgBase: '',
};

const R2_TEST = 'https://pub-cd9695d8eb5249baa81db5e475566a43.r2.dev'; // R2 測試網址（有限速）。正式用之前要換做自己網域
if (location.hostname === 'localhost') window.HR_CONFIG.imgBase = R2_TEST; // 本機試版面
// 測試場（staging 分支同其他預覽網址）用另一個 Supabase 項目，唔會掂到正式資料。
if (/^(?!herorushcardprice-hk\.pages\.dev$).+\.herorushcardprice-hk\.pages\.dev$/.test(location.hostname)) {
  Object.assign(window.HR_CONFIG, {
    supabaseUrl: 'https://isrlzvoplebmtryzaedl.supabase.co',
    supabaseAnonKey: 'sb_publishable_CQXPxUFmclNefp2RhJDjKA_GHSJeBu5',
    turnstileSiteKey: '', // 測試場網址未加入 Turnstile
    imgBase: R2_TEST,
  });
}

// 全部卡圖、原盒、散包圖都由 R2 攞（imgBase 留空就用原本網址）。
// 檔名：/img/<遊戲>/<卡>.webp 照用，外面嘅圖用網址計出嚟。同 scripts/build-image-list.mjs、mobile/src/store.js 一定要一樣
window.HR_IMG = (u) => {
  if (!window.HR_CONFIG.imgBase || !u) return u;
  let key;
  if (/^\/img\/(one-piece|gundam)\//.test(u)) key = u.slice(5);
  else {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    key = 'x/' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  const r = `${window.HR_CONFIG.imgBase}/${key}`;
  const small = /^https?:/.test(u) ? `https://wsrv.nl/?url=${encodeURIComponent(u.replace(/^https?:\/\//, ''))}&w=400&output=webp&q=70` : u;
  HR_IMG.from.set(r, small);
  if (small !== u) HR_IMG.from.set(small, u);
  return r;
};
// 新卡嘅圖未上到 R2：先用縮圖服務嘅細圖（有啲官網唔准直接嵌圖，原圖亦可以成 1 MB），再唔得先用原本網址
HR_IMG.from = new Map();
document.addEventListener('error', (e) => { const o = e.target.tagName === 'IMG' && HR_IMG.from.get(e.target.src); if (o) e.target.src = o; }, true);
