#!/bin/bash
# 喺 iPhone 模擬器安裝 App、逐頁撳、影相；搵唔到要撳嘅字或者 App 死咗就當失敗
set -e
ID=hk.cardprice.native.test
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=480000
curl -fsSL https://get.maestro.mobile.dev | bash > /dev/null
export PATH="$PATH:$HOME/.maestro/bin"
mkdir -p shots; T=$(mktemp -d); unzip -q out/app.zip -d "$T"
xcrun simctl list devices available | grep iPhone
DEV=$(xcrun simctl list devices available | grep -E "iPhone [0-9]+ \(" | tail -1 | grep -oE "[0-9A-F-]{36}")
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b > /dev/null
xcrun simctl ui "$DEV" appearance light
xcrun simctl install "$DEV" "$T/Payload/App.app"
crash() { ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -v -i "maestro\|xctest" || true; cp ~/Library/Logs/DiagnosticReports/*.ips shots/ 2>/dev/null || true; }
walk() { (cd shots && maestro --device "$DEV" test "../test/ios-$1.yaml"); }
# 新模擬器會彈一次 Siri 通知遮住返回掣，撳中就會去咗「設定」：只係呢個情況先重跑一次
siri() { maestro --device "$DEV" hierarchy 2>/dev/null | grep -q "Apple Intelligence" && echo "Siri notification opened Settings, retrying"; }
# 新版 Maestro 將影相放喺 ~/.maestro/tests
keep() { find ~/.maestro/tests -name '[0-9][0-9]*-*.png' -exec cp {} shots/ \; ; }
trap keep EXIT
run() {
  walk "$1" || { siri && walk "$1"; } || { xcrun simctl io "$DEV" screenshot shots/failed.png; maestro --device "$DEV" hierarchy > shots/hierarchy.json 2>/dev/null; python3 test/labels.py shots/hierarchy.json; crash; exit 1; }
}
run light
xcrun simctl ui "$DEV" appearance dark; sleep 2
run dark
# 重開 6 次，每次都要仲開住
for i in 1 2 3 4 5 6; do
  xcrun simctl terminate "$DEV" $ID || true
  PID=$(xcrun simctl launch "$DEV" $ID | awk '{print $2}'); sleep 6
  kill -0 "$PID" || { echo "app closed itself on start $i"; crash; exit 1; }
done
echo "6 clean cold starts ok"; crash
