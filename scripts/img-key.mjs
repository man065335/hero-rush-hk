// 圖片喺 R2 嘅檔名。同 js/config.js、mobile/src/store.js、workers/card-images.js 嘅 imgKey 一定要一樣
export const imgKey = (u) => {
  if (/^\/img\/(one-piece|gundam)\//.test(u)) return u.slice(5);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return 'x/' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
