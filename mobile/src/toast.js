import { useEffect, useState } from 'react';
import { Alert, Keyboard, Platform, StyleSheet, Text, View } from 'react-native';
// 彈出面板（Modal）會遮住主畫面嘅提示，所以面板入面都放一個 <Toast />；面板收咗，主畫面嗰個仲喺度
const hosts = new Set();
export const toast = (msg) => hosts.forEach((f) => f({ t: String(msg) }));
// 出錯就彈視窗講清楚，要撳「知道」先會收（同網站 js/app.js 嘅 oops 一樣）
export function oops(title, err) {
  const raw = String(err?.message ?? err);
  const text = /network request failed|failed to fetch/i.test(raw) ? '連唔到網絡，請檢查網絡之後再試。' : /jwt|not authenticated/i.test(raw) ? '登入已經過期，請重新登入再試。'
    : /[\u3400-\u9fff]/.test(raw) ? raw : `系統暫時出咗問題，請過一陣再試。如果仲係唔得，請影低呢個畫面俾我哋跟進。\n\n錯誤資料：${raw.slice(0, 160)}`;
  if (Platform.OS === 'web') window.alert(`${title}\n\n${text}`); else Alert.alert(title, text, [{ text: '知道' }]);
}
export function Toast() {
  const [m, setM] = useState(null);
  useEffect(() => { hosts.add(setM); return () => { hosts.delete(setM); }; }, []);
  useEffect(() => { if (!m) return; const x = setTimeout(() => setM(null), 2600); return () => clearTimeout(x); }, [m]);
  const kb = Keyboard.metrics?.()?.height || 0; // 有鍵盤就升高，唔係會俾鍵盤遮住
  return m ? <View style={[s.wrap, kb > 0 && { bottom: kb + 24 }]} pointerEvents="none"><Text style={s.t} accessibilityLiveRegion="polite">{m.t}</Text></View> : null;
}
const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20, bottom: 120, alignItems: 'center' },
  t: { backgroundColor: '#f5c518', color: '#000', fontWeight: '700', fontSize: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, overflow: 'hidden' },
});
