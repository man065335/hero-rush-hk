'use strict';
// 登入（Supabase Auth，直接用佢嘅 REST API，唔使額外載入程式庫）。
// 電郵登入連結：輸入電郵 → 收信撳連結 → 返嚟網站就登入咗。Google 登入要喺 Supabase 開咗先會顯示。
// 登入資料（access／refresh token）只存喺呢部機嘅瀏覽器。

const Auth = (() => {
  const cfg = window.HR_CONFIG || {};
  const ON = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const BASE = `${cfg.supabaseUrl}/auth/v1`;
  const STORE = 'hr_session';
  let session = null; // { access_token, refresh_token, expires_at, user: { id, email } }
  let refreshing = null;
  let google = false;
  const listeners = [];

  const headers = (tok) => ({ apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) });
  const back = () => location.origin + location.pathname; // 登入完返嚟同一頁
  async function call(path, opt = {}) {
    const res = await fetch(BASE + path, { ...opt, headers: headers(opt.token) });
    const text = await res.text();
    let j = null; try { j = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) throw new Error(j?.msg || j?.error_description || j?.message || res.statusText);
    return j;
  }
  function save(s) {
    session = s;
    if (s) localStorage.setItem(STORE, JSON.stringify(s)); else localStorage.removeItem(STORE);
    renderBtn();
    listeners.forEach((f) => f(user()));
  }
  const toSession = (j, u) => ({
    access_token: j.access_token, refresh_token: j.refresh_token,
    expires_at: Number(j.expires_at) || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600),
    user: u || (j.user ? { id: j.user.id, email: j.user.email } : null),
  });

  // 由登入連結返嚟：網址 # 後面帶住 access_token（或者錯誤訊息）
  async function fromLink() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.get('access_token') && !h.get('error_description')) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (h.get('error_description')) return toast(T('登入失敗：') + h.get('error_description'));
    try {
      const u = await call('/user', { token: h.get('access_token') });
      save(toSession(Object.fromEntries(h), { id: u.id, email: u.email }));
      toast(T('已登入：{e}', { e: u.email }));
    } catch (e) { toast(T('登入失敗：') + e.message); }
  }

  async function refresh() {
    try { save(toSession(await call('/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) }), session.user)); }
    catch { save(null); toast(T('登入已過期，請重新登入')); }
  }
  // 有效嘅 access token；就快過期就先更新。未登入 = null
  async function token() {
    if (!session) return null;
    if (session.expires_at - 60 < Date.now() / 1000) await (refreshing ||= refresh().finally(() => { refreshing = null; }));
    return session?.access_token || null;
  }
  const user = () => session?.user || null;

  async function sendLink(email) {
    await call(`/otp?redirect_to=${encodeURIComponent(back())}`, { method: 'POST', body: JSON.stringify({ email, create_user: true }) });
  }
  async function signOut() {
    const tok = session?.access_token;
    save(null);
    if (tok) call('/logout', { method: 'POST', token: tok }).catch(() => {});
    toast(T('已登出'));
  }

  // ---------- UI ----------
  function renderBtn() {
    const b = $('#authBtn');
    if (!b) return;
    b.hidden = !ON;
    const u = user();
    b.textContent = u ? u.email.split('@')[0].slice(0, 12) : T('登入');
    b.title = u ? u.email : T('登入');
    b.classList.toggle('on', !!u);
  }
  // why：點解要登入（例如「放帖要先登入」），會顯示喺對話框頂
  function open(why = '') {
    const u = user();
    $('#authWhy').textContent = why;
    $('#authWhy').hidden = !why;
    $('#authOut').hidden = !u;
    $('#authIn').hidden = !!u;
    if (u) $('#authEmailShow').textContent = u.email;
    $('#authGoogle').hidden = !google;
    $('#authSent').hidden = true;
    $('#authDlg').showModal();
  }
  function bind() {
    $('#authBtn').addEventListener('click', () => open());
    $('#authClose').addEventListener('click', () => $('#authDlg').close());
    $('#authSignOut').addEventListener('click', async () => { await signOut(); $('#authDlg').close(); });
    $('#authGoogle').addEventListener('click', () => { location.href = `${BASE}/authorize?provider=google&redirect_to=${encodeURIComponent(back())}`; });
    $('#authForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('#authEmail').value.trim();
      const btn = $('#authSend'); btn.disabled = true;
      try {
        await sendLink(email);
        $('#authSent').textContent = T('登入連結已經寄咗去 {e}，請喺同一部機撳信入面嘅連結（可能喺垃圾郵件）。', { e: email });
        $('#authSent').hidden = false;
      } catch (err) { toast(T('寄唔到登入連結：') + err.message); }
      finally { btn.disabled = false; }
    });
  }

  async function init() {
    if (!ON) { renderBtn(); return; }
    try { session = JSON.parse(localStorage.getItem(STORE)) || null; } catch { session = null; }
    bind();
    renderBtn();
    await fromLink();
    // Google 登入：Supabase 開咗先顯示個掣
    call('/settings').then((s) => { google = !!s?.external?.google; }).catch(() => {});
  }

  return { init, token, user, open, onChange: (f) => listeners.push(f), get on() { return ON; } };
})();
