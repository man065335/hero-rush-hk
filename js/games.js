// 每款遊戲嘅設定。網址第一段決定遊戲：/hero-rush/、/one-piece/
const GAMES = {
  'hero-rush': {
    title: 'Marvel Hero Rush', logo: 'MARVEL HERO RUSH',
    data: '/data/', store: 'hr_', pngKey: 'herorush-deck',
    langs: { en: '英文版', zh: '簡中版' },
    setOrder: ['BP', 'SP', 'LP', 'SD', 'CB', 'EB', 'TB', 'PB'],
    rarOrder: ['C', 'R', 'SR', 'UR', 'GR', 'ER', 'CR', 'PR', 'TR', 'MR', 'SEC', 'HR'],
    cardPages: true, trade: true, effectsFile: false,
    copyright: 'Marvel / Jason Entertainment',
  },
  'one-piece': {
    title: 'One Piece Card Game', logo: 'ONE PIECE CARD GAME',
    data: '/data/one-piece/', store: 'op_', pngKey: 'onepiece-deck', yuyu: 'opc',
    langs: { ja: '日文版' },
    setOrder: ['OP', 'ST', 'EB', 'PRB', 'FAMILY', 'P', 'LTD'],
    rarOrder: ['L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP卡', 'TR', 'P'],
    cardPages: false, trade: true, effectsFile: true,
    copyright: '尾田栄一郎／集英社・フジテレビ・東映アニメーション / BANDAI',
  },
  gundam: {
    title: 'GUNDAM CARD GAME', logo: 'GUNDAM CARD GAME',
    data: '/data/gundam/', store: 'gd_', pngKey: 'gundam-deck', yuyu: 'gcg',
    langs: { ja: '日文版', en: '英文版' },
    setOrder: ['GD', 'ST', 'EB', 'SC', 'LTD', 'BETA', 'BASIC', 'P'],
    rarOrder: ['C', 'U', 'R', 'LR', 'P'],
    cardPages: false, trade: true, effectsFile: true,
    copyright: '創通・サンライズ / BANDAI',
  },
  pokemon: {
    title: 'Pokémon TCG', logo: 'POKÉMON TCG',
    data: '/data/pokemon/', store: 'pk_', pngKey: 'pokemon-deck', yuyu: 'poc',
    langs: { ja: '日文版', en: '英文版' },
    setOrder: [], rarOrder: ['C', 'U', 'R', 'RR', 'RRR', 'DR', 'TR', 'AR', 'IR', 'SR', 'SAR', 'SIR', 'UR', 'HR', 'MUR', 'MHR', 'ACE', 'S', 'SSR', 'BWR', 'FUR', 'MA', 'PR'],
    cardPages: false, trade: true, effectsFile: false, byLang: true, overseasFallback: true,
    copyright: 'Pokémon / Nintendo / Creatures / GAME FREAK',
  },
};
const GAME_ID = Object.hasOwn(GAMES, location.pathname.split('/')[1]) ? location.pathname.split('/')[1] : 'hero-rush';
const GAME = GAMES[GAME_ID];
