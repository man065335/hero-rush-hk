// 勝利女神 NIKKE／Nivel Arena ニベルアリーナ（日文版）。卡表同卡圖：官方カードリスト。香港暫時得原盒有價，未見有卡舖賣單卡
import { page, text, UA } from '../engine.mjs';
import { sleep } from '../../shops.mjs';

const SITE = 'http://nivelarena.jp', post = async (path, body) => {
  for (let i = 0; ; i++) try {
    const r = await fetch(SITE + path, { method: 'POST', headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Object.assign(new Error(`nivelarena: HTTP ${r.status}`), { stop: r.status === 403 || r.status === 429 });
    return await r.text();
  } catch (e) { if (e.stop || i >= 3) throw e; await sleep(5000 * (i + 1)); }
};
const ids = (h) => [...h.matchAll(/data-info="([^"♬]+)♬(\d+)"/g)].map((m) => ({ img: m[1], wr: m[2] }));

export default {
  id: 'nikke', dir: 'data/nikke/', langs: ['ja'],
  async catalog(old) {
    const first = await page(`${SITE}/bbs/board.php?bo_table=cardlists`), last = Number(first.match(/total_page = "(\d+)"/)[1]);
    const all = ids(first), have = new Map(old.map((c) => [c.src, c])), out = [];
    for (let p = 2; p <= last; p++) { await sleep(1000); all.push(...ids(await post('/skin/board/card_list_new/get_more_list.php', { bo_table: 'cardlists', sop: 'and', wk: 'card', page: p }))); }
    const uniq = [...new Map(all.map((x) => [x.wr, x])).values()].sort((a, b) => a.wr - b.wr), n = new Map();
    console.log(`  nikke: ${uniq.length} cards listed`);
    let down = false;
    for (const x of uniq) {
      let c = have.get(x.wr);
      if (!c?.rarity && !down) try {
        await sleep(1000);
        const h = await post('/skin/board/card_list_new/get_info.php', { bo_table: 'cardlists', wr_id: x.wr }), t = text(h.match(/id="type">([\s\S]*?)<\/h\d>/)?.[1]).split(' / '), name = text(h.match(/id='subject'>([\s\S]*?)<\/h\d>/)?.[1]);
        const pack = text(h.match(/>製品名<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/)?.[1]), code = pack.match(/(BT|SB|ST)\d{2}/)?.[0];
        c = { id: '', number: t[0], lang: 'ja', src: x.wr, set: code || 'PROMO', setName: code ? pack.replace(/NivelArena/, ' ').replace(/\s+/g, ' ').trim() : 'プロモーション', rarity: text(h.match(/レアリティ\s*<\/td>\s*<td>([\s\S]*?)<\/td>/)?.[1]), nameJa: name, nameZh: name, nameEn: '', imageUrl: `${SITE}/data/file/cardlists/${x.img}` };
      } catch (e) { down = true; console.log(`  nikke: stopped at ${out.length} (${e.message}), rest next time`); } // 中途斷咗：已攞到嘅照存，下次再補
      if (!c) continue;
      if (x.wr === '563') c.number = 'BT01-013'; // 官網漏咗編號，卡面印住 BT01-013
      const k = (n.get(c.number) || 0) + 1; n.set(c.number, k);
      out.push({ ...c, id: k > 1 ? `${c.number}_${k}` : c.number, variant: k });
      if (out.length % 100 === 0) console.log(`  ${out.length}/${uniq.length}`);
    }
    // 宣傳卡同嗰彈放埋一齊，系列名用嗰彈最多卡用嗰個
    const names = {}; for (const c of out) { const m = (names[c.set] ||= {}); m[c.setName] = (m[c.setName] || 0) + 1; }
    for (const c of out) c.setName = Object.entries(names[c.set]).sort((a, b) => b[1] - a[1])[0][0];
    const order = (s) => ({ SB: 200, BT: 100, ST: 50 }[s.slice(0, 2)] || 0) + Number(s.slice(2) || 0) || 0;
    return out.sort((a, b) => order(b.set) - order(a.set) || a.number.localeCompare(b.number, 'en', { numeric: true }) || a.variant - b.variant);
  },
  shops: [], match: () => null,
  sealed: {
    src: { beehive: 'nivel-arena-tcg' }, skip: /韓文版/,
    set: (t, X) => { const s = t.match(/\b(BT|SB|ST)-?(\d{2})\b/), k = s && s[1] + s[2]; return k && X.cards.some((c) => c.set === k) ? k : null; }, packs: () => null,
  },
};
