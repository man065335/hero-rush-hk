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
  // 相片水印用。攞唔到就唔准上載，唔可以印錯或者漏印
  async function memberNo() {
    if (!info.no) await load();
    if (!info.no) throw new Error('no member number');
    return info.no;
  }
  const showNo = () => { $('#setNo').textContent = info.no ? 'M' + info.no : '…'; };
  function open() {
    render(); showNo();
    $('#setDlg').showModal();
    load().then(() => { fill(); showNo(); }).catch(() => toast(T('載入唔到會員資料，請再試')));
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
        info = { ...info, ...v }; toast(T('已儲存會員資料'));
      } catch (err) { toast(T('儲存唔到：') + err.message); } finally { b.disabled = false; }
    });
    $('#dataGet').addEventListener('click', async () => {
      try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await Chat.rpc('my_export'), null, 2)], { type: 'application/json' })); a.download = 'my-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
      catch (err) { toast(err.message); }
    });
    $('#delForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!confirm(T('真係要刪除帳戶？帖子、私訊、購物車、卡冊同評價會即刻冇晒，救唔返。'))) return;
      const b = $('#delGo'); b.disabled = true;
      try {
        const photos = ((await Chat.rpc('my_export')).listings || []).flatMap((l) => l.photos || []);
        if (!(await Chat.rpc('delete_my_account', { p_password: $('#delPw').value }))) return toast(T('密碼唔啱'));
        for (let i = 0; i < photos.length; i += 100) await Market.dropPhotos({ id: '', mine: true, photos: photos.slice(i, i + 100) }, true); // 一定要核對咗密碼先刪
        ['hr_session', 'hr_cart', 'hr_cart_base', 'hr_owned', 'hr_owned_base', 'hr_contact', 'hr_mykeys'].forEach((k) => localStorage.removeItem(k));
        alert(T('帳戶已經刪除。')); location.reload();
      } catch (err) { toast(err.message); } finally { b.disabled = false; $('#delPw').value = ''; }
    });
    let uid = Auth.user()?.id;
    Auth.onChange((u) => {
      if (u?.id === uid) return;
      uid = u?.id; info = {};
      load().catch(() => {});
    });
    load().catch(() => {});
  }
  return { init, open, memberNo, info: () => info };
})();
