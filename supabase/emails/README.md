# 系統電郵

Supabase → Authentication → Emails → Templates，逐款貼上（要先開咗自訂 SMTP 先改得到）。測試場同正式場都用同一套。

| 檔案 | Supabase 嘅位 | 標題 |
| --- | --- | --- |
| `confirm.html` | Confirm sign up | TCG單卡格價網：請確認你嘅電郵 |
| `magic-link.html` | Magic link or OTP | TCG單卡格價網：登入連結 |
| `email-change.html` | Change email address | TCG單卡格價網：確認改電郵 |

`{{ .ConfirmationURL }}`、`{{ .Email }}`、`{{ .NewEmail }}` 由 Supabase 自動填入，唔好改。連結有效時間（1 個鐘）喺 Sign In / Providers → Email 設定。
