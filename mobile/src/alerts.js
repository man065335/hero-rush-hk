// 減價通知同新私訊通知。收藏咗嘅卡可以加目標價。App 開住就即刻查；收埋咗就由手機安排喺背景查（一日幾次，時間由系統決定），
// 到價就用手機本身嘅通知提示，唔經任何推送伺服器（所以唔使 Firebase 同 Apple 推送）。
// 目標價存喺收藏記錄（登入咗跟帳號，見 mine.js）：`${遊戲}:watch`['卡|語言'].a；'alerted' = 上次通知時嘅價，冇再跌就唔會再煩
// 呢個檔由 index.js 載入：背景行嗰陣畫面唔會開，所以淨係可以直接讀手機儲存，唔可以靠 S
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { C, GAMES } from './config';
import { fetchJson, getJson } from './files';
import { unpackCards } from './pack';
import { toast } from './toast';
import { api } from './market';
import { initAuth, user } from './auth';
import { onReady, setWatchAlert } from './store';

const WEB = Platform.OS === 'web', TASK = 'price-alerts', CHANNEL = 'price', DM = 'dm';
const get = async (k) => { try { return JSON.parse(await AsyncStorage.getItem(k)) || {}; } catch { return {}; } };

let running = null;
export const checkAlerts = () => (running ||= Promise.all([run(), messages().catch(() => {})]).finally(() => { running = null; }));
// 新私訊：App 收埋咗先通知（開住嗰陣信箱有紅點）。只講邊個傳嚟，唔顯示內容，免得鎖屏俾人睇到
async function messages() {
  if (AppState.currentState === 'active' || !(await get('dmNotify')).on) return;
  if (!user()) await initAuth();
  if (!user()) return;
  const seen = await get('dmSeen'), next = {};
  for (const c of await api('rpc/chat_list', {})) {
    if (c.blocked || !c.n) continue;
    next[c.id] = c.at;
    if (seen[c.id] !== c.at) await Notifications.scheduleNotificationAsync({ content: { title: `${c.name} 傳咗訊息俾你`, body: c.n > 1 ? `有 ${c.n} 個未讀訊息` : '撳入去睇同回覆', data: { chat: c.id, name: c.name } }, trigger: Platform.OS === 'android' ? { channelId: DM } : null });
  }
  await AsyncStorage.setItem('dmSeen', JSON.stringify(next));
}
export const dmNotify = async () => !WEB && !!(await get('dmNotify')).on;
export async function setDmNotify(on) {
  if (WEB) return false;
  if (on) {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(DM, { name: '新私訊', importance: Notifications.AndroidImportance.HIGH, lightColor: C.gold });
    if (!(await Notifications.requestPermissionsAsync()).granted) return false;
  }
  await AsyncStorage.setItem('dmNotify', JSON.stringify({ on }));
  start();
  return true;
}
// 由另一部機同步過嚟嘅目標價冇卡名：查返卡表
async function titleOf(g, c, l) {
  try { const x = unpackCards(await getJson(`${GAMES[g].data}cards.json`)).find((y) => y.id === c); return `${x.number} ${(l === 'en' ? x.nameEn || x.nameZh : x.nameZh || x.nameEn) || ''}`.trim(); } catch { return c; }
}
async function run() {
  const done = await get('alerted'), next = {};
  for (const g of Object.keys(GAMES)) {
    const want = Object.entries(await get(`${g}:watch`)).filter(([, w]) => w.a > 0);
    if (!want.length) continue;
    const { s, shops } = await fetchJson(`${GAMES[g].data}lows.json`);
    for (const [k, w] of want) {
      const key = `${g}|${k}`, [price, shop] = s[k] || [];
      if (!price || price > w.a) continue; // 未到價（或者升返上去）：之後再跌會重新通知
      if (done[key] && price >= done[key]) { next[key] = done[key]; continue; }
      const [c, l] = k.split('|');
      await Notifications.scheduleNotificationAsync({
        content: { title: `${w.n || (await titleOf(g, c, l))} 跌到 HK$${price}`, body: `你嘅目標價 HK$${w.a} · 最平：${shops[shop] || shop}`, data: { g, c, l } },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
      });
      next[key] = price;
    }
  }
  await AsyncStorage.setItem('alerted', JSON.stringify(next));
}

if (!WEB) {
  TaskManager.defineTask(TASK, async () => {
    try { await checkAlerts(); return BackgroundTask.BackgroundTaskResult.Success; } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
  });
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
}

// App 開住：即刻查一次；同時登記背景查價（一個目標價都冇就取消，唔嘥電）
async function start() {
  if (WEB) return;
  const on = (await get('dmNotify')).on || (await Promise.all(Object.keys(GAMES).map((g) => get(`${g}:watch`)))).some((w) => Object.values(w).some((x) => x.a > 0));
  if (on) checkAlerts().catch(() => {}); // 冇網絡就下次再查
  try {
    const has = await TaskManager.isTaskRegisteredAsync(TASK);
    if (on && !has) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 6 * 60 });
    if (!on && has) await BackgroundTask.unregisterTaskAsync(TASK);
  } catch {} // 用戶熄咗背景更新：App 開住嗰陣照樣會查
}
onReady(start);
AppState.addEventListener('change', (s) => { if (s === 'active') start(); });

async function allow() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: '減價通知', importance: Notifications.AndroidImportance.HIGH, lightColor: C.gold });
  return (await Notifications.requestPermissionsAsync()).granted;
}
// 目標價由另一部機同步過嚟（或者登出清走咗）：on = 有冇目標價
export async function alertsChanged(on) {
  if (WEB) return;
  if (on && !(await allow().catch(() => true))) toast('你有減價通知，但手機未准呢個 App 發通知，可以喺手機設定開返');
  start();
}
// 設定目標價（null = 取消）。回傳 false = 手機未准通知
export async function setAlert(id, a) {
  setWatchAlert(id, a);
  if (WEB) return true;
  const ok = !a || (await allow());
  start();
  return ok;
}

// 撳通知：開返嗰張卡。App 本身未開住都得
export function onAlertTap(open) {
  if (WEB) return () => {};
  const go = (r) => { const d = r?.notification.request.content.data; if (d?.chat || (d?.c && GAMES[d.g])) open(d); };
  Notifications.getLastNotificationResponseAsync().then((r) => { if (r) { go(r); Notifications.clearLastNotificationResponseAsync().catch(() => {}); } }).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(go);
  return () => sub.remove();
}
