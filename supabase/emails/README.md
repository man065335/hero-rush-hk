# 系統電郵

Supabase → Authentication → Emails → Templates，逐款貼上（要先開咗自訂 SMTP 先改得到）。

| 檔案 | Supabase 嘅位 | 標題 |
| --- | --- | --- |
| `confirm.html` | Confirm sign up | `TCG單卡格價網註冊確認碼：{{ .Token }}` |
| `magic-link.html` | Magic link or OTP | `TCG單卡格價網登入碼：{{ .Token }}` |
| `email-change.html` | Change email address | `TCG單卡格價網：確認改電郵` |

`{{ .Token }}`、`{{ .ConfirmationURL }}`、`{{ .Email }}`、`{{ .NewEmail }}` 由 Supabase 自動填入，唔好改。數字有幾多個位同有效時間（而家 8 位、1 個鐘）喺 Sign In / Providers → Email 設定。

**頭兩封唔好加返連結**：Hotmail／Outlook 會擋有 `supabase.co` 連結嘅信，寄信紀錄又睇唔到錯誤；而且佢哋會自己開咗條連結檢查，令數字一齊失效（見 https://supabase.com/docs/guides/auth/auth-email-templates#email-prefetching ）。
