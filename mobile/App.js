import { useEffect } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C } from './src/config';
import { boot, deckRows, S, useS } from './src/store';
import { initAuth } from './src/auth';
import { Toast } from './src/toast';
import Home from './src/screens/Home';
import Market from './src/screens/Market';
import Trade from './src/screens/Trade';
import Deck from './src/screens/Deck';
import Me, { Login, Watch } from './src/screens/Me';
import Card, { Box } from './src/screens/Card';
import Post from './src/screens/Post';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, primary: C.gold, background: C.bg, card: C.bar, border: C.line, text: C.text } };
const TABS = [['Home', '主頁', 'home', Home], ['Market', '比價', 'bar-chart', Market], ['Trade', '交易', 'swap-horizontal', Trade], ['Deck', '牌組', 'albums', Deck], ['Me', '我的', 'person', Me]];

function Tabs() {
  useS();
  const { bottom } = useSafeAreaInsets();
  const n = S.g ? deckRows().reduce((a, r) => a + r.q, 0) : 0;
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: C.gold, tabBarInactiveTintColor: C.muted, tabBarLabelStyle: { fontSize: 11, lineHeight: 15 }, tabBarStyle: { height: 58 + bottom, paddingTop: 3 }, tabBarHideOnKeyboard: true }}>
      {TABS.map(([name, title, icon, component]) => (
        <Tab.Screen key={name} name={name} component={component} options={{ title, tabBarBadge: name === 'Deck' && n ? n : undefined, tabBarBadgeStyle: { backgroundColor: C.accent, color: '#fff' }, tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? icon : `${icon}-outline`} size={22} color={color} /> }} />
      ))}
    </Tab.Navigator>
  );
}
export default function App() {
  useS();
  const [fonts] = useFonts(Ionicons.font);
  useEffect(() => { initAuth().then(boot); }, []);
  if (!S.ready || !fonts) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <NavigationContainer theme={theme} documentTitle={{ enabled: false }}>
        <Stack.Navigator screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
          <Stack.Screen name="Card" component={Card} options={{ title: '卡牌詳情' }} />
          <Stack.Screen name="Box" component={Box} options={{ title: '盒價' }} />
          <Stack.Screen name="Post" component={Post} options={{ title: '放帖' }} />
          <Stack.Screen name="Login" component={Login} options={{ title: '登入／註冊' }} />
          <Stack.Screen name="Watch" component={Watch} options={{ title: '我關注嘅卡' }} />
        </Stack.Navigator>
      </NavigationContainer>
      <Toast />
    </SafeAreaProvider>
  );
}
