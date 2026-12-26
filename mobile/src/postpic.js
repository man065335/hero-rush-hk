// 放帖匯出圖片：將表格入面嘅卡、價錢、卡況、交收、備註砌做一張圖，再開手機嘅分享選單儲存或者傳送（同網站 js/market.js 嘅 drawPost 一致）。唔會印聯絡資料
// 尺寸全部當張圖 1080 闊咁計，再乘 k 縮細嚟預覽；字唔跟手機字體大細，唔係會甩位。用 React Native 自己嘅圖片元件（expo-image 嘅圖喺 Android 影唔到）
import { useRef, useState } from 'react';
import { Image, PixelRatio, Platform, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { SITE } from './config';
import { game, imgOf, imgSources, langLabel, nameOf } from './store';
import { Btn, Hint, RAR, Sheet } from './ui';
import { toast } from './toast';

const hkd = (n) => `HK$${n >= 1000 ? Math.round(n).toLocaleString('en-US') : Math.round(n * 10) / 10}`;
const X = ({ s, c = '#e8eaf0', b, style, ...p }) => <Text allowFontScaling={false} numberOfLines={1} style={[{ fontSize: s, color: c, fontWeight: b ? '700' : '400' }, style]} {...p} />;
function CardPic({ u, style, done }) {
  const l = imgSources(u), [at, setAt] = useState(0);
  return <Image source={{ uri: l[at] }} fadeDuration={0} style={style} onLoad={done} onError={() => (at < l.length - 1 ? setAt(at + 1) : done())} />;
}
function Picture({ innerRef, w, d, done }) {
  const { type, rows, cond, area, note, nick, no } = d, k = w / 1080, n = rows.length, cols = n < 4 ? n : n === 4 ? 2 : n < 10 ? 3 : n < 17 ? 4 : n < 31 ? 5 : 6, sell = type === 'sell', now = new Date();
  const cw = Math.min(480, (1008 - 18 * (cols - 1)) / cols), ps = Math.max(24, Math.min(40, cw / 8)) * k, ts = Math.max(15, Math.min(24, cw / 14)) * k, langs = [...new Set(rows.map((r) => r.l))], total = rows.every((r) => r.p) ? rows.reduce((a, r) => a + r.p * r.q, 0) : 0;
  const info = [['卡況', cond], ['交收', area], ['備註', note]].filter((x) => x[1]), size = { width: cw * k, height: cw * 1.4 * k };
  return (
    <View ref={innerRef} collapsable={false} style={{ width: w, backgroundColor: '#0f1117' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#b31217', borderBottomWidth: 6 * k, borderColor: '#f5c518', paddingHorizontal: 36 * k, paddingVertical: 20 * k }}>
        <View><X s={24 * k} b c="#fff">{game().logo}</X><X s={54 * k} b c="#fff">{sell ? '放售卡牌' : '徵求卡牌'}</X></View>
        <View style={{ alignItems: 'flex-end', gap: 6 * k }}><X s={32 * k} b c="#fff">{n} 款 · {rows.reduce((a, r) => a + r.q, 0)} 張</X><X s={28 * k} c="#fff">{[langs.length < 2 && Object.keys(game().langs).length > 1 && langLabel(langs[0]), n > 1 && total && `合共 ${hkd(total)}`].filter(Boolean).join(' · ')}</X></View>
      </View>
      <View style={{ paddingHorizontal: 36 * k, paddingTop: 30 * k, gap: 22 * k }}>
        {Array.from({ length: Math.ceil(n / cols) }, (_, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 18 * k, justifyContent: n < 3 ? 'center' : 'flex-start' }}>
            {rows.slice(i * cols, (i + 1) * cols).map((r, j) => {
              const u = imgOf(r.c, r.l), rar = r.c.rarity, rk = rar?.replace(/[+★]+$/, ''), id = i * cols + j;
              return (
                <View key={id} style={{ width: size.width }}>
                  {u ? <CardPic u={u} done={() => done(id)} style={[size, { borderRadius: 8 * k, backgroundColor: '#20242f' }]} /> : <View style={[size, { borderRadius: 8 * k, backgroundColor: '#20242f', padding: 10 * k }]}><X s={ts} c="#8b93a7">{r.c.number}</X></View>}
                  {r.q > 1 ? <View style={{ position: 'absolute', right: 8 * k, top: size.height - 50 * k, height: 42 * k, borderRadius: 21 * k, paddingHorizontal: 14 * k, justifyContent: 'center', backgroundColor: '#e23636' }}><X s={26 * k} b c="#fff">×{r.q}</X></View> : null}
                  <X s={ps} b c="#f5c518" adjustsFontSizeToFit minimumFontScale={0.6} style={{ marginTop: 6 * k }}>{!r.p ? (sell ? '未定價' : '可議') : hkd(r.p) + (r.q > 1 ? ' / 張' : '')}</X>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}><X s={ts} c="#8b93a7" style={{ flexShrink: 1 }}>{r.c.number || r.c.id}</X>{rar ? <View style={{ borderRadius: 4 * k, paddingHorizontal: 6 * k, paddingVertical: 2 * k, backgroundColor: RAR[rk] || '#2f3547' }}><X s={14 * k} b c={['UR', 'HR', 'TR', 'LR'].includes(rk) ? '#000' : '#fff'}>{rar}</X></View> : null}</View>
                  <X s={ts} b style={{ marginTop: 4 * k }}>{langs.length > 1 ? `${langLabel(r.l)} · ` : ''}{nameOf(r.c)}</X>
                </View>);
            })}
          </View>
        ))}
        {info.length ? <View style={{ borderRadius: 14 * k, backgroundColor: '#181b24', paddingHorizontal: 24 * k, paddingVertical: 18 * k, gap: 8 * k }}>{info.map(([t, v]) => <View key={t} style={{ flexDirection: 'row' }}><X s={26 * k} c="#8b93a7" style={{ width: 162 * k }}>{t}</X><X s={28 * k} numberOfLines={0} style={{ flex: 1 }}>{v}</X></View>)}</View> : null}
      </View>
      <View style={{ paddingHorizontal: 36 * k, paddingVertical: 24 * k, gap: 4 * k }}>
        <X s={24 * k} c="#8b93a7">{[nick, no && `會員 M${no}`, `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`].filter(Boolean).join(' · ')}</X>
        <X s={24 * k} c="#8b93a7">TCG單卡格價網 · {SITE.replace('https://', '')}</X>
      </View>
    </View>
  );
}
// d = { type, rows: [{ c: 卡, l, q, p }], cond, area, note, nick, no }；null = 收埋。卡圖載入齊先俾撳分享
export function PostPic({ d, onClose }) {
  const ref = useRef(null), [w, setW] = useState(0), [got, setGot] = useState([]), [busy, setBusy] = useState(false), ready = !!d && got.length >= d.rows.filter((r) => imgOf(r.c, r.l)).length;
  const close = () => { setGot([]); onClose(); };
  const send = async () => {
    setBusy(true);
    try { await Sharing.shareAsync(await captureRef(ref, { format: 'jpg', quality: 0.92, width: 1080 / PixelRatio.get() }), { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: '匯出圖片' }); }
    catch { toast('出唔到圖，請再試'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={!!d} onClose={close} title="匯出圖片" footer={<Btn icon="share-social" kind="primary" t={!ready ? '載入緊卡圖…' : Platform.OS === 'ios' ? '分享或者儲存' : '分享'} busy={busy} disabled={!ready} onPress={send} />}>
      <Hint style={{ lineHeight: 18 }}>可以放上 WhatsApp、Facebook 或者 IG。圖入面唔會印你嘅聯絡資料，備註就會照印。</Hint>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>{d && w ? <Picture innerRef={ref} w={w} d={d} done={(i) => setGot((g) => (g.includes(i) ? g : [...g, i]))} /> : null}</View>
    </Sheet>
  );
}
