'use strict';
// 設定：背景色、會員資料、改密碼、登入登出。會員資料只有自己睇到（資料庫：supabase/messages.sql）。
const Settings = (() => {
  let info = {}; // { nickname, phone, area }
  const F = [['#meNick', 'nickname'], ['#mePhone', 'phone'], ['#meArea', 'area']];
  const fill = () => F.forEach(([s, k]) => { $(s).value = info[k] || ''; });
  async function load() {
    const uid = Auth.user()?.id;
    if (!uid) return;
    const r = await Chat.rpc('my_info');
    if (Auth.user()?.id === uid) info = r;
  }
  function renderThemes() {
    $('#themes').innerHTML = Theme.LIST.map(([v, t]) => `<button type="button" data-pick-theme="${v}" aria-pressed="${v === Theme.get()}"><i data-theme="${Theme.real(v)}" data-noi18n>Aa<b>$</b></i>${T(t)}</button>`).join('');
  }
  function render() {
    const u = Auth.user();
    $('#setIn').hidden = !!u;
    $('#setOut').hidden = !u;
    $('#setMember').hidden = !Auth.on;
    if (u) { $('#authEmailShow').textContent = u.name; $('#setEmail').textContent = u.email || ''; }
    fill();
    renderThemes();
  }
  function open() {
    render();
    $('#setDlg').showModal();
    load().then(fill).catch(() => toast(T('載入唔到會員資料，請再試')));
  }
  function init() {
    $('#setBtn').addEventListener('click', open);
    $('#setClose').addEventListener('click', () => $('#setDlg').close());
    $('#setLogin').addEventListener('click', () => { $('#setDlg').close(); Auth.open(); });
    $('#themes').addEventListener('click', (e) => { const b = e.target.closest('[data-pick-theme]'); if (b) { Theme.set(b.dataset.pickTheme); renderThemes(); } });
    $('#infoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(F.map(([s, k]) => [k, $(s).value.trim()]));
      if (v.phone && !/^(?=(.*\d){8})[0-9+ ()-]{8,20}$/.test(v.phone)) return toast(T('手機號碼最少要 8 個數字'));
      const b = $('#infoSave'); b.disabled = true;
      try {
        await Chat.rpc('save_my_info', { p_nickname: v.nickname, p_phone: v.phone, p_area: v.area });
        info = v; toast(T('已儲存會員資料'));
      } catch (err) { toast(T('儲存唔到：') + err.message); } finally { b.disabled = false; }
    });
    let uid = Auth.user()?.id;
    Auth.onChange((u) => {
      if (u?.id === uid) return;
      uid = u?.id; info = {};
      load().catch(() => {});
    });
    load().catch(() => {});
  }
  return { init, open, info: () => info };
})();
