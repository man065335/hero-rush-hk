# 模擬器測試共用：安裝 App、撳掣、影相；搵唔到要撳嘅字或者 App 死咗就當失敗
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
def start(apk='emulator.apk'):  # 安裝同開 App
    sh('settings put global window_animation_scale 0'); sh('cmd uimode night no'); time.sleep(20)  # 等系統開機後嘅更新靜落嚟
    print(adb('install', '-r', apk).decode())
    t = time.time(); sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1'); time.sleep(1); shot('launch')
    find('熱門單卡', 60); print('home after', round(time.time() - t, 1), 's'); time.sleep(6); shot('home')
def finish():  # 有冇死過、有冇 JS 錯誤
    log = sh('logcat -d'); open('shots/logcat.txt', 'w').write(log)
    bad = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l or ('ReactNativeJS' in l and ' E ' in l)]
    print('\n'.join(bad[:30]) or 'no crashes, no JS errors'); print(sh(f'dumpsys meminfo {PKG} | grep -m1 "TOTAL PSS"'))
    sys.exit(1 if any('FATAL' in l for l in bad) else 0)
