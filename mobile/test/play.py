# 影相加卡、同電腦打（逐頁巡查喺 walk.py，兩份喺兩部模擬器同時行）
from phone import *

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
def score(): return [d for t, d, b in nodes() if re.search(r'\d+ 張$', d)]

start()
# ---- 影相加卡：影低 App 自己嘅卡牌詳情當相，再由相簿揀返 ----
tab('比價'); find('張卡（', 60); time.sleep(4); tap('^搜尋卡名、編號或系列$'); sh('input text BP01-001'); time.sleep(3); back(); tap('^BP01-001 '); time.sleep(6)
sh('mkdir -p /sdcard/Pictures; screencap -p /sdcard/Pictures/card.png'); print(sh('content call --method scan_volume --uri content://media --arg external_primary').strip()); back()
tab('我的'); tap('^我的卡冊'); time.sleep(1); shot('own-empty'); tap('^影相加卡', wait=3); shot('scan')
# 相機：問權限 → 開到相機 → 影一張（模擬器嘅假房間，冇卡）→ 返嚟要話搵唔到
tap('^影相$', wait=3); shot('camera-permission'); maybe('^(While using the app|Allow|使用應用程式時允許|允許)$', wait=5); maybe('^(Next|Got it|Skip|Not now|Cancel)$', 3); shot('camera')
if maybe('^(Shutter|Take photo|Capture)', wait=4): shot('camera-taken'); maybe('^(Done|OK|Confirm)$', wait=4)
for _ in range(3):
    if seen('^揀相$'): break
    back()
find('^揀相$', 10); time.sleep(8); shot('camera-back')
def pick(name):
    tap('^揀相$', wait=5); shot('picker-' + name); tap('^(Photo|Screenshot|Image|Media)\\b.* (taken|on) ', wait=2); shot('picked-' + name); tap(r'^(Add|Done|Select)\b', wait=0); t = time.time(); find('^搵到 1 張卡', 90); print('SCAN', name, round(time.time() - t, 1), 's'); time.sleep(3); shot('scan-' + name)
    print('SCANNED BP01-001', bool(seen('BP01-001')))
pick('found'); tap('^加入卡冊（1 張）$', wait=1); shot('scan-added'); find('^總值'); find('BP01-001'); back()

# ---- 同電腦打 ----
tab('牌組'); time.sleep(1); shot('deck'); tap('^同電腦打', wait=4); shot('battle-setup'); seek('^開始對戰$'); shot('battle-setup-2'); tap('^開始對戰$', wait=4)
t = time.time(); over = play(26); print('BATTLE 26 steps', round(time.time() - t, 1), 's', 'over' if over else 'going'); shot('battle-later')
if not over:  # 離開再返嚟，要接得返同一局
    a = score(); back(); find('^同電腦打'); tap('^同電腦打', wait=3); find('^繼續上一局$'); shot('battle-resume'); tap('^繼續上一局$', wait=5); b = score(); print('RESUME', a == b, a, b); shot('battle-resumed')
hit(ui()['menu'][0]) if 'menu' in ui() else None; shot('battle-menu'); maybe('^認輸，結束呢局$'); shot('battle-quit'); maybe('^結束$', wait=3)
# 冇網絡、難、暗黑：全部喺部機計，照樣打得同認到卡
sh('svc wifi disable'); sh('svc data disable'); sh('cmd uimode night yes'); time.sleep(4)
seek('^難$'); tap('^難$'); seek('^開始對戰$'); tap('^開始對戰$', wait=4); once.clear(); t = time.time(); over = play(14); print('OFFLINE HARD 14 steps', round(time.time() - t, 1), 's'); shot('battle-dark')
back(); tab('我的'); tap('^我的卡冊'); tap('^影相加卡', wait=3); pick('offline'); swipe(); shot('scan-offline-2')
finish()
