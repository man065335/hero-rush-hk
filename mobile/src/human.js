// 放帖前嘅真人驗證（Cloudflare Turnstile，防止有人用程式洗版）。資料庫放帖要有 token；App 冇得直接行 Turnstile，
// 所以用系統瀏覽器喺背景開我哋網站嘅 /app-check/（js/app-check.js）攞。多數一兩秒就過，睇唔到；Cloudflare 要用戶自己撳一下先會彈出嚟。
// HumanHost 要放喺 App 最外層，喺畫面上面。
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { C, SITE } from './config';
import { Btn, Hint, T } from './ui';

let start = null;
// 每個 token 用一次就冇效，所以每個帖攞一次。電腦瀏覽器預覽（web）開唔到，當冇
export const humanToken = (query = '') => (Platform.OS === 'web' || !start ? Promise.resolve('') : new Promise((ok, bad) => start({ ok, bad, query })));

export function HumanHost() {
  const [job, setJob] = useState(null), [show, setShow] = useState(false);
  useEffect(() => { start = (j) => { setShow(false); setJob({ ...j, id: Date.now() }); }; return () => { start = null; }; }, []);
  const end = (fn, v) => { setJob(null); fn(v); }, fail = (m) => end(job.bad, new Error(m));
  useEffect(() => { // 一直冇回音就當失敗；要用戶撳嗰陣等耐啲
    if (!job) return undefined;
    const t = setTimeout(() => fail('真人驗證逾時，請再試'), show ? 120000 : 30000);
    return () => clearTimeout(t);
  }, [job, show]);
  if (!job) return null;
  const got = (e) => { const [kind, v] = JSON.parse(e.nativeEvent.data); if (kind === 'token') end(job.ok, v); else if (kind === 'show') setShow(true); else fail(v); };
  const net = () => fail('載入真人驗證失敗，請檢查網絡');
  // 收埋嗰陣都要有正常大細同一啲啲不透明度，唔係系統會停咗佢
  return (
    <View pointerEvents={show ? 'auto' : 'none'} accessibilityElementsHidden={!show} importantForAccessibility={show ? 'yes' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: show ? '#000a' : 'transparent' }]}>
      <View style={{ width: '100%', maxWidth: 330, gap: 8, padding: 10, borderRadius: 14, backgroundColor: show ? C.panel : 'transparent', opacity: show ? 1 : 0.02 }}>
        <T b s={16} style={{ padding: 4 }}>請確認你係真人</T>
        <Hint style={{ paddingHorizontal: 4 }}>撳一下下面個格就得，之後會自動放帖。</Hint>
        <View testID="human" style={{ height: 72 }}>
          <WebView key={job.id} source={{ uri: `${SITE}/app-check/${job.query}` }} originWhitelist={['https://*', 'about:*']} scrollEnabled={false} setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={(r) => r.url.startsWith(`${SITE}/`) || r.url.startsWith('https://challenges.cloudflare.com/') || r.url.startsWith('about:')}
            onMessage={got} onError={net} onContentProcessDidTerminate={net} onRenderProcessGone={net} style={{ backgroundColor: 'transparent' }} />
        </View>
        <Btn kind="ghost" t="取消" onPress={() => fail('未過真人驗證，個帖未放')} />
      </View>
    </View>
  );
}

// 測試版先有（config.js 嘅 TEST）：雲端測試撳呢兩粒掣，睇下攞唔攞到 token、要自己撳嗰陣有冇彈出嚟
export function HumanTest() {
  const [t, setT] = useState('');
  const go = (q) => () => { setT('等緊'); humanToken(q).then((x) => setT(`過咗 ${x}`), (e) => setT(e.message)); };
  return <View style={[{ gap: 10 }]}><Btn t="試真人驗證" onPress={go('')} /><Btn t="試真人驗證（要自己撳）" onPress={go('?show')} />{t ? <T>真人驗證：{t}</T> : null}</View>;
}
