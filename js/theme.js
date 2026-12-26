'use strict';
// 背景色（跟部機記住）。喺 <head> 最先執行，咁開頁先唔會閃一閃。顏色喺 css/theme.css。
const Theme = (() => {
  const LIST = [['auto', '跟裝置設定'], ['dark', '深灰'], ['black', '純黑'], ['navy', '深藍'], ['green', '深綠'], ['light', '明亮'], ['cream', '米色']];
  const mq = matchMedia('(prefers-color-scheme: light)');
  const get = () => { const v = localStorage.getItem('hr_theme'); return LIST.some(([k]) => k === v) ? v : 'auto'; }; // 未揀過就跟裝置，同 App 一樣
  const real = (v) => (v === 'auto' ? (mq.matches ? 'light' : 'dark') : v);
  // 字體大細：CSS 每個字級都乘咗 --fs（css/theme.css）
  const SIZES = [['', '標準'], ['lg', '大'], ['xl', '特大']];
  const size = () => { const v = localStorage.getItem('hr_size'); return SIZES.some(([k]) => k === v) ? v : ''; };
  const apply = () => { document.documentElement.dataset.theme = real(get()); document.documentElement.dataset.size = size(); };
  mq.addEventListener('change', apply);
  addEventListener('storage', (e) => { if (e.key === 'hr_theme' || e.key === 'hr_size') apply(); });
  apply();
  return { LIST, SIZES, get, real, size, set: (v) => { localStorage.setItem('hr_theme', v); apply(); }, setSize: (v) => { localStorage.setItem('hr_size', v); apply(); } };
})();
// 舊分享連結／QR code（/#d=…、/#deck=…、/#card=…）全部係 Hero Rush 嘅，轉去 /hero-rush/（呢個檔喺 <head> 最先執行）
if (location.pathname === '/' && /^#(d|deck|card)=/.test(location.hash)) location.replace('/hero-rush/' + location.search + location.hash);
