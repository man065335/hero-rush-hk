// 相片水印：上載前印上會員編號（同網站 js/market.js 嘅 stamp 一致）。
// 做法：將相同字喺畫面最底層（俾 App 遮住）砌好，再影低做 JPEG。StampHost 要放喺 App 最外層。
import { useEffect, useRef, useState } from 'react';
import { Image, PixelRatio, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

let show = null;
const queue = [];
const next = () => show?.(queue[0] || null);
// w、h = 出嚟張相嘅像素；quality 0–1。回傳新檔案位置
export const stampPhoto = (uri, w, h, no, quality) => new Promise((ok, bad) => { queue.push({ uri, w, h, no, quality, ok, bad }); if (queue.length === 1) next(); });

export function StampHost() {
  const [job, setJob] = useState(null), ref = useRef(null);
  useEffect(() => { show = setJob; next(); return () => { show = null; }; }, []);
  const done = (fn) => (v) => { queue.shift(); fn(v); setJob(null); setTimeout(next, 0); };
  useEffect(() => { // 圖片一直載入唔到就當失敗，唔好卡住之後嘅相
    if (!job) return undefined;
    const t = setTimeout(done(job.bad), 20000, new Error('photo timeout'));
    return () => clearTimeout(t);
  }, [job]);
  if (!job) return null;
  const px = 1 / PixelRatio.get(), W = job.w * px, H = job.h * px, big = Math.min(W, H) / 6, small = Math.max(14 * px, W / 34), txt = `M${job.no}`;
  const shoot = () => setTimeout(() => captureRef(ref, { format: 'jpg', quality: job.quality }).then(done(job.ok), done(job.bad)), 120); // 等一格畫好先影
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }}>
      <View ref={ref} key={job.uri + job.w} collapsable={false} style={{ width: W, height: H, backgroundColor: '#000', overflow: 'hidden' }}>
        <Image source={{ uri: job.uri }} onLoad={shoot} onError={() => done(job.bad)(new Error('photo load'))} resizeMode="cover" resizeMethod="scale" fadeDuration={0} style={{ width: W, height: H }} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: big, fontWeight: '800', color: 'rgba(255,255,255,0.28)', textShadowColor: 'rgba(0,0,0,0.25)', textShadowOffset: { width: px * 2, height: px * 2 }, textShadowRadius: px * 3, transform: [{ rotate: '-26deg' }] }}>{txt}</Text>
        </View>
        <View style={{ position: 'absolute', right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: small * 0.6, paddingVertical: small * 0.35 }}>
          <Text allowFontScaling={false} style={{ fontSize: small, fontWeight: '700', color: '#fff' }}>會員 {txt} · TCG單卡格價網</Text>
        </View>
      </View>
    </View>
  );
}
