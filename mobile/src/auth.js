// 登入（Supabase Auth REST API，同網站 js/auth.js 一樣）。登入資料加密存喺手機（SecureStore）。
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SITE, SUPABASE_KEY, SUPABASE_URL } from './config';
import { emit } from './store';
import { toast } from './toast';

const box = Platform.OS === 'web'
  ? { get: () => AsyncStorage.getItem('session'), set: (v) => AsyncStorage.setItem('session', v), del: () => AsyncStorage.removeItem('session') }
  : { get: () => SecureStore.getItemAsync('session'), set: (v) => SecureStore.setItemAsync('session', v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }), del: () => SecureStore.deleteItemAsync('session') };
const ERR = { invalid_credentials: '登入 ID 或密碼唔啱', user_already_exists: '呢個電郵已經註冊咗', email_exists: '呢個電郵已經註冊咗', email_not_confirmed: '電郵未確認：請先撳確認信入面嘅連結', email_address_invalid: '電郵地址唔啱', weak_password: '密碼太弱，請用最少 8 個字', same_password: '新密碼同舊密碼一樣', reauthentication_needed: '登入咗太耐，請登出再登入先改', over_request_rate_limit: '試得太多次，請等一陣再試', over_email_send_rate_limit: '寄信太多次，請等一陣再試' };
let session = null, refreshing = null;
const listeners = [];
export const onAuth = (f) => listeners.push(f);
const beforeOut = [];
export const onSignOut = (f) => beforeOut.push(f); // 登出之前要做完嘅嘢（購物車、卡冊同步）
export const user = () => session?.user || null;

const headers = (tok) => ({ apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) });
async function call(url, body, tok, method = 'POST') {
  const res = await fetch(SUPABASE_URL + url, { method, headers: headers(tok), body: JSON.stringify(body || {}) });
  const text = await res.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const e = new Error(j?.message === 'too many attempts' ? '試錯太多次，請 15 分鐘後再試' : ERR[j?.error_code] || j?.msg || j?.error_description || j?.message || `HTTP ${res.status}`);
    e.status = res.status; throw e;
  }
  return j;
}
async function save(s) {
  const changed = session?.user?.id !== s?.user?.id;
  session = s;
  emit();
  try { await (s ? box.set(JSON.stringify(s)) : box.del()); } catch {}
  if (changed) listeners.forEach((f) => f());
}
const toSession = (j) => ({
  access_token: j.access_token, refresh_token: j.refresh_token,
  expires_at: Number(j.expires_at) || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600),
  user: { id: j.user.id, email: j.user.email, name: j.user.user_metadata?.login_id || (j.user.email || '').split('@')[0] },
});
export async function initAuth() {
  try { session = JSON.parse(await box.get()) || null; } catch { session = null; }
  if (session) emit();
}
// iPhone 鎖住嗰陣，系統可能喺背景開咗個 App（查價）而讀唔到登入資料；用戶返嚟再讀一次，唔好當佢登出咗
AppState.addEventListener('change', async (s) => { if (s === 'active' && !session) { await initAuth(); if (session) listeners.forEach((f) => f()); } });
async function refresh() {
  try { await save(toSession(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }))); }
  catch (e) {
    if (!e.status || e.status >= 500 || e.status === 429) throw new Error('連唔到伺服器，請檢查網絡'); // 冇網絡唔好踢用戶出去
    await save(null); toast('登入已過期，請重新登入');
  }
}
export async function token() {
  if (!session) return null;
  if (session.expires_at - 60 < Date.now() / 1000) await (refreshing ||= refresh().finally(() => { refreshing = null; }));
  return session?.access_token || null;
}
export async function signIn(id, pw) {
  const email = id.includes('@') ? id : await call('/rest/v1/rpc/login_email', { p_id: id, p_password: pw });
  if (!email) throw new Error('登入 ID 或密碼唔啱');
  await save(toSession(await call('/auth/v1/token?grant_type=password', { email, password: pw })));
}
// 註冊：Supabase 寄確認信；撳信入面連結（會開網站）之後就可以返 App 登入。回傳 true = 要等確認信
export async function signUp(id, pw, email) {
  if (!/^[a-z0-9_]{3,20}$/.test(id)) throw new Error('登入 ID 要 3–20 個字，只可以用細楷英文、數字同 _');
  if (pw.length < 8) throw new Error('密碼最少 8 個字');
  if (!(await call('/rest/v1/rpc/login_id_available', { p_id: id }))) throw new Error('呢個登入 ID 已經有人用');
  const j = await call(`/auth/v1/signup?redirect_to=${encodeURIComponent(SITE + '/hero-rush/')}`, { email, password: pw, data: { login_id: id } });
  if (j?.access_token) await save(toSession(j));
  return !j?.access_token;
}
export const setPassword = async (password) => call('/auth/v1/user', { password }, await token(), 'PUT');
// 改電郵：新舊兩個電郵都會收到確認信，兩封都撳咗先會改（同網站一樣）
export const setEmail = async (email) => call(`/auth/v1/user?redirect_to=${encodeURIComponent(SITE + '/hero-rush/')}`, { email }, await token(), 'PUT');
// 登出其他裝置。佢哋手上嘅短期憑證最多仲用到一個鐘，之後就要重新登入
export const signOutOthers = async () => call('/auth/v1/logout?scope=others', {}, await token());
export async function signOut(gone) { // gone：帳戶已經刪除，唔好再同步
  if (!gone) await Promise.all(beforeOut.map((f) => f()));
  const tok = session?.access_token;
  await save(null);
  if (tok) call('/auth/v1/logout?scope=local', {}, tok).catch(() => {});
}
