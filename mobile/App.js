import { useEffect } from 'react';
import * as SystemUI from 'expo-system-ui';
import { Appearance, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C } from './src/config';
import { boot, deckRows, emit, S, setLang, switchGame, useS } from './src/store';
import { onAlertTap } from './src/alerts';
import { initAuth } from './src/auth';
import { CH } from './src/chat';
import { ME } from './src/me';
import './src/mine';
import { onReport, Toast } from './src/toast';
import { StampHost } from './src/stamp';
import { EngineHost } from './src/engine';
import { HumanHost } from './src/human';
import { afterSheet, applyTheme, closeSheets, PageBar } from './src/ui';
import Home from './src/screens/Home';
import Market from './src/screens/Market';
import Trade from './src/screens/Trade';
import Deck from './src/screens/Deck';
import Me, { Login, Seen, Watch } from './src/screens/Me';
import Card, { Box } from './src/screens/Card';
import Post from './src/screens/Post';
import Checkout from './src/screens/Checkout';
import Chats, { Chat } from './src/screens/Chat';
import Settings, { Report } from './src/screens/Settings';
import Own from './src/screens/Own';
import Sets, { SetOne } from './src/screens/Sets';
import { Deals, Follows } from './src/screens/Mine';
import Info from './src/screens/Info';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const TABS = [['Home', '主頁', 'home', Home], ['Market', '比價', 'bar-chart', Market], ['Trade', '交易', 'swap-horizontal', Trade], ['Deck', '牌組', 'albums', Deck], ['Me', '我的', 'person', Me]];

function Tabs() {
  useS();
  const { bottom } = useSafeAreaInsets();
  const n = S.g ? deckRows().reduce((a, r) => a + r.q, 0) : 0;
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: C.price, tabBarInactiveTintColor: C.muted, tabBarLabelStyle: { fontSize: 11, lineHeight: 15 }, tabBarStyle: { height: 58 + bottom, paddingTop: 3 }, tabBarHideOnKeyboard: true }}>
      {TABS.map(([name, title, icon, component]) => (
        <Tab.Screen key={name} name={name} component={component} options={{ title, tabBarBadge: (name === 'Deck' ? n : name === 'Me' ? CH.n + ME.todo.news : 0) || undefined, tabBarBadgeStyle: { backgroundColor: C.accent, color: '#fff' }, tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? icon : `${icon}-outline`} size={22} color={color} /> }} />
      ))}
    </Tab.Navigator>
  );
}
const nav = createNavigationContainerRef();
onReport((text) => { const go = () => nav.isReady() && nav.navigate('Report', { text }); if (closeSheets()) afterSheet(go); else go(); });
export default function App() {
  useS();
  const phone = useColorScheme() === 'dark' ? 'dark' : 'light', name = S.theme === 'auto' ? phone : S.theme;
  applyTheme(name);
  const { dark } = C;
  useEffect(() => { emit(); SystemUI.setBackgroundColorAsync(C.bg).catch(() => {}); }, [name, S.size]); // 轉色、轉字體大細之後叫所有畫面重畫
  // 系統視窗、鍵盤同導覽列都跟住明暗
  useEffect(() => { if (S.ready) Appearance.setColorScheme?.(S.theme === 'auto' ? 'unspecified' : dark ? 'dark' : 'light'); }, [S.ready, S.theme]);
  const [fonts] = useFonts(Ionicons.font);
  useEffect(() => { initAuth().then(boot); }, []);
  const ready = S.ready && fonts;
  useEffect(() => {
    if (!ready) return undefined;
    // 撳減價通知：等畫面開好先轉去嗰張卡
    return onAlertTap(({ g, c, l, chat, name: who }) => {
      const go = (n = 0) => {
        if (!nav.isReady()) { if (n < 50) setTimeout(go, 100, n + 1); return; }
        if (chat) return nav.navigate('Chat', { id: chat, name: who });
        if (g !== S.gameId) switchGame(g);
        if (l !== S.lang) setLang(l);
        nav.navigate('Card', { id: c });
      };
      go();
    });
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const base = dark ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, primary: C.price, background: C.bg, card: C.bar, border: C.line, text: C.text } };
  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <StampHost />
      <EngineHost />
      <NavigationContainer ref={nav} theme={theme} documentTitle={{ enabled: false }}>
        <Stack.Navigator screenOptions={{ header: PageBar }}>
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
          <Stack.Screen name="Card" component={Card} options={{ title: '卡牌詳情' }} />
          <Stack.Screen name="Box" component={Box} options={{ title: '盒價' }} />
          <Stack.Screen name="Post" component={Post} options={({ route }) => ({ title: route.params?.from === 'scan' ? '影相放售' : '放帖' })} />
          <Stack.Screen name="Checkout" component={Checkout} options={({ route }) => ({ title: route.params?.mode === 'sell' ? '放售' : '結算' })} />
          <Stack.Screen name="Login" component={Login} options={{ title: '登入／註冊' }} />
          <Stack.Screen name="Chats" component={Chats} options={{ title: '信箱' }} />
          <Stack.Screen name="Chat" component={Chat} options={{ title: '訊息' }} />
          <Stack.Screen name="Settings" component={Settings} options={{ title: '設定' }} />
          <Stack.Screen name="Report" component={Report} options={{ title: '回報問題' }} />
          <Stack.Screen name="Movers" component={Info} options={{ title: '升跌榜' }} />
          <Stack.Screen name="Calendar" component={Info} options={{ title: '發售日曆' }} />
          <Stack.Screen name="Shops" component={Info} options={{ title: '香港卡舖' }} />
          <Stack.Screen name="Own" component={Own} options={{ title: '我的卡冊' }} />
          {/* 呢兩頁用到先載入，開 App 唔會慢咗 */}
          <Stack.Screen name="Scan" getComponent={() => require('./src/screens/Scan').default} options={({ route }) => ({ title: route.params?.sell ? '影相放售（試用）' : '影相加卡（試用）' })} />
          <Stack.Screen name="Battle" getComponent={() => require('./src/screens/Battle').default} options={{ title: '同電腦打（試用）' }} />
          <Stack.Screen name="Sets" component={Sets} options={{ title: '齊卡進度' }} />
          <Stack.Screen name="SetOne" component={SetOne} options={{ title: '仲欠嘅卡' }} />
          <Stack.Screen name="Deals" component={Deals} options={{ title: '成交紀錄' }} />
          <Stack.Screen name="Follows" component={Follows} options={{ title: '追蹤賣家' }} />
          <Stack.Screen name="Watch" component={Watch} options={{ title: '收藏' }} />
          <Stack.Screen name="Seen" component={Seen} options={{ title: '瀏覽紀錄' }} />
        </Stack.Navigator>
      </NavigationContainer>
      <HumanHost />
      <Toast />
    </SafeAreaProvider>
  );
}
