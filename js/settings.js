'use strict';
// 設定：背景色、顯示、玩開嘅遊戲（跟部機）；會員資料、暫停交易、改密碼同電郵、封鎖名單、登入登出、回報問題。
// 會員資料只有自己睇到（資料庫：supabase/messages.sql、settings.sql）。
const Settings = (() => {
  let info = {}; // { nickname, phone, area, paused, no }
  const F = [['#meNick', 'nickname'], ['#mePhone', 'phone'], ['#meArea', 'area']];
  const fill = () => F.forEach(([s, k]) => { $(s).value = info[k] || ''; });
  async function load() {
    const uid = Auth.user()?.id;
    if (!uid) return;
    const r = await Chat.rpc('my_info');
    if (Auth.user()?.id === uid) info = r;
    showPaused();
  }
  // 暫停交易：設定入面個剔，同「交易 → 我的帖」上面嘅提示（遊戲頁先有）
  function showPaused() {
    $('#setPaused').checked = !!info.paused;
    if ($('#mkPaused')) $('#mkPaused').hidden = !info.paused;
  }
  async function setPaused(on) {
    $('#setPaused').disabled = true;
    try { await Chat.rpc('set_paused', { p_on: on }); info.paused = on; toast(T(on ? '已暫停交易，其他人睇唔到你嘅帖' : '已恢復交易，你嘅帖重新出現')); }
    catch (err) { oops(T('操作唔成功'), err); }
    finally { $('#setPaused').disabled = false; showPaused(); }
  }
  function renderThemes() {
    $('#themes').innerHTML = Theme.LIST.map(([v, t]) => `<button type="button" data-pick-theme="${v}" aria-pressed="${v === Theme.get()}"><i data-theme="${Theme.real(v)}" data-noi18n>Aa<b>$</b></i>${T(t)}</button>`).join('');
  }
  const pick = (el, list, on) => { $(el).innerHTML = list.map(([v, t]) => `<button type="button" data-v="${v}" class="${on(v) ? 'on' : ''}" aria-pressed="${on(v)}">${esc(T(t))}</button>`).join(''); };
  const CUR_NAME = { HKD: '港幣', SGD: '新加坡元', MYR: '馬來西亞令吉', TWD: '新台幣', PHP: '菲律賓披索', USD: '美元', JPY: '日圓', CNY: '人民幣' };
  let games = [...MY_GAMES];
  function renderShow() {
    document.querySelectorAll('#setLang button').forEach((b) => { b.classList.toggle('on', b.dataset.v === UI); b.setAttribute('aria-pressed', b.dataset.v === UI); });
    $('#setCur').innerHTML = Object.entries(CURRENCIES).map(([k, c]) => `<option value="${k}"${k === Cur.get() ? ' selected' : ''}>${T(CUR_NAME[k])} ${c}</option>`).join('');
    pick('#setSize', Theme.SIZES, (v) => v === Theme.size());
    pick('#setGames', Object.entries(GAMES).map(([k, g]) => [k, g.short]), (v) => games.includes(v));
  }
  async function renderBlocks() {
    $('#blockList').innerHTML = `<li class="hint">${T('載入緊…')}</li>`;
    try {
      const l = (await Chat.rpc('chat_list')).filter((c) => c.blocked);
      $('#blockList').innerHTML = l.map((c) => `<li><span data-noi18n>${esc(c.name)}</span><button type="button" data-unblock="${esc(c.id)}">${T('解除封鎖')}</button></li>`).join('') || `<li class="hint">${T('冇封鎖任何人。喺私訊入面撳「封鎖」就會加入呢度。')}</li>`;
    } catch (err) { $('#blockList').innerHTML = ''; oops(T('操作唔成功'), err); }
  }
  // 改電郵：填新電郵 → 輸入新舊兩個電郵各自收到嘅數字。mail = { old, to, done：舊電郵嗰串已經過咗，新嗰串打錯唔使由頭嚟過 }
  let mail = null;
  function mailStep(m) {
    mail = m; $('#mailForm').hidden = !!m; $('#mailCodeForm').hidden = !m; $('#mailCodeForm').reset();
    $('#mailOldT').textContent = m ? T('舊電郵 {e} 收到嘅數字', { e: m.old }) : ''; $('#mailToT').textContent = m ? T('新電郵 {e} 收到嘅數字', { e: m.to }) : '';
  }
  function render() {
    const u = Auth.user();
    $('#setIn').hidden = !!u;
    document.querySelectorAll('#setDlg .inOnly').forEach((x) => { x.hidden = !u; });
    $('#setMember').hidden = $('#setFb').hidden = !Auth.on;
    if (u) { $('#authEmailShow').textContent = u.name; $('#setEmail').textContent = u.email || ''; }
    fill();
    showPaused();
    renderThemes(); renderShow();
    document.querySelectorAll('#setDlg details').forEach((d) => { d.open = false; });
  }
  // 相片水印用。攞唔到就唔准上載，唔可以印錯或者漏印
  async function memberNo() {
    if (!info.no) await load();
    if (!info.no) throw new Error('no member number');
    return info.no;
  }
  const showNo = () => { $('#setNo').textContent = info.no ? 'M' + info.no : '…'; };
  function open() {
    render(); showNo();
    $('#setDlg').showModal(); $('#setDlg').scrollTop = 0;
    load().then(() => { fill(); showNo(); }).catch(() => toast(T('載入唔到會員資料，請再試')));
  }
  // 回報問題。由出錯視窗入嚟：幫手填埋錯誤內容
  function report(text) { $('#fbText').value = text; $('#fbDlg').showModal(); if (!text) $('#fbText').focus(); }
  function init() {
    $('#setBtn').addEventListener('click', open);
    $('#setClose').addEventListener('click', () => $('#setDlg').close());
    $('#setFb').addEventListener('click', () => report(''));
    $('#fbClose').addEventListener('click', () => $('#fbDlg').close());
    $('#setLogin').addEventListener('click', () => { $('#setDlg').close(); Auth.open(); });
    $('#themes').addEventListener('click', (e) => { const b = e.target.closest('[data-pick-theme]'); if (b) { Theme.set(b.dataset.pickTheme); renderThemes(); } });
    const on = (el, fn) => $(el).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) fn(b); });
    on('#setLang', (b) => { if (b.dataset.v !== UI) $('#uiLang').click(); });
    $('#setCur').addEventListener('change', (e) => Cur.set(e.target.value));
    on('#setSize', (b) => { Theme.setSize(b.dataset.v); renderShow(); });
    on('#setGames', (b) => {
      const g = b.dataset.v; games = games.includes(g) ? games.filter((x) => x !== g) : [...games, g];
      localStorage.setItem('hr_games', JSON.stringify(games)); b.setAttribute('aria-pressed', games.includes(g)); b.classList.toggle('on', games.includes(g));
    });
    // 改咗遊戲：收起設定先重新整理，咁樣可以一次過揀幾隻
    $('#setDlg').addEventListener('close', () => { if (games.join() !== MY_GAMES.join()) setTimeout(() => location.reload(), 80); });
    $('#setPaused').addEventListener('change', (e) => setPaused(e.target.checked));
    $('#mkResume')?.addEventListener('click', () => setPaused(false));
    const sendMail = async (to, b) => {
      b.disabled = true;
      try { const old = Auth.user().email; await Auth.setEmail(to); $('#mailForm').reset(); mailStep({ old, to, done: false }); toast(T('已經寄咗去新舊兩個電郵，請用最新嗰封信嘅數字')); }
      catch (err) { oops(T('寄唔到信'), err); } finally { b.disabled = false; }
    };
    $('#mailForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#mailNew').value.trim(), b = $('#mailGo');
      if (v.toLowerCase() === (Auth.user()?.email || '').toLowerCase()) return toast(T('新電郵同而家嘅一樣'));
      sendMail(v, b);
    });
    $('#mailCodeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = Auth.digits($('#mailOld').value), n = Auth.digits($('#mailTo').value), b = $('#mailOk');
      if (a.length < 6 || n.length < 6) return toast(T('請輸入兩封信入面嘅數字'));
      b.disabled = true;
      try {
        if (!mail.done) { await Auth.confirmEmail(mail.old, a); mail.done = true; }
        await Auth.confirmEmail(mail.to, n);
        mailStep(null); render(); toast(T('電郵已改做 {e}', { e: Auth.user().email }));
      } catch (err) { oops(err.code === 'otp_expired' ? T(mail.done ? '新電郵嗰串數字唔啱' : '舊電郵嗰串數字唔啱') : T('改唔到電郵'), err); }
      finally { b.disabled = false; }
    });
    $('#mailAgain').addEventListener('click', (e) => sendMail(mail.to, e.currentTarget));
    $('#mailBack').addEventListener('click', () => mailStep(null));
    $('#blockBox').addEventListener('toggle', () => { if ($('#blockBox').open) renderBlocks(); });
    on('#blockList', async (b) => {
      b.disabled = true;
      try { await Chat.rpc('chat_block', { p_chat: b.dataset.unblock, p_on: false }); toast(T('已解除封鎖')); Chat.refresh().catch(() => {}); await renderBlocks(); }
      catch (err) { oops(T('操作唔成功'), err); b.disabled = false; }
    });
    $('#setOthers').addEventListener('click', async (e) => {
      if (!confirm(T('登出所有其他裝置？呢部機會繼續登入。'))) return;
      const b = e.target; b.disabled = true;
      try { await Auth.signOutOthers(); toast(T('其他裝置已經登出，最遲一個鐘內生效')); }
      catch (err) { oops(T('操作唔成功'), err); } finally { b.disabled = false; }
    });
    $('#fbForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = $('#fbSend'); b.disabled = true;
      try {
        await Chat.rpc('send_feedback', { p_body: $('#fbText').value, p_page: location.pathname, p_device: `${innerWidth}×${innerHeight} ${UI} ${navigator.userAgent}` }, true);
        $('#fbForm').reset(); $('#fbDlg').close(); toast(T('多謝回報，我哋收到喇'));
      } catch (err) { oops(T('傳送唔到'), err); } finally { b.disabled = false; }
    });
    $('#infoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(F.map(([s, k]) => [k, $(s).value.trim()]));
      if (v.phone && !/^(?=(.*\d){8})[0-9+ ()-]{8,20}$/.test(v.phone)) return toast(T('手機號碼最少要 8 個數字'));
      const b = $('#infoSave'); b.disabled = true;
      try {
        await Chat.rpc('save_my_info', { p_nickname: v.nickname, p_phone: v.phone, p_area: v.area });
        info = { ...info, ...v }; toast(T('已儲存會員資料'));
      } catch (err) { oops(T('儲存唔到'), err); } finally { b.disabled = false; }
    });
    $('#dataGet').addEventListener('click', async () => {
      try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await Chat.rpc('my_export'), null, 2)], { type: 'application/json' })); a.download = 'my-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
      catch (err) { oops(T('操作唔成功'), err); }
    });
    $('#delForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!confirm(T('真係要刪除帳戶？帖子、私訊、購物車、卡冊、收藏、牌組同評價會即刻冇晒，救唔返。'))) return;
      const b = $('#delGo'); b.disabled = true;
      try {
        const photos = ((await Chat.rpc('my_export')).listings || []).flatMap((l) => l.photos || []);
        if (!(await Chat.rpc('delete_my_account', { p_password: $('#delPw').value }))) return toast(T('密碼唔啱'));
        for (let i = 0; i < photos.length; i += 100) await Auth.deletePhotos(photos.slice(i, i + 100)); // 一定要核對咗密碼先刪
        ['hr_session', 'hr_cart', 'hr_cart_base', 'hr_owned', 'hr_owned_base', 'hr_contact', 'hr_mykeys'].forEach((k) => localStorage.removeItem(k));
        alert(T('帳戶已經刪除。')); location.reload();
      } catch (err) { oops(T('操作唔成功'), err); } finally { b.disabled = false; $('#delPw').value = ''; }
    });
    let uid = Auth.user()?.id;
    Auth.onChange((u) => {
      if (!u) mailStep(null); // 唔好留低上一個人嘅電郵
      if (u?.id === uid) return;
      uid = u?.id; info = {}; showPaused();
      load().catch(() => {});
    });
    load().catch(() => {});
  }
  return { init, open, report, memberNo, info: () => info };
})();
