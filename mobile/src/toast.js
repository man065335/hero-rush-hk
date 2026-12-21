import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
let show = () => {};
export const toast = (msg) => show(String(msg));
export function Toast() {
  const [m, setM] = useState(null);
  useEffect(() => { show = (t) => setM({ t }); return () => { show = () => {}; }; }, []);
  useEffect(() => { if (!m) return; const x = setTimeout(() => setM(null), 2600); return () => clearTimeout(x); }, [m]);
  return m ? <View style={s.wrap} pointerEvents="none"><Text style={s.t} accessibilityLiveRegion="polite">{m.t}</Text></View> : null;
}
const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20, bottom: 120, alignItems: 'center' },
  t: { backgroundColor: '#f5c518', color: '#000', fontWeight: '700', fontSize: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, overflow: 'hidden' },
});
