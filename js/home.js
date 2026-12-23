'use strict';
const $ = (s) => document.querySelector(s);
const money = (n) => 'HK$' + (Math.round(n * 10) / 10).toLocaleString('en-HK');
let home = null, kind = 'top', game = '', market = null;
// 排名喺各自遊戲入面計
const rank = (x) => home.games[x.game][kind].findIndex((y) => y.id === x.id && y.lang === x.lang) + 1;

function tile(x, i) {
  const g = GAMES[x.game];
  const name = UI === 'en' ? x.nameEn || x.nameZh : x.nameZh || x.nameEn;
  return `<a class="hc" href="/${x.game}/#card=${encodeURIComponent(x.id)}">
    <div class="im"><img loading="lazy" src="${esc(HR_IMG(x.img))}" alt="${esc(name)}">${kind === 'mk' ? '' : `<span class="rank">#${rank(x)}</span>`}<span class="gm">${esc(T(g.short))}</span></div>
    <div class="bd"><span class="num">${esc(x.number)}<span class="tag">${esc(x.rarity)}</span><span class="tag">${esc(T(g.langs[x.lang] || x.lang))}</span></span>
      <span class="nm">${esc(name)}</span>
      ${x.prev ? `<span class="up">▲ ${Math.round((x.price - x.prev) / x.prev * 100)}%（${money(x.prev)} → ${money(x.price)}）</span>` : ''}
      <span class="pr">${money(x.price)}${x.qty > 1 ? ` <small>×${x.qty}</small>` : ''}</span></div></a>`;
}
async function loadMarket() {
  // 交易區最新放售：要卡名同卡圖，所以要載入嗰款遊戲嘅卡表（只會喺撳呢個分頁先載）
  const cfg = window.HR_CONFIG || {};
  if (!cfg.supabaseUrl) return [];
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/public_listings?select=*&type=eq.sell&order=created_at.desc&limit=60`, { headers: { apikey: cfg.supabaseAnonKey } });
  const rows = res.ok ? await res.json() : [];
  const items = [];
  for (const l of rows) {
    const its = l.items && l.items.length ? l.items : [{ c: l.card_id, q: l.qty, p: l.price }];
    for (const it of its) if (it.p) items.push({ game: l.game || 'hero-rush', id: it.c, lang: l.lang, price: Number(it.p), qty: it.q });
  }
  const maps = {};
  await Promise.all([...new Set(items.map((x) => x.game))].filter((g) => GAMES[g]).map(async (g) => {
    maps[g] = new Map(Pack.cards(await (await fetch(GAMES[g].data + 'cards.json')).json()).map((c) => [c.id, c]));
  }));
  return items.filter((x) => maps[x.game]?.has(x.id)).map((x) => {
    const c = maps[x.game].get(x.id);
    return { ...x, number: c.number, rarity: c.rarity, nameEn: c.nameEn, nameZh: c.nameZh, img: (x.lang === 'zh' && c.imageUrlZh) || c.imageUrl };
  });
}
async function render() {
  const el = $('#hot');
  let list = [];
  if (kind === 'mk') {
    if (!market) { el.innerHTML = '<p class="empty">' + T('載入緊…') + '</p>'; try { market = await loadMarket(); } catch { market = []; } }
    list = market.filter((x) => !game || x.game === game).slice(0, 24);
  } else if (home) {
    const pct = (x) => (x.price - x.prev) / x.prev;
    const sortFn = kind === 'up' ? (a, b) => pct(b) - pct(a) : (a, b) => b.price - a.price;
    const per = Object.entries(home.games).filter(([g]) => !game || g === game).map(([g, d]) => d[kind].map((x) => ({ ...x, game: g })).sort(sortFn));
    // 「全部」：每款遊戲輪流揀，唔會俾價錢高嘅遊戲霸晒
    list = [];
    for (let i = 0; list.length < 12 && per.some((p) => p[i]); i++) per.forEach((p) => p[i] && list.push(p[i]));
  }
  el.innerHTML = list.map(tile).join('') || `<p class="empty">${T(kind === 'up' ? '價格記錄未夠日子，過幾日就會見到升幅最大嘅卡。' : kind === 'mk' ? '暫時未有玩家放售。' : '暫時未有資料。')}</p>`;
}
$('#game').innerHTML = '<button data-g="" class="on">' + T('全部') + '</button>' + Object.entries(GAMES).map(([k, g]) => `<button data-g="${k}">${esc(T(g.short))}</button>`).join('');
for (const [sel, set] of [['#kind', (b) => { kind = b.dataset.k; }], ['#game', (b) => { game = b.dataset.g; }]]) {
  $(sel).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    set(b);
    $(sel).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    render();
  });
}
(async () => {
  try { home = await (await fetch('/data/home.json')).json(); } catch { home = null; }
  if (home) {
    for (const [g, d] of Object.entries(home.games)) {
      const s = document.querySelector(`[data-stats="${g}"]`);
      if (s) s.textContent = T('{n} 張卡', { n: d.cards.toLocaleString() }) + ' · ' + (d.priced ? T('{n} 張有現貨', { n: d.priced.toLocaleString() }) : T(d.note));
    }
    $('#upd').textContent = T('更新於 {t}', { t: new Date(home.updatedAt).toLocaleString(UI === 'en' ? 'en-GB' : 'zh-HK', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) });
  }
  render();
})();
// 右上角：登入、信箱、設定。視窗用返遊戲頁（app.html）嗰份，唔使寫多次
addEventListener('DOMContentLoaded', async () => {
  try {
    const res = await fetch('/hero-rush/');
    if (!res.ok) throw new Error(res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    for (const id of ['authDlg', 'setDlg', 'chatDlg', 'dealDlg', 'repDlg', 'msgDlg', 'toast']) document.body.append(document.importNode(doc.getElementById(id), true));
  } catch { for (const s of ['#authBtn', '#msgBtn', '#setBtn']) $(s).hidden = true; return; } // 載入唔到就唔好擺啲撳咗冇反應嘅掣
  await Auth.init();
  Settings.init(); Chat.init(); Deals.init();
});
