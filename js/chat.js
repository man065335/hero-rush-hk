'use strict';
// 站內私訊（資料庫：supabase/messages.sql）。由交易帖嘅「私訊」掣開始；未讀數每 45 秒更新，開住對話就每 5 秒。
const Chat = (() => {
  const cfg = window.HR_CONFIG || {};
  const ON = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const ERR = { 'bad feedback': '請寫最少 5 個字，最多 1000 字', 'too many feedback': '今日回報得太多，請聽日再試', 'too many follows': '最多追蹤 200 個賣家', 'login required': '請先登入', 'no owner': '呢個帖已經落架，私訊唔到', 'own listing': '呢個係你自己嘅帖', 'too many messages': '傳得太密，請等一陣再試', blocked: '呢個對話已經封鎖，傳唔到訊息', 'bad message': '訊息要有內容，最多 1000 字', 'too many contacts': '今日睇得太多聯絡方法，請聽日再試，或者用站內私訊', 'too many reports': '今日檢舉得太多，請聽日再試' };
  let cur = null; // 開住嘅對話：{ id（未傳過就 null）, listing, name }
  let list = [], sig = '', timer = 0;

  // guest：未登入都可以用（回報問題）
  async function rpc(fn, body = {}, guest = false) {
    const tok = await Auth.token();
    if (!tok && !guest) throw new Error(T('請先登入'));
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: cfg.supabaseAnonKey, ...(tok ? { Authorization: `Bearer ${tok}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error(ERR[j?.message] ? T(ERR[j.message]) : j?.message || `HTTP ${res.status}`);
    return j;
  }
  const when = (t) => {
    const d = new Date(t), day = d.toDateString() === new Date().toDateString() ? {} : { month: 'numeric', day: 'numeric' };
    return d.toLocaleString(UI === 'en' ? 'en-GB' : 'zh-HK', { ...day, hour: '2-digit', minute: '2-digit', hour12: false });
  };

  // ---------- 對話列表 ----------
  const unread = () => list.reduce((a, c) => a + (c.blocked ? 0 : c.n), 0);
  function renderList() {
    const me = typeof Me !== 'undefined' && Me, n = unread() + (me ? me.news() : 0); // 追蹤嘅賣家有新帖都計入信箱
    $('#msgN').textContent = n ? (n > 99 ? '99+' : n) : '';
    $('#chatList').innerHTML = list.map((c) => `<li><button type="button" data-chat="${esc(c.id)}" data-noi18n>
      <span class="av">${esc(c.name.slice(0, 1).toUpperCase())}</span>
      <span class="n"><b>${esc(c.name)}</b><small>${c.blocked ? T('已封鎖') : (c.mine ? T('你：') : '') + esc(c.last)}</small></span>
      <span class="r"><small>${when(c.at)}</small>${c.n && !c.blocked ? `<b class="cnt">${c.n}</b>` : ''}</span></button></li>`).join('')
      || `<li class="empty">${T('未有訊息。喺交易帖撳「私訊賣家」就可以開始傾。')}</li>`;
    if (me) me.draw();
  }
  async function loadList() {
    if (!ON || !Auth.user()) { list = []; renderList(); return; }
    const uid = Auth.user().id, l = await rpc('chat_list');
    if (Auth.user()?.id !== uid) return;
    list = l; renderList();
  }

  // ---------- 一個對話 ----------
  function show(view) {
    const chat = view === 'chat';
    $('#chatListView').hidden = chat; $('#chatView').hidden = $('#chatBack').hidden = !chat; $('#chatClose').classList.toggle('sub', chat);
    if (!chat) { $('#chatName').textContent = T('信箱'); $('#chatMore').hidden = true; } menu(false);
    if (!$('#chatDlg').open) $('#chatDlg').showModal();
  }
  const menu = (on) => { $('#chatMenu').hidden = !on; $('#chatMore').setAttribute('aria-expanded', on); };
  function renderMsgs(msgs, blocked) {
    const s = `${msgs.length}|${msgs.at(-1)?.id}|${blocked}`;
    if (s === sig) return;
    sig = s;
    const box = $('#chatMsgs');
    box.innerHTML = msgs.map((m) => `<div class="msg${m.me ? ' me' : ''}"><p data-noi18n>${esc(m.t)}</p><small>${when(m.at)}</small></div>`).join('')
      || `<p class="empty">${T('傳第一個訊息，問下對方仲有冇貨、點樣交收。')}</p>`;
    box.scrollTop = box.scrollHeight;
    $('#chatBlock').textContent = T(blocked ? '解除封鎖' : '封鎖');
    $('#chatBlock').dataset.on = blocked ? '' : '1';
    $('#chatForm').hidden = !!blocked;
    Deals.panel(cur?.id); // 有新訊息先再問，唔使每 5 秒問一次
  }
  async function loadChat() {
    const c = cur;
    if (!c?.id) return;
    const r = await rpc('chat_read', { p_chat: c.id });
    if (cur !== c) return;
    c.name = r.name; c.no = r.no; title(c);
    renderMsgs(r.msgs, r.blocked);
  }
  // 名可以改，編號唔可以：等大家認到係咪同一個人
  function title(c) { $('#chatMenu b').textContent = c.name; $('#chatName').textContent = c.name + (c.no && c.name !== 'M' + c.no ? ` · M${c.no}` : ''); }
  function openChat(c, draft = '') {
    cur = c; sig = '';
    $('#chatMsgs').innerHTML = `<p class="empty">${T('載入緊…')}</p>`;
    $('#chatForm').hidden = false;
    $('#chatText').value = draft;
    show('chat'); title(c); $('#chatMore').hidden = !c.id;
    if (c.id) loadChat().then(loadList).catch((e) => oops(T('載入唔到私訊'), e)); else renderMsgs([], false);
    if (matchMedia('(pointer: fine)').matches) $('#chatText').focus();
    tick();
  }
  // 由交易帖開始：draft = 預先寫好嘅訊息（用戶可以改，撳傳送先會傳）
  async function start(listing, draft) {
    if (!Auth.user()) return Auth.open(T('私訊要先登入。'));
    try { const r = await rpc('chat_with', { p_listing: listing }); openChat({ id: r.chat, listing, name: r.name, no: r.no }, draft); }
    catch (e) { oops(T('操作唔成功'), e); }
  }
  function openList() {
    if (!Auth.user()) return Auth.open(T('登入之後先可以睇訊息。'));
    cur = null; show('list');
    loadList().catch((e) => oops(T('載入唔到私訊'), e));
  }
  async function send(e) {
    e?.preventDefault();
    const c = cur, body = $('#chatText').value.trim();
    if (!c || !body || $('#chatSend').disabled) return;
    $('#chatSend').disabled = true;
    try {
      c.id = await rpc('chat_send', { p_chat: c.id, p_listing: c.listing || null, p_body: body });
      if (cur !== c) return;
      $('#chatText').value = ''; $('#chatMore').hidden = false;
      await loadChat(); loadList().catch(() => {});
    } catch (err) { oops(T('傳唔到訊息'), err); }
    finally { $('#chatSend').disabled = false; }
  }
  async function block(on, report) {
    const c = cur; menu(false);
    if (on && !confirm(T(report ? '檢舉並封鎖對方？我哋會睇返呢個對話。' : '封鎖對方？之後大家都傳唔到訊息，你可以隨時解除。'))) return;
    try {
      await rpc('chat_block', { p_chat: c.id, p_on: on, p_report: !!report });
      toast(T(report ? '多謝檢舉' : on ? '已封鎖' : '已解除封鎖'));
      await loadChat(); loadList().catch(() => {});
    } catch (e) { oops(T('操作唔成功'), e); }
  }

  // 定時更新：頁面收埋咗就停
  const chatting = () => $('#chatDlg').open && cur?.id;
  function tick() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!document.hidden && Auth.user()) await (chatting() ? loadChat() : loadList()).catch(() => {});
      tick();
    }, chatting() ? 5000 : 45000);
  }

  function init() {
    if (!ON) return;
    $('#msgBtn').hidden = false;
    $('#msgBtn').addEventListener('click', openList);
    $('#chatClose').addEventListener('click', () => $('#chatDlg').close());
    $('#chatDlg').addEventListener('close', () => { cur = null; tick(); });
    $('#chatBack').addEventListener('click', openList);
    $('#chatMore').addEventListener('click', () => menu($('#chatMenu').hidden));
    $('#chatDlg').addEventListener('click', (e) => { if (!$('#chatMenu').hidden && !e.target.closest('#chatMenu > button')) { menu(false); e.preventDefault(); e.stopPropagation(); } }, true); // 選單開住：撳外面或 × 淨係收起，唔會撳中後面嘅掣
    $('#chatList').addEventListener('click', (e) => { const b = e.target.closest('[data-chat]'); if (b) { const c = list.find((x) => x.id === b.dataset.chat); openChat({ id: c.id, name: c.name }); } });
    $('#chatForm').addEventListener('submit', send);
    // Enter 傳送，Shift + Enter 換行；中文輸入法揀緊字唔好傳；手機 Enter 係換行
    $('#chatText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && matchMedia('(pointer: fine)').matches) send(e); });
    $('#chatBlock').addEventListener('click', (e) => block(!!e.target.dataset.on));
    $('#chatReport').addEventListener('click', () => block(true, true));
    let uid = Auth.user()?.id;
    Auth.onChange((u) => {
      if (u?.id === uid) return;
      uid = u?.id;
      if ($('#chatDlg').open) $('#chatDlg').close();
      list = []; renderList(); loadList().catch(() => {});
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) (chatting() ? loadChat() : loadList()).catch(() => {}); });
    loadList().catch(() => {});
    tick();
  }
  return { init, start, openChat, rpc, unread, draw: renderList, refresh: () => loadList() };
})();
