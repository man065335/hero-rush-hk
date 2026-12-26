'use strict';
// 成交紀錄同評價（資料庫：supabase/deals.sql）。
// 帖主撳「已成交」→ 揀傾過偈嘅人同成交價 → 對方喺私訊確認 → 雙方互評。卡頁公開成交價同日期，唔顯示係邊個。
const Deals = (() => {
  const cfg = window.HR_CONFIG || {};
  const ERR = { 'no reply yet': '你哋仲未喺私訊傾過（要雙方都傳過訊息），所以記唔到成交', 'already pending': '呢個帖已經有一單等緊對方確認', 'bad items': '請檢查張數同成交價（張數唔可以多過帖入面寫嘅）', 'too many deals': '今日記得太多，請聽日再試', 'no deal': '呢單成交已經處理咗', blocked: '呢個對話已經封鎖', 'not your listing': '搵唔到呢個帖，請重新整理' };
  const say = (e) => oops(T('操作唔成功'), T(ERR[e.message] || e.message));
  const COND = { mint: '美品', offcenter: '有大細邊', binder: '入簿品', new: '全新', near: '近全新', played: '有使用痕跡' };
  // 唔使登入都睇到嘅資料
  async function pub(fn, body = {}) {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // ---------- 賣家評價 ----------
  let rep = {}; // { seller 編號: [好評, 差評] }
  async function loadRep() { if (cfg.supabaseUrl) rep = await pub('market_rep').catch(() => rep); }
  const mark = (good) => `<span class="${good ? 'good' : 'bad'}">${good ? '👍' : '👎'} ${T(good ? '好評' : '差評')}</span>`;
  function repHTML(l) {
    const r = l.seller && rep[l.seller];
    return r ? `<button type="button" class="rep" data-rep="${esc(l.seller)}" data-rep-name="${esc(l.nickname || T('匿名'))}">👍 ${r[0]}${r[1] ? ` · 👎 ${r[1]}` : ''}</button>` : '';
  }
  async function openRep(seller, nm) {
    try {
      const l = await pub('seller_notes', { p_seller: seller });
      $('#repTitle').textContent = T('{s} 嘅評價', { s: nm });
      $('#repList').innerHTML = l.map((x) => `<li><span>${mark(x.good)}${x.note ? ` <span data-noi18n>${esc(x.note)}</span>` : ''}</span><small>${esc(x.d)}</small></li>`).join('');
      $('#repDlg').showModal();
    } catch { toast(T('載入唔到評價，請再試')); }
  }

  // ---------- 卡牌詳情：玩家成交紀錄 ----------
  async function card(id) {
    const el = $('#dlgDeals');
    el.innerHTML = '';
    if (!cfg.supabaseUrl) return;
    const l = await pub('card_deals', { p_game: GAME_ID, p_card: id, p_lang: S.lang }).catch(() => []);
    if (S.dlgCard !== id || !l.length) return;
    el.innerHTML = `<h4>${T('玩家成交紀錄')}</h4><table class="priceTable"><thead><tr><th>${T('日期')}</th><th>${T('成交價')}</th><th>${T('數量')}</th><th>${T('卡況')}</th></tr></thead><tbody>${l.map((x) => `<tr><td>${esc(x.d)}</td><td class="p">${money(x.p)}</td><td>${T('{n} 張', { n: x.q })}</td><td>${T(COND[x.cond] || '不註明')}</td></tr>`).join('')}</tbody></table>
      <p class="hint">${T('由買賣雙方喺本站確認，實際價錢只供參考。')}</p>`;
  }

  // ---------- 帖主：已成交／落架 ----------
  let post = null, onDone = null;
  async function close(l, items, done) {
    post = l; onDone = done;
    let chats = [];
    try { chats = (await Chat.rpc('chat_list')).filter((c) => !c.blocked); } catch {}
    // 要自己揀，免得想落架嗰陣唔小心記低咗成交
    $('#dealWho').innerHTML = (chats.length ? `<option value="?">${T('揀返對方')}…</option>` : '') + chats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}（${esc(c.last.slice(0, 18))}）</option>`).join('') + `<option value="">${T('唔係經站內私訊成交，或者唔賣喇')}</option>`;
    $('#dealItems').innerHTML = items.map((it) => { const c = S.byId.get(it.c); return `<div class="dealRow" data-c="${esc(it.c)}"><span data-noi18n>${esc(c.number)} ${rarTag(c.rarity)} ${esc(name(c))}</span>
      <label>${T('張數')}<input type="number" class="dq" min="0" max="${it.q}" value="${it.q}"></label><label>${T('每張成交價 HK$')}<input type="number" class="dp" min="1" max="100000" step="0.5" value="${it.p ?? ''}"></label></div>`; }).join('');
    $('#dealKeep').checked = false;
    who();
    $('#dealDlg').showModal();
  }
  function who() {
    const v = $('#dealWho').value, on = !!v && v !== '?';
    document.querySelectorAll('.dealOnly').forEach((x) => { x.hidden = !on; });
    $('#dealGo').textContent = T(on ? '記低成交' : '落架');
    $('#dealGo').disabled = v === '?';
  }
  async function submit(e) {
    e.preventDefault();
    const chat = $('#dealWho').value, b = $('#dealGo');
    const items = [...document.querySelectorAll('.dealRow')].map((r) => ({ c: r.dataset.c, q: Math.round(Number(r.querySelector('.dq').value)), p: Number(r.querySelector('.dp').value) })).filter((x) => x.q > 0);
    if (chat && (!items.length || items.some((x) => !(x.p >= 1)))) return toast(T('請填張數同成交價'));
    b.disabled = true;
    try {
      if (chat) await Chat.rpc('deal_create', { p_chat: chat, p_listing: post.id, p_items: items, p_close: !$('#dealKeep').checked }).then(() => $('#dealKeep').checked || Market.dropPhotos(post));
      else await Market.closePost(post.id);
      $('#dealDlg').close();
      toast(T(chat ? '已記低，等對方喺私訊確認' : '已落架'));
      await onDone();
    } catch (x) { say(x); } finally { b.disabled = false; }
  }

  // ---------- 私訊入面：確認同互評 ----------
  const lineOf = (d) => d.items.map((i) => { const c = typeof Market !== 'undefined' && Market?.gameInfo(d.game)?.byId.get(i.c); return `${i.q}× ${c ? `${c.number} ${(d.lang === 'en' ? c.nameEn || c.nameZh : c.nameZh || c.nameEn) || ''}` : i.c} HK$${i.p}`; }).join('、');
  const bodyOf = (d) => `<p><b>${T(d.status === 'ok' ? '✓ 已成交' : d.ask ? '對方記低咗呢單成交，啱唔啱？' : '等緊對方確認成交')}</b></p><p class="ln" data-noi18n>${esc(lineOf(d))}</p>
      ${d.ask ? `<div class="btns"><button type="button" class="primary" data-ans="1">${T('啱，確認成交')}</button><button type="button" data-ans="">${T('唔啱')}</button></div>` : ''}
      ${d.status === 'ok' && !d.mine && d.who !== null ? `<div class="rate"><input maxlength="60" placeholder="${T('一句評語（可留空，會公開）')}" aria-label="${T('一句評語（可留空，會公開）')}"><button type="button" data-rate="1">👍 ${T('好評')}</button><button type="button" data-rate="">👎 ${T('差評')}</button></div>` : ''}
      ${d.mine ? `<p class="hint">${T('你俾咗')} ${mark(d.mine.good)}${d.got ? ` · ${T('對方俾你')} ${mark(d.got.good)}${d.got.note ? ` <span data-noi18n>「${esc(d.got.note)}」</span>` : ''}` : ` · ${T('對方未評價')}`}</p>` : ''}`;
  async function panel(chat) {
    const el = $('#chatDeals');
    if (!chat) { el.innerHTML = ''; return; }
    const l = (await Chat.rpc('chat_deals', { p_chat: chat }).catch(() => [])).filter((d) => d.status !== 'no').slice(0, 2);
    el.innerHTML = l.map((d) => `<section class="deal" data-deal="${esc(d.id)}">${bodyOf(d)}</section>`).join('');
    el.dataset.chat = chat;
  }

  // ---------- 成交紀錄（遊戲頁）：自己買過、賣過嘅全部；等我確認、未評價嘅排先 ----------
  let mineList = null;
  const sumOf = (d) => d.items.reduce((a, i) => a + i.p * i.q, 0), first = (d) => (d.ask ? 0 : d.status === 'ok' && !d.mine && d.who !== null ? 1 : 2);
  async function openList() {
    if (!Auth.user()) return Auth.open(T('登入之後先可以睇成交紀錄。'));
    mineList = null; renderDeals();
    if (!$('#dealsDlg').open) $('#dealsDlg').showModal();
    try { mineList = await Chat.rpc('my_deals'); } catch (e) { $('#dealsDlg').close(); return say(e); }
    renderDeals();
  }
  function renderDeals() {
    if (!mineList) { $('#dealsSum').innerHTML = ''; $('#dealsList').innerHTML = `<p class="empty">${T('載入緊…')}</p>`; return; }
    for (const g of new Set(mineList.map((d) => d.game))) if (GAMES[g] && !Market.gameInfo(g)) Market.needGame(g).then((ok) => { if (ok && $('#dealsDlg').open && !$('#dealsList :focus')) renderDeals(); });
    const ok = mineList.filter((d) => d.status === 'ok'), side = (sell, t) => { const l = ok.filter((d) => d.sell === sell); return `<span><small>${T(t)} · ${T('{n} 單', { n: l.length })}</small><b data-noi18n>${money(l.reduce((a, d) => a + sumOf(d), 0))}</b></span>`; };
    $('#dealsSum').innerHTML = mineList.length ? side(false, '買入') + side(true, '賣出') : '';
    $('#dealsList').innerHTML = [...mineList].sort((a, b) => first(a) - first(b)).map((d) => `<section class="deal${first(d) === 2 ? ' done' : ''}" data-deal="${esc(d.id)}">
      <p class="top"><span class="tag">${T(d.sell ? '賣出' : '買入')}</span> <b data-noi18n>${esc(d.who || T('已刪除嘅會員'))}</b><b class="sum" data-noi18n>${money(sumOf(d))}</b></p>
      <p class="hint">${esc(T(GAMES[d.game]?.short || d.game))} · ${Mine.day(d.at)}</p>
      ${bodyOf(d)}${d.chat && d.who ? `<button type="button" class="wide" data-deal-chat="${esc(d.chat)}" data-who="${esc(d.who)}">${ico('chatbubble-ellipses-outline')}${T('打開私訊')}</button>` : ''}</section>`).join('')
      || `<p class="empty">${T('未有成交紀錄。放帖賣咗，喺「我的帖子」撳「已成交／落架」揀返對方，雙方確認之後就會記低。')}</p>`;
  }

  // 確認成交、評價：私訊同成交紀錄共用。after：做完重新載入
  async function act(e, after) {
    const b = e.target.closest('[data-ans],[data-rate]'); if (!b) return;
    const box = b.closest('[data-deal]'), id = box.dataset.deal;
    if (b.dataset.ans === '' && !confirm(T('話對方知呢單成交資料唔啱？'))) return;
    b.disabled = true;
    try {
      if ('ans' in b.dataset) { await Chat.rpc('deal_answer', { p_deal: id, p_ok: !!b.dataset.ans }); toast(T(b.dataset.ans ? '已確認，可以評價對方' : '已通知對方')); }
      else { await Chat.rpc('deal_rate', { p_deal: id, p_good: !!b.dataset.rate, p_note: box.querySelector('.rate input').value }); toast(T('多謝評價')); loadRep(); }
    } catch (x) { say(x); }
    after(); if (typeof Me !== 'undefined') Me.refresh(true);
  }

  function init() {
    if (!cfg.supabaseUrl) return;
    $('#dealWho').addEventListener('change', who);
    $('#dealForm').addEventListener('submit', submit);
    $('#dealCancel').addEventListener('click', () => $('#dealDlg').close());
    $('#repClose').addEventListener('click', () => $('#repDlg').close());
    document.body.addEventListener('click', (e) => { const b = e.target.closest('[data-rep]'); if (b) openRep(b.dataset.rep, b.dataset.repName); });
    $('#chatDeals').addEventListener('click', (e) => { const chat = $('#chatDeals').dataset.chat; act(e, () => panel(chat)); });
    if (!$('#dealsDlg')) return; // 主頁同行情頁冇成交紀錄
    $('#meDeals').addEventListener('click', openList);
    $('#mkDeals').addEventListener('click', openList);
    $('#dealsClose').addEventListener('click', () => $('#dealsDlg').close());
    $('#dealsList').addEventListener('click', (e) => {
      const c = e.target.closest('[data-deal-chat]');
      if (c) { $('#dealsDlg').close(); return Chat.openChat({ id: c.dataset.dealChat, name: c.dataset.who }); }
      act(e, openList);
    });
  }
  return { init, loadRep, repHTML, card, close, panel, openList };
})();
