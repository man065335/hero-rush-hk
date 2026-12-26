// 每款遊戲嘅設定（全站共用一份，主頁、行情頁、遊戲頁都讀呢度）。網址第一段決定遊戲：/hero-rush/、/one-piece/
// short = 細標籤用嘅名，zh = 中文名
const GAMES = {
  'hero-rush': {
    title: 'Marvel Hero Rush', short: 'Hero Rush', zh: '漫威超英擊戰', logo: 'MARVEL HERO RUSH',
    data: '/data/', store: 'hr_', pngKey: 'herorush-deck', scan: true, battle: true, // battle：牌組頁有「同電腦打」，拎走呢個字就即刻收起
    langs: { en: '英文版', zh: '簡中版' },
    setOrder: ['BP', 'SP', 'LP', 'SD', 'CB', 'EB', 'TB', 'PB'],
    rarOrder: ['C', 'R', 'SR', 'UR', 'GR', 'ER', 'CR', 'PR', 'TR', 'MR', 'SEC', 'HR'],
    cardPages: true, trade: true, effectsFile: false,
    copyright: 'Marvel / Jason Entertainment',
  },
  'one-piece': {
    title: 'One Piece Card Game', short: 'One Piece', zh: '航海王卡牌遊戲', logo: 'ONE PIECE CARD GAME',
    data: '/data/one-piece/', store: 'op_', pngKey: 'onepiece-deck', yuyu: 'opc', scan: true,
    langs: { ja: '日文版' },
    setOrder: ['OP', 'ST', 'EB', 'PRB', 'FAMILY', 'P', 'LTD'],
    rarOrder: ['L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP卡', 'TR', 'P'],
    cardPages: false, trade: true, effectsFile: true,
    copyright: '尾田栄一郎／集英社・フジテレビ・東映アニメーション / BANDAI',
  },
  gundam: {
    title: 'GUNDAM CARD GAME', short: 'Gundam', zh: '高達卡牌遊戲', logo: 'GUNDAM CARD GAME',
    data: '/data/gundam/', store: 'gd_', pngKey: 'gundam-deck', yuyu: 'gcg', scan: true,
    langs: { ja: '日文版', en: '英文版' },
    setOrder: ['GD', 'ST', 'EB', 'SC', 'LTD', 'BETA', 'BASIC', 'P'],
    rarOrder: ['C', 'U', 'R', 'LR', 'P'],
    cardPages: false, trade: true, effectsFile: true,
    copyright: '創通・サンライズ / BANDAI',
  },
  pokemon: {
    title: 'Pokémon TCG', short: 'Pokémon', zh: '寶可夢集換式卡牌', logo: 'POKÉMON TCG',
    data: '/data/pokemon/', store: 'pk_', pngKey: 'pokemon-deck', yuyu: 'poc',
    langs: { ja: '日文版', en: '英文版' },
    setOrder: [], rarOrder: ['C', 'U', 'R', 'RR', 'RRR', 'DR', 'Holo Rare V', 'Holo Rare VMAX', 'Holo Rare VSTAR', 'RAD', 'Amazing Rare', 'TR', 'AR', 'IR', 'SR', 'SAR', 'SIR', 'UR', 'HR', 'MUR', 'MHR', 'ACE', 'S', 'SSR', 'SHR', 'Shiny rare V', 'Shiny rare VMAX', 'SUR', 'BWR', 'FUR', 'MA', 'MAR', 'PR'],
    cardPages: false, trade: true, effectsFile: false, byLang: true, sorted: true, shards: true, overseasFallback: true,
    copyright: 'Pokémon / Nintendo / Creatures / GAME FREAK',
  },
  // ---- 以下遊戲用共用引擎（scripts/games/engine.mjs）：卡表已經排好次序（sorted），走勢分 64 份（shards）----
  yugioh: {
    title: 'Yu-Gi-Oh! OCG', short: '遊戲王', zh: '遊戲王 OCG', logo: 'YU-GI-OH! OCG',
    data: '/data/yugioh/', store: 'yg_', pngKey: 'yugioh-deck', yuyu: 'ygo', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['N', 'NR', 'NPR', 'R', 'SR', 'SPR', 'UR', 'UPR', 'UL', 'SE', 'SEPR', 'EXSE', 'CR', 'PSE', '20SE', 'QSE', 'HR', 'GR', 'GSE', 'MIL', 'KCUR'],
    trade: true, sorted: true, shards: true, copyright: '高橋和希 スタジオ・ダイス／集英社 / KONAMI',
  },
  'weiss-schwarz': {
    title: 'Weiß Schwarz', short: 'WS 黑白雙翼', zh: '黑白雙翼', logo: 'WEIẞ SCHWARZ',
    data: '/data/weiss-schwarz/', store: 'ws_', pngKey: 'ws-deck', yuyu: 'ws', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['N', 'C', 'CC', 'CR', 'U', 'R', 'RR', 'RR+', 'RRR', 'RRR+', 'SR', 'OFR', 'SP', 'SSP', 'SSP+', 'SEC', 'SEC+', 'TD', 'RE', 'PR', 'PR+'],
    trade: true, sorted: true, shards: true, copyright: '各作品版權持有人 / bushiroad',
  },
  digimon: {
    title: 'Digimon Card Game', short: 'Digimon', zh: '數碼暴龍卡牌遊戲', logo: 'DIGIMON CARD GAME',
    data: '/data/digimon/', store: 'dg_', pngKey: 'digimon-deck', yuyu: 'digi', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['C', 'U', 'R', 'SR', 'UR', 'SEC', 'P'],
    trade: true, sorted: true, shards: true, copyright: '本郷あきよし・東映アニメーション / BANDAI',
  },
  'union-arena': {
    title: 'UNION ARENA', short: 'Union Arena', zh: 'Union Arena', logo: 'UNION ARENA',
    data: '/data/union-arena/', store: 'ua_', pngKey: 'unionarena-deck', yuyu: 'ua', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['C', 'U', 'R', 'SR', 'UR', 'SP', 'OBC', 'AP', 'PcC', 'PcR', 'PcSR', 'PR'],
    trade: true, sorted: true, shards: true, copyright: '各作品版權持有人 / BANDAI',
  },
  'fusion-world': {
    title: 'Dragon Ball Super Card Game Fusion World', short: 'Dragon Ball', zh: '龍珠超 Fusion World', logo: 'DRAGON BALL FUSION WORLD',
    data: '/data/fusion-world/', store: 'db_', pngKey: 'fusionworld-deck', yuyu: 'dbf', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['L', 'C', 'UC', 'R', 'SR', 'SCR', 'PR'],
    trade: true, sorted: true, shards: true, copyright: 'バードスタジオ／集英社・東映アニメーション / BANDAI',
  },
  riftbound: {
    title: 'Riftbound', short: 'Riftbound', zh: '符文戰場', logo: 'RIFTBOUND',
    data: '/data/riftbound/', store: 'rb_', pngKey: 'riftbound-deck', langs: { en: '英文版' }, setOrder: [], rarOrder: ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'],
    trade: true, sorted: true, shards: true, overseasFallback: true, copyright: `Riot Games。TCG單卡格價網 was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project`, // 後面嗰句係 Riot 規定要寫：https://developer.riotgames.com/policies/riftbound
  },
  lorcana: {
    title: 'Disney Lorcana TCG', short: 'Lorcana', zh: '迪士尼 Lorcana', logo: 'DISNEY LORCANA',
    data: '/data/lorcana/', store: 'lc_', pngKey: 'lorcana-deck', langs: { en: '英文版' }, setOrder: [], rarOrder: ['Common', 'Uncommon', 'Rare', 'Super rare', 'Legendary', 'Epic', 'Enchanted', 'Iconic', 'Promo'],
    trade: true, sorted: true, shards: true, overseasFallback: true, copyright: 'Disney / Ravensburger',
  },
  nikke: {
    title: 'NIKKE × NIVEL ARENA', short: 'NIKKE', zh: '勝利女神：妮姬', logo: 'NIKKE NIVEL ARENA',
    data: '/data/nikke/', store: 'nk_', pngKey: 'nikke-deck', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['C', 'R', 'SR', 'SPR', 'UR', 'L', 'SPL', 'SBR', 'SBL', 'SSL', 'ANL', 'P'],
    trade: true, sorted: true, shards: true, noShops: true, copyright: 'SHIFT UP / Mint Games',
  },
  ultraman: {
    title: 'ULTRAMAN CARD GAME', short: 'Ultraman', zh: '超人 Ultraman 卡牌遊戲', logo: 'ULTRAMAN CARD GAME',
    data: '/data/ultraman/', store: 'um_', pngKey: 'ultraman-deck', langs: { ja: '日文版' }, setOrder: [], rarOrder: ['C', 'U', 'R', 'RR', 'RRR', 'RRRR', 'SP', 'SSSP', 'UR', 'AP', 'ExP'],
    trade: true, sorted: true, shards: true, copyright: '円谷プロ',
  },
  // 日文、英文分開顯示（卡號唔同）；香港未搵到舖賣單卡，英文版用 TCGplayer 海外參考價
  godzilla: {
    title: 'GODZILLA CARD GAME', short: 'Godzilla', zh: '哥斯拉卡牌遊戲', logo: 'GODZILLA CARD GAME',
    data: '/data/godzilla/', store: 'gz_', pngKey: 'godzilla-deck', langs: { ja: '日文版', en: '英文版' }, setOrder: [], rarOrder: ['C', 'UC', 'R', 'SR', 'GR', 'SD', 'T', 'FC', 'P', 'RP', 'PP', 'SP', 'ReSP', 'SSP', 'SSPT', 'SSSP', 'GSSP', 'GSSSP', 'ACSP', 'ACSSP', 'CGP', 'PR', 'PRP', 'PRPP', 'PRSP', 'PRSSP', 'PRSSSP'],
    trade: true, byLang: true, sorted: true, shards: true, overseasFallback: true, noShops: true, copyright: 'TOHO / BUSHIROAD',
  },
};
// 未推出嘅遊戲：淨係喺主頁同發售日曆出現，官方有卡表先開價錢頁
const COMING = { naruto: { short: 'Naruto', langs: { ja: '日文版', en: '英文版' } } };
// 「設定 → 我玩開嘅遊戲」（跟部機；冇揀 = 空）。GAME_LIST：揀咗嘅排最前，選單同分頁都用呢個次序
const MY_GAMES = (() => { try { return JSON.parse(localStorage.getItem('hr_games')).filter((g) => Object.hasOwn(GAMES, g)); } catch { return []; } })();
const GAME_LIST = Object.entries(GAMES).sort(([a], [b]) => MY_GAMES.includes(b) - MY_GAMES.includes(a));
const GAME_ID = Object.hasOwn(GAMES, location.pathname.split('/')[1]) ? location.pathname.split('/')[1] : 'hero-rush';
const GAME = GAMES[GAME_ID];
