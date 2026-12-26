// App 連去邊個網站同資料庫：正式場。雲端測試會將 TEST 改做 true 先編譯（.github/workflows），用測試場嘅假帖子同測試用真人驗證；俾人用嘅版本一定係 false。
export const TEST = false;
export const SITE = TEST ? 'https://staging.herorushcardprice-hk.pages.dev' : 'https://herorushcardprice-hk.pages.dev';
// 全部卡圖、原盒、散包圖放喺 Cloudflare R2（R2 自帶網址，有限速；有自己網域之後要換）
export const IMG_BASE = 'https://pub-cd9695d8eb5249baa81db5e475566a43.r2.dev';
export const SUPABASE_URL = TEST ? 'https://isrlzvoplebmtryzaedl.supabase.co' : 'https://epszrgeioeamhtoimhiv.supabase.co';
export const SUPABASE_KEY = TEST ? 'sb_publishable_CQXPxUFmclNefp2RhJDjKA_GHSJeBu5' : 'sb_publishable_k40MMeJrPHl1nO-SVIQWFw_rJZttH0X'; // publishable key，可以公開

// 背景色：同網站 css/theme.css 一致；auto = 跟手機明亮／暗黑模式。C 永遠係而家用緊嗰套（轉色喺 ui.js 嘅 applyTheme）。
// gold 用嚟做底色同框；price 係價錢同重點字（淺底要深色先睇得清）；series 係走勢圖線色（每種底色都驗證過色盲分辨）
const DARK = {
  dark: true, bg: '#0f1117', bar: '#0d0f15', panel: '#181b24', panel2: '#20242f', line: '#2c3140',
  text: '#e8eaf0', muted: '#8b93a7', accent: '#de3131', gold: '#f5c518', price: '#f5c518', info: '#6fb1ff', ok: '#3ccf7a', down: '#3ccf7a', up: '#ff7b7b',
  series: ['#338ced', '#e76624', '#00a888', '#d28e05'],
};
const LIGHT = {
  dark: false, bg: '#f3f4f8', bar: '#ffffff', panel: '#ffffff', panel2: '#e9ebf1', line: '#d6dae4',
  text: '#171a22', muted: '#555d70', accent: '#d42b2b', gold: '#f5c518', price: '#8a4d00', info: '#1a5fb4', ok: '#14703a', down: '#14703a', up: '#c02626',
  series: ['#1f7fd6', '#d9571a', '#008f70', '#b87700'],
};
export const THEMES = {
  dark: DARK,
  black: { ...DARK, bg: '#000000', bar: '#000000', panel: '#101114', panel2: '#1b1d22', line: '#2c2f38', muted: '#9299ab' },
  navy: { ...DARK, bg: '#0b1730', bar: '#091327', panel: '#13223f', panel2: '#1b2d50', line: '#2f4570', text: '#e8eefb', muted: '#9db0d3' },
  green: { ...DARK, bg: '#0d1f18', bar: '#0a1913', panel: '#142b22', panel2: '#1c382d', line: '#2f5444', text: '#e6f2ec', muted: '#9abbab' },
  light: LIGHT,
  cream: { ...LIGHT, bg: '#f5eddd', bar: '#fffaf0', panel: '#fffaf0', panel2: '#eee4d0', line: '#d8cab0', text: '#2a2318', muted: '#655943', accent: '#c92a2a', price: '#7d4400', info: '#1a589f', ok: '#17663a', down: '#17663a', up: '#b32323' },
};
export const THEME_NAME = { auto: '跟手機設定', dark: '深灰', black: '純黑', navy: '深藍', green: '深綠', light: '明亮', cream: '米色' };
export const C = { ...DARK };

// 每款遊戲設定（同網站 js/games.js 一致）
export const GAMES = {
  'hero-rush': {
    title: 'Marvel Hero Rush', logo: 'MARVEL HERO RUSH', short: 'Hero Rush', zh: '漫威超英擊戰', color: '#e23636', data: '/data/',
    langs: { en: '英文版', zh: '簡中版' }, setOrder: ['BP', 'SP', 'LP', 'SD', 'CB', 'EB', 'TB', 'PB'],
    rarOrder: ['C', 'R', 'SR', 'UR', 'GR', 'ER', 'CR', 'PR', 'TR', 'MR', 'SEC', 'HR'], effectsFile: false, scan: true, battle: true, // battle：牌組頁有「同電腦打」，scan：影相加卡（同網站 js/games.js 一致）
    copyright: 'Marvel / Jason Entertainment',
  },
  'one-piece': {
    title: 'One Piece Card Game', logo: 'ONE PIECE CARD GAME', short: 'One Piece', zh: '航海王卡牌遊戲', color: '#1d5fc4', data: '/data/one-piece/', yuyu: 'opc',
    langs: { ja: '日文版' }, setOrder: ['OP', 'ST', 'EB', 'PRB', 'FAMILY', 'P', 'LTD'],
    rarOrder: ['L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP卡', 'TR', 'P'], effectsFile: true, scan: true,
    copyright: '尾田栄一郎／集英社・フジテレビ・東映アニメーション / BANDAI',
  },
  gundam: {
    title: 'GUNDAM CARD GAME', logo: 'GUNDAM CARD GAME', short: 'Gundam', zh: '高達卡牌遊戲', color: '#22335c', data: '/data/gundam/', yuyu: 'gcg',
    langs: { ja: '日文版', en: '英文版' }, setOrder: ['GD', 'ST', 'EB', 'SC', 'LTD', 'BETA', 'BASIC', 'P'],
    rarOrder: ['C', 'U', 'R', 'LR', 'P'], effectsFile: true, scan: true,
    copyright: '創通・サンライズ / BANDAI',
  },
  // 寶可夢：日文同英文係兩套唔同嘅卡（卡號、系列都唔同），每張卡有 lang，淨係顯示揀咗嗰個語言
  pokemon: {
    title: 'Pokémon TCG', logo: 'POKÉMON TCG', short: 'Pokémon', zh: '寶可夢集換式卡牌', color: '#d6a400', data: '/data/pokemon/', yuyu: 'poc',
    langs: { ja: '日文版', en: '英文版' }, setOrder: [], byLang: true, sorted: true, shards: true, overseasFallback: true,
    rarOrder: ['C', 'U', 'R', 'RR', 'RRR', 'DR', 'Holo Rare V', 'Holo Rare VMAX', 'Holo Rare VSTAR', 'RAD', 'Amazing Rare', 'TR', 'AR', 'IR', 'SR', 'SAR', 'SIR', 'UR', 'HR', 'MUR', 'MHR', 'ACE', 'S', 'SSR', 'SHR', 'Shiny rare V', 'Shiny rare VMAX', 'SUR', 'BWR', 'FUR', 'MA', 'MAR', 'PR'], effectsFile: false,
    copyright: 'Pokémon / Nintendo / Creatures / GAME FREAK',
  },
  // ---- 以下遊戲嘅卡表已經排好次序（sorted），走勢分 64 份（shards）----
  yugioh: {
    title: 'Yu-Gi-Oh! OCG', logo: 'YU-GI-OH! OCG', short: '遊戲王', zh: '遊戲王 OCG', color: '#a8322a', data: '/data/yugioh/', yuyu: 'ygo',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, rarOrder: ['N', 'NR', 'NPR', 'R', 'SR', 'SPR', 'UR', 'UPR', 'UL', 'SE', 'SEPR', 'EXSE', 'CR', 'PSE', '20SE', 'QSE', 'HR', 'GR', 'GSE', 'MIL', 'KCUR'], effectsFile: false,
    copyright: '高橋和希 スタジオ・ダイス／集英社 / KONAMI',
  },
  'weiss-schwarz': {
    title: 'Weiß Schwarz', logo: 'WEIẞ SCHWARZ', short: 'WS 黑白雙翼', zh: '黑白雙翼', color: '#5b6f8f', data: '/data/weiss-schwarz/', yuyu: 'ws',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, rarOrder: ['N', 'C', 'CC', 'CR', 'U', 'R', 'RR', 'RR+', 'RRR', 'RRR+', 'SR', 'OFR', 'SP', 'SSP', 'SSP+', 'SEC', 'SEC+', 'TD', 'RE', 'PR', 'PR+'], effectsFile: false,
    copyright: '各作品版權持有人 / bushiroad',
  },
  digimon: {
    title: 'Digimon Card Game', logo: 'DIGIMON CARD GAME', short: 'Digimon', zh: '數碼暴龍卡牌遊戲', color: '#1766b5', data: '/data/digimon/', yuyu: 'digi',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, rarOrder: ['C', 'U', 'R', 'SR', 'UR', 'SEC', 'P'], effectsFile: false,
    copyright: '本郷あきよし・東映アニメーション / BANDAI',
  },
  'union-arena': {
    title: 'UNION ARENA', logo: 'UNION ARENA', short: 'Union Arena', zh: 'Union Arena', color: '#e60012', data: '/data/union-arena/', yuyu: 'ua',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, rarOrder: ['C', 'U', 'R', 'SR', 'UR', 'SP', 'OBC', 'AP', 'PcC', 'PcR', 'PcSR', 'PR'], effectsFile: false,
    copyright: '各作品版權持有人 / BANDAI',
  },
  'fusion-world': {
    title: 'Dragon Ball Super Card Game Fusion World', logo: 'DRAGON BALL FUSION WORLD', short: 'Dragon Ball', zh: '龍珠超 Fusion World', color: '#e8731a', data: '/data/fusion-world/', yuyu: 'dbf',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, rarOrder: ['L', 'C', 'UC', 'R', 'SR', 'SCR', 'PR'], effectsFile: false,
    copyright: 'バードスタジオ／集英社・東映アニメーション / BANDAI',
  },
  riftbound: {
    title: 'Riftbound', logo: 'RIFTBOUND', short: 'Riftbound', zh: '符文戰場', color: '#14202b', data: '/data/riftbound/',
    langs: { en: '英文版' }, setOrder: [], sorted: true, shards: true, overseasFallback: true, rarOrder: ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'], effectsFile: false,
    copyright: `Riot Games。TCG單卡格價網 was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project`, // 後面嗰句係 Riot 規定要寫：https://developer.riotgames.com/policies/riftbound
  },
  lorcana: {
    title: 'Disney Lorcana TCG', logo: 'DISNEY LORCANA', short: 'Lorcana', zh: '迪士尼 Lorcana', color: '#1d1440', data: '/data/lorcana/',
    langs: { en: '英文版' }, setOrder: [], sorted: true, shards: true, overseasFallback: true, rarOrder: ['Common', 'Uncommon', 'Rare', 'Super rare', 'Legendary', 'Epic', 'Enchanted', 'Iconic', 'Promo'], effectsFile: false,
    copyright: 'Disney / Ravensburger',
  },
  nikke: {
    title: 'NIKKE × NIVEL ARENA', logo: 'NIKKE NIVEL ARENA', short: 'NIKKE', zh: '勝利女神：妮姬', color: '#3a3a3a', data: '/data/nikke/',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, noShops: true, rarOrder: ['C', 'R', 'SR', 'SPR', 'UR', 'L', 'SPL', 'SBR', 'SBL', 'SSL', 'ANL', 'P'], effectsFile: false,
    copyright: 'SHIFT UP / Mint Games',
  },
  ultraman: {
    title: 'ULTRAMAN CARD GAME', logo: 'ULTRAMAN CARD GAME', short: 'Ultraman', zh: '超人 Ultraman 卡牌遊戲', color: '#d8272c', data: '/data/ultraman/',
    langs: { ja: '日文版' }, setOrder: [], sorted: true, shards: true, rarOrder: ['C', 'U', 'R', 'RR', 'RRR', 'RRRR', 'SP', 'SSSP', 'UR', 'AP', 'ExP'], effectsFile: false,
    copyright: '円谷プロ',
  },
  godzilla: {
    title: 'GODZILLA CARD GAME', logo: 'GODZILLA CARD GAME', short: 'Godzilla', zh: '哥斯拉卡牌遊戲', color: '#1c1c1c', data: '/data/godzilla/',
    langs: { ja: '日文版', en: '英文版' }, setOrder: [], byLang: true, sorted: true, shards: true, overseasFallback: true, noShops: true, effectsFile: false,
    rarOrder: ['C', 'UC', 'R', 'SR', 'GR', 'SD', 'T', 'FC', 'P', 'RP', 'PP', 'SP', 'ReSP', 'SSP', 'SSPT', 'SSSP', 'GSSP', 'GSSSP', 'ACSP', 'ACSSP', 'CGP', 'PR', 'PRP', 'PRPP', 'PRSP', 'PRSSP', 'PRSSSP'],
    copyright: 'TOHO / BUSHIROAD',
  },
};
// 未推出嘅遊戲：淨係喺主頁同發售日曆出現（同網站 js/games.js 一致）
export const COMING = { naruto: { short: 'Naruto', zh: '火影忍者卡牌遊戲', langs: { ja: '日文版', en: '英文版' } } };
