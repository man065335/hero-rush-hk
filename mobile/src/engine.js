// 隱形嘅系統瀏覽器：淨係用嚟計嘢（對戰嘅電腦對手、影相認卡），因為佢行 JS 比 App 本身快幾十倍。
// 程式（engine-code.js）跟 App 一齊裝落手機，唔會開任何網頁，冇網絡都行到；相同牌組都唔會離開手機。
import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import HTML from './engine-code';

const WEB = Platform.OS === 'web', subs = {}, queue = [];
let send = null, users = 0, wake = null;
const flush = () => { while (send && queue.length) send(queue.shift()); };
export const post = (kind, data) => { queue.push([kind, data]); flush(); };
// 聽結果；收到 'gone' = 系統收走咗個背景，要由頭交過資料
export const listen = (kind, f) => { subs[kind] = f; return () => { if (subs[kind] === f) delete subs[kind]; }; };
// 用緊嘅畫面先載入，離開就收走，慳記憶體
export function useEngine() { useEffect(() => { users++; wake?.(); return () => { users--; wake?.(); }; }, []); }

export function EngineHost() {
  const [on, setOn] = useState(false), [n, setN] = useState(0), ref = useRef(null);
  useEffect(() => { wake = () => setOn(users > 0); wake(); return () => { wake = null; }; }, []);
  useEffect(() => { if (!on) { send = null; queue.length = 0; } }, [on]);
  const got = (text) => {
    const [kind, data] = JSON.parse(text); if (kind !== 'ready') return subs[kind]?.(data);
    send = WEB ? (x) => ref.current?.contentWindow.postMessage(JSON.stringify(x), '*') : (x) => ref.current?.injectJavaScript(`on(${JSON.stringify(x)});true;`); flush();
  };
  const gone = () => { send = null; queue.length = 0; setN((x) => x + 1); for (const k of Object.keys(subs)) subs[k]('gone'); };
  useEffect(() => { if (!on) return undefined; const t = setTimeout(() => { if (!send) gone(); }, 15000); return () => clearTimeout(t); }, [on, n]); // 15 秒都未開到就重開，唔好等到天光
  useEffect(() => { // 電腦瀏覽器預覽用
    if (!WEB || !on) return undefined; const f = (e) => { if (e.source === ref.current?.contentWindow) got(e.data); }; window.addEventListener('message', f); return () => window.removeEventListener('message', f);
  }, [on]);
  if (!on) return null;
  const hidden = { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0 };
  return (
    <View pointerEvents="none" style={hidden} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {WEB ? createElement('iframe', { key: n, ref, srcDoc: HTML, title: 'engine', style: { width: 1, height: 1, border: 0 } }) : (
        <WebView key={n} ref={ref} source={{ html: HTML }} originWhitelist={['*']} onShouldStartLoadWithRequest={(r) => !/^https?:/.test(r.url)} onMessage={(e) => got(e.nativeEvent.data)}
          onContentProcessDidTerminate={gone} onRenderProcessGone={gone} setSupportMultipleWindows={false} allowFileAccess={false} cacheEnabled={false} style={{ width: 1, height: 1 }} />)}
    </View>
  );
}
