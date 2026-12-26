# 真人驗證、影相加卡、同電腦打（逐頁巡查喺 walk.py，喺另一部模擬器同時行）
from phone import *
import math, struct, zlib

def ui():  # testID → (位置, 讀屏字, 撳唔撳得)
    sh('uiautomator dump /sdcard/ui.xml'); o = {}
    try: root = ET.fromstring(adb('exec-out', 'cat', '/sdcard/ui.xml').decode('utf8', 'replace'))
    except ET.ParseError: return o
    for e in root.iter('node'):
        b = list(map(int, re.findall(r'-?\d+', e.get('bounds', '0 0 0 0'))))
        if e.get('resource-id') and b[3] > b[1]: o[e.get('resource-id')] = (b, e.get('content-desc') or ' '.join(x.get('text') for x in e.iter('node') if x.get('text')), e.get('enabled') == 'true')
    return o
def hit(b, wait=1): sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(wait)
def seen(pat): return next((b for t, d, b in nodes() if re.search(pat, t) or re.search(pat, d)), None)
def maybe(pat, secs=4, wait=2):  # 有就撳，冇就算
    end = time.time() + secs
    while time.time() < end:
        b = seen(pat)
        if b: hit(b, wait); return True
        time.sleep(1)
    return False
once = set()
def first(name):  # 每種情況影一次相
    if name not in once: once.add(name); shot('battle-' + name)
def play(steps, acts=3):  # 照畫面撳：有得做就做，返返打完未
    did = idle = 0; k = 0
    while k < steps:
        u = ui(); g = lambda i, has='': next((v[0] for t, v in u.items() if re.match(i + '$', t) and v[2] and has in v[1]), None); n0 = u.get('n0', (0, '', False)); b = None
        if '再打一局' in n0[1] or seen('^再打一局$'): first('over'); return True
        if g(r'a\d+'): first('sheet'); b = g(r'a\d+', '號召') or g(r'a\d+')
        elif 'b0' in u: first('list'); b = g('b0') or g(r't\d+')
        elif n0[2] and re.search('唔換|開始攻擊|^發動|唔應對|^確定', n0[1]): first({'唔': 'start' if '換' in n0[1] else 'counter', '開': 'adjust', '發': 'fire', '確': 'confirm'}[n0[1][0]]); b = n0[0]
        elif g(r'z.*', '揀呢度') or g(r'c\d+', '打得'): first('target' if g(r'c\d+', '打得') or 'n1' in u else 'spot'); b = g(r'z.*', '揀呢度') or g(r'c\d+', '打得')
        elif g(r'c\d+', '撳得') and did < acts: first('main'); did += 1; b = g(r'c\d+', '撳得')
        elif g(r'c\d+', '揀得'): first('pick'); b = g(r'c\d+', '揀得')
        elif n0[2] and '快轉' not in n0[1]: did = 0; b = n0[0]
        if b: hit(b); k += 1; idle = 0
        else:
            first('computer'); idle += 1; time.sleep(.5)
            if idle > 40: shot('battle-stuck'); print('BATTLE STUCK', {t: v[1] for t, v in u.items()}); why(); sys.exit(1)
    return False
def leave():  # 離開牌局返去牌組頁：開住張卡嘅選項或者其他視窗嘅話，返回鍵會先收埋佢，所以睇到牌組頁先算
    for _ in range(4):
        if seen('^同電腦打'): return
        back()
    find('^同電腦打')
def score(): return [d for t, d, b in nodes() if re.search(r'\d+ 張$', d)]

def photo(b, out='card.png', turn=0.14):  # 由畫面剪一忽，打斜 8 度做「相」（唔使裝圖片套件），放入相簿
    raw = adb('exec-out', 'screencap'); w, h = struct.unpack('<II', raw[:8]); o = len(raw) - w * h * 4; x0, y0, x1, y1 = max(0, b[0]), max(0, b[1]), min(w, b[2]), min(h, b[3])
    c, s, W, H = math.cos(turn), math.sin(turn), x1 - x0, y1 - y0; W2, H2 = int(W * c + H * s), int(W * s + H * c); px = bytearray()
    for y in range(H2):
        px += b'\0'
        for x in range(W2):
            dx, dy = x - W2 / 2, y - H2 / 2; u, v = int(dx * c + dy * s + W / 2), int(dy * c - dx * s + H / 2); i = o + ((y0 + v) * w + x0 + u) * 4; px += raw[i:i + 4] if 0 <= u < W and 0 <= v < H else b'\xb4\xa0\x8c\xff'
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(out, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', W2, H2, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(bytes(px), 1)) + chunk(b'IEND', b''))
    sh('mkdir -p /sdcard/Pictures'); adb('push', out, '/sdcard/Pictures/card.png'); print('photo', W2, H2, sh('content call --method scan_volume --uri content://media --arg external_primary').strip())
def pick(name, want='^搵到 1 張卡'):
    tap('^揀相$', wait=5); shot('picker-' + name); tap('^(Photo|Screenshot|Image|Media)\\b.* (taken|on) ', wait=2); tap(r'^(Add|Done)\b', wait=0); t = time.time(); find(want, 120); print('SCAN', name, round(time.time() - t, 1), 's'); time.sleep(3); shot('scan-' + name); print('SCANNED BP01-001', bool(seen('BP01-001')))

def battle():
    tab('牌組'); time.sleep(1); shot('deck'); tap('^同電腦打', wait=4); shot('battle-setup'); seek('^開始對戰$'); shot('battle-setup-2'); tap('^開始對戰$', wait=4)
    t = time.time(); over = play(26); print('BATTLE 26 steps', round(time.time() - t, 1), 's', 'over' if over else 'going'); shot('battle-later')
    if not over:  # 離開再返嚟，要接得返同一局
        if seen('^關閉$'): back()  # 啱啱停喺張卡嘅選項：返回鍵會先收埋佢，再撳先離開牌局
        a = score(); leave(); tap('^同電腦打', wait=3); find('^繼續上一局$'); shot('battle-resume'); tap('^繼續上一局$', wait=5); b = score(); print('RESUME', a == b, a, b); shot('battle-resumed')
    m = ui().get('menu')
    if m: hit(m[0]); shot('battle-menu'); maybe('^認輸，結束呢局$'); shot('battle-quit'); maybe('^結束$', wait=3)
    # 冇網絡、難、暗黑：全部喺部機計，照樣打得
    sh('svc wifi disable'); sh('svc data disable'); sh('cmd uimode night yes'); time.sleep(4)
    seek('^難$'); tap('^難$'); seek('^開始對戰$'); tap('^開始對戰$', wait=4); once.clear(); t = time.time(); over = play(14); print('OFFLINE HARD 14 steps', round(time.time() - t, 1), 's'); shot('battle-dark'); leave()
    sh('cmd uimode night no'); sh('svc wifi enable'); sh('svc data enable'); time.sleep(8)
def scan():  # 影低 App 自己嘅卡牌詳情當相，再由相簿揀返
    tab('比價'); find('張卡（', 60); time.sleep(4); tap('^搜尋卡名、編號或系列$'); sh('input text BP01-001'); time.sleep(3); back(); tap('^BP01-001 '); time.sleep(6); b = find('^「反物質」鋼鐵俠$'); shot('scan-source'); m = (b[3] - b[1]) // 5; photo([b[0] - m, b[1] - m, b[2] + m, b[3] + m]); back()
    tab('我的'); shot('me'); tap('^影相加卡', wait=3); shot('scan')
    # 相機：問權限 → 開到相機 → 影一張（模擬器嘅假景，冇卡）→ 返嚟唔可以死機
    tap('^影相$', wait=3); shot('camera-permission'); maybe('^(While using the app|Allow|使用應用程式時允許|允許)$', wait=5); maybe('^(Next|Got it|Skip|Not now|Cancel)$', 3); shot('camera')
    if maybe('^(Shutter|Take photo|Capture)', wait=4): shot('camera-taken'); maybe('^(Done|OK|Confirm)$', wait=4)
    for _ in range(3):
        if seen('^揀相$'): break
        back()
    find('^揀相$', 10); time.sleep(8); shot('camera-back'); print('FAKE SCENE', 'false card' if seen('^搵到 ') else 'ok')
    pick('found')
    # 放售：價錢自動填、由原相剪返張卡出嚟（要轉正）；未登入都睇到，撳放帖先叫登入
    tap('^直接放售（1 張）$', wait=3); find('^影相放售$'); find('^移除卡相 1$', 60); time.sleep(2); shot('sell-form'); print('SELL PRICE', [t for t, d, b in nodes() if t.startswith('建議 HK')])
    # 匯出圖片：卡圖載入齊 → 系統分享頁 → 返嚟張表格仲喺度
    tap('^匯出圖片$', wait=2); find('^分享$', 60); time.sleep(2); shot('pic-preview'); tap('^分享$', last=True, wait=6); shot('pic-share'); back(); tap('^關閉$', last=True); find('^移除卡相 1$')
    tap('^放帖$', last=True); find('^登入 ID 或電郵$'); shot('sell-login'); back(); find('^移除卡相 1$'); back()
    tap('^加入卡冊（', wait=1); shot('scan-added'); find('^總值'); find('BP01-001')
    # One Piece 索引最大（2.3 MB）：載入到、唔死機，亦唔可以將 Hero Rush 卡亂認
    tap('^影相加卡', wait=3); tap('^One Piece$'); pick('one-piece', '^喺張相搵唔到'); tap('^Hero Rush$'); back()
    # 冇網絡都認到（索引存咗喺手機）
    sh('svc wifi disable'); sh('svc data disable'); time.sleep(3); tap('^影相加卡', wait=3); pick('offline')

def human():  # 放帖前嘅真人驗證：用測試版先有嘅兩粒掣同 Cloudflare 官方測試金鑰。背景過到；要用戶自己撳嗰陣有彈出嚟；撳取消唔會卡住
    tab('我的'); tap('^設定'); seek('^試真人驗證$'); tap('^試真人驗證$', wait=0); t = time.time(); find('^真人驗證：過咗 XXXX', 45); print('HUMAN', round(time.time() - t, 1), 's'); shot('human')
    ask = lambda: (tap('^試真人驗證（要自己撳）$', wait=0), find('^請確認你係真人$', 45), time.sleep(3))
    ask(); shot('human-ask'); b = ui()['human'][0]; sh(f'input tap {b[0] + (b[2] - b[0]) // 10} {(b[1] + b[3]) // 2}'); find('^真人驗證：過咗 XXXX', 30); shot('human-passed')
    ask(); tap('^取消$', last=True); find('^真人驗證：未過真人驗證'); shot('human-cancel'); back()

def fresh(): sh('svc wifi enable'); sh('svc data enable'); sh('cmd uimode night no'); sh(f'am force-stop {PKG}'); time.sleep(3); sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1'); time.sleep(10)
start(); bad = []
for f in (human, battle, scan):  # 一樣唔得都試埋另一樣
    for go in (1, 2):
        try: f(); break
        except SystemExit:
            # 模擬器嘅 Google Play 服務自己更新，會順手收走開緊嘅 App：唔關 App 事，由頭再試一次
            gms = go == 1 and 'depends on provider com.google.android.gms' in sh('logcat -d -b events'); print('PLAY SERVICES RESTARTED, again' if gms else 'FAILED', f.__name__); fresh(); once.clear()
            if gms: sh('logcat -b events -c'); continue
            bad.append(f.__name__); break
# 匯出嗰張圖攞出嚟睇（App 自己嘅暫存，要 root）
adb('root'); time.sleep(5); adb('wait-for-device')
for d in (f'/data/data/{PKG}/cache', f'/sdcard/Android/data/{PKG}/cache'):
    p = sh(f'ls -t {d} | grep ReactNative-snapshot').split(); print('PIC', d, p[:2])
    if p: open('shots/pic-out.jpg', 'wb').write(adb('exec-out', 'cat', f'{d}/{p[0]}'))
if bad: why(); sys.exit('唔得：' + '、'.join(bad))
finish()
