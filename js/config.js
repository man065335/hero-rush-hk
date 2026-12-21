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

// 測試場（staging 分支同其他預覽網址）用另一個 Supabase 項目，唔會掂到正式資料。
if (/^(?!herorushcardprice-hk\.pages\.dev$).+\.herorushcardprice-hk\.pages\.dev$/.test(location.hostname)) {
  Object.assign(window.HR_CONFIG, {
    supabaseUrl: 'https://isrlzvoplebmtryzaedl.supabase.co',
    supabaseAnonKey: 'sb_publishable_CQXPxUFmclNefp2RhJDjKA_GHSJeBu5',
    turnstileSiteKey: '', // 測試場網址未加入 Turnstile
    imgBase: 'https://pub-cd9695d8eb5249baa81db5e475566a43.r2.dev', // R2 測試網址（有限速）。正式用之前要換做自己網域
  });
}

// One Piece、高達卡圖：/img/<遊戲>/<卡>.webp → R2。其他圖（Logo、Hero Rush 官方圖床）照舊
window.HR_IMG = (u) => (window.HR_CONFIG.imgBase && /^\/img\/(one-piece|gundam)\//.test(u || '') ? window.HR_CONFIG.imgBase + u.slice(4) : u);
