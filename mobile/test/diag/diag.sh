# 查「儲存影像」：三種情況各自數相簿張數。只係臨時用，查完就拎走
[ "$1" = play ] || { echo "diag only"; exit 0; }
LIB=~/Library/Developer/CoreSimulator/Devices/"$DEV"/data
cnt() { sqlite3 -readonly "$LIB/Media/PhotoData/Photos.sqlite" "select count(*) from ZASSET" 2>/dev/null || echo "?"; }
tcc() { sqlite3 -readonly "$LIB/Library/TCC/TCC.db" "select service, auth_value from access where client = '$ID' and service like '%Photo%'" | tr '\n' ' '; }
m() { (cd shots && maestro --device "$DEV" test "../test/diag/$1.yaml" 2>&1 | grep -v "^$" | tail -4); }
snap() { xcrun simctl io "$DEV" screenshot "shots/$1.png" > /dev/null 2>&1; }
logs() { xcrun simctl spawn "$DEV" log show --last 40s --style compact --predicate 'process == "SharingUIService" OR process == "App" OR process == "tccd" OR process == "SpringBoard" OR process == "photolibraryd" OR process == "assetsd"' 2>/dev/null | grep -i "SaveToCameraRoll\|PhotosAdd\|photo library\|perform.*activity\|activity.*complet\|creation\|importing\|Usage" | grep -v "requestImageForActivity" | cut -c1-260 | tail -14; }
try() { # 名 開法 撳法
  echo "===== $1 | 開始 $(cnt) 張 | $(tcc)"; m "$2"; snap "$1-1-sheet"; m "$3"; sleep 4; snap "$1-2-after"; echo "撳完 $(cnt) 張 | $(tcc)"
  if [ "$4" = allow ]; then m allow; sleep 5; snap "$1-3-allowed"; echo "允許之後 $(cnt) 張 | $(tcc)"; fi; logs
}
m open; maestro --device "$DEV" hierarchy > shots/h.json 2>/dev/null; python3 - <<'PY'
import json
def walk(n):
    a = n.get('attributes', {}); t = ' '.join(str(a.get(k) or '') for k in ('text', 'accessibilityText', 'title', 'label', 'value'))
    if '儲存影像' in t or 'Save Image' in t or '複製' in t: print('座標', t.strip()[:40], a.get('bounds'))
    for c in n.get('children', []): walk(c)
try:
    s = open('shots/h.json').read(); walk(json.loads(s[s.index('{'):]))
except Exception as e: print('hierarchy', e)
PY
try A-text open text; try B-point open point; try C-unset open-unset point allow
exit 0
