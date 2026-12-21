'use strict';
// 介面語言（中文／English）。卡牌版本（英文版／簡中版）係另一個設定，喺 app.js。
// 用法：T('中文原文') 或 T('{n} 張', { n: 3 })。HTML 入面嘅固定文字會自動翻譯。
// 加新文字：喺 EN 加一行「中文原文: 英文」就得；冇翻譯嘅會照顯示中文。

const UI = (() => {
  const q = new URLSearchParams(location.search).get('ui');
  if (q === 'en' || q === 'zh') { localStorage.setItem('hr_ui', q); return q; }
  const saved = localStorage.getItem('hr_ui');
  if (saved === 'en' || saved === 'zh') return saved;
  // 第一次嚟：喺香港／澳門或者瀏覽器係中文就用中文，否則用英文
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (tz === 'Asia/Hong_Kong' || tz === 'Asia/Macau') return 'zh';
  return (navigator.languages || [navigator.language]).some((l) => /^zh/i.test(l)) ? 'zh' : 'en';
})();

const EN = {
  // ---- 頁頭／分頁 ----
  'Marvel Hero Rush 單卡格價網 & 組牌工具': 'Marvel Hero Rush Card Price Checker & Deck Builder',
  '單卡格價網': 'Card Prices',
  '載入中…': 'Loading…',
  '卡牌比價': 'Prices',
  '交易區': 'Trade',
  '我的牌組': 'My Decks',
  '版本': 'Edition',
  '英文版': 'English',
  '簡中版': 'S. Chinese',
  '價格更新於 {t} · {n} 張卡': 'Updated {t} · {n} cards',
  '{n} 張卡 · 未有價格資料': '{n} cards · no price data yet',
  '載入資料失敗：請用網頁伺服器開啟（例如 npx serve）': 'Failed to load data: open via a web server (e.g. npx serve)',

  // ---- 卡牌比價 ----
  '搜尋卡名或編號，例如 Iron Man / BP01-001': 'Search card name or number, e.g. Iron Man / BP01-001',
  '顯示方式': 'View',
  '格仔': 'Grid',
  '▦ 格仔': '▦ Grid',
  '列表比價': 'Compare list',
  '☰ 列表比價': '☰ Compare list',
  '篩選 ▾': 'Filters ▾',
  '全部系列': 'All sets',
  '全部稀有度': 'All rarities',
  '全部卡店': 'All shops',
  '按編號': 'By number',
  '最低價 ↑': 'Lowest price ↑',
  '最低價 ↓': 'Lowest price ↓',
  '報價數量 ↓': 'Most offers',
  '只顯示有報價': 'With prices only',
  '只計有貨': 'In stock only',
  '計埋海外報價': 'Include overseas',
  '海外價已換算港幣，未計運費': 'Overseas prices converted to HKD, shipping not included',
  '顯示更多': 'Show more',
  '牌組': 'Deck',
  '查看牌組 / 匯出': 'View deck / Export',
  '香港卡店': 'Hong Kong shops',
  '海外': 'Overseas',
  '玩家報價': 'Player listings',
  '卡店售價': 'Shop price',
  '玩家掛牌': 'Player listing',
  '較上次記錄 {p}': 'Previous record {p}',
  '多源': 'many sources',
  '雙源': '2 sources',
  '單一來源': 'single source',
  '最平：{s}': 'Cheapest: {s}',
  '{n} 個報價 · {d}': '{n} offers · {d}',
  '暫無公開報價': 'No public prices yet',
  '加入牌組': 'Add to deck',
  '有貨': 'In stock',
  '缺貨': 'Out of stock',
  '最平': 'Lowest',
  '異畫': 'Parallel',
  '再版': 'Reprint',
  '全部 {n} 個版本': 'All {n} versions',
  '卡牌': 'Card',
  '{n} 張卡（{w} 張有{l}報價）': '{n} cards ({w} with {l} prices)',
  '新加坡': 'Singapore',
  '馬來西亞': 'Malaysia',
  '台灣': 'Taiwan',
  '菲律賓': 'Philippines',
  '香港': 'Hong Kong',
  '本站交易區': 'This site’s trade board',
  '露天拍賣 Ruten': 'Ruten',
  '（{c}）': ' ({c})',

  // ---- 卡牌彈窗 ----
  '關閉': 'Close',
  '張在牌組中': 'in your deck',
  '各卡店報價': 'Prices by shop',
  '來源': 'Source',
  '價錢': 'Price',
  '狀態': 'Status',
  '類型': 'Type',
  '連結': 'Link',
  '暫無{l}公開報價': 'No public {l} prices yet',
  '價格只供參考，交易前請向賣家確認。海外價以當日匯率換算港幣，未計運費及關稅。': 'Prices are for reference only; confirm with the seller before buying. Overseas prices are converted to HKD at the daily rate, excluding shipping and duties.',
  '我要放售此卡': 'Sell this card',
  '我要徵求此卡': 'Want this card',
  '官方卡表未收錄此版本，圖片暫用普通版': 'Not in the official card list yet; image shows the regular print',

  // ---- 價格走勢 ----
  '香港最低': 'HK lowest',
  '香港中位數': 'HK median',
  '海外最低': 'Overseas lowest',
  '玩家放售最低': 'Player listing lowest',
  '登入': 'Log in',
  '註冊': 'Sign up',
  '登入 ID': 'Login ID',
  '密碼': 'Password',
  '再輸入一次密碼': 'Confirm password',
  '電郵（用嚟確認註冊，唔會公開）': 'Email (for confirming sign-up, not public)',
  '呢個登入 ID 已經有人用': 'That login ID is taken',
  '登入 ID 或密碼唔啱': 'Wrong login ID or password',
  '呢個電郵已經註冊咗': 'That email is already registered',
  '電郵未確認：請先撳確認信入面嘅連結': 'Email not confirmed: open the link in the confirmation email first',
  '試錯太多次，請 15 分鐘後再試': 'Too many failed attempts, try again in 15 minutes',
  '登入 ID 要 3–20 個字，只可以用細楷英文、數字同 _': 'Login ID must be 3–20 characters: a–z, 0–9 and _',
  '密碼最少 {n} 個字': 'Password must be at least {n} characters',
  '兩次輸入嘅密碼唔一樣': 'Passwords do not match',
  '確認信已經寄咗去 {e}。請撳信入面嘅連結完成註冊（可能喺垃圾郵件）；完成之後就可以用登入 ID 同密碼登入。': 'A confirmation email was sent to {e}. Open the link to finish signing up (check spam); then log in with your login ID and password.',
  '註冊成功，已登入：{e}': 'Signed up and logged in: {e}',
  '密碼已更新': 'Password updated',
  '改唔到密碼：': 'Could not change password: ',
  '儲存密碼': 'Save password',
  '設定／更改密碼': 'Set / change password',
  '登出': 'Log out',
  '已登出': 'Logged out',
  '已登入：{e}': 'Logged in: {e}',
  '登入失敗：': 'Login failed: ',
  '登入已過期，請重新登入': 'Session expired, please log in again',
  '請先登入': 'Please log in first',
  '寄登入連結': 'Send login link',
  '寄唔到登入連結：': 'Could not send login link: ',
  '用 Google 登入': 'Continue with Google',
  '已登入：': 'Logged in: ',
  '電郵': 'Email',
  '登入連結已經寄咗去 {e}，請喺同一部機撳信入面嘅連結（可能喺垃圾郵件）。': 'A login link was sent to {e}. Open it on this same device (check spam).',
  '放帖要先登入。登入之後喺任何裝置都可以改價同落架。': 'Log in to post. Once logged in you can edit or close your posts from any device.',
  '用電郵登入，唔使密碼：我哋會寄一條登入連結俾你。第一次登入就會自動開帳戶。': 'Log in with email, no password: we will send you a login link. Your account is created on first login.',
  '登入咗之後，你放嘅帖喺任何裝置都可以改價同落架。': 'While logged in you can edit or close your posts from any device.',
  '持平': 'No change',
  '▲ 升': '▲ Up',
  '▼ 跌': '▼ Down',
  '每日價格走勢圖': 'Daily price chart',
  '載入價格走勢…': 'Loading price history…',
  '價格走勢': 'Price history',
  '暫時未有{l}價格記錄。': 'No {l} price history yet.',
  '{n} 日': '{n} days',
  '香港最低價': 'HK lowest',
  '香港暫無有貨報價': 'No in-stock HK prices',
  '（全部缺貨，顯示卡舖標價）': '(all sold out — showing listed prices)',
  '{n} 日內最低 {lo}／最高 {hi}': '{n}-day low {lo} / high {hi}',
  '已記錄 {n} 日。每次價格更新都會記低當日價錢，走勢會逐日累積。': '{n} day(s) recorded. Each price update saves the day’s prices, so the chart grows daily.',
  '每日價格表（{n} 日）': 'Daily price table ({n} days)',
  '日期': 'Date',
  '升跌': 'Change',

  // ---- 牌組 ----
  '牌組名稱': 'Deck name',
  '新增牌組': 'New deck',
  '複製': 'Duplicate',
  '刪除': 'Delete',
  '牌組預覽': 'Deck preview',
  '卡牌清單': 'Card list',
  '編號': 'No.',
  '卡名': 'Name',
  '數量': 'Qty',
  '參考最平價': 'Cheapest price',
  '你的單價': 'Your price',
  '小計': 'Subtotal',
  '合共': 'Total',
  '（未填單價就用參考最平價）': '(cheapest price used when blank)',
  '全部重設為參考價': 'Reset all to cheapest',
  '「你的單價」可以自由改，用嚟出售或者收購；匯出圖片、CSV、分享連結同一鍵放帖都會用呢個價。': '“Your price” is editable for selling or buying; exports, share links and one-click posts use it.',
  '牌組未有卡牌。去「卡牌比價」按 ＋ 加入。': 'This deck is empty. Go to “Prices” and tap ＋ to add cards.',
  '一鍵徵求牌組的卡': 'Post “want” for deck cards',
  '一鍵出售牌組的卡': 'Post “sell” for deck cards',
  '匯出': 'Export',
  '下載牌組圖片 (PNG)': 'Download deck image (PNG)',
  '複製文字清單': 'Copy text list',
  '下載 .txt': 'Download .txt',
  '下載 CSV（連價格）': 'Download CSV (with prices)',
  '複製分享連結': 'Copy share link',
  '圖片樣式': 'Image style',
  '卡圖格仔': 'Card grid',
  '清單': 'List',
  '顯示價格': 'Show prices',
  '匯入': 'Import',
  '每行一張：數量 卡號\n例如：\n4 BP01-001_UR\n2 SP01-010': 'One card per line: qty card-no.\ne.g.\n4 BP01-001_UR\n2 SP01-010',
  '匯入到目前牌組': 'Import into current deck',
  '或者揀返本網站匯出嘅牌組圖片（有 QR code，經 WhatsApp 傳過都得），還原成一副新牌組：': 'Or pick a deck image exported from this site (with QR code; WhatsApp-compressed is fine) to restore it as a new deck:',
  '一間店買齊？': 'Buy all from one shop?',
  '如果只喺一間卡店買，可買到幾多張、要幾錢：': 'If you buy from a single shop, how many you can get and the cost:',
  '新牌組': 'New deck',
  '我的第一副牌': 'My first deck',
  '未命名': 'Untitled',
  '{n} 張 · {m}': '{n} cards · {m}',
  '未有卡牌': 'No cards yet',
  '共 {n} 張 / {k} 款': '{n} cards / {k} unique',
  '(缺貨)': '(out of stock)',
  '暫無報價': 'No price',
  '自訂': 'Custom',
  '（{n} 款未有價錢）': ' ({n} without price)',
  '{h}/{n} 款 · {m}': '{h}/{n} cards · {m}',
  '未有資料': 'No data',
  '交易區有 <b>{s}</b> 個出售帖、<b>{w}</b> 個徵求帖涉及你牌組嘅卡。<a href="#" id="deckMatchGo">去睇</a>': 'The trade board has <b>{s}</b> sell and <b>{w}</b> want posts for cards in your deck. <a href="#" id="deckMatchGo">View</a>',
  '交易區暫時未有涉及你牌組嘅帖子。': 'No trade posts involve your deck’s cards yet.',
  '# {d}（{l}）— 共 {n} 張': '# {d} ({l}) — {n} cards',
  '卡號': 'Card ID',
  '稀有度': 'Rarity',
  '單價': 'Price',
  '牌組未有卡牌': 'This deck has no cards',
  '正在生成圖片…': 'Generating image…',
  '未定價': 'No price',
  '{p} / 張': '{p} each',
  '{n} 張': '{n} cards',
  '{l} · {k} 款': '{l} · {k} unique',
  ' · 合共 {m}': ' · Total {m}',
  '用手機掃描，即可匯入呢副牌組': 'Scan with your phone to import this deck',
  '或者喺網站「匯入」揀返呢張圖': 'or pick this image under “Import” on the site',
  '分享牌組': 'Shared deck',
  '（匯入）': ' (imported)',
  '已從{f}匯入牌組「{d}」': 'Imported deck “{d}” from {f}',
  '分享連結': 'share link',
  '分享連結無效': 'Invalid share link',
  '圖片': 'image',
  '圖片 QR code': 'image QR code',
  '讀取緊 QR code…': 'Reading QR code…',
  '呢張圖讀唔到牌組：要用本網站匯出、有 QR code 嘅牌組圖片': 'No deck found in this image: use a deck image with a QR code exported from this site',
  '已匯入 {n} 行': 'Imported {n} line(s)',
  '，{n} 行無法辨認': ', {n} not recognised',
  '# 無法辨認：': '# Not recognised:',
  '請手動複製：': 'Copy manually:',
  '將所有自訂單價重設為參考最平價？': 'Reset all your prices to the cheapest price?',
  '已加入：{c}': 'Added: {c}',
  ' (複製)': ' (copy)',
  '刪除牌組「{d}」？': 'Delete deck “{d}”?',
  '已複製文字清單': 'Text list copied',
  '已複製分享連結': 'Share link copied',
  '已複製': 'Copied',

  // ---- 交易區 ----
  '示範模式：帖子只會儲存喺你呢部機嘅瀏覽器，其他人睇唔到。管理員設定 Supabase 後就會變成公開交易區。': 'Demo mode: posts are saved only in this browser and others can’t see them.',
  '全部': 'All',
  '出售': 'Sell',
  '徵求': 'Want',
  '搜尋卡名、編號、地區、賣家': 'Search name, number, area, seller',
  '全部版本': 'All editions',
  '只顯示我牌組入面的卡': 'Only cards in my deck',
  '重新載入': 'Reload',
  '＋ 放帖（出售／徵求）': '＋ New post (sell / want)',
  '我的帖子': 'My posts',
  '最新帖子': 'Latest posts',
  '本站只提供刊登及配對，交易由買賣雙方自行聯絡進行。建議面交或使用有保障的付款方式，小心騙徒。': 'This site only lists posts; buyers and sellers deal directly. Meet in person or use protected payments, and beware of scams.',
  '全新': 'Mint',
  '近全新': 'Near mint',
  '有使用痕跡': 'Played',
  '其他': 'Other',
  '載入真人驗證失敗，請檢查網絡': 'Couldn’t load the human check; check your connection',
  '真人驗證中…': 'Checking you’re human…',
  '真人驗證失敗，請再試': 'Human check failed, please try again',
  '真人驗證逾時，請再試': 'Human check timed out, please try again',
  '真人驗證失敗，請重新再試': 'Human check failed, please try again',
  '{n} 分鐘前': '{n} min ago',
  '{n} 小時前': '{n} h ago',
  '{n} 日前': '{n} d ago',
  '可議': 'Negotiable',
  '多卡': 'Multi-card',
  '{t} {k} 款卡（共 {n} 張）': '{t} {k} cards ({n} total)',
  '總預算 ': 'Total budget ',
  '部分預算 ': 'Partial budget ',
  '合共 ': 'Total ',
  '已標價部分 ': 'Priced items ',
  '價錢可議': 'Price negotiable',
  '睇晒卡牌清單': 'Show all cards',
  '匿名': 'Anonymous',
  '聯絡 {c}': 'Contact via {c}',
  '已成交／落架': 'Sold / remove',
  '檢舉': 'Report',
  '改價': 'Edit price',
  '× {n} 張': '× {n}',
  '暫時未有帖子。做第一個放帖嘅人啦！': 'No posts yet. Be the first to post!',
  '{n} 個帖子': '{n} posts',
  '交易區帖子（{n}）': 'Trade posts ({n})',
  '交易區載入失敗：': 'Trade board failed to load: ',
  '預算 HK$（可留空）': 'Budget HK$ (optional)',
  '售價 HK$': 'Price HK$',
  '請由清單揀選卡牌': 'Please pick a card from the list',
  '請填寫聯絡方法': 'Please enter your contact',
  '已放帖！可以喺「我的帖子」修改或落架': 'Posted! You can edit or remove it under “My posts”',
  '放帖失敗：': 'Post failed: ',
  '由牌組一鍵出售': 'Sell cards from deck',
  '由牌組一鍵徵求': 'Want cards from deck',
  '售價': 'Price',
  '預算': 'Budget',
  '參考 {p}': 'Ref {p}',
  '已揀 {k} 款、共 {n} 張': '{k} cards selected, {n} total',
  '，合共 {m}': ', total {m}',
  '請至少揀一張卡': 'Select at least one card',
  '一個帖最多 60 款卡': 'Up to 60 cards per post',
  '出售請為每張已揀嘅卡填售價': 'Enter a price for every selected card to sell',
  '已放帖：{t} {n} 款卡': 'Posted: {t} {n} cards',
  '新價錢（HK$），留空即價錢可議：': 'New price (HK$), leave blank for negotiable:',
  '已更新，有效期重新計 30 日': 'Updated; the post is valid for another 30 days',
  '確定將呢個帖標為已成交／落架？': 'Mark this post as sold / remove it?',
  '已落架': 'Removed',
  '檢舉呢個帖（例如假帖、洗版、不當內容）？': 'Report this post (fake, spam or inappropriate)?',
  '多謝檢舉': 'Thanks for reporting',
  '操作失敗：': 'Action failed: ',

  // ---- 放帖表單 ----
  '放帖': 'Post',
  '卡牌（輸入卡名或編號揀選）': 'Card (type a name or number)',
  '例如 BP01-001 或 Iron Man': 'e.g. BP01-001 or Iron Man',
  '卡況': 'Condition',
  '不註明': 'Not specified',
  '交收地區（可留空）': 'Meet-up area (optional)',
  '例如 旺角／觀塘／可郵寄': 'e.g. Mong Kok / Kwun Tong / can ship',
  '聯絡方式': 'Contact method',
  '聯絡資料': 'Contact',
  '電話／帳號名／連結': 'Phone / username / link',
  '暱稱（可留空）': 'Nickname (optional)',
  '備註（可留空）': 'Note (optional)',
  '例如 可換卡、多買有優惠': 'e.g. trades OK, bulk discount',
  '例如 齊卡優先、可散買': 'e.g. full set preferred, singles OK',
  '聯絡資料會公開顯示，請只填你願意公開的方式。帖子 30 日後自動過期；修改及落架只可以喺放帖嘅呢部機進行。': 'Your contact is shown publicly, so only enter what you’re happy to share. Posts expire after 30 days and can only be edited or removed on the device used to post.',
  '取消': 'Cancel',
  '由牌組一鍵放帖': 'Post from deck',
  '剔走已經有嘅卡、改數量同價錢，所有卡會合併成一個帖。': 'Untick cards you already have and adjust quantities and prices; all cards go into one post.',
  '全選': 'Select all',
  '只顯示關注': 'Watched only',
  '☆ 關注此卡': '☆ Watch',
  '★ 已關注': '★ Watching',
  '已關注': 'Watching',
  '已關注：{c}。減價會提你': 'Watching {c}. We’ll tell you when it gets cheaper',
  '已取消關注': 'Stopped watching',
  '關注時 {p}': 'When watched: {p}',
  '關注時 {p}，而家平咗 {d}': 'Was {p} when watched, now {d} cheaper',
  '你關注嘅卡有 {n} 張減咗價！喺「篩選」剔「只顯示關注」睇': '{n} watched card(s) got cheaper! Open Filters → “Watched only”',
  '顯示貨幣': 'Currency',
  '（約數；輸入價錢仍以港幣計）': '(approx.; prices you enter are still in HKD)',
  '此卡專頁（可分享）': 'Card page (shareable)',
  '全部卡牌價錢列表': 'All card prices',

  // ---- 頁尾 ----
  '海外價以每日匯率換算（': 'Overseas prices use daily exchange rates (',
  '），未計運費。資料每日自動更新。卡圖及卡名版權屬': '), shipping not included. Data updates automatically every day. Card images and names ©',
  '。本網站與任何卡店無關，價格只供參考。': '. This site is not affiliated with any shop; prices are for reference only.',
  '{g} 單卡格價網 & 組牌工具': '{g} Card Price Checker & Deck Builder',
  '日文版': 'Japanese', '繁中版': 'T. Chinese',
  '海外價已換算，未計運費。「每包約」= 盒價 ÷ 每盒包數。': 'Overseas prices are converted and exclude shipping. "Per pack" = box price ÷ packs per box.',
  '每包約 {p}': '≈ {p} / pack',
  '一盒': 'Box',
  '一副': 'Deck',
  '卡牌相片（可留空，最多 4 張）': 'Card photos (optional, up to 4)',
  '會自動縮細同清走相片入面嘅位置資料。請只影卡牌，唔好影到人樣、地址等私人資料。': 'Photos are resized and location data is removed automatically. Only photograph the cards — no faces, addresses or other personal details.',
  '每個帖最多 {n} 張相': 'Up to {n} photos per post',
  '讀取唔到呢張相：{f}': 'Could not read this photo: {f}',
  '上載相片失敗：': 'Photo upload failed: ',
  '相片上載唔完整，請再試': 'Photo upload incomplete, please try again',
  '睇大圖': 'View full size',
  '賣家相片 {n}': 'Seller photo {n}',
  '移除': 'Remove',
  '預組（一副）': 'Starter deck',
  '撳入去睇各舖原盒／單包價': 'Tap to see box and pack prices by shop',
  '原盒': 'Booster box',
  '單包': 'Single pack',
  '每盒 {n} 包，最平有貨原盒每包約 {p}': '{n} packs per box; cheapest in-stock box works out to about {p} per pack',
  '暫時未有資料': 'No data yet',
};

function T(s, vars) {
  let out = UI === 'en' && EN[s] != null ? EN[s] : s;
  if (vars) for (const k in vars) out = out.split('{' + k + '}').join(vars[k]);
  return out;
}

// 自動翻譯 HTML 入面嘅固定文字（只換完全對得上 EN 嘅文字，唔會郁卡名或者用戶內容）
const I18N_ATTRS = ['placeholder', 'title', 'aria-label', 'label'];
function i18nNode(node) {
  // 用戶自己改嘅名（例如牌組名）唔好翻譯
  const el = node.nodeType === 1 ? node : node.parentElement;
  if (el && el.closest('[data-noi18n]')) return;
  if (node.nodeType === 3) {
    const raw = node.data, key = raw.trim();
    if (key && EN[key] != null) node.data = raw.replace(key, EN[key]);
    return;
  }
  if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
  for (const a of I18N_ATTRS) {
    const v = node.getAttribute(a);
    if (v && EN[v.trim()] != null) node.setAttribute(a, EN[v.trim()]);
  }
  for (const ch of node.childNodes) i18nNode(ch);
}

document.documentElement.lang = UI === 'en' ? 'en' : 'zh-HK';
if (UI === 'en') {
  document.title = T(document.title);
  const md = document.querySelector('meta[name="description"]');
  if (md) md.content = 'Marvel Hero Rush TCG card price checker: compare single-card prices from Hong Kong and overseas shops (Singapore, Malaysia, Taiwan, Philippines), updated daily, with price history, a deck builder, deck image export and a free trade board.';
  const start = () => {
    i18nNode(document.body);
    new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === 'characterData') i18nNode(m.target);
        else if (m.type === 'attributes') i18nNode(m.target);
        else m.addedNodes.forEach(i18nNode);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
}

// 語言切換掣
document.addEventListener('DOMContentLoaded', () => {
  const b = document.getElementById('uiLang');
  if (!b) return;
  b.textContent = UI === 'en' ? '中文' : 'EN';
  b.title = UI === 'en' ? '切換到中文' : 'Switch to English';
  b.addEventListener('click', () => {
    localStorage.setItem('hr_ui', UI === 'en' ? 'zh' : 'en');
    const u = new URL(location.href); u.searchParams.delete('ui');
    location.replace(u.toString());
  });
});
