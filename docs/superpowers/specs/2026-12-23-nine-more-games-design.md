# 寶可夢全部卡 + 9 隻新遊戲（v0.16.0）

**目標：** 寶可夢全部年代嘅日文、英文卡，加上符文戰場（英）、Digimon（日）、Union Arena（日）、WS（日）、遊戲王（日）、Lorcana（英）、Ultraman（日）、勝利女神 Nikke（日）、龍珠 Fusion World（日）。每隻都要有全部系列嘅卡圖、原盒／單包價、卡舖收卡價、卡舖售價。
**範圍：** 淨係測試場（staging）同 App 測試版，唔掂正式網站。

## 做法
- **共用引擎** `scripts/games/engine.mjs`：攞卡表、攞價、配對、走勢、收卡價、盒價、海外參考價。每隻遊戲只需要一個 `scripts/games/<遊戲>/game.mjs`，寫三樣嘢：點攞官方卡表、點由卡舖標題認返張卡、點由原盒標題認返系列。
- **慳位格式** `scripts/pack.mjs`：67,000 張卡嘅 WS 卡表壓縮後 0.6 MB。網站 `js/pack.js`、App `mobile/src/pack.js` 有同一套解開程式，`scripts/pack-test.mjs` 核對。走勢分 64 份，開一張卡只攞一份。
- **每日更新**：`update-prices.yml` 嘅 `more-games` 一日行一次。卡表只補新系列；某間舖攞唔到就沿用上次價錢並標明。
- **卡圖**：`data/img-sync/*.json` 列晒來源網址（「~」= 要縮細）。GitHub 流程 `pack-images.yml` 由官方來源慢慢讀原圖、縮到 400px WebP，每 200 張夾成一個檔放上 Release `images-transfer`；Cloudflare Worker 每分鐘拆一個入 R2，入完就刪檔。冇「~」嘅由 Worker 直接抄。唔經第三方縮圖服務做大量搬運（wsrv.nl 2026-12-23 02:54 開始拒絕咗）。未入 R2 嘅圖，網站同 App 會由用戶自己部機逐張經 wsrv.nl 或者官方來源顯示。

## 資料來源
| 遊戲 | 卡表同卡圖 | 香港售價 | 收卡價 | 海外參考 |
|---|---|---|---|---|
| 寶可夢 日 | pokemon-card.com | 皇巢、HKTCG、BG | 皇巢、HKTCG | TCGplayer |
| 寶可夢 英 | TCGdex，缺圖用 TCGplayer | 皇巢、HKTCG、BG | 皇巢 | TCGplayer、Cardmarket |
| 符文戰場 | 官方卡表 | HKTCG、BG | 香港得中文版收卡價，唔適用 | TCGplayer |
| Digimon | 官方卡表 | 皇巢、HKTCG、BG | 皇巢 | — |
| Union Arena | 官方卡表 | 皇巢、HKTCG、BG、Card Slash | 皇巢、HKTCG | — |
| WS | 官方卡表 | 皇巢 | 未搵到 | — |
| 遊戲王 | Yugipedia（官方圖有 SAMPLE 水印） | 皇巢、HKTCG、BG | 見 game.mjs | — |
| Lorcana | Lorcast | 皇巢、BG、Card Slash | 皇巢 | TCGplayer |
| Ultraman | 官方卡表 | 未搵到有舖賣單卡 | 未搵到 | — |
| Nikke（Nivel Arena） | 官方カードリスト | 未搵到有舖賣單卡 | 未搵到 | — |
| 龍珠 Fusion World | 官方卡表 | 皇巢、HKTCG、BG | 皇巢 | — |

## 配對原則
- 寧願唔配都唔配錯：編號、版本、語言分唔清就唔收，寫入 UNMATCHED 清單。
- $0、$9,999、$99,999 係卡舖嘅佔位價，唔收。鑑定卡（PSA 等）唔收。
- 同海外參考價差太遠嘅原盒唔收。

## 規矩
- 每個網站慢慢攞；403／429 即停，唔用其他方法繞過。遊々亭唔俾自動攞，只放連結。
