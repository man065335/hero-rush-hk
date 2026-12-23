# 安裝 App、逐頁撳、影相；搵唔到要撳嘅字或者 App 死咗就當失敗
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET
PKG = 'hk.cardprice.nativeapp.test'
ADB = os.environ['ANDROID_HOME'] + '/platform-tools/adb'
def adb(*a, **k): return subprocess.run([ADB, *a], capture_output=True, timeout=120, **k).stdout
def sh(c): return adb('shell', c).decode('utf8', 'replace')
n = 0
def shot(name):
    global n; n += 1
    open(f'shots/{n:02d}-{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
    print('shot', n, name, flush=True)
def nodes():
    sh('uiautomator dump /sdcard/ui.xml')
    x = adb('exec-out', 'cat', '/sdcard/ui.xml').decode('utf8', 'replace')
    try: root = ET.fromstring(x)
    except ET.ParseError: return []
    out = []
    for e in root.iter('node'):
        b = list(map(int, re.findall(r'-?\d+', e.get('bounds', '0 0 0 0'))))
        out.append((e.get('text', ''), e.get('content-desc', ''), b))
    return out
def find(pat, secs=30, last=False):
    end = time.time() + secs
    while time.time() < end:
        hit = [b for t, d, b in nodes() if (re.search(pat, t) or re.search(pat, d)) and b[3] > b[1]]
        if hit: return hit[-1 if last else 0]
        time.sleep(1)
    shot('not-found'); print('NOT FOUND', pat, [x[:2] for x in nodes() if x[0] or x[1]][:60]); why(); sys.exit(1)
def why():
    log = sh('logcat -d -b main,system,crash,events'); open('shots/logcat.txt', 'w').write(log)
    keep = [l for l in log.splitlines() if re.search(r'FATAL|AndroidRuntime|ReactNativeJS|am_crash|am_kill|am_proc_died|am_anr|Force stopping|lowmemory|Fatal signal|DEBUG  ', l) or ('ActivityManager' in l and PKG in l)]
    print('\n'.join(keep[-60:]) or 'no crash lines')
def tap(pat, wait=1.5, **k):
    b = find(pat, **k); sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(wait)
def swipe(): sh('input swipe 540 1700 540 700 400'); time.sleep(1.5)
def seek(pat):  # 掃落去直至見到
    for _ in range(8):
        if any((re.search(pat, t) or re.search(pat, d)) and b[3] - b[1] > 30 for t, d, b in nodes()): return
        swipe()
    find(pat, 2)
def top():
    for _ in range(4): sh('input swipe 540 700 540 1900 250'); time.sleep(.6)
def back(): sh('input keyevent 4'); time.sleep(1.5)
def clear(): sh('input keyevent 123' + ' 67' * 9)
def alert(price, name):  # 喺卡牌詳情設定減價通知；第一次會問准唔准發通知
    tap('^減價通知$'); tap('^跌到呢個價', last=True); clear(); sh(f'input text {price}'); time.sleep(1); shot(name); tap('^儲存$', wait=3)
    ok = [b for t, d, b in nodes() if t in ('Allow', '允許')]
    if ok: sh(f'input tap {(ok[0][0]+ok[0][2])//2} {(ok[0][1]+ok[0][3])//2}'); time.sleep(2)
    find(f'^減價通知 HK.{price}$')
def tab(name): tap(rf'^{name}(,|$)', last=True)

sh('settings put global window_animation_scale 0'); sh('cmd uimode night no'); time.sleep(20)  # 等系統開機後嘅更新靜落嚟
print(adb('install', '-r', 'emulator.apk').decode())
t = time.time(); sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1'); time.sleep(1); shot('launch')
find('熱門單卡', 60); print('home after', round(time.time() - t, 1), 's'); time.sleep(6); shot('home')
swipe(); shot('home-hot')
# 行情三頁：升跌榜（出圖分享）、發售日曆、卡舖
sh('input swipe 540 700 540 1700 300'); time.sleep(1); tap('^升跌榜$'); find('^升得最多'); tap('^Gundam$'); time.sleep(4); shot('movers'); tap('^出圖分享$'); time.sleep(4); shot('share-preview'); tap('^分享$', last=True); time.sleep(6); shot('share-sheet'); back(); tap('^關閉$', last=True); back()
tap('^發售日曆$'); find('年 .*月'); time.sleep(5); shot('calendar'); swipe(); shot('calendar-2'); back()
tap('^香港卡舖$'); find('皇巢'); shot('shops'); swipe(); shot('shops-2'); back()
tab('比價'); find('張卡（', 60); time.sleep(5); shot('market')
tap('^篩選$'); shot('filter'); tap('^關閉$', last=True)
tap('^搜尋卡名、編號或系列$'); sh('input text BP01-001'); time.sleep(3); shot('search-keyboard'); back()
tap('^加入牌組$'); tap('^加入購物車$'); shot('added')
tap('^BP01-001 '); time.sleep(4); shot('card')
# 我的卡冊：填買入價再儲存
tap('^我有呢張$'); tap('^每張買入價', last=True); sh('input text 100'); time.sleep(1); shot('own-sheet'); tap('^儲存$'); find('^我有 1 張$')
# 減價通知：目標價高過現價，應該即刻有通知；返去列表再撳通知，要開返張卡
alert(999, 'alert-sheet'); back(); time.sleep(5); sh('cmd statusbar expand-notifications'); time.sleep(3); shot('alert-notification'); tap('跌到 HK', wait=5); find('^卡牌詳情$'); find('BP01-001'); shot('alert-opened'); swipe(); shot('card-chart'); swipe(); swipe(); shot('card-offers')
shot('watched'); back()  # 設咗減價通知會自動收藏
tap('盒價$'); time.sleep(3); shot('box'); back()
tab('交易'); time.sleep(2); shot('trade'); tap('^購物車 '); shot('cart')
tap('^結算$'); shot('post-needs-login'); tap('^登入／註冊$', last=True); shot('login')
tap('^註冊$'); shot('sign-up'); back(); back()
# 揀賣家：由最新帖子加一張賣家嘅卡，再去結算頁
tab('交易'); tap('^最新帖子 '); time.sleep(2); tap('^加入購物車$'); shot('picked-seller'); tap('^購物車 '); shot('cart-seller'); tap('^結算$'); find('^賣家：'); shot('checkout'); tap('^私訊賣家$'); find('^登入 ID 或電郵$'); shot('message-needs-login'); back(); back()
tab('牌組'); shot('deck')
tab('我的'); shot('me'); tap('^我的卡冊'); find('^總值'); time.sleep(4); shot('collection'); tap('^修改 '); shot('collection-edit'); tap('^關閉$', last=True); back(); tap('^收藏'); shot('watch-list'); back(); tap('^瀏覽紀錄$'); time.sleep(2); shot('seen'); back()
# 齊卡進度：卡冊有一張 BP01，要計到；未登入撳一鍵徵求要叫人登入
tap('^齊卡進度$'); find('^每個版本都要'); shot('sets'); tap(r'^BP01 .*\d+ / \d+$'); find(r'仲欠 \d+ 款'); time.sleep(4); shot('set-missing'); tap('^一鍵徵求欠嘅卡$', wait=3); shot('set-want'); back(); back(); back()
tap('^成交紀錄$'); find('登入之後先可以睇成交紀錄'); shot('deals-logged-out'); back()
tap('^信箱'); find('登入之後先可以睇訊息'); shot('messages-logged-out'); back()
tap('^設定'); shot('settings')
seek('^睇下相片水印效果$'); tap('^睇下相片水印效果$', wait=6); find('^水印示範圖$'); shot('watermark'); tap('^關閉$', last=True)
# 回報問題：太短唔會送出（唔好真係送）；字體特大＋淨係揀高達，睇主頁變成點，再改返
seek('^回報問題$'); tap('^回報問題$'); tap('^發生咩事', last=True); sh('input text ab'); time.sleep(1); back(); tap('^傳送$', wait=.5); shot('report-too-short'); back()
top(); seek('^特大$'); tap('^特大$'); shot('settings-xl'); seek('^Gundam$'); tap('^Gundam$'); shot('settings-games'); back(); tab('主頁'); find(r'^其他 \d+ 隻遊戲$'); shot('home-xl-gundam'); tab('比價'); time.sleep(2); shot('market-xl')
tab('我的'); shot('me-xl'); tap('^設定'); seek('^標準$'); tap('^標準$'); seek('^Gundam$'); tap('^Gundam$'); top()
for t in ['米色', '深綠', '深藍', '純黑']: tap(f'^背景色 {t}$'); shot('theme')
back(); tab('比價'); time.sleep(2); shot('black-market'); tab('我的'); tap('^設定'); tap('^背景色 跟手機設定$'); time.sleep(2); shot('theme-auto'); back()
tap('^轉遊戲'); shot('games')
# 寶可夢：日文、英文卡表同盒價各自分開
tap('^Pokémon TCG$', last=True); tab('比價'); find('張卡（', 60); time.sleep(6); shot('pokemon-ja')
tap(r'^M\S+ 盒價$'); time.sleep(3); shot('pokemon-box'); back(); tap(r'^M\S+-\d+ '); time.sleep(4); shot('pokemon-card'); back()
tap('^英文'); time.sleep(6); shot('pokemon-en')
# 新遊戲：逐隻開，最大嗰隻（WS 六萬幾張）都要開到、搵到、睇到詳情
def game(pat):
    tap('^轉遊戲')
    for _ in range(3):
        if [1 for t, d, b in nodes() if re.search(pat, d)]: break
        swipe()
    t = time.time(); tap(pat, last=True, wait=0); find('張卡（', 90); print(pat, 'loaded in', round(time.time() - t, 1), 's'); time.sleep(6)
for g, name in [('^UNION ARENA$', 'union-arena'), ('^Riftbound$', 'riftbound'), ('^Disney Lorcana', 'lorcana'), ('^Digimon', 'digimon'), ('^Dragon Ball', 'fusion-world'), ('^ULTRAMAN', 'ultraman'), ('^NIKKE', 'nikke'), ('^GODZILLA', 'godzilla'), ('^Yu-Gi-Oh', 'yugioh'), ('^Wei', 'weiss-schwarz')]:
    game(g); shot(name)
    if name == 'godzilla': tap('^英文'); time.sleep(4); shot('godzilla-en'); tap(r'^EBP\d+-\d+ '); time.sleep(5); shot('godzilla-card'); back()
tap('^搜尋卡名、編號或系列$'); sh('input text S139-001'); time.sleep(3); shot('ws-search'); back(); tap('^AZL/S139-001 '); time.sleep(6); shot('ws-card'); back()
print(sh(f'dumpsys meminfo {PKG} | grep -m1 "TOTAL PSS"').strip(), 'after opening every game')
tap('^轉遊戲'); tap('^GUNDAM CARD GAME$', last=True); tab('比價'); find('張卡（', 60); time.sleep(5); shot('gundam')
tab('交易'); tap('^購物車 [1-9]'); time.sleep(2); find('Hero Rush'); shot('cart-from-gundam'); tab('比價')
tap(r'^GD\d+-\d+ '); time.sleep(4); shot('gundam-card'); swipe(); shot('gundam-card-2'); swipe(); shot('gundam-card-3'); back()  # 賣俾卡舖定賣俾玩家
# 開住 App 即場轉暗黑模式，要即刻變色（之前全部係明亮模式）
sh('cmd uimode night yes'); time.sleep(3); shot('dark-market')
tab('主頁'); time.sleep(2); shot('dark-home'); tab('牌組'); shot('dark-deck'); tab('交易'); shot('dark-trade'); tab('我的'); shot('dark-me')
tab('比價'); tap(r'^GD\d+-\d+ '); time.sleep(3); shot('dark-card')
sh('cmd uimode night no'); time.sleep(3); shot('back-to-light-card'); back()
# 離線：關咗網絡再重開，應該仲睇到存低嘅資料
sh('svc wifi disable'); sh('svc data disable'); time.sleep(3)
sh(f'am force-stop {PKG}'); sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
find('熱門單卡', 40); time.sleep(3); shot('offline-home'); tab('比價'); find('張卡（', 30); time.sleep(2); shot('offline-market')
tap(r'^GD\d+-\d+ '); time.sleep(3); shot('offline-card')
# 背景查價：離線時設定（查唔到，冇通知）→ 收埋 App → 開返網絡 → 叫系統即刻行背景工作，應該收到通知
alert(888, 'alert-offline'); sh('input keyevent 3'); time.sleep(3); sh('cmd statusbar collapse'); sh('svc wifi enable'); sh('svc data enable'); time.sleep(12)
jobs = [l.strip() for l in sh('dumpsys jobscheduler').splitlines() if PKG in l and l.strip().startswith('JOB ')]; print('jobs', jobs[:6])  # Android 14 起寫法係「JOB androidx.work.systemjobscheduler:u0a1/3: …」，冇 #
for j in dict.fromkeys(re.findall(r'JOB \S*?\w+/(\d+):', ' '.join(jobs))):
    for ns in ('', '-n androidx.work.systemjobscheduler '): print(sh(f'cmd jobscheduler run -f {ns}{PKG} {j}').strip())
time.sleep(30); sh('cmd statusbar expand-notifications'); time.sleep(3); shot('alert-background')
print('BACKGROUND ALERT', 'ok' if any('跌到 HK' in t and 'GD01-001' in t for t, d, b in nodes()) else 'NOT SEEN'); sh('cmd statusbar collapse')
# 手機桌面嘅 App 圖示
sh('input keyevent 3'); time.sleep(2); sh('input swipe 540 1900 540 500 300'); time.sleep(3); shot('app-drawer')
# 好似啱啱裝好咁清空資料重開 6 次，每次都要去到主頁，兼且仲開住
sh('svc wifi enable'); sh('svc data enable'); time.sleep(8)
for i in range(6):
    sh(f'pm clear {PKG}'); time.sleep(2); sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    find('熱門單卡', 40); time.sleep(4)
    if not sh(f'pidof {PKG}').strip(): print('app closed itself on cold start', i + 1); why(); sys.exit(1)
print('6 clean cold starts ok')
log = sh('logcat -d'); open('shots/logcat.txt', 'w').write(log)
bad = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l or ('ReactNativeJS' in l and ' E ' in l)]
print('\n'.join(bad[:30]) or 'no crashes, no JS errors'); print(sh(f'dumpsys meminfo {PKG} | grep -m1 "TOTAL PSS"'))
sys.exit(1 if any('FATAL' in l for l in bad) else 0)
