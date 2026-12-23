// 寶可夢官方中文名（香港、台灣同一套），等人可以打「噴火龍」搵到日文版同英文版。資料：PokéAPI（BSD 授權），第 n 行 = 圖鑑 n 號：[英, 日, 中]
import { readFile } from 'node:fs/promises';
const L = JSON.parse(await readFile(new URL('species-zh.json', import.meta.url), 'utf8'));
const flat = (s) => s.replace(/[’`]/g, "'").normalize('NFC'), esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const finder = (i, wrap) => { const m = new Map(L.map((x) => [flat(x[i]), x[2]])), re = new RegExp(wrap([...m.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')), 'gu'); return (s) => (flat(s).match(re) || []).map((x) => m.get(x)); }; // 長名行先：ミュウツー 唔好當 ミュウ
const inEn = finder(0, (x) => `(?<!\\p{L})(?:${x})(?!\\p{L})`), inJa = finder(1, (x) => x);
// 官網嘅 ex、GX、VMAX、BREAK 等等冇寫圖鑑編號 → 睇卡名：ex、GX、V 結尾一定係寶可夢；其他就除咗寶可夢名，只可以淨返「××の」、かがやく、BREAK 呢類字（「リザードンソウルリンク」呢類道具唔算）
const JA = new RegExp(L.map((x) => flat(x[1])).sort((a, b) => b.length - a.length).map(esc).join('|'), 'gu');
const REST = /^(?:.+の)?(?:M|ひかる|わるい|やさしい|軽い|かがやく|アローラ|ガラル|ヒスイ|パルデア|\s)*(?:[&＆\s]|BREAK|LEGEND|LV\.X|FB|GL|G|C|M|四|☆|★|◇|δ|[[［][^\]］]*[\]］])*$/u;
const zhByName = (n) => (/(?:ex|EX|GX|V|VMAX|VSTAR|V-UNION)$/.test(n) || REST.test(n.replace(JA, '')) ? inJa(n) : []);
// 日文淨係睇有圖鑑編號（即係寶可夢卡）或者 TAG TEAM，免得訓練家卡撞啱幾個字
export function addZh(cards) {
  for (const c of cards) if ('dex' in c) { // 計完就唔再要圖鑑編號，慳返卡表大細；冇 dex = 之前計過
    const hit = c.lang === 'en' ? inEn(c.nameEn || '') : c.dex ? inJa(c.nameJa || '') : [];
    c.zh = [...new Set(hit.length ? hit : [L[c.dex - 1]?.[2]])].filter(Boolean).join('＆');
    delete c.dex;
  }
  for (const c of cards) if (c.lang === 'ja' && !c.zh) c.zh = [...new Set(zhByName(flat(c.nameJa || '').replace('ポリゴンZ', 'ポリゴンＺ')))].join('＆');
  return cards;
}
