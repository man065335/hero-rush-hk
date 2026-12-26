import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from '@react-navigation/native';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, COMING, GAMES } from '../config';
import { getJson } from '../files';
import { unpackCards } from '../pack';
import { fs, gameList, money, S, switchGame, useS } from '../store';
import { latestSells } from '../market';
import { Empty, Hint, Icon, Pic, Rar, Seg, T, Tag } from '../ui';
import { HomeLogo, MenuBtn } from './Header';

// 官方 Logo（來自各遊戲官網），隨 App 打包
const LOGO = { 'hero-rush': require('../../assets/games/hero-rush.webp'), 'one-piece': require('../../assets/games/one-piece.webp'), gundam: require('../../assets/games/gundam.webp'), pokemon: require('../../assets/games/pokemon.webp'),
  riftbound: require('../../assets/games/riftbound.webp'),
  digimon: require('../../assets/games/digimon.webp'),
  'union-arena': require('../../assets/games/union-arena.webp'),
  'weiss-schwarz': require('../../assets/games/weiss-schwarz.webp'),
  yugioh: require('../../assets/games/yugioh.webp'),
  lorcana: require('../../assets/games/lorcana.webp'),
  ultraman: require('../../assets/games/ultraman.webp'),
  nikke: require('../../assets/games/nikke.webp'),
  'fusion-world': require('../../assets/games/fusion-world.webp'),
  godzilla: require('../../assets/games/godzilla.webp'),
  naruto: require('../../assets/games/naruto.webp'),
};
const want = (g, game) => (game ? g === game : !S.games.length || S.games.includes(g)); // 冇揀邊隻遊戲：淨係計我玩開嘅
const pct = (x) => (x.price - x.prev) / x.prev;
const two = (n) => String(n).padStart(2, '0'), num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

// 玩家最新放售：要卡名同卡圖，所以要載入嗰款遊戲嘅卡表
async function sellItems() {
  const items = [];
  for (const l of await latestSells()) {
    for (const it of l.items?.length ? l.items : [{ c: l.card, q: l.qty, p: l.price }]) if (it.p) items.push({ game: l.game, id: it.c, lang: l.lang, price: Number(it.p) });
  }
  const maps = {};
  for (const g of new Set(items.map((x) => x.game))) if (GAMES[g]) maps[g] = new Map(unpackCards(await getJson(GAMES[g].data + 'cards.json')).map((c) => [c.id, c]));
  return items.filter((x) => maps[x.game]?.has(x.id)).map((x) => {
    const c = maps[x.game].get(x.id);
    return { ...x, number: c.number, rarity: c.rarity, nameZh: c.nameZh, nameEn: c.nameEn, img: (x.lang === 'zh' && c.imageUrlZh) || c.imageUrl };
  });
}

function hotList(home, sells, kind, game) {
  if (kind === 'mk') return (sells || []).filter((x) => want(x.game, game)).slice(0, 24);
  if (!home) return [];
  const sort = kind === 'up' ? (a, b) => pct(b) - pct(a) : (a, b) => b.price - a.price;
  const per = gameList().filter(([g]) => home.games[g] && want(g, game)).map(([g]) => [g, home.games[g]])
    .map(([g, d]) => d[kind].map((x) => ({ ...x, game: g })).sort(sort).map((x, i) => ({ ...x, rank: i + 1 })));
  // 「全部」：每款遊戲輪流揀，唔會俾價錢高嘅遊戲霸晒
  const list = [];
  for (let i = 0; list.length < 12 && per.some((p) => p[i]); i++) per.forEach((p) => p[i] && list.push(p[i]));
  return list;
}

export default function Home({ navigation }) {
  useS();
  const ins = useSafeAreaInsets(), focused = useIsFocused();
  const [home, setHome] = useState(null), [err, setErr] = useState(false), [sells, setSells] = useState(null), [busy, setBusy] = useState(false);
  const [kind, setKind] = useState('top'), [game, setGame] = useState(''), [more, setMore] = useState(false);
  const load = () => getJson('/data/home.json', setHome).then((d) => { setHome(d); setErr(false); }).catch(() => setErr(true));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (kind === 'mk' && !sells) sellItems().then(setSells).catch(() => setSells([])); }, [kind, sells]);
  const go = (g, x) => { switchGame(g); if (x) navigation.navigate('Card', { id: x.id }); else navigation.navigate('Market'); };
  const list = hotList(home, sells, kind, game);
  // 揀咗玩開嘅遊戲：其他要撳掣先出
  const rest = S.games.length ? Object.keys(GAMES).length - S.games.length : 0, tiles = gameList().slice(0, rest && !more ? S.games.length : undefined), coming = rest && !more ? [] : Object.entries(COMING), rows = tiles.length + !!rest > 2 ? 2 : 1;
  const upd = home && new Date(home.updatedAt), tile = 97 + Math.round(39 * fs()); // 揀遊戲：兩行，左右掃
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    {focused ? <StatusBar style="light" /> : null}
    <View style={{ height: ins.top, backgroundColor: '#9f1016' }} />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={busy} tintColor={C.gold} onRefresh={async () => { setBusy(true); setSells(null); await load(); setBusy(false); }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#9f1016', padding: 12, borderBottomWidth: 2, borderColor: C.gold }}>
        <HomeLogo s={40} />
        <View style={{ flex: 1 }}><T s={20} b c="#fff" accessibilityRole="header">TCG單卡格價</T><T s={11} c="#ffdcdc">香港卡舖單卡價 · 價格走勢 · 玩家交易區</T></View>
        <MenuBtn light top={66} />
      </View>
      <T s={17} b style={{ margin: 12, marginTop: 14, marginBottom: 10 }}>揀卡牌遊戲</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'column', flexWrap: 'wrap', height: rows * tile + (rows - 1) * 10, columnGap: 10, rowGap: 10 }}>
        {tiles.map(([id, g]) => {
          const d = home?.games[id];
          return (
            <Pressable key={id} onPress={() => go(id)} accessibilityRole="button" accessibilityLabel={g.title} style={{ width: 158, height: tile, backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 8, gap: 5 }}>
              <Image source={LOGO[id]} style={{ height: 74, borderRadius: 7 }} contentFit="cover" />
              <T b s={14} numberOfLines={1}>{g.zh}</T><Hint numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{d ? `${num(d.cards)} 張 · ${d.priced ? num(d.priced) + ' 張有現貨' : d.note || ''}` : ' '}</Hint>
            </Pressable>
          );
        })}
        {coming.map(([id, g]) => (
          <Pressable key={id} onPress={() => navigation.navigate('Calendar', { g: id })} accessibilityRole="button" accessibilityLabel={g.zh} style={{ width: 158, height: tile, backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 8, gap: 5 }}>
            <Image source={LOGO[id]} style={{ height: 74, borderRadius: 7 }} contentFit="cover" />
            <T b s={14} numberOfLines={1}>{g.zh}</T><Hint numberOfLines={1}>即將推出 · 睇發售日</Hint>
          </Pressable>
        ))}
        {rest ? <Pressable onPress={() => setMore(!more)} accessibilityRole="button" style={{ width: 158, height: tile, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed' }}><Icon n={more ? 'remove-circle-outline' : 'add-circle-outline'} s={26} c={C.price} /><T s={13} b>{more ? '收埋其他遊戲' : `其他 ${rest} 隻遊戲`}</T></Pressable> : null}
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 12, marginTop: 14 }}>
        {[['Movers', '升跌榜', 'trending-up'], ['Calendar', '發售日曆', 'calendar-outline'], ['Shops', '香港卡舖', 'location-outline']].map(([to, t, icon]) => (
          <Pressable key={to} onPress={() => navigation.navigate(to)} accessibilityRole="button" accessibilityLabel={t} style={{ flex: 1, minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.line }}>
            <Icon n={icon} s={23} c={C.price} /><T s={13} b>{t}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ margin: 12, marginTop: 20, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T s={17} b>熱門單卡</T>
          {upd ? <Hint>更新於 {upd.getDate()}/{upd.getMonth() + 1} {two(upd.getHours())}:{two(upd.getMinutes())}</Hint> : null}
        </View>
        <Seg value={kind} onChange={setKind} opts={[['top', '最高價'], ['up', '升幅最大'], ['mk', '玩家放售']]} />
        <Seg value={game} onChange={setGame} opts={[['', S.games.length ? '我玩開嘅' : '全部'], ...gameList().map(([k, g]) => [k, g.short])]} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>
          {list.map((x, i) => (
            <Pressable key={x.game + x.id + x.lang + i} onPress={() => go(x.game, x)} accessibilityRole="button" accessibilityLabel={`${x.number} ${x.nameZh || x.nameEn}`} style={{ width: '48.5%', backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.line, overflow: 'hidden' }}>
              <Pic u={x.img} style={{ aspectRatio: 5 / 7, backgroundColor: C.panel2 }} contentFit="cover" />
              {x.rank ? <View style={{ position: 'absolute', top: 7, left: 7, backgroundColor: '#000c', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}><T s={11} b c={C.gold}>#{x.rank}</T></View> : null}
              <View style={{ height: 0 }}><View style={{ position: 'absolute', left: 6, bottom: 6, backgroundColor: '#000b', borderRadius: 9, paddingHorizontal: 6, paddingVertical: 1 }}><T s={10} c="#fff">{GAMES[x.game].short}</T></View></View>
              <View style={{ padding: 9, gap: 3 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}><Hint>{x.number}</Hint><Rar r={x.rarity} /><Tag t={GAMES[x.game].langs[x.lang] || x.lang} /></View>
                <T s={13} b numberOfLines={1}>{x.nameZh || x.nameEn}</T>
                {x.prev ? <T s={12} c={C.ok}>▲ {Math.round(pct(x) * 100)}%（之前 {money(x.prev)}）</T> : null}
                <T s={16} b c={C.price}>{money(x.price)}</T>
              </View>
            </Pressable>
          ))}
        </View>
        {list.length ? null : err && !home ? <Empty t="載入唔到資料，請檢查網絡" retry={load} />
          : <Empty busy={kind === 'mk' ? !sells : !home} t={(kind === 'mk' ? !sells : !home) ? '載入緊…' : kind === 'mk' ? '暫時未有玩家放售。' : '價格記錄未夠日子，過幾日就會見到升幅最大嘅卡。'} />}
      </View>
    </ScrollView>
    </View>
  );
}
