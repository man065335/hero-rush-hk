// 行情：升跌榜（可以出圖分享）、發售日曆、香港卡舖。資料同網站 /info/ 一樣：home.json、releases.json、shops.json
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image as RNImage, PixelRatio, Pressable, ScrollView, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { C, COMING, GAMES, SITE } from '../config';
import { getJson } from '../files';
import { gameList, imgSources, money, S, setLang, switchGame, useS } from '../store';
import { Btn, Empty, Hint, open, Pic, Rar, Seg, Sheet, st, T, Tag } from '../ui';
import { toast } from '../toast';

function useJson(name) {
  const [d, setD] = useState(null), [err, setErr] = useState(false);
  const load = () => { setErr(false); getJson(`/data/${name}.json`, setD).then(setD).catch(() => setErr(true)); };
  useEffect(load, []);
  return [d, err && !d, load];
}
const Loading = ({ head, err, load }) => <View style={{ flex: 1, backgroundColor: C.bg, padding: 14 }}>{head}{err ? <Empty t="載入唔到資料，請檢查網絡" retry={load} /> : <Empty busy t="載入緊…" />}</View>;
const page = { padding: 14, gap: 12, paddingBottom: 30 };
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const gameOpts = () => gameList().map(([k, g]) => [k, g.short]);

// ---------- 升跌榜 ----------
const pct = (x) => Math.round(((x.price - x.prev) / x.prev) * 100);
const nameOf = (x) => (x.lang === 'en' ? x.nameEn || x.nameZh : x.nameZh || x.nameEn) || x.id;
const Move = ({ x, s = 14 }) => <T s={s} b c={x.price > x.prev ? C.ok : C.up}>{x.price > x.prev ? '▲' : '▼'} {Math.abs(pct(x))}%</T>;

// 分享圖：固定深色底，唔跟 App 背景色。用 React Native 自己嘅圖片元件（expo-image 嘅圖喺 Android 影唔到）
function SharePic({ u }) {
  const l = imgSources(u), [at, setAt] = useState(0);
  return <RNImage source={{ uri: l[at] }} onError={() => at < l.length - 1 && setAt(at + 1)} style={{ width: 40, height: 56, borderRadius: 4, backgroundColor: '#20242f' }} />;
}
const ShareCard = ({ innerRef, game, w }) => (
  <View ref={innerRef} collapsable={false} style={{ backgroundColor: '#0f1117' }}>
    <View style={{ backgroundColor: '#b31217', borderBottomWidth: 3, borderColor: '#f5c518', paddingHorizontal: 16, paddingVertical: 12 }}>
      <T s={21} b c="#fff">{GAMES[game].short} 升跌榜</T><T s={12} c="#ffdcdc">{md(w.from)} 至 {md(w.to)} · 香港卡舖有貨最低價</T>
    </View>
    {[['▲ 升得最多', w.up, '#3ccf7a'], ['▼ 跌得最多', w.down, '#ff6b6b']].filter(([, l]) => l.length).map(([t, l, c]) => (
      <View key={t} style={{ paddingHorizontal: 12, paddingTop: 10 }}>
        <T b c={c} style={{ marginBottom: 4, marginLeft: 4 }}>{t}</T>
        {l.slice(0, 5).map((x, i) => (
          <View key={x.id + x.lang} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 5, borderRadius: 6, backgroundColor: i % 2 ? '#0f1117' : '#181b24' }}>
            <SharePic u={x.img} />
            <View style={{ flex: 1 }}><T s={10} c="#8b93a7">{x.number} {x.rarity} · {GAMES[game].langs[x.lang]}</T><T s={13} b c="#e8eaf0" numberOfLines={1}>{nameOf(x)}</T><T s={11} c="#8b93a7">{money(x.prev)} → <T s={11} b c="#f5c518">{money(x.price)}</T></T></View>
            <T s={17} b c={c}>{t[0]} {Math.abs(pct(x))}%</T>
          </View>
        ))}
      </View>
    ))}
    <T s={10} c="#8b93a7" style={{ padding: 14 }}>TCG單卡格價網 · {SITE.replace('https://', '')}</T>
  </View>
);

function Movers({ navigation, head }) {
  useS();
  const [h, err, load] = useJson('home'), [g, setG] = useState(S.gameId), [share, setShare] = useState(false), [busy, setBusy] = useState(false);
  const pic = useRef(null), w = h?.games[g]?.wk;
  if (!h) return <Loading head={head} err={err} load={load} />;
  const days = w?.from ? Math.round((new Date(w.to) - new Date(w.from)) / 864e5) : 0, any = w && w.up.length + w.down.length > 0;
  const go = (x) => { if (g !== S.gameId) switchGame(g); if (x.lang !== S.lang) setLang(x.lang); navigation.navigate('Card', { id: x.id }); };
  const send = async () => {
    setBusy(true);
    try { await Sharing.shareAsync(await captureRef(pic, { format: 'png', width: 1080 / PixelRatio.get() }), { mimeType: 'image/png', UTI: 'public.png', dialogTitle: '分享升跌榜' }); }
    catch { toast('出唔到圖，請再試'); } finally { setBusy(false); }
  };
  const list = (t, l) => (
    <View style={st.panel}>
      <T s={16} b>{t}</T>
      {l.map((x, i) => (
        <Pressable key={x.id + x.lang} onPress={() => go(x)} accessibilityRole="button" accessibilityLabel={`${x.number} ${nameOf(x)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 66 }}>
          <Hint style={{ width: 18, textAlign: 'right' }}>{i + 1}</Hint>
          <Pic u={x.img} style={{ width: 44, aspectRatio: 5 / 7, borderRadius: 4, backgroundColor: C.panel2 }} contentFit="cover" />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Hint>{x.number}</Hint><Rar r={x.rarity} /><Hint>{GAMES[g].langs[x.lang]}</Hint></View>
            <T s={13} b numberOfLines={1}>{nameOf(x)}</T><Hint>{money(x.prev)} → {money(x.price)}</Hint>
          </View>
          <Move x={x} />
        </Pressable>
      ))}
      {l.length ? null : <Hint>暫時未有</Hint>}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={page}>
        {head}
        <Seg value={g} onChange={setG} opts={gameOpts()} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Hint style={{ flex: 1, lineHeight: 18 }}>{days ? `${md(w.from)} 至 ${md(w.to)}（${days} 日）${days < 7 ? '，記錄夠 7 日就會變成每週榜' : ''}` : '啱啱開始記錄，聽日就有得比較。'}</Hint>
          {any ? <Btn t="出圖分享" icon="share-social" kind="primary" onPress={() => setShare(true)} /> : null}
        </View>
        {w ? list('升得最多', w.up) : null}{w ? list('跌得最多', w.down) : null}
        <Hint style={{ lineHeight: 18 }}>只計 HK$20 或以上、兩日都有貨嘅卡，而且只用同一間香港卡舖前後嘅價錢比較。撳卡睇走勢同各舖報價。</Hint>
      </ScrollView>
      {any ? <Sheet visible={share} onClose={() => setShare(false)} title="分享升跌榜" footer={<Btn t="分享" icon="share-social" kind="primary" busy={busy} onPress={send} />}><ShareCard innerRef={pic} game={g} w={w} /></Sheet> : null}
    </View>
  );
}

// ---------- 發售日曆 ----------
const hk = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);
const CAL = { ...GAMES, ...COMING };
function Release({ x, soon }) {
  const day = x.d.length > 7, n = day ? Math.round((new Date(x.d) - new Date(hk())) / 864e5) : null;
  return (
    <Pressable onPress={() => open(x.url)} disabled={!x.url} accessibilityRole={x.url ? 'link' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 9, borderTopWidth: 1, borderColor: C.line }}>
      <View style={{ width: 44, alignItems: 'center' }}>{day ? <><T s={21} b c={C.price}>{+x.d.slice(8)}</T><Hint s={11}>{soon ? '' : `${+x.d.slice(5, 7)}月 `}週{'日一二三四五六'[new Date(x.d).getUTCDay()]}</Hint></> : <Hint s={11} style={{ textAlign: 'center' }}>日期{'\n'}未定</Hint>}</View>
      {x.img ? <Pic u={x.img} style={{ width: 54, height: 54, borderRadius: 6, backgroundColor: '#fff' }} contentFit="contain" /> : <View style={{ width: 54, height: 54, borderRadius: 6, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center' }}><Hint s={11}>未有圖</Hint></View>}
      <View style={{ flex: 1, gap: 2 }}>
        <Hint s={11}>{CAL[x.g].short} · {CAL[x.g].langs[x.l] || x.l} · {x.t === 'deck' ? '預組' : '卡包'}</Hint>
        <T s={14} b>{x.c && x.c !== x.n ? `${x.c} ` : ''}{x.n}</T>{x.p ? <Hint s={11}>官方定價 {x.p}</Hint> : null}
      </View>
      {soon && day ? <T s={12} b c={C.price}>{n ? `仲有 ${n} 日` : '今日'}</T> : null}
    </Pressable>
  );
}
function Calendar({ route, head }) {
  useS();
  const [r, err, load] = useJson('releases'), [g, setG] = useState(route.params?.g || '');
  if (!r) return <Loading head={head} err={err} load={load} />;
  const t = hk(), all = r.items.filter((x) => CAL[x.g] && (!g || x.g === g));
  const soon = all.filter((x) => (x.d.length > 7 ? x.d >= t : x.d >= t.slice(0, 7))), past = all.filter((x) => !soon.includes(x)).reverse();
  const by = new Map();
  soon.forEach((x) => { const m = x.d.slice(0, 7); by.set(m, [...(by.get(m) || []), x]); });
  const none = Object.entries(CAL).filter(([k]) => !g || k === g).flatMap(([k, v]) => Object.entries(v.langs).filter(([l]) => !soon.some((x) => x.g === k && x.l === l)).map(([, l]) => `${v.short} ${l}`));
  const group = (title, l, s) => <View key={title} style={[st.panel, { gap: 4 }]}><T s={16} b style={{ marginBottom: 4 }}>{title}</T>{l.map((x) => <Release key={x.g + x.l + x.d + x.n} x={x} soon={s} />)}</View>;
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={page}>
      {head}
      <Seg value={g} onChange={setG} opts={[['', '全部'], ...gameOpts(), ...Object.entries(COMING).map(([k, v]) => [k, v.short])]} />
      {[...by].map(([m, l]) => group(`${+m.slice(0, 4)} 年 ${+m.slice(5)} 月`, l, true))}
      {none.length ? <Hint style={{ lineHeight: 18 }}>暫時未查到下一彈嘅發售日：{none.join('、')}</Hint> : null}
      {past.length ? group('最近 60 日出咗', past) : null}
      <Hint style={{ lineHeight: 18 }}>日期同定價係官方公布嘅當地發售日；香港卡舖到貨日可能有早有遲。寶可夢、Riftbound、Lorcana 英文版日期來自 TCGplayer。</Hint>
    </ScrollView>
  );
}

// ---------- 香港卡舖 ----------
function Shops({ head }) {
  useS();
  const [s, err, load] = useJson('shops'), [h] = useJson('home');
  if (!s) return <Loading head={head} err={err} load={load} />;
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={page}>
      {head}
      {s.shops.map((x) => (
        <View key={x.id} style={st.panel}>
          <T s={17} b>{x.name}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{Object.entries(h?.shops?.[x.id] || {}).map(([g, n]) => <Tag key={g} t={`${GAMES[g]?.short || g} ${String(n).replace(/\B(?=(\d{3})+$)/g, ',')} 款`} />)}</View>
          {x.places.map((p) => (
            <View key={p.addr} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderColor: C.line, paddingTop: 9 }}>
              <View style={{ flex: 1, gap: 3 }}><T selectable><T b>{p.area}</T> {p.addr}</T>{p.mtr ? <Hint>{p.mtr}</Hint> : null}<Hint>{p.hours}</Hint></View>
              <Btn t="地圖" icon="location" label={`${x.name} ${p.area} 地圖`} onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${x.name} ${p.addr}`)}`)} />
            </View>
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Btn t="網店" onPress={() => open(x.url)} />{x.buy ? <Btn t="收卡表" onPress={() => open(x.buy)} /> : null}{x.ig ? <Btn t="Instagram" onPress={() => open(x.ig)} /> : null}
            {[x.phone, ...x.places.map((p) => p.phone)].filter(Boolean).map((p) => <Btn key={p} icon="call" t={p} label={`致電 ${p}`} onPress={() => open(`tel:+852${p.replace(/\D/g, '')}`)} />)}
          </View>
        </View>
      ))}
      <Hint style={{ lineHeight: 18 }}>地址同營業時間由卡舖自己嘅網站同 Instagram 抄低，核對日期 {s.checkedAt}，去之前最好再問清楚。「款」係本站見到嗰間舖有報價嘅單卡款數。</Hint>
    </ScrollView>
  );
}

// 三頁共用一個畫面：上面分段掣直接轉（同網站 /info/ 一樣）。由邊頁入嚟就先顯示嗰頁
const VIEW = { Movers: ['升跌榜', Movers], Calendar: ['發售日曆', Calendar], Shops: ['香港卡舖', Shops] };
export default function Info(p) {
  useS();
  const [t, setT] = useState(p.route.name), Page = VIEW[t][1];
  useLayoutEffect(() => { p.navigation.setOptions({ title: VIEW[t][0] }); }, [t]);
  return <Page {...p} head={<Seg value={t} onChange={setT} opts={Object.entries(VIEW).map(([k, [n]]) => [k, n])} />} />;
}
