import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
// 彈出面板（Modal）會遮住主畫面嘅提示，所以面板入面都放一個 <Toast />；面板收咗，主畫面嗰個仲喺度
const hosts = new Set();
export const toast = (msg) => hosts.forEach((f) => f({ t: String(msg) }));
export function Toast() {
  const [m, setM] = useState(null);
  useEffect(() => { hosts.add(setM); return () => { hosts.delete(setM); }; }, []);
  useEffect(() => { if (!m) return; const x = setTimeout(() => setM(null), 2600); return () => clearTimeout(x); }, [m]);
  return m ? <View style={s.wrap} pointerEvents="none"><Text style={s.t} accessibilityLiveRegion="polite">{m.t}</Text></View> : null;
}
const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20, bottom: 120, alignItems: 'center' },
  t: { backgroundColor: '#f5c518', color: '#000', fontWeight: '700', fontSize: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, overflow: 'hidden' },
});
