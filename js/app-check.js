'use strict';
// App 放帖前嘅真人驗證（Cloudflare Turnstile，同網站放帖用同一個）。App 冇得直接行 Turnstile，所以用系統瀏覽器喺背景開呢頁，
// 攞到 token 就交返俾 App（mobile/src/human.js），資料庫會再向 Cloudflare 核對。用平時嘅瀏覽器開呢頁冇任何作用。
(() => {
  const app = window.ReactNativeWebView, box = document.getElementById('box');
  if (!app) { box.textContent = '呢頁係俾「TCG單卡格價」App 用嘅。'; return; }
  const say = (kind, v) => app.postMessage(JSON.stringify([kind, v]));
  let key = window.HR_CONFIG.turnstileSiteKey;
  if (!key) return say('token', '');
  if (/^1x0/.test(key) && location.search === '?show') key = '3x00000000000000000000FF'; // 測試場先有：模擬 Cloudflare 要用戶自己撳一下
  const sc = document.createElement('script');
  sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  sc.onerror = () => say('error', '載入真人驗證失敗，請檢查網絡');
  sc.onload = () => window.turnstile.render(box, {
    sitekey: key, appearance: 'interaction-only', action: 'market', language: 'zh-tw',
    callback: (t) => say('token', t),
    'before-interactive-callback': () => say('show'),
    'error-callback': () => say('error', '真人驗證失敗，請再試'),
    'timeout-callback': () => say('error', '真人驗證逾時，請再試'),
    'unsupported-callback': () => say('error', '你部機嘅系統瀏覽器太舊，過唔到真人驗證。請更新手機系統，或者用網站放帖'),
  });
  document.head.append(sc);
})();
