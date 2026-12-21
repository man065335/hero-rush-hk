// App 連去邊個網站同資料庫。而家係測試場；轉正式時改呢度（同 app.json 嘅名同 package）。
export const SITE = 'https://staging.herorushcardprice-hk.pages.dev';
export const SUPABASE_URL = 'https://isrlzvoplebmtryzaedl.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_CQXPxUFmclNefp2RhJDjKA_GHSJeBu5'; // publishable key，可以公開

export const C = {
  bg: '#0f1117', bar: '#0d0f15', panel: '#181b24', panel2: '#20242f', line: '#2c3140',
  text: '#e8eaf0', muted: '#8b93a7', accent: '#e23636', gold: '#f5c518', ok: '#3ccf7a', down: '#3ccf7a', up: '#ff7b7b',
};

// 每款遊戲設定（同網站 js/games.js 一致）
export const GAMES = {
  'hero-rush': {
    title: 'Marvel Hero Rush', logo: 'MARVEL HERO RUSH', short: 'Hero Rush', zh: '漫威超英擊戰', color: '#e23636', data: '/data/',
    langs: { en: '英文版', zh: '簡中版' }, setOrder: ['BP', 'SP', 'LP', 'SD', 'CB', 'EB', 'TB', 'PB'],
    rarOrder: ['C', 'R', 'SR', 'UR', 'GR', 'ER', 'CR', 'PR', 'TR', 'MR', 'SEC', 'HR'], effectsFile: false,
    copyright: 'Marvel / Jason Entertainment',
  },
  'one-piece': {
    title: 'One Piece Card Game', logo: 'ONE PIECE CARD GAME', short: 'One Piece', zh: '航海王卡牌遊戲', color: '#1d5fc4', data: '/data/one-piece/',
    langs: { ja: '日文版', tc: '繁中版', en: '英文版' }, setOrder: ['OP', 'ST', 'EB', 'PRB', 'FAMILY', 'P', 'LTD'],
    rarOrder: ['L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP卡', 'TR', 'P'], effectsFile: true,
    copyright: '尾田栄一郎／集英社・フジテレビ・東映アニメーション / BANDAI',
  },
  gundam: {
    title: 'GUNDAM CARD GAME', logo: 'GUNDAM CARD GAME', short: 'Gundam', zh: '高達卡牌遊戲', color: '#22335c', data: '/data/gundam/',
    langs: { ja: '日文版', tc: '繁中版', en: '英文版' }, setOrder: ['GD', 'ST', 'EB', 'SC', 'LTD', 'BETA', 'BASIC', 'P'],
    rarOrder: ['C', 'U', 'R', 'LR', 'P'], effectsFile: true,
    copyright: '創通・サンライズ / BANDAI',
  },
};
