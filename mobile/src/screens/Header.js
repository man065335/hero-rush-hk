import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, SITE } from '../config';
import { game, gameList, S, setLang, switchGame } from '../store';
import { user } from '../auth';
import { CH } from '../chat';
import { ME } from '../me';
import { Hint, Icon, open, Sheet, T } from '../ui';

// 官方 Logo（[圖, 闊高比]）
const LOGO = {
  'hero-rush': [require('../../assets/games/hero-rush-bar.webp'), 358 / 160],
  'one-piece': [require('../../assets/games/one-piece-bar.webp'), 431 / 160],
  gundam: [require('../../assets/games/gundam-bar.webp'), 335 / 160],
  pokemon: [require('../../assets/games/pokemon-bar.webp'), 431 / 160],
  riftbound: [require('../../assets/games/riftbound-bar.webp'), 431 / 160],
  digimon: [require('../../assets/games/digimon-bar.webp'), 431 / 160],
  'union-arena': [require('../../assets/games/union-arena-bar.webp'), 431 / 160],
  'weiss-schwarz': [require('../../assets/games/weiss-schwarz-bar.webp'), 431 / 160],
  yugioh: [require('../../assets/games/yugioh-bar.webp'), 431 / 160],
  lorcana: [require('../../assets/games/lorcana-bar.webp'), 431 / 160],
  ultraman: [require('../../assets/games/ultraman-bar.webp'), 431 / 160],
  nikke: [require('../../assets/games/nikke-bar.webp'), 431 / 160],
  'fusion-world': [require('../../assets/games/fusion-world-bar.webp'), 431 / 160],
  godzilla: [require('../../assets/games/godzilla-bar.webp'), 431 / 160],
};
const Logo = ({ id, h }) => <Image source={LOGO[id][0]} style={{ height: h, width: h * LOGO[id][1], borderRadius: 6, flexShrink: 1 }} contentFit="contain" />;

// 左上角標誌：撳咗返主頁
export function HomeLogo({ s }) {
  const nav = useNavigation();
  return <Pressable onPress={() => nav.navigate('Home')} accessibilityRole="button" accessibilityLabel="返主頁"><Image source={require('../../assets/logo.png')} style={{ width: s, height: s }} /></Pressable>;
}
// 右上角「☰」選單：次序同網站 js/mobile.js 一樣。light = 主頁紅色頂欄；top = 喺畫面頂落幾多先開始
export function MenuBtn({ light, top }) {
  const nav = useNavigation(), ins = useSafeAreaInsets(), { height } = useWindowDimensions(), [on, setOn] = useState(false);
  const u = user(), n = u ? CH.n + ME.todo.news : 0;
  const go = (f) => () => { setOn(false); setTimeout(f, Platform.OS === 'ios' ? 60 : 0); }; // iPhone：等選單收埋先轉頁
  const item = (icon, t, f, cnt) => (
    <Pressable key={t} onPress={go(f)} accessibilityRole="button" accessibilityLabel={cnt ? `${t} ${cnt}` : t} android_ripple={{ color: '#80808044' }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 12 }}>
      <Icon n={icon} s={21} c={C.price} /><T s={15} numberOfLines={1} style={{ flexShrink: 1 }}>{t}</T>
      {cnt ? <View style={{ marginLeft: 'auto', minWidth: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: C.accent, alignItems: 'center' }}><T s={12} b c="#fff">{cnt}</T></View> : null}
    </Pressable>
  );
  const line = (k) => <View key={k} style={{ height: 1, marginVertical: 6, marginHorizontal: 4, backgroundColor: C.line }} />, to = (name) => () => nav.navigate(name), s = light ? 44 : 40;
  return (
    <>
      <Pressable onPress={() => setOn(true)} accessibilityRole="button" accessibilityLabel={n ? `選單，${n} 個未讀` : '選單'} style={{ width: light ? 44 : 42, height: s, borderRadius: light ? 10 : 9, alignItems: 'center', justifyContent: 'center', backgroundColor: light ? '#0003' : C.panel2 }}>
        <Icon n="menu" s={24} c={light ? '#fff' : C.text} />
        {n ? <View style={{ position: 'absolute', top: 5, right: 5, width: 9, height: 9, borderRadius: 5, backgroundColor: C.gold }} /> : null}
      </Pressable>
      <Modal visible={on} transparent animationType="none" onRequestClose={() => setOn(false)} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={{ flex: 1 }} onPress={() => setOn(false)} accessibilityLabel="關閉選單" />
        <View style={{ position: 'absolute', top: ins.top + top, right: light ? 12 : 8, minWidth: 214, maxWidth: '92%', maxHeight: height - ins.top - top - ins.bottom - 20, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, elevation: 12, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } }}>
          <ScrollView contentContainerStyle={{ padding: 6 }}>
            {item('person-outline', u ? u.name : '登入／註冊', to(u ? 'Settings' : 'Login'))}{item('mail-outline', '信箱', to('Chats'), n)}{item('settings-outline', '設定', to('Settings'))}
            {line('a')}{item('trending-up', '升跌榜', to('Movers'))}{item('calendar-outline', '發售日曆', to('Calendar'))}{item('location-outline', '香港卡舖', to('Shops'))}
            {line('b')}{item('chatbox-ellipses-outline', '回報問題', to('Report'))}{item('shield-checkmark-outline', '私隱政策', () => open(`${SITE}/privacy/`))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
// 比價、交易、牌組、我的共用頂欄（同網站手機版一樣）：標誌、遊戲（撳落去轉）、版本、選單
export default function Header() {
  const ins = useSafeAreaInsets();
  const [on, setOn] = useState(false);
  return (
    <View style={{ paddingTop: ins.top + 8, paddingBottom: 8, paddingHorizontal: 12, backgroundColor: C.bar, borderBottomWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <HomeLogo s={36} />
      <Pressable onPress={() => setOn(true)} accessibilityRole="button" accessibilityLabel={`切換遊戲，而家係 ${game().title}`} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 }}>
        <Logo id={S.gameId} h={36} /><Icon n="caret-down" s={13} c={C.price} />
      </Pressable>
      <View style={{ flexDirection: 'row', backgroundColor: C.panel2, borderRadius: 9, overflow: 'hidden' }}>
        {Object.entries(game().langs).map(([k, t]) => (
          <Pressable key={k} onPress={() => setLang(k)} accessibilityRole="button" accessibilityLabel={t} accessibilityState={{ selected: S.lang === k }} style={{ minHeight: 40, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: S.lang === k ? C.gold : 'transparent' }}>
            <T s={13} b={S.lang === k} c={S.lang === k ? '#000' : C.text}>{t.replace('版', '')}</T>
          </Pressable>
        ))}
      </View>
      <MenuBtn top={61} />
      <GameSheet visible={on} onClose={() => setOn(false)} />
    </View>
  );
}
export function GameSheet({ visible, onClose }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="切換遊戲">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}>
        {gameList().map(([id, g]) => (
          <Pressable key={id} onPress={() => { onClose(); if (id !== S.gameId) switchGame(id); }} accessibilityRole="button" accessibilityLabel={g.title} accessibilityState={{ selected: id === S.gameId }}
            style={{ width: '48.5%', gap: 5, padding: 8, borderRadius: 12, borderWidth: id === S.gameId ? 2 : 1, borderColor: id === S.gameId ? C.price : C.line, backgroundColor: C.panel2 }}>
            <Logo id={id} h={40} /><Hint numberOfLines={1}>{g.zh}</Hint>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}
