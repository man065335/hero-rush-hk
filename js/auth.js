'use strict';
// 登入（Supabase Auth，直接用佢嘅 REST API，唔使額外載入程式庫）。
// 兩種登入：
//   * 登入 ID + 密碼：註冊要填登入 ID、密碼、電郵，Supabase 寄確認碼，輸入咗先完成註冊（要開「Confirm email」）。
//     登入時輸入 ID：先 call login_email()（資料庫核對密碼，啱先回傳電郵），再用電郵 + 密碼登入。見 supabase/login-id.sql。
//   * 電郵登入碼：輸入電郵 → 收信 → 輸入信入面嘅數字就登入咗。
// 所有信都淨係得數字、冇連結：Hotmail／Outlook 會擋有 supabase.co 連結嘅信，又會自己開咗條連結令佢失效。信嘅內容喺 supabase/emails/。
// Google 登入要喺 Supabase 開咗先會顯示。
// 登入資料（access／refresh token）只存喺呢部機嘅瀏覽器。

const Auth = (() => {
  const cfg = window.HR_CONFIG || {};
  const ON = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const BASE = `${cfg.supabaseUrl}/auth/v1`;
  const STORE = 'hr_session';
  const ID_RE = /^[a-z0-9_]{3,20}$/;
  const PW_MIN = 8;
  async function rpc(fn, body) {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error(j?.message === 'too many attempts' ? T('試錯太多次，請 15 分鐘後再試') : j?.message || res.statusText);
    return j;
  }
  const ERR = { invalid_credentials: '登入 ID 或密碼唔啱', user_already_exists: '呢個電郵已經註冊咗', email_exists: '呢個電郵已經註冊咗', otp_expired: '數字唔啱或者過咗期。請用最新嗰封信嘅數字，或者撳「再寄一次」。', email_address_invalid: '電郵地址唔啱', weak_password: '密碼太弱，請用最少 8 個字', same_password: '新密碼同舊密碼一樣', over_request_rate_limit: '試得太多次，請等一陣再試', over_email_send_rate_limit: '寄信次數到咗上限，請過一個鐘再試', email_address_not_authorized: '寄信服務未開通俾呢個電郵地址，請用「設定 → 回報問題」通知我哋' };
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
    const wait = /after (\d+) second/.exec(j?.msg || '')?.[1]; // 同一個電郵一分鐘先可以寄一次
    if (!res.ok) throw Object.assign(new Error((wait ? T('請等 {n} 秒先再寄', { n: wait }) : T(ERR[j?.error_code] || '')) || j?.msg || j?.error_description || j?.message || res.statusText), { code: j?.error_code });
    return j;
  }
  function save(s) {
    session = s;
    if (s) { localStorage.setItem(STORE, JSON.stringify(s)); setPend(null); } else localStorage.removeItem(STORE);
    renderBtn();
    listeners.forEach((f) => f(user()));
  }
  const toSession = (j, u) => ({
    access_token: j.access_token, refresh_token: j.refresh_token,
    expires_at: Number(j.expires_at) || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600),
    user: u || (j.user ? userOf(j.user) : null),
  });
  // 顯示名：登入 ID；電郵帳戶就用電郵 @ 前面
  const userOf = (u) => ({ id: u.id, email: u.email, name: u.user_metadata?.login_id || (u.email || '').split('@')[0] });

  // 由登入連結返嚟：網址 # 後面帶住 access_token（或者錯誤訊息）
  async function fromLink() {
    const h = new URLSearchParams(location.hash.slice(1));
    // 改電郵：新舊兩個電郵都要撳確認信，撳咗第一封返嚟淨係得 message
    if (/confirm link sent to the other email/i.test(h.get('message') || '')) {
      history.replaceState(null, '', location.pathname + location.search);
      return oops(T('改電郵仲差一步'), T('呢個電郵確認咗。請再撳寄去另一個電郵嗰封確認信，兩封都撳咗先會改。'));
    }
    if (!h.get('access_token') && !h.get('error_description')) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (h.get('error_description')) return oops(T('登入唔到'), h.get('error_description'));
    try {
      const u = await call('/user', { token: h.get('access_token') });
      save(toSession(Object.fromEntries(h), userOf(u)));
      toast(T(h.get('type') === 'email_change' ? '電郵已改做 {e}' : '已登入：{e}', { e: u.email }));
    } catch (e) { oops(T('登入唔到'), e); }
  }

  async function refresh() {
    try { save(toSession(await call('/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) }))); }
    catch { save(null); toast(T('登入已過期，請重新登入')); }
  }
  // 有效嘅 access token；就快過期就先更新。未登入 = null
  async function token() {
    if (!session) return null;
    if (session.expires_at - 60 < Date.now() / 1000) await (refreshing ||= refresh().finally(() => { refreshing = null; }));
    return session?.access_token || null;
  }
  const user = () => session?.user || null;

  // 等緊用戶輸入確認碼：{ email, id（註冊時填嘅登入 ID）, up（註冊未完成）, msg }。
  // 存喺 sessionStorage：手機轉去睇信再返嚟，頁面重新載入咗都接得返；登入咗、收咗個分頁就冇
  let pend = null;
  function setPend(p) {
    pend = p;
    if (p) sessionStorage.setItem('hr_code', JSON.stringify(p)); else sessionStorage.removeItem('hr_code');
  }
  const sendCode = (email, up) => (up
    ? call('/resend', { method: 'POST', body: JSON.stringify({ type: 'signup', email }) })
    : call(`/otp?redirect_to=${encodeURIComponent(back())}`, { method: 'POST', body: JSON.stringify({ email, create_user: true }) }));
  const verify = async (email, token) => save(toSession(await call('/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email, token }) })));
  // 註冊：寄確認碼。回傳 true = 要等用戶輸入確認碼
  async function signUp(id, pw, email) {
    if (!(await rpc('login_id_available', { p_id: id }))) throw new Error(T('呢個登入 ID 已經有人用。如果係你啱啱註冊嘅，去「登入」輸入返 ID 同密碼，就可以攞過確認碼。'));
    const j = await call(`/signup?redirect_to=${encodeURIComponent(back())}`, { method: 'POST', body: JSON.stringify({ email, password: pw, data: { login_id: id } }) });
    if (j?.access_token) save(toSession(j)); // Supabase 冇開電郵確認嘅情況
    return !j?.access_token;
  }
  // 登入：有 @ 就當電郵；否則用登入 ID 搵返電郵（密碼唔啱會回傳 null）
  async function signIn(id, pw) {
    const email = id.includes('@') ? id : await rpc('login_email', { p_id: id, p_password: pw });
    if (!email) throw new Error(T('登入 ID 或密碼唔啱'));
    try { save(toSession(await call('/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: pw }) }))); }
    catch (e) { throw Object.assign(e, { email }); } // 未確認電郵：對話框要知寄去邊
  }
  async function setPassword(pw) {
    await call('/user', { method: 'PUT', token: await token(), body: JSON.stringify({ password: pw }) });
  }
  // 改電郵：新舊兩個電郵會各自收到一串數字，兩串都啱先會改（Supabase「Secure email change」）
  async function setEmail(email) {
    await call(`/user?redirect_to=${encodeURIComponent(back())}`, { method: 'PUT', token: await token(), body: JSON.stringify({ email }) });
  }
  // 核對其中一串數字。頭一串啱咗淨係得一句說話，兩串都啱先會有新嘅登入資料
  async function confirmEmail(email, token) {
    const j = await call('/verify', { method: 'POST', body: JSON.stringify({ type: 'email_change', email, token }) });
    if (j?.access_token) save(toSession(j));
  }
  const digits = (s) => s.normalize('NFKC').replace(/\D/g, ''); // 全形數字、空格都得
  // 登出其他裝置。佢哋手上嘅短期憑證最多仲用到一個鐘，之後就要重新登入
  const signOutOthers = async () => call('/logout?scope=others', { method: 'POST', token: await token() });
  // 刪走自己上載嘅相（落架、刪除帳戶）
  async function deletePhotos(paths) {
    await fetch(`${cfg.supabaseUrl}/storage/v1/object/listing-photos`, { method: 'DELETE', headers: headers(await token()), body: JSON.stringify({ prefixes: paths }) }).catch(() => {});
  }
  async function signOut() {
    if (typeof Cart !== 'undefined') await Promise.all([Cart, Owned, Watched, Decks].map((x) => x.leave()));
    const tok = session?.access_token;
    save(null);
    if (tok) call('/logout?scope=local', { method: 'POST', token: tok }).catch(() => {}); // 唔寫 scope 會連其他裝置一齊登出
    toast(T('已登出'));
  }

  // ---------- UI ----------
  function renderBtn() {
    const b = $('#authBtn');
    if (!b) return;
    b.hidden = !ON;
    const u = user();
    const nm = u ? u.name || (u.email || '').split('@')[0] : '';
    b.textContent = u ? nm : T('登入'); // 太長由 CSS 收做「…」
    b.title = u ? nm : T('登入');
    b.classList.toggle('on', !!u);
  }
  // why：點解要登入（例如「放帖要先登入」），會顯示喺對話框頂
  function open(why = '') {
    if (user()) return Settings.open(); // 登入咗：會員資料喺設定
    $('#authWhy').textContent = why;
    $('#authWhy').hidden = !why;
    setMode('in');
    $('#authGoogle').hidden = !google;
    showCode();
    $('#authDlg').showModal();
  }
  // 有嘢等緊確認就出輸入確認碼嗰版，否則出登入／註冊
  function showCode() {
    $('#authIn').hidden = !!pend; $('#authCodeForm').hidden = !pend;
    if (pend) $('#authCodeMsg').textContent = pend.msg;
  }
  function askCode(p) { setPend(p); $('#authCodeForm').reset(); showCode(); $('#authCode').focus(); }
  let until = 0, timer;
  function coolDown() { // 寄完要等一分鐘先可以再寄
    until = Date.now() + 60e3;
    clearInterval(timer);
    const f = () => {
      const n = Math.ceil((until - Date.now()) / 1000), b = $('#authResend');
      b.disabled = n > 0; b.textContent = n > 0 ? T('再寄一次（{n}）', { n }) : T('再寄一次');
      if (n <= 0) clearInterval(timer);
    };
    timer = setInterval(f, 1000); f();
  }
  let mode = 'in';
  function setMode(m) {
    mode = m;
    document.querySelectorAll('[data-auth-mode]').forEach((b) => b.classList.toggle('on', b.dataset.authMode === m));
    $('#authIdT').textContent = T(m === 'up' ? '登入 ID（3–20 個細楷英文、數字或 _）' : '登入 ID 或電郵');
    document.querySelectorAll('.authUpOnly').forEach((x) => { x.hidden = m !== 'up'; });
    $('#authPw2').required = $('#authRegEmail').required = m === 'up';
    $('#authPw').autocomplete = m === 'up' ? 'new-password' : 'current-password';
    $('#authPwSubmit').textContent = T(m === 'up' ? '註冊' : '登入');
  }
  function bind() {
    document.querySelectorAll('[data-auth-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.authMode)));
    $('#authPwForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('#authId').value.trim().toLowerCase(), pw = $('#authPw').value;
      const email = $('#authRegEmail').value.trim();
      if (mode === 'up') {
        if (!ID_RE.test(id)) return toast(T('登入 ID 要 3–20 個字，只可以用細楷英文、數字同 _'));
        if (pw.length < PW_MIN) return toast(T('密碼最少 {n} 個字', { n: PW_MIN }));
        if (pw !== $('#authPw2').value) return toast(T('兩次輸入嘅密碼唔一樣'));
      }
      const btn = $('#authPwSubmit'); btn.disabled = true;
      try {
        if (mode === 'up' && (await signUp(id, pw, email))) {
          $('#authPwForm').reset(); coolDown();
          return askCode({ email, id, up: true, msg: T('確認碼已經寄咗去 {e}，輸入信入面嗰串數字就完成註冊。如果呢個電郵之前註冊過，唔會再收到信，直接登入就得。', { e: email }) });
        }
        if (mode === 'in') await signIn(id, pw);
        $('#authPwForm').reset();
        $('#authDlg').close();
        toast(T(mode === 'up' ? '註冊成功，已登入：{e}' : '已登入：{e}', { e: user().name }));
      } catch (err) {
        if (err.code === 'email_not_confirmed') return askCode({ email: err.email, up: true, msg: T('呢個帳戶仲未確認電郵。輸入寄咗去 {e} 嗰串數字；搵唔到封信或者過咗一個鐘，就撳「再寄一次」。', { e: err.email }) });
        oops(T(mode === 'up' ? '註冊唔到' : '登入唔到'), err);
      }
      finally { btn.disabled = false; }
    });
    $('#authSetPwForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = $('#authNewPw').value;
      if (pw.length < PW_MIN) return toast(T('密碼最少 {n} 個字', { n: PW_MIN }));
      if (pw !== $('#authNewPw2').value) return toast(T('兩次輸入嘅密碼唔一樣'));
      try { await setPassword(pw); $('#authSetPwForm').reset(); toast(T('密碼已更新')); }
      catch (err) { oops(T('改唔到密碼'), err); }
    });
    $('#authBtn').addEventListener('click', () => open());
    $('#authClose').addEventListener('click', () => $('#authDlg').close());
    $('#authSignOut').addEventListener('click', async () => { await signOut(); $('#setDlg').close(); });
    $('#authGoogle').addEventListener('click', () => { location.href = `${BASE}/authorize?provider=google&redirect_to=${encodeURIComponent(back())}`; });
    $('#authForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('#authEmail').value.trim();
      const btn = $('#authSend'); btn.disabled = true;
      try {
        await sendCode(email); coolDown();
        askCode({ email, msg: T('登入碼已經寄咗去 {e}，輸入信入面嗰串數字就登入到。', { e: email }) });
      } catch (err) { oops(T('寄唔到信'), err); }
      finally { btn.disabled = false; }
    });
    $('#authCodeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = digits($('#authCode').value), p = pend;
      if (code.length < 6) return toast(T('請輸入信入面嗰串數字'));
      const btn = $('#authCodeGo'); btn.disabled = true;
      try {
        await verify(p.email, code);
        $('#authDlg').close();
        // 呢個電郵之前註冊過但未確認：Supabase 沿用第一次嘅登入 ID 同密碼，唔講用戶下次會登入唔到
        if (p.id && p.id !== user().name) oops(T('註冊成功'), T('呢個電郵之前註冊過，所以今次填嘅登入 ID 同密碼冇用到。你而家登入緊「{a}」，想改密碼可以去「設定」。', { a: user().name }));
        else toast(T(p.up ? '註冊成功，已登入：{e}' : '已登入：{e}', { e: user().name }));
      } catch (err) { oops(T('確認唔到'), err); }
      finally { btn.disabled = false; }
    });
    $('#authResend').addEventListener('click', async () => {
      $('#authResend').disabled = true;
      try { await sendCode(pend.email, pend.up); coolDown(); toast(T('已經再寄咗一次，請用最新嗰封信嘅數字')); }
      catch (err) { $('#authResend').disabled = false; oops(T('寄唔到信'), err); }
    });
    $('#authCodeBack').addEventListener('click', () => { setPend(null); showCode(); });
  }

  async function init() {
    if (!ON) { renderBtn(); return; }
    try { session = JSON.parse(localStorage.getItem(STORE)) || null; } catch { session = null; }
    try { pend = JSON.parse(sessionStorage.getItem('hr_code')); } catch {}
    bind();
    renderBtn();
    await fromLink();
    // Google 登入：Supabase 開咗先顯示個掣
    call('/settings').then((s) => { google = !!s?.external?.google; }).catch(() => {});
  }

  return { init, token, user, open, setEmail, confirmEmail, digits, signOutOthers, deletePhotos, onChange: (f) => listeners.push(f), get on() { return ON; } };
})();
