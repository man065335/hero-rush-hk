// One Piece 卡表：由官方亞洲網站（繁中 asia-tc + 英文 asia-en）抓晒所有系列，寫入 data/one-piece/cards.json
// 用法：node scripts/games/one-piece/build-catalog.mjs [輸出檔]
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = process.argv[2] || root + 'data/one-piece/cards.json';
const TC = 'https://asia-tc.onepiece-cardgame.com';
const EN = 'https://asia-en.onepiece-cardgame.com';
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; card-price-bot)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return await r.text();
    } catch {}
    await sleep(2000 * (i + 1));
  }
  throw new Error('fetch failed ' + url);
}

const decode = (s) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").trim();

// 系列選單：value 後三位兩邊網站一樣（TC 554xxx / EN 556xxx）
function seriesList(html) {
  return [...html.matchAll(/<option value="(\d+)"[^>]*>([^<]*)/g)]
    .map(([, v, t]) => {
      const label = decode(t.replace(/&lt;br.*?&gt;/g, ' ')).replace(/\s+/g, ' ');
      const code = label.match(/[【[]([A-Z]+-\d+)[】\]]/)?.[1] || null;
      return { key: v.slice(-3), value: v, label, code };
    })
    .filter((s) => s.value);
}

function parseCards(html) {
  const cards = [];
  for (const m of html.matchAll(/<dl class="modalCol" id="([^"]+)">([\s\S]*?)<\/dl>/g)) {
    const [, id, b] = m;
    const pick = (cls) => { const x = b.match(new RegExp(`<div class="${cls}">\\s*<h3>[^<]*</h3>([\\s\\S]*?)</div>`)); return x ? decode(x[1]) : ''; };
    const info = [...(b.match(/<div class="infoCol">([\s\S]*?)<\/div>/)?.[1] || '').matchAll(/<span>([^<]*)<\/span>/g)].map((x) => decode(x[1]));
    cards.push({
      id,
      number: info[0] || id.replace(/_.*/, ''),
      rarity: info[1] || '',
      type: info[2] || '',
      name: decode(b.match(/<div class="cardName">([\s\S]*?)<\/div>/)?.[1] || ''),
      img: b.match(/data-src="\.\.\/images\/cardlist\/card\/([^"?]+)/)?.[1] || null,
      color: pick('color'),
      effect: pick('text'),
    });
  }
  return cards;
}

// 原本系列優先：補充包 → 起始牌組 → 特殊／高級補充包 → 其他（宣傳卡等）
const typeRank = (code) => (!code ? 9 : /^OP-/.test(code) ? 0 : /^ST-/.test(code) ? 1 : /^EB-/.test(code) ? 2 : /^PRB-/.test(code) ? 3 : 4);

const tcHome = await get(`${TC}/cardlist/`);
const enHome = await get(`${EN}/cardlist/`);
const tcSeries = seriesList(tcHome);
const enByKey = Object.fromEntries(seriesList(enHome).map((s) => [s.key, s]));
tcSeries.sort((a, b) => typeRank(a.code) - typeRank(b.code) || (a.code || a.label).localeCompare(b.code || b.label, 'en', { numeric: true }));
console.log(`series: ${tcSeries.length}`);

// 官網自己標錯：呢三張嘅普通版寫咗 SP，WANTED 嗰張（_p4）反而寫 SEC
const RARITY_FIX = Object.fromEntries(['OP13-118', 'OP13-119', 'OP13-120'].flatMap((n) => [[n, 'SEC'], [`${n}_p4`, 'SP卡'], [`${n}_p5`, 'SEC']]));

const byId = new Map();
for (const s of tcSeries) {
  const en = enByKey[s.key];
  const [tcHtml, enHtml] = await Promise.all([
    get(`${TC}/cardlist/?series=${s.value}`),
    en ? get(`${EN}/cardlist/?series=${en.value}`) : Promise.resolve(''),
  ]);
  const enCards = Object.fromEntries(parseCards(enHtml).map((c) => [c.id, c]));
  const tcCards = parseCards(tcHtml);
  // 冇編號嘅系列用固定代號
  const set = s.code ? s.code.replace('-', '') : ({ 家庭牌組套裝: 'FAMILY', 推廣卡: 'P', 限定商品收錄卡牌: 'LTD' }[s.label] || s.label);
  let added = 0;
  for (const c of tcCards) {
    if (byId.has(c.id)) continue; // 再版：保留最早出現嘅系列
    const e = enCards[c.id];
    byId.set(c.id, {
      id: c.id,
      number: c.number,
      set,
      // 「BOOSTER PACK -ROMANCE DAWN- [OP-01]」→「ROMANCE DAWN」
      setName: (en ? en.label.match(/-(.+)-\s*\[/)?.[1] || en.label.replace(/\s*\[[^\]]*\]$/, '') : set).trim(),
      setNameZh: s.label.replace(/[【[][A-Z]+-\d+[】\]]$/, '').trim(),
      rarity: RARITY_FIX[c.id] || c.rarity,
      variant: Number(c.id.match(/_p(\d+)$/)?.[1] || 0),
      nameEn: e?.name || '',
      nameZh: c.name,
      type: c.type,
      color: c.color,
      // 官方網站唔俾其他網站直接顯示卡圖，所以用 fetch_images.py 下載咗嘅日文版卡圖
      imageUrl: `/img/one-piece/${c.id}.webp`,
      effectZh: c.effect,
      effectEn: e?.effect || '',
    });
    added++;
  }
  console.log(`${set.padEnd(8)} ${String(tcCards.length).padStart(4)} cards, ${added} new`);
  await sleep(800);
}

// 效果文字另外一個檔（撳開卡先載入），主卡表細啲手機開得快
const cards = [...byId.values()];
const effects = {};
for (const c of cards) {
  if (c.effectZh || c.effectEn) effects[c.id] = [c.effectZh, c.effectEn];
  delete c.effectZh; delete c.effectEn;
}
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(cards));
await writeFile(out.replace(/cards\.json$/, 'effects.json'), JSON.stringify(effects));
console.log(`total: ${cards.length} cards → ${out}`);
