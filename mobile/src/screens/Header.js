import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, GAMES } from '../config';
import { game, S, setLang, switchGame } from '../store';
import { Hint, Icon, Sheet, T } from '../ui';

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
};
const Logo = ({ id, h }) => <Image source={LOGO[id][0]} style={{ height: h, width: h * LOGO[id][1], borderRadius: 6 }} />;

// 比價、交易、牌組共用頂欄：遊戲（撳落去轉）同版本
export default function Header() {
  const ins = useSafeAreaInsets();
  const [on, setOn] = useState(false);
  return (
    <View style={{ paddingTop: ins.top + 8, paddingBottom: 8, paddingHorizontal: 12, backgroundColor: C.bar, borderBottomWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <Pressable onPress={() => setOn(true)} accessibilityRole="button" accessibilityLabel={`轉遊戲，而家係 ${game().title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, flexShrink: 1 }}>
        <Logo id={S.gameId} h={40} /><Icon n="caret-down" s={12} c={C.price} />
      </Pressable>
      <View style={{ flexDirection: 'row', backgroundColor: C.panel2, borderRadius: 9, overflow: 'hidden' }}>
        {Object.entries(game().langs).map(([k, t]) => (
          <Pressable key={k} onPress={() => setLang(k)} accessibilityRole="button" accessibilityLabel={t} accessibilityState={{ selected: S.lang === k }} style={{ minHeight: 40, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: S.lang === k ? C.gold : 'transparent' }}>
            <T s={13} b={S.lang === k} c={S.lang === k ? '#000' : C.text}>{t.replace('版', '')}</T>
          </Pressable>
        ))}
      </View>
      <GameSheet visible={on} onClose={() => setOn(false)} />
    </View>
  );
}
export function GameSheet({ visible, onClose }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="轉遊戲">
      {Object.entries(GAMES).map(([id, g]) => (
        <Pressable key={id} onPress={() => { onClose(); if (id !== S.gameId) switchGame(id); }} accessibilityRole="button" accessibilityLabel={g.title} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: id === S.gameId ? C.gold : C.line }}>
          <View style={{ gap: 5 }}><Logo id={id} h={44} /><Hint>{g.zh}</Hint></View>
          {id === S.gameId ? <Icon n="checkmark" c={C.price} /> : null}
        </Pressable>
      ))}
    </Sheet>
  );
}
