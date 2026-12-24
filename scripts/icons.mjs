// 由 App 用緊嘅 Ionicons（MIT 授權）抽圖示出嚟俾網站用，等兩邊圖示一模一樣：node scripts/icons.mjs  →  img/icons.svg
// 加圖示：喺 USE 加名（同 App 一樣嘅名），再行一次。網站用法：ico('home-outline')（js/ui.js）
import { readFileSync, writeFileSync } from 'node:fs';
const USE = `home home-outline bar-chart bar-chart-outline swap-horizontal swap-horizontal-outline albums albums-outline person person-outline
menu caret-down chevron-back chevron-forward close close-circle search camera camera-outline images list grid options add checkmark cart-outline star star-outline refresh trash-outline
book-outline time-outline mail-outline search-outline heart-outline checkbox-outline pricetag-outline reader-outline receipt-outline settings-outline globe-outline
trending-up calendar-outline location location-outline call share-social people-outline ellipsis-vertical chatbubble-ellipses chatbubble-ellipses-outline chatbox-ellipses-outline shield-checkmark-outline sparkles-outline
key-outline phone-portrait-outline ban-outline download-outline log-out-outline game-controller`.split(/\s+/);
const dir = new URL('../mobile/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/', import.meta.url);
const map = JSON.parse(readFileSync(new URL('glyphmaps/Ionicons.json', dir))), f = readFileSync(new URL('Fonts/Ionicons.ttf', dir));
const T = {}; for (let i = 0, n = f.readUInt16BE(4); i < n; i++) { const o = 12 + i * 16; T[f.toString('latin1', o, o + 4)] = f.readUInt32BE(o + 8); }
const em = f.readUInt16BE(T.head + 18), long = f.readInt16BE(T.head + 50), asc = f.readInt16BE(T.hhea + 4), desc = f.readInt16BE(T.hhea + 6);
const loca = (g) => T.glyf + (long ? f.readUInt32BE(T.loca + g * 4) : f.readUInt16BE(T.loca + g * 2) * 2);
// 字碼 → 字形編號（cmap 格式 4 或 12）
function glyphOf(c) {
  for (let i = 0, n = f.readUInt16BE(T.cmap + 2); i < n; i++) {
    const s = T.cmap + f.readUInt32BE(T.cmap + 8 + i * 8), fmt = f.readUInt16BE(s);
    if (fmt === 12) { for (let k = 0, m = f.readUInt32BE(s + 12); k < m; k++) { const g = s + 16 + k * 12, a = f.readUInt32BE(g); if (c >= a && c <= f.readUInt32BE(g + 4)) return f.readUInt32BE(g + 8) + c - a; } }
    if (fmt === 4) {
      const n2 = f.readUInt16BE(s + 6), end = s + 14, start = end + n2 + 2, delta = start + n2, range = delta + n2;
      for (let k = 0; k < n2; k += 2) if (c <= f.readUInt16BE(end + k) && c >= f.readUInt16BE(start + k)) {
        const r = f.readUInt16BE(range + k); if (!r) return (c + f.readUInt16BE(delta + k)) & 65535;
        const g = f.readUInt16BE(range + k + r + (c - f.readUInt16BE(start + k)) * 2); return g ? (g + f.readUInt16BE(delta + k)) & 65535 : 0;
      }
    }
  }
  return 0;
}
// 一個字形嘅輪廓：[[{ x, y, on }]]
function outline(g) {
  let p = loca(g); if (p === loca(g + 1)) return [];
  const n = f.readInt16BE(p); p += 10;
  if (n < 0) { // 組合字形
    const out = []; let flags;
    do {
      flags = f.readUInt16BE(p); const gi = f.readUInt16BE(p + 2); p += 4; let dx, dy, a = 1, b = 0, c = 0, d = 1;
      if (flags & 1) { dx = f.readInt16BE(p); dy = f.readInt16BE(p + 2); p += 4; } else { dx = f.readInt8(p); dy = f.readInt8(p + 1); p += 2; }
      const F = () => { const v = f.readInt16BE(p) / 16384; p += 2; return v; };
      if (flags & 8) a = d = F(); else if (flags & 64) { a = F(); d = F(); } else if (flags & 128) { a = F(); b = F(); c = F(); d = F(); }
      out.push(...outline(gi).map((l) => l.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on }))));
    } while (flags & 32);
    return out;
  }
  const ends = []; for (let i = 0; i < n; i++, p += 2) ends.push(f.readUInt16BE(p));
  p += 2 + f.readUInt16BE(p); const N = ends.at(-1) + 1, fl = [];
  while (fl.length < N) { const v = f[p++]; fl.push(v); if (v & 8) for (let r = f[p++]; r--;) fl.push(v); }
  const axis = (short, same) => { let v = 0; return fl.map((b) => { if (b & short) v += (b & same ? 1 : -1) * f[p++]; else if (!(b & same)) { v += f.readInt16BE(p); p += 2; } return v; }); };
  const xs = axis(2, 16), ys = axis(4, 32); let from = 0;
  return ends.map((e) => { const l = []; for (; from <= e; from++) l.push({ x: xs[from], y: ys[from], on: fl[from] & 1 }); return l; });
}
const k = 512 / em, top = asc + (em - (asc - desc)) / 2;
// 用相對座標寫，個檔細好多；每步都由四捨五入咗嘅位置計，誤差唔會累積
function path(g) {
  return outline(g).map((l) => {
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: 1 }), pts = [];
    l.forEach((q, i) => { const nx = l[(i + 1) % l.length]; pts.push(q); if (!q.on && !nx.on) pts.push(mid(q, nx)); }); // 兩個控制點中間有個隱藏點
    const s = pts.findIndex((q) => q.on), z = [...pts.slice(s), ...pts.slice(0, s)].map((q) => ({ x: Math.round(q.x * k), y: Math.round((top - q.y) * k), on: q.on }));
    let at = z[0], d = `M${at.x} ${at.y}`;
    const rel = (q) => `${q.x - at.x}${q.y < at.y ? '' : ' '}${q.y - at.y}`;
    for (let i = 1; i <= z.length; i++) {
      const q = z[i % z.length];
      if (q.on) { if (i < z.length && (q.x !== at.x || q.y !== at.y)) { d += 'l' + rel(q); at = q; } } else { const e = z[(i + 1) % z.length], c = rel(q), t = rel(e); d += `q${c}${t[0] === '-' ? '' : ' '}${t}`; at = e; i++; }
    }
    return d + 'z';
  }).join('');
}
const miss = USE.filter((n) => !map[n]); if (miss.length) throw new Error('冇呢啲圖示：' + miss);
const svg = `<svg xmlns="http://www.w3.org/2000/svg"><!-- Ionicons (MIT) https://ionic.io/ionicons ; scripts/icons.mjs -->${USE.map((n) => `<symbol id="${n}" viewBox="0 0 512 512"><path d="${path(glyphOf(map[n]))}"/></symbol>`).join('\n')}</svg>\n`;
writeFileSync(new URL('../img/icons.svg', import.meta.url), svg);
console.log(`img/icons.svg：${USE.length} 個圖示，${(svg.length / 1024).toFixed(0)} KB`, { em, asc, desc });
