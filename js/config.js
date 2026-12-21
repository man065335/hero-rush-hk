window.HR_CONFIG = {
  // 交易區：填入 Supabase 的 Project URL 及 anon public key（Settings → API）。
  // 留空 = 示範模式，帖子只會儲存喺各自的瀏覽器。
  supabaseUrl: 'https://epszrgeioeamhtoimhiv.supabase.co',
  supabaseAnonKey: 'sb_publishable_k40MMeJrPHl1nO-SVIQWFw_rJZttH0X', // publishable key，可以公開
  // 防洗版：Cloudflare Turnstile 嘅 site key（可以公開）。留空 = 唔用。
  turnstileSiteKey: '0x4AAAAAAG4e2xNXCyebupIJ',
};

// 測試場（staging 分支同其他預覽網址）用另一個 Supabase 項目，唔會掂到正式資料。
if (/^(?!herorushcardprice-hk\.pages\.dev$).+\.herorushcardprice-hk\.pages\.dev$/.test(location.hostname)) {
  Object.assign(window.HR_CONFIG, {
    supabaseUrl: 'https://isrlzvoplebmtryzaedl.supabase.co',
    supabaseAnonKey: 'sb_publishable_CQXPxUFmclNefp2RhJDjKA_GHSJeBu5',
    turnstileSiteKey: '', // 測試場網址未加入 Turnstile
  });
}
