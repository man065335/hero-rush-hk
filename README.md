# TCG單卡格價網 & 組牌工具

網站：**https://herorushcardprice-hk.pages.dev**

香港單卡比價同玩家交易網站，另有 Android／iPhone App（`mobile/`）。每版改咗乜睇 [VERSIONS.md](VERSIONS.md)。

測試站（`staging` branch）有十四隻遊戲：漫威超英擊戰、航海王、高達、寶可夢（日、英）、符文戰場（英）、Digimon、Union Arena、WS 黑白雙翼、遊戲王、Lorcana（英）、Ultraman、勝利女神妮姬、龍珠 Fusion World、哥斯拉 Godzilla（日、英）。冇寫明嘅都係日文版。新遊戲嘅卡表同配對規則喺 `scripts/games/<遊戲>/game.mjs`，共用引擎係 `scripts/games/engine.mjs`；行 `node scripts/games/run.mjs catalog|prices|all [遊戲…]`（遊戲之間用空格分開）。

以下係最早嗰隻遊戲（漫威超英擊戰）嘅說明：

1. **卡牌比價**：872 張卡（BP01／BP02／SP01／LP01／SD01–06／促銷卡），顯示各卡店及玩家報價的最低～最高價，按入去睇每筆價錢、有冇貨同每日價格走勢。卡店價只作參考，唔附連結。
2. **組牌工具**：加卡、調數量、多副牌組（存喺瀏覽器），自動計最平組合總價，同「一間店買齊」要幾錢。
3. **匯出**：每張卡可以自訂單價（出售／收購用）；牌組圖片 (PNG，卡圖格仔或清單樣式)、文字清單、.txt、CSV（連價格）、分享連結；亦可貼上文字清單匯入。
4. **交易區**：玩家登入之後可以放售／徵求單卡，買賣家用站內私訊或者自填嘅聯絡方法聯絡；放售價會一併出現喺比價。帖子 30 日過期，被檢舉 3 次自動隱藏。

## 資料來源

| 來源 | 方式 |
|---|---|
| 卡表、卡圖、英文／簡中卡名 | 官方卡牌資料庫 marvelherorush.com（`scripts/build-catalog.mjs`） |
| ACard TCG、BG TCG、Champion Hall TCG、Card Slash、TOP3 Card Game | 自動抓取網店（`scripts/shops.mjs`） |
| 海外：Kyo Cards（新加坡）、The Imaginarium（新加坡）、Spectre（馬來西亞）、SecretBase TCG（馬來西亞）、Hobby Collect（菲律賓）、露天拍賣（台灣） | 自動抓取（`scripts/overseas.mjs`），按 open.er-api.com 每日匯率換算港幣；預設唔計入最平價，剔「計埋海外報價」先計。SecretBase 要逐頁抓，只喺每朝 07:00 更新。露天只收有註明英文版／簡中嘅帖 |

其他遊戲嘅卡表來源、授權同鳴謝（Yugipedia CC BY-SA、PokéAPI BSD、TCGdex、TCGCSV、Lorcast、Cardmarket）寫喺網站「私隱政策 → 資料來源同版權」（[privacy/index.html](privacy/index.html)）。遊戲王卡表（`data/yugioh/`）整理自 Yugipedia，以 CC BY-SA 提供。

$1、$9,999 等佔位價會自動過濾；冇報價就顯示「暫無公開報價」。


### 其他功能

- **顯示貨幣**：「篩選」入面可以揀 HKD／SGD／MYR／TWD／PHP／USD／CNY，第一次按瀏覽器語言同時區估。所有輸入價錢仍以港幣計。
- **關注卡**：卡牌彈窗撳「☆ 關注此卡」，記低當時最平價；之後減價會喺卡上顯示 ★ ▼%，開網站時亦會提示。只存喺本機瀏覽器。
- **加到手機主畫面**：有 `manifest.webmanifest` 同 `sw.js`（先用網絡、斷網先用快取）。改咗 `sw.js` 嘅檔案清單要將 `CACHE` 版本號加一。
- **原盒／單包**：`scripts/sealed.mjs` 抓 ACard、BG、Champion Hall、Card Slash、Imaginarium、Spectre 嘅原盒同單包，寫入 `data/sealed.json`（連盒相連結，ACard 優先）。比價頁頂一列盒圖顯示最平原盒同每包平均價（BP／SP 一盒 20 包、LP 30 包），撳落去睇各舖。預組 SD01–06 以「一副」計。預訂／訂單、First Edition、Case、卡套、冇寫明邊副嘅預組唔收。單獨試：`node scripts/sealed.mjs`。
- **每日檢查卡表**：每朝 07:00 嗰次自動抓價會行 `scripts/update-catalog.mjs`，重新攞官方卡表，有新卡就加入（卡頁同 sitemap 跟住重建）。官方出錯、卡數少咗 5% 以上、或者有舊卡消失，就保留舊卡表唔覆蓋，記錄喺 Actions log。
- **交易帖相片**：放帖可以上載最多 4 張卡牌相（瀏覽器先縮細到長邊 1600px、清走 GPS 等資料）。要先喺 Supabase SQL Editor 行一次 `supabase/photos.sql`（開 Storage bucket `listing-photos`、加 `photos` 欄、更新 `create_listing`）。要刪相：Supabase → Storage → listing-photos。
- **影相認卡**：Hero Rush、One Piece、高達。影一張相可以認到幾張卡，之後加入卡冊，或者直接「放售」：卡、版本、張數、建議價同相片自動填好（由原相剪返每張卡出嚟，轉正兼印水印），用家改價、寫交收地區就放得。認卡全部喺用戶部機計（`js/scan-core.js`，App 用同一份）；放售嗰條路而家標明試用期免費，之後要收費就喺 `js/scan.js` 同 `mobile/src/screens/Scan.js` 寫住嗰兩個位加檢查，把關喺資料庫做：由影相放售放嘅帖行 `create_scan_listing`（`supabase/usage.sql`），而家淨係記每個會員每月放咗幾多款、幾多張（唔記相、唔記係咩卡），管理員喺 `admin.scan_usage` 睇。
- **版面同步**：網站手機版同 App（`mobile/`）用同一套排版、次序同字眼，改其中一邊要兩邊一齊改。圖示由 App 嗰套抽出嚟：`node scripts/icons.mjs` → `img/icons.svg`。
- **同電腦打（Hero Rush 試用）**：牌組頁入，用自己副牌同電腦對戰，全部喺本機計。網站同 App（0.22.0 起）用同一份規則。檔案、點加新卡效果、點熄，睇 [docs/battle.md](docs/battle.md)。
- **分享預覽圖**：`img/og.jpg`。

## 每張卡獨立網頁（Google 收錄用）

`scripts/build-pages.mjs` 會為每張卡產生 `card/<卡號>.html`（例如 /card/BP01-001_SEC）、全部卡牌列表 `card/index.html` 同 `sitemap.xml`。每次自動抓價後喺 GitHub Actions 執行。卡頁中英對照，有各卡舖價錢同結構化資料，等 Google 可以收錄每張卡。

## 價格走勢
每次更新價格（scripts/update-prices.mjs）都會將每張卡當日嘅「香港最低（有貨）／香港中位數／海外最低」寫入 `data/history.json`，以香港日期計，每日一格，保留 180 日。卡牌詳情會顯示走勢圖同每日升跌表，卡牌格仔會顯示同上一個記錄日比較嘅升跌（▲／▼ %）。卡店價只作參考，唔附連結；玩家交易帖先有聯絡連結。

## 本機運行

需要 Node.js 18+。

```powershell
node scripts/update-prices.mjs   # 抓最新價格 → data/prices.json
node scripts/serve.mjs           # 開 http://localhost:8080
```

卡表有新系列時：`node scripts/build-catalog.mjs data/cards.json`

官方卡表漏咗嘅版本（例如 BP01-121～130 RUSH POINT 異圖 MR、BP01-121／147～150 SEC）寫喺 `data/extra-prints.json`，重建卡表時會自動加入，圖片暫用普通版。如果之後官方補返，重建時會自動跳過。

## 上線方式（全部免費）

- **程式碼及自動抓價**：GitHub repo `man065335/hero-rush-hk`。`.github/workflows/update-prices.yml` 每日香港時間 07:00／18:00／22:30 自動抓價，將 `data/prices.json`、`data/history.json` commit 返 repo（亦可喺 Actions 頁手動按 Run workflow）。
- **網站寄存**：Cloudflare Pages 項目 `herorushcardprice-hk`，連接 GitHub repo 嘅 `main` branch；冇 build command，輸出目錄 `/`。每次 repo 有新 commit（包括自動抓價）都會自動重新發佈。

## 開啟交易區（Supabase，免費）

未設定前，交易區係「示範模式」：帖子只存喺各自瀏覽器，其他人睇唔到。

1. 去 supabase.com 開一個免費帳戶，New project（Region 揀 Singapore 會較快）。
2. 左邊 **SQL Editor** → New query → 貼上 `supabase/schema.sql` 全部內容 → Run。
3. 左邊 **Project Settings → API**（或 API Keys），複製 **Project URL** 同 **anon / publishable key**（唔好用 service_role / secret key）。
4. 填入 `js/config.js` 的 `supabaseUrl` 同 `supabaseAnonKey`，push 上 GitHub。

防洗版（Cloudflare Turnstile）：喺 schema.sql 之後再行 `supabase/turnstile.sql`，再用 SQL 存入 Turnstile secret key：
`insert into private_settings values ('turnstile_secret', '你的secret') on conflict (k) do update set v = excluded.v;`
並將 site key 填入 `js/config.js` 的 `turnstileSiteKey`。放帖同檢舉都要通過驗證，資料庫會直接向 Cloudflare 核實，跳過網站直接 call API 都冇用。

管理：喺 Supabase 的 **Table Editor → listings** 可以直接刪帖；被檢舉而隱藏的帖，把 `reports` 改返 0 就會重新顯示。

⚠️ Supabase Advisors 會警告 `public_listings` 係「security definer view」：**唔好撳 Fix**。呢個檢視刻意用擁有者權限，只公開有效帖、唔包密鑰；改成 security_invoker 會令網站讀唔到任何帖。如果唔小心改咗，行 `alter view public_listings set (security_invoker = false);` 改返。

安全設計：資料表唔對外開放，所有寫入都經 `create_listing`／`update_listing`／`close_listing`／`report_listing` 函數；修改及落架要用放帖時瀏覽器產生嘅密鑰（伺服器只存 bcrypt 雜湊）。聯絡連結只接受 wa.me、instagram.com、facebook.com、t.me 等常見平台。

## 加新卡店

喺 `scripts/shops.mjs` 的 `shops` 陣列加一項 `{ id, name, url, platform, fetchListings }`，`fetchListings()` 回傳 `[{ title, price, inStock, url, sku? }]`。標題（或 SKU）要有卡號（例如 `BP01-001`）及稀有度（例如 `MR`），`update-prices.mjs` 會自動配對。

`kkzone`（KK zone tcg）已寫好但停用：該網站會封鎖自動抓取，如要加入請先取得店主同意。

*價格只供參考，交易前請向賣家確認。卡圖及卡名版權屬 Marvel／Jason Entertainment。*
