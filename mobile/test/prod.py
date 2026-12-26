# 俾人裝嗰個版本（連正式場）：開得到、有卡有價、交易區載入到、冇「測試」字眼。淨係睇，唔會送出任何嘢
from phone import *
def has(pat): return [x for x in nodes() if re.search(pat, x[0]) or re.search(pat, x[1])]

start('prod.apk')
tab('比價'); find('張卡（', 60); time.sleep(5); shot('market')
tab('交易'); time.sleep(8); shot('trade')
if has('暫時載入唔到'): print('MARKET DID NOT LOAD'); why(); sys.exit(1)
tab('我的'); shot('me'); swipe(); swipe(); find('^價格只供參考'); shot('me-bottom')
if has('測試'): print('TEST WORDING IN THE RELEASE BUILD', has('測試')[0][:2]); sys.exit(1)
top(); tap('^設定'); [swipe() for _ in range(5)]; shot('settings-bottom')
if has('^試真人驗證'): print('TEST BUTTON IN THE RELEASE BUILD'); sys.exit(1)
back(); top(); tap('^登入／註冊'); find('^登入 ID 或電郵$'); shot('login')
tap('^或者用電郵收登入碼'); find('^寄登入碼$'); shot('login-mail'); tap('^寄登入碼$'); find('^請填有效嘅電郵$'); tap('^註冊$'); find('^再輸入一次密碼$'); shot('sign-up')
finish()
