// 離線快取：先用網絡（保證價錢係最新），網絡唔通先用上次存低嘅版本。
// 只處理本站 GET 請求；卡圖、Supabase、Cloudflare 等外部請求照舊由瀏覽器處理。
const CACHE = 'hr-v95';
const SHELL = ['/', '/app', '/info/', '/privacy/', '/css/style.css', '/css/theme.css', '/css/app.css', '/img/icons.svg', '/js/theme.js', '/js/home.js', '/js/info.js', '/js/games.js', '/js/i18n.js', '/js/ui.js', '/js/config.js', '/js/pack.js', '/js/auth.js', '/js/app.js', '/js/history.js', '/js/cart.js', '/js/chat.js', '/js/deals.js', '/js/me.js', '/js/settings.js', '/js/account.js', '/js/market.js', '/js/mine.js', '/js/own.js', '/js/sets.js', '/js/scan.js', '/js/scan-core.js', '/js/scan-worker.js', '/js/mobile.js', '/hero-rush/battle/', '/css/battle.css', '/js/battle/core.js', '/js/battle/fx.js', '/js/battle/ai.js', '/js/battle/table.js', '/js/battle/play.js', '/js/battle/worker.js', '/data/cards.json', '/data/prices.json', '/data/sealed.json', '/data/home.json', '/data/releases.json', '/data/shops.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('/')))
  );
});
