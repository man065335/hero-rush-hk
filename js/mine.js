'use strict';
// 瀏覽紀錄同收藏：全部遊戲一齊顯示。瀏覽紀錄只存喺本機瀏覽器；收藏登入咗就跟帳號（cart.js 嘅 Watched）
const Mine = (() => {
  const KEY = 'hr_seen', MAX = 100;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const watchOf = (g) => (g === GAME_ID ? S.watch : read(GAMES[g].store + 'watch', {}));
  const favs = () => Watched.load().filter((r) => GAMES[r.g]).sort((a, b) => b.t - a.t);
  // 而家幾錢：同收藏嗰陣一樣用最平價；未揀嗰個語言，或者淨係得海外參考價，就用卡冊嘅估值。平過卡舖一半嘅玩家帖當佢亂開價
  const nowOf = (r) => {
    const x = Market.gameInfo(r.g); if (!x) return null;
    const p = x.lang === r.l && x.best(r.c)?.price, shop = Own.value(r.g, r.c, r.l);
    return p && !(shop && p < shop / 2) ? p : shop;
  };
  let kind = 'seen';

  function seen(c) {
    const list = read(KEY, []).filter((r) => !(r.g === GAME_ID && r.c === c && r.l === S.lang));
    localStorage.setItem(KEY, JSON.stringify([{ g: GAME_ID, c, l: S.lang, t: Date.now() }, ...list].slice(0, MAX)));
  }
  const count = () => { $('#meFavN').textContent = favs().length || ''; };
  const day = (t) => {
    const d = new Date(t), today = d.toDateString() === new Date().toDateString();
    return d.toLocaleString(UI === 'en' ? 'en-GB' : 'zh-HK', today ? { hour: '2-digit', minute: '2-digit', hour12: false } : { month: 'numeric', day: 'numeric' });
  };

  function render() {
    const fav = kind === 'fav', rows = (fav ? favs() : read(KEY, []).filter((r) => GAMES[r.g])).map((r) => { const now = nowOf(r); return { ...r, now, off: fav && r.p && now && now < r.p ? 1 - now / r.p : 0 }; });
    if (fav) rows.sort((a, b) => b.off - a.off); // 平得最多嘅排先，其餘照收藏先後
    $('#mineTitle').textContent = T(fav ? '收藏' : '瀏覽紀錄');
    $('#mineClear').hidden = fav || !rows.length;
    for (const g of new Set(rows.map((r) => r.g))) if (!Market.gameInfo(g)) Market.needGame(g).then((ok) => { if (ok && $('#mineDlg').open) render(); });
    const cut = rows.filter((r) => r.off).length;
    $('#mineList').innerHTML = (cut ? `<li class="note">${T('有 {n} 張收藏之後平咗，排咗喺最頂', { n: cut })}</li>` : '') + rows.map((r) => {
      const x = Market.gameInfo(r.g), c = x?.byId.get(r.c);
      if (x && !c) return '';
      const zh = r.l === 'zh' && c?.imageUrlZh;
      return `<li><button type="button" data-mine="${esc(`${r.g}|${r.c}|${r.l}`)}">
        ${c ? `<img loading="lazy" src="${esc(HR_IMG(zh || c.imageUrl))}" alt="">` : '<span class="noImg"></span>'}
        <span class="n" data-noi18n><small>${esc(c?.number || r.c)} ${c ? rarTag(c.rarity) : ''} <span class="tag">${esc(T(GAMES[r.g].langs[r.l] || r.l))}</span></small>
          <b>${esc(c ? (r.l === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || r.c : T('載入緊…'))}</b><small>${esc(T(GAMES[r.g].short))}${fav && r.a ? ` · ${T('跌到 HK${p} 通知', { p: r.a })}` : ''}</small></span>
        <span class="r">${r.now ? `<b>${money(r.now)}</b>` : ''}${r.off ? `<span class="watchTag drop">${T('平咗 {p}（{n}%）', { p: money(r.p - r.now), n: Math.min(99, Math.max(1, Math.round(r.off * 100))) })}</span>` : ''}<small>${fav && r.p && r.now && r.p !== r.now ? T('收藏時 {p}', { p: money(r.p) }) : day(r.t)}</small></span></button>
        ${fav ? `<button type="button" class="ghost" data-unfav="${esc(`${r.g}|${r.c}|${r.l}`)}" aria-label="${T('取消收藏')}">${ico('star')}</button>` : ''}</li>`;
    }).join('') || `<li class="empty">${T(fav ? '未有收藏。喺卡牌詳情撳「收藏」，減價會標示俾你睇。' : '未有紀錄。睇過嘅卡會喺呢度出現。')}</li>`;
  }
  // 開卡牌詳情；其他遊戲嘅卡就轉過去
  function go(g, c, l) {
    if (g !== GAME_ID) { localStorage.setItem(GAMES[g].store + 'lang', l); location.href = `/${g}/#card=${encodeURIComponent(c)}`; return; }
    if (l !== S.lang) setLang(l);
    openCard(c);
  }
  function open(k) { kind = k; render(); $('#mineDlg').showModal(); $('#mineList').scrollTop = 0; }

  function init() {
    count();
    $('#meSeen').addEventListener('click', () => open('seen'));
    $('#meFav').addEventListener('click', () => open('fav'));
    $('#mineClose').addEventListener('click', () => $('#mineDlg').close());
    $('#mineDlg').addEventListener('click', (e) => { if (e.target.id === 'mineDlg') $('#mineDlg').close(); });
    $('#cardDlg').addEventListener('close', () => { if ($('#mineDlg').open) render(); }); // 喺詳情改咗收藏
    $('#mineClear').addEventListener('click', () => { if (confirm(T('清除全部瀏覽紀錄？'))) { localStorage.removeItem(KEY); render(); } });
    $('#mineList').addEventListener('click', (e) => {
      const u = e.target.closest('[data-unfav]'), b = e.target.closest('[data-mine]');
      if (u) {
        const [g, c, l] = u.dataset.unfav.split('|'), w = watchOf(g);
        delete w[`${c}|${l}`]; localStorage.setItem(GAMES[g].store + 'watch', JSON.stringify(w)); Watched.touch();
        count(); render(); if (g === GAME_ID) renderGrid(false);
      } else if (b) {
        go(...b.dataset.mine.split('|'));
      }
    });
  }
  return { init, seen, count, go, day };
})();
