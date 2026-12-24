// 將網站同 App 共用嘅程式抄入 mobile/（App 喺 GitHub 砌嗰陣淨係攞 mobile/，所以要有一份）。
//   node scripts/app-shared.mjs          抄一次（改完 js/battle/ 或者 js/scan-core.js 之後行）
//   node scripts/app-shared.mjs --check  淨係睇有冇甩漏，有就當失敗
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url), src = (p) => readFileSync(new URL('js/' + p, root), 'utf8').replace(/\r\n/g, '\n'), out = {};
// 對戰流程同規則：App 直接行
for (const f of ['core', 'fx', 'ai', 'table']) out[`battle/${f}.js`] = src(`battle/${f}.js`);
// 要計好多數嘅嘢（電腦對手、影相認卡）：放入隱形嘅系統瀏覽器行（src/engine.js）
const glue = `
const say = (k, m) => window.ReactNativeWebView ? ReactNativeWebView.postMessage(JSON.stringify([k, m])) : parent.postMessage(JSON.stringify([k, m]), '*');
const bot = HR.ai.bot((m) => say('bot', m)); let codes = null, nums = [];
async function scan({ id, b64 }) {
  const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('photo')); im.src = 'data:image/jpeg;base64,' + b64; }); // 唔用 decode()：畫面隱藏嗰陣可能一直等
  const k = Math.min(1, 640 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'), w = (cv.width = Math.round(im.naturalWidth * k)), h = (cv.height = Math.round(im.naturalHeight * k)), g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); // 長邊 640，同網站一樣
  const found = ScanCore.all(ScanCore.toLab(g.getImageData(0, 0, w, h).data, w, h), codes, nums.length, nums, (p) => say('scan', { id, p })); say('scan', { id, w, h, found });
}
const bin = (s) => s && new Int32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
function on([k, m]) {
  try {
    if (k === 'bot') bot(m);
    else if (k === 'cards') { codes = bin(m.b); nums = m.nums; ScanCore.setMask(bin(m.m)); ScanCore.setDetail(bin(m.f), bin(m.fm)); ScanCore.setText(bin(m.t), m.pair); }
    else if (k === 'scan') scan(m).catch((e) => say('scan', { id: m.id, bad: String(e) }));
  } catch (e) { say(k === 'bot' ? 'bot' : 'scan', k === 'bot' ? 'bad' : { id: m.id, bad: String(e) }); }
}
window.addEventListener('message', (e) => { if (!window.ReactNativeWebView && typeof e.data === 'string' && e.data[0] === '[') on(JSON.parse(e.data)); });
say('ready', 1);`;
const code = [src('scan-core.js'), src('battle/core.js'), src('battle/fx.js'), src('battle/ai.js'), glue].join('\n'); if (/<\/script/i.test(code)) throw new Error('程式入面有 </script，放唔入網頁');
out['engine-code.js'] = `// 自動產生（scripts/app-shared.mjs），唔好手改\nexport default ${JSON.stringify(`<!doctype html><meta charset="utf-8"><script>${code}</script>`)};\n`;

const check = process.argv.includes('--check'); let bad = 0; mkdirSync(new URL('mobile/src/battle/', root), { recursive: true });
for (const [f, t] of Object.entries(out)) { const u = new URL('mobile/src/' + f, root); let old = ''; try { old = readFileSync(u, 'utf8').replace(/\r\n/g, '\n'); } catch {} if (old === t) continue; if (check) { bad++; console.log('App 嗰份唔同步：', f); } else { writeFileSync(u, t); console.log('已更新', f, t.length); } }
if (check) console.log(bad ? '要行 node scripts/app-shared.mjs' : 'App 共用程式同步 OK'); process.exit(bad ? 1 : 0);
