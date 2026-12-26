// 站內私訊同會員資料（同網站 js/chat.js、js/settings.js 用同一個資料庫：supabase/messages.sql）
import { AppState } from 'react-native';
import { api, itemsOf } from './market';
import { card, emit, langLabel, money, nameOf, onReady } from './store';
import { onAuth, user } from './auth';
import { oops, toast } from './toast';

// list = 對話；n = 未讀總數；info = { nickname, phone, area, paused, no }（只有自己睇到）
export const CH = { list: [], n: 0, info: {} };
const set = (list) => { CH.list = list; CH.n = list.reduce((a, c) => a + (c.blocked ? 0 : c.n), 0); emit(); };
export async function loadChats() {
  const uid = user()?.id;
  if (!uid) return;
  const l = await api('rpc/chat_list', {});
  if (user()?.id === uid) set(l);
}
export async function loadInfo() {
  const uid = user()?.id;
  if (!uid) return;
  const r = await api('rpc/my_info', {});
  if (user()?.id === uid) { CH.info = r; emit(); }
}
export async function saveInfo(v) {
  await api('rpc/save_my_info', { p_nickname: v.nickname, p_phone: v.phone, p_area: v.area });
  CH.info = { ...CH.info, ...v }; emit();
}
// 暫停交易：其他人即刻睇唔到我啲帖（資料庫：supabase/settings.sql）
export async function setPaused(on) {
  try { await api('rpc/set_paused', { p_on: on }); CH.info = { ...CH.info, paused: on }; emit(); toast(on ? '已暫停交易，其他人睇唔到你嘅帖' : '已恢復交易，你嘅帖重新出現'); }
  catch (e) { oops('操作唔成功', e); }
}
export const readChat = (id) => api('rpc/chat_read', { p_chat: id });
export const sendChat = (id, listing, body) => api('rpc/chat_send', { p_chat: id || null, p_listing: listing || null, p_body: body }); // 有 id 都傳埋帖子編號：計入嗰個帖嘅查詢人數
export const blockChat = (id, on, report) => api('rpc/chat_block', { p_chat: id, p_on: on, p_report: !!report });

// 由交易帖開始：draft = 預先寫好嘅訊息（撳傳送先會傳）
export async function startChat(nav, l, draft) {
  if (!user()) { toast('私訊要先登入'); return nav.navigate('Login'); }
  try { const r = await api('rpc/chat_with', { p_listing: l.id }); nav.navigate('Chat', { id: r.chat, listing: l.id, name: r.name, no: r.no, draft }); }
  catch (e) { oops('私訊唔到', e); }
}
export function dmDraft(l, focus, offer) {
  const its = itemsOf(l), it = its.find((x) => x.c === focus) || (its.length === 1 ? its[0] : null), c = it && card(it.c);
  const x = c ? `${c.number} ${c.rarity || ''} ${nameOf(c)}（${langLabel(l.lang)}${it.p ? '，' + money(it.p) : ''}）` : `你個多卡帖（${its.length} 款）`;
  if (offer) return `你好，${x} 我出 HK$${offer}，得唔得？`;
  return l.type === 'sell' ? `你好，想問下 ${x} 仲有冇？` : `你好，見到你徵求 ${x}，我有。`;
}

// 未讀數：開 App、登入、返嚟 App 時更新，開住就每 45 秒一次
const all = () => { loadChats().catch(() => {}); loadInfo().catch(() => {}); };
onReady(() => {
  all();
  setInterval(() => { if (AppState.currentState === 'active') loadChats().catch(() => {}); }, 45000);
});
onAuth(() => { CH.info = {}; set([]); all(); });
AppState.addEventListener('change', (s) => { if (s === 'active') loadChats().catch(() => {}); });
