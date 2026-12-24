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
# 新開嘅模擬器會喺背景建索引，部機慢到撳掣都冇反應：等負載落返先開始，最多等 4 分鐘
for i in $(seq 1 24); do L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$L" -lt 6 ] && break; sleep 10; done; echo "load $L after $((i * 10))s"
xcrun simctl install "$DEV" "$T/Payload/App.app"
crash() { ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -v -i "maestro\|xctest" || true; cp ~/Library/Logs/DiagnosticReports/*.ips shots/ 2>/dev/null || true; }
walk() { (cd shots && maestro --device "$DEV" test "../test/ios-$1.yaml"); }
# 新模擬器會彈一次 Siri 通知遮住返回掣，撳中就會去咗「設定」：只係呢個情況先重跑一次
siri() { maestro --device "$DEV" hierarchy 2>/dev/null | grep -q "Apple Intelligence" && echo "Siri notification opened Settings, retrying"; }
# 新版 Maestro 將影相放喺 ~/.maestro/tests
keep() { find ~/.maestro/tests -name '[0-9][0-9]*-*.png' -exec cp {} shots/ \; ; }
trap keep EXIT
run() {
  # 雲端 Mac 有時慢到測試工具自己卡住：成個流程由頭重跑一次先當失敗，第一次停喺邊會印出嚟
  walk "$1" || { xcrun simctl io "$DEV" screenshot "shots/first-try-$1.png" || true; { siri || [ "$1" != dark ]; } && echo "FIRST TRY FAILED ($1), running the whole flow once more" && sleep 30 && walk "$1"; } || { xcrun simctl io "$DEV" screenshot shots/failed.png; maestro --device "$DEV" hierarchy > shots/hierarchy.json 2>/dev/null; python3 test/labels.py shots/hierarchy.json; crash; exit 1; }
}
run light
xcrun simctl ui "$DEV" appearance dark; sleep 2
run dark
# 影相加卡、同電腦打：影低而家開住嗰張卡嘅詳情頁，放入相簿，等陣揀返嚟認
xcrun simctl io "$DEV" screenshot card.png; CW=$(sips -g pixelWidth card.png | awk '/pixelWidth/{print $2}'); CH=$(sips -g pixelHeight card.png | awk '/pixelHeight/{print $2}')
sips -c $((CH * 27 / 100)) $((CW * 46 / 100)) --cropOffset $((CH * 8 / 100)) 1 card.png > /dev/null; cp card.png shots/card-source.png; xcrun simctl addmedia "$DEV" card.png; sleep 3
run play
# 重開 6 次，每次都要仲開住
for i in 1 2 3 4 5 6; do
  xcrun simctl terminate "$DEV" $ID || true
  PID=$(xcrun simctl launch "$DEV" $ID | awk '{print $2}'); sleep 6
  kill -0 "$PID" || { echo "app closed itself on start $i"; crash; exit 1; }
done
echo "6 clean cold starts ok"; crash
