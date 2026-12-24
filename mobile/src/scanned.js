// 影相認到嘅卡（認卡畫面同放帖共用），離開畫面都留低；放售嗰陣由原相剪返每張卡出嚟（同網站 js/scan.js 一致）
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const SC = { list: [] }; // [{ g, id, ids: [同圖或者同編號嘅版本], q, l: 認到嘅語言（中英文唔同圖嗰啲先有）, src: [{ uri, w, box }] 喺邊張相嘅邊個位 }]
export const scKey = (x) => `${x.g}|${x.ids[0]}|${x.l || ''}`;
export const dropScanned = (keys) => { SC.list = SC.list.filter((x) => !keys.includes(scKey(x))); };

const BIG = 3000, make = (src) => ImageManipulator.manipulate(src);
const save = async (ctx) => { const { uri, width, height } = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.95 }); return { uri, width, height }; };
const rect = (x0, y0, x1, y1, { width, height }) => { const l = Math.max(0, Math.round(x0)), t = Math.max(0, Math.round(y0)); return { originX: l, originY: t, width: Math.min(width, Math.round(x1)) - l, height: Math.min(height, Math.round(y1)) - t }; };
const half = ({ w, h, a }) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [(w * c + h * s) / 2, (w * s + h * c) / 2]; };
// 剪一張卡：先剪大格，轉正，再剪啱
async function one(big, k, b) {
  const [hw, hh] = half(b), r = rect((b.x - hw) * k, (b.y - hh) * k, (b.x + hw) * k, (b.y + hh) * k, big), ctx = make(big).crop(r);
  if (Math.abs(b.a) < 0.01) return save(ctx);
  const t = await ctx.rotate((-b.a * 180) / Math.PI).renderAsync(), dx = b.x * k - r.originX - r.width / 2, dy = b.y * k - r.originY - r.height / 2, c = Math.cos(b.a), s = Math.sin(b.a);
  const x = t.width / 2 + dx * c + dy * s, y = t.height / 2 - dx * s + dy * c, w = (b.w * k) / 2, h = (b.h * k) / 2; // 轉完張相會大咗，張卡中心跟住轉
  return save(make(t).crop(rect(x - w, y - h, x + w, y + h, t)));
}
// rows = [{ k, q, src }]。每剪好一張就 got(k, 相)；k = '*' 係成張原相淨係得啲卡嗰忽（合併做一個帖用）。同一張原相淨係開一次
export async function cutPhotos(rows, got) {
  const by = new Map();
  for (const r of rows) for (const s of r.src.slice(0, Math.min(4, r.q))) by.set(s.uri, [...(by.get(s.uri) || []), [r, s]]);
  for (const [uri, l] of by) {
    let big = await make(uri).renderAsync(); if (Math.max(big.width, big.height) > BIG) big = await make(big).resize(big.width > big.height ? { width: BIG } : { height: BIG }).renderAsync();
    const k = big.width / l[0][1].w, e = [];
    for (const [r, { box: b }] of l) { got(r.k, await one(big, k, b)); const [w, h] = half(b); e.push([b.x - w, b.y - h, b.x + w, b.y + h]); }
    got('*', await save(make(big).crop(rect(k * Math.min(...e.map((x) => x[0])), k * Math.min(...e.map((x) => x[1])), k * Math.max(...e.map((x) => x[2])), k * Math.max(...e.map((x) => x[3])), big))));
  }
}
