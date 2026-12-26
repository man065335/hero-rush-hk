// 遊遊亭（日本）同 Kyo Cards（新加坡）嘅單卡價，各遊戲共用。加新遊戲：填返兩間舖嘅遊戲代號同寫一個 match。
// fetchListings() -> [{title, price（原本貨幣）, inStock, lang, id}]；id = 配到嘅卡，null = 冇把握，唔收。
// 版本用罕貴度＋系列配：兩間舖都分開列明罕貴度同異畫，唔使好似香港舖咁估標題。
import { get, sleep } from './shops.mjs';

const text = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// 遊遊亭：每一彈一頁，HTML 直接有齊卡號、罕貴度、卡名、價錢、存貨。只抄價錢，唔用佢啲圖同文字。
// game = 網址代號（opc = One Piece，gcg = 高達）；first = 任何一彈，用嚟攞系列清單，新一彈會自動加入
export function yuyutei({ game, first, sets, match }) {
  return {
    id: 'yuyutei', name: '遊遊亭', url: `https://yuyu-tei.jp/top/${game}`, platform: '遊々亭', country: '日本', currency: 'JPY', region: 'overseas', heavy: true,
    disabled: true, // 遊遊亭對 GitHub 嘅機回 403，即係唔俾自動讀取：未得佢同意之前唔開，亦唔好兜路
    async fetchListings() {
      const page = async (v) => (await get(`https://yuyu-tei.jp/sell/${game}/s/${v}`)).replace(/\s+/g, ' ');
      const html = { [first]: await page(first) };
      const vers = [...new Set([...html[first].matchAll(/name="vers\[\]"[^>]*value="([^"]+)"|value="([^"]+)"[^>]*name="vers\[\]"/g)].map((m) => m[1] || m[2]))].filter((v) => sets.test(v));
      if (!vers.length) throw new Error('no set list');
      const out = [];
      for (const v of vers) {
        if (!html[v]) { await sleep(1500); html[v] = await page(v); }
        for (const b of html[v].split('<div class="card-product').slice(1)) {
          const alt = (b.match(/alt="([A-Z]*\d*-\d+ [^"]*)"/) || [])[1];
          const price = Number((b.match(/<strong class="d-block text-end[^>]*>\s*([\d,]+)\s*円/) || [])[1]?.replace(/,/g, ''));
          if (!alt || !price || !/value="0" class="cart_kizu"/.test(b)) continue; // 有傷嘅卡唔收
          const [number, rarity, ...name] = text(alt).split(' ');
          const r = { number, rarity, name: name.join(' '), set: v.toUpperCase() };
          out.push({ title: `[${r.set}] ${text(alt)}`, price, lang: 'ja', inStock: !/在庫 : ×/.test(b), id: match(r) });
        }
      }
      // 兩款唔同嘅卡配到同一張：分唔到邊款先啱，兩款都唔收
      const n = {};
      for (const r of out) if (r.id) n[r.id] = (n[r.id] || 0) + 1;
      return out.map((r) => (n[r.id] > 1 ? { ...r, id: null } : r));
    },
  };
}

// Kyo Cards：玩家放售平台，price = 最平放售價（坡幣）。productLine：OPJP = One Piece 日文版，GDM = 高達
export function kyo({ productLine, match }) {
  return {
    id: 'kyo', name: 'Kyo Cards', url: 'https://kyocards.com', platform: 'Kyo Cards marketplace (JSON API)', country: '新加坡', currency: 'SGD', region: 'overseas',
    async fetchListings() {
      const out = [];
      for (let skip = 0; skip < 12000; skip += 200) {
        const j = await get(`https://kyocards.com/shopping-cards/v2/card-queries?productLine=${productLine}&productType=SING&order=high-to-low&take=200&skip=${skip}`, { json: true });
        const listed = j.data.filter((c) => c.listingQuantity > 0 && c.price > 0); // 冇人放售嘅排最尾
        for (const c of listed) {
          if (c.condition !== 'NMN' || c.languageCode !== 'JP') continue;
          // 同市價差 8 倍以上，多數係賣家揀錯版本
          const mk = c.yuyuteiMarketPrice, odd = mk > 5 && (c.price > mk * 8 || c.price < mk / 8);
          const r = { number: c.number, rarity: c.rarity || '', name: c.name, set: c.set?.name || '' };
          out.push({ title: `[${r.set}] ${r.number} ${r.rarity} ${r.name}${odd ? '（價錢離譜）' : ''}`, price: Number(c.price), lang: 'ja', inStock: true, id: odd ? null : match(r) });
        }
        if (listed.length < 200) break;
        await sleep(1200);
      }
      return out;
    },
  };
}
