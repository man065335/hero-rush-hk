// 交易區（同網站 js/market.js 用同一個資料庫）
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { File, UploadType } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { card, emit, gameData, onGameLoaded, qtyOf, read, S, save } from './store';
import { onAuth, token, user } from './auth';
import { humanToken } from './human';
import { stampPhoto } from './stamp';

export const COND = { mint: '美品', offcenter: '有大細邊', binder: '入簿品', new: '全新', near: '近全新', played: '有使用痕跡' }; // 後三個淨係舊帖先有
export const NEED_PHOTO = ['mint', 'offcenter']; // 呢兩種卡況一定要放相（資料庫 condition.sql 都會查）
export const CONTACT = { whatsapp: 'WhatsApp', ig: 'Instagram', fb: 'Facebook', telegram: 'Telegram', other: '其他', dm: '只用站內私訊' };
const MSG = {
  'no owner': '呢個帖已經落架，私訊唔到', 'own listing': '呢個係你自己嘅帖', 'too many messages': '傳得太密，請等一陣再試', blocked: '呢個對話已經封鎖，傳唔到訊息', 'bad message': '訊息要有內容，最多 1000 字',
  'too many contacts': '今日睇得太多聯絡方法，請聽日再試，或者用站內私訊', 'too many reports': '今日檢舉得太多，請聽日再試',
  'captcha failed': '真人驗證失敗，請重新再試', 'bad photos': '相片上載唔完整，請再試', 'login required': '請先登入', 'too many posts, try later': '放帖太密，請 10 分鐘後再試', 'too many follows': '最多追蹤 200 個賣家', 'bad feedback': '請寫最少 5 個字，最多 1000 字', 'too many feedback': '今日回報得太多，請聽日再試' };
const auth = async () => { const t = await token(); return { apikey: SUPABASE_KEY, ...(t ? { Authorization: `Bearer ${t}` } : {}) }; };
export async function api(path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method: body ? 'POST' : 'GET', headers: { ...(await auth()), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) { let m = `HTTP ${res.status}`; try { m = JSON.parse(text).message || m; } catch {} throw new Error(MSG[m] || (/listings_game_check/.test(m) ? '呢隻遊戲嘅交易區仲未開放，過一陣再試' : m)); }
  return text ? JSON.parse(text) : null;
}
const hex = (n) => [...Crypto.getRandomBytes(n)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromRow = (r) => ({
  id: r.id, game: r.game, createdAt: r.created_at, type: r.type, card: r.card_id, lang: r.lang, price: r.price == null ? null : Number(r.price), qty: r.qty,
  condition: r.condition, area: r.area, contactType: r.contact_type, contact: r.contact, nickname: r.nickname, note: r.note, items: r.items, photos: r.photos, mine: !!r.mine, expiresAt: r.expires_at || null, no: r.member_no || null, seller: r.seller || null,
});
export const rawItems = (l) => (l.items?.length ? l.items : [{ c: l.card, q: l.qty, p: l.price }]);
export const itemsOf = (l) => rawItems(l).filter((it) => card(it.c));
export const isMine = (l) => l.mine || !!read('mykeys', {})[l.id];
export const photoUrls = (l) => (l.photos || []).filter((p) => /^[0-9a-f]{32}\/[0-3]\.(jpg|webp)$/.test(p)).map((p) => `${SUPABASE_URL}/storage/v1/object/public/listing-photos/${p}`);

export async function refreshMarket(id = S.gameId) {
  const g = gameData(id);
  if (!g) return;
  try {
    g.listings = (await api(`public_listings?select=*&game=eq.${id}&order=created_at.desc&limit=2000`)).map(fromRow);
    g.marketError = ''; g.marketOk = true;
  } catch (e) { console.warn('market:', e.message); g.marketError = '交易區暫時載入唔到，請過一陣再試'; }
  g.market = {};
  g.listings.filter((l) => l.type === 'sell').forEach((l) => rawItems(l).forEach((it) => {
    if (it.p) (g.market[it.c] ||= []).push({ shop: 'market', price: it.p, inStock: true, lang: l.lang, kind: 'listing', seller: l.nickname, url: contactLink(l.contactType, l.contact) });
  }));
  emit();
}
onGameLoaded(() => refreshMarket());
onAuth(() => refreshMarket());
// 主頁「玩家最新放售」（全部遊戲）
export const latestSells = async () => (await api('public_listings?select=*&type=eq.sell&order=created_at.desc&limit=60')).map(fromRow);

export async function createListing(l) {
  const key = hex(24), ts = await humanToken(); // 真人驗證：supabase/turnstile.sql
  const id = await api(l.scan ? 'rpc/create_scan_listing' : 'rpc/create_listing', { // 影相放售另外記數：supabase/usage.sql
    p_key: key, p_type: l.type, p_card_id: l.card, p_lang: l.lang, p_price: l.price, p_qty: l.qty, p_condition: l.condition || null,
    p_area: l.area || null, p_contact_type: l.contactType, p_contact: l.contact, p_nickname: l.nickname || null, p_note: l.note || null,
    p_items: l.items || null, ...(l.photos ? { p_photos: l.photos } : {}), ...(ts ? { p_ts: ts } : {}), p_game: S.gameId,
  });
  save('mykeys', { ...read('mykeys', {}), [id]: key });
}
const keyOf = (id) => read('mykeys', {})[id] ?? null;
export const updateListing = (l, v = {}) => api('rpc/update_listing', { p_id: l.id, p_key: keyOf(l.id), p_price: l.price, p_qty: l.qty, p_note: l.note, ...v });
export const closeListing = (l) => api('rpc/close_listing', { p_id: l.id, p_key: keyOf(l.id) }).then(() => dropPhotos(l));
export const reportListing = (l, reason) => api('rpc/report_listing', { p_id: l.id, p_reason: reason });
// 電話、社交帳號唔會公開：登入之後逐個攞（資料庫：supabase/privacy.sql）
export async function revealContact(l) { l.contact = await api('rpc/listing_contact', { p_id: l.id }); emit(); }
const removePhotos = async (paths) => fetch(`${SUPABASE_URL}/storage/v1/object/listing-photos`, { method: 'DELETE', headers: { ...(await auth()), 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }).catch(() => {});
// 落咗架：刪走自己上載嘅相（幾個帖可能共用同一批相，仲有其他帖用緊就留低）
export async function dropPhotos(l) {
  if (!l.mine || !l.photos?.length || (gameData(l.game)?.listings || []).some((x) => x.id !== l.id && x.photos?.some((p) => l.photos.includes(p)))) return;
  await removePhotos(l.photos);
}
// 刪除帳戶：核對咗密碼、刪咗先刪相。回傳 false = 密碼唔啱
export async function deleteAccount(password) {
  const photos = ((await api('rpc/my_export', {})).listings || []).flatMap((l) => l.photos || []);
  if (!(await api('rpc/delete_my_account', { p_password: password }))) return false;
  for (let i = 0; i < photos.length; i += 100) await removePhotos(photos.slice(i, i + 100));
  return true;
}

// 縮細（長邊 1600px）、印會員編號水印，再轉 JPEG：順手清走 EXIF（GPS 位置），亦確保少過 1 MB
async function shrink(p, no) {
  let max = 1600, q = 0.82, uri = p.uri;
  for (let i = 0; i < 5; i++) {
    const ctx = ImageManipulator.manipulate(p.uri);
    if (Math.max(p.width, p.height) > max) ctx.resize(p.width >= p.height ? { width: max } : { height: max });
    const r = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: Platform.OS === 'web' ? q : 0.95 });
    uri = Platform.OS === 'web' ? r.uri : await stampPhoto(r.uri, r.width, r.height, no, q);
    if (Platform.OS === 'web' || new File(uri).size < 950e3) break;
    max = Math.round(max * 0.8); q = Math.max(0.6, q - 0.08);
  }
  return uri;
}
export async function uploadPhotos(photos, no) { // no = 會員編號
  if (!photos.length) return null;
  const names = [];
  for (const p of photos) {
    if (p.name) { names.push(p.name); continue; } // 傳咗嘅記低名：幾個帖共用，或者失敗再撳，都唔使傳多次
    const name = `${hex(16)}/0.jpg`, uri = await shrink(p, no), url = `${SUPABASE_URL}/storage/v1/object/listing-photos/${name}`;
    const headers = { ...(await auth()), 'Content-Type': 'image/jpeg', 'x-upsert': 'false' };
    const res = Platform.OS === 'web'
      ? await fetch(url, { method: 'POST', headers, body: await (await fetch(uri)).blob() })
      : await new File(uri).upload(url, { httpMethod: 'POST', uploadType: UploadType.BINARY_CONTENT, headers });
    if (res.status >= 300) throw new Error('上載相片失敗，請再試');
    names.push((p.name = name));
  }
  return names;
}

export function contactLink(type, v) {
  v = String(v || '').trim();
  // 只容許常見社交平台連結，避免有人放可疑網址
  if (/^https:\/\//i.test(v)) {
    const host = (/^https:\/\/([^/?#:@\\]+)(?=[/?#]|$)/i.exec(v)?.[1] || '').toLowerCase().replace(/^(www|m)\./, '');
    return /^(wa\.me|instagram\.com|facebook\.com|fb\.com|m\.me|t\.me|carousell\.com\.hk)$/.test(host) ? v : null;
  }
  const h = v.replace(/^@/, '');
  if (type === 'whatsapp') { const d = v.replace(/\D/g, ''); return d.length >= 8 ? `https://wa.me/${d.length === 8 ? '852' + d : d}` : null; }
  if (type === 'ig') return /^[\w.]+$/.test(h) ? `https://instagram.com/${h}` : null;
  if (type === 'fb') return /^[\w.]+$/.test(h) ? `https://facebook.com/${h}` : null;
  if (type === 'telegram') return /^\w+$/.test(h) ? `https://t.me/${h}` : null;
  return null;
}
export function ago(t) {
  const m = Math.round((Date.now() - new Date(t)) / 6e4);
  return m < 60 ? `${Math.max(1, m)} 分鐘前` : m < 1440 ? `${Math.round(m / 60)} 小時前` : `${Math.round(m / 1440)} 日前`;
}
export function deckMatches() {
  const hit = (t) => (S.g?.listings || []).filter((l) => l.type === t && !isMine(l) && itemsOf(l).some((it) => qtyOf(it.c))).length;
  return { sell: hit('sell'), want: hit('want') };
}
export const loggedIn = () => !!user();
