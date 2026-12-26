'use strict';
// 影相認卡：喺背景計，畫面唔會窒。相只係喺呢部機度計，唔會傳出去。
importScripts('/js/scan-core.js');
let codes, nums;
onmessage = ({ data: m }) => {
  if (m.codes) {
    codes = new Int32Array(m.codes); nums = m.nums;
    if (m.mask) ScanCore.setMask(new Int32Array(m.mask));
    ScanCore.setDetail(new Int32Array(m.detail), new Int32Array(m.dmask));
    if (m.text) ScanCore.setText(new Int32Array(m.text), m.pair);
    return;
  }
  const img = ScanCore.toLab(new Uint8ClampedArray(m.px), m.w, m.h), n = nums.length;
  if (m.frame) { const r = ScanCore.near(img, m.frame, codes, n, nums); postMessage({ id: m.id, found: ScanCore.sure(r) ? [r] : [] }); }
  else postMessage({ id: m.id, found: ScanCore.all(img, codes, n, nums, (p) => postMessage({ id: m.id, p })) });
};
