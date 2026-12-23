// 會員卡同待辦提示、追蹤賣家、帖子成效（規則同網站 js/me.js 一致；資料庫：supabase/me.sql）
import { AppState } from 'react-native';
import { emit, onReady, read, S, save } from './store';
import { api, isMine } from './market';
import { onAuth, user } from './auth';
import { oops, toast } from './toast';

const NONE = { good: 0, bad: 0, ask: 0, rate: 0, soon: {}, follow: [], news: 0 };
export const ME = { todo: NONE, stats: {} }; // stats = { 帖子編號: [瀏覽次數, 查詢人數] }
let at = 0;
// 60 秒內唔會重複問（force = 啱啱改完嘢，即刻要新數）
export async function refreshMe(force) {
  const uid = user()?.id;
  if (!uid || !S.ready || (!force && Date.now() - at < 60000)) return;
  at = Date.now();
  try { const t = await api('rpc/my_todo', {}); if (user()?.id === uid) { ME.todo = t; emit(); } } catch { at = 0; } // 冇網絡：下次再入嚟即刻再問
}
export async function loadStats() {
  const uid = user()?.id;
  if (!uid) return;
  try { const s = await api('rpc/my_post_stats', {}); if (user()?.id === uid) { ME.stats = s; emit(); } } catch {}
}

// ---------- 追蹤賣家 ----------
export const follows = (seller) => ME.todo.follow.includes(seller);
export async function toggleFollow(seller, listing) {
  const on = follows(seller);
  try {
    await (on ? api('rpc/unfollow_seller', { p_seller: seller }) : api('rpc/follow_seller', { p_listing: listing }));
    ME.todo = { ...ME.todo, follow: on ? ME.todo.follow.filter((x) => x !== seller) : [...ME.todo.follow, seller] };
    toast(on ? '已取消追蹤' : '已追蹤。佢放新帖，信箱會提你');
    emit(); if (on) refreshMe(true);
    return true;
  } catch (e) { oops('操作唔成功', e); return false; }
}
// 追蹤緊嘅賣家同佢哋最近嘅帖；睇過就唔再計新帖
export async function loadFollows() {
  const l = await api('rpc/my_follows', {});
  if (ME.todo.news) api('rpc/follows_seen', {}).then(() => { ME.todo = { ...ME.todo, news: 0 }; emit(); }).catch(() => {});
  return l;
}

// ---------- 帖子瀏覽次數 ----------
// 個帖喺畫面停留 1 秒先算睇過（由畫面自己計時）；每部機每日每個帖只報一次，自己嘅帖唔計，唔會報係邊個
let queue = new Set(), timer = 0;
function flush() {
  const ids = [...queue]; queue = new Set();
  for (let i = 0; i < ids.length; i += 60) api('rpc/post_seen', { p_ids: ids.slice(i, i + 60) }).catch(() => {});
}
export function countViews(posts) {
  const d = new Date().toDateString(), v = read('viewed'), ids = v?.d === d ? v.ids : [];
  const fresh = posts.filter((l) => !isMine(l) && !ids.includes(l.id)).map((l) => l.id);
  if (!fresh.length) return;
  save('viewed', { d, ids: [...ids, ...fresh] });
  fresh.forEach((id) => queue.add(id));
  clearTimeout(timer); timer = setTimeout(flush, 3000);
}

onReady(() => refreshMe(true));
onAuth(() => { ME.todo = NONE; ME.stats = {}; emit(); refreshMe(true); });
AppState.addEventListener('change', (s) => { if (s === 'active') refreshMe(); });
