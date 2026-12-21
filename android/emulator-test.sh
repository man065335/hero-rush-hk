#!/bin/bash
# 喺 GitHub 嘅 Android 模擬器安裝 cardprice-test.apk，開 App、影相、檢查網站驗證
set -e
mkdir -p shots
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
IMG='system-images;android-35;google_apis_playstore;x86_64'
SDK=$ANDROID_HOME/cmdline-tools/latest/bin; export PATH=$SDK:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
sdkmanager --install emulator "$IMG" >/dev/null
echo no | avdmanager create avd -n t -k "$IMG" -d pixel_6 --force
emulator -avd t -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 >emu.log 2>&1 &
timeout 300 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
adb shell settings put global window_animation_scale 0
# 跳過 Chrome 首次使用畫面
adb shell am set-debug-app --persistent com.android.chrome
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell dumpsys package com.android.chrome | grep -m1 versionName || true
adb install cardprice-test.apk
P=hk.cardprice.app.test
adb shell pm verify-app-links --re-verify $P; sleep 15
adb shell pm get-app-links $P
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 3; adb exec-out screencap -p > shots/1-start.png
sleep 25; adb exec-out screencap -p > shots/2-home.png
adb shell am start -a android.intent.action.VIEW -d "https://staging.herorushcardprice-hk.pages.dev/gundam/"
sleep 15; adb exec-out screencap -p > shots/3-gundam-link.png
adb shell dumpsys activity activities | grep -E "ResumedActivity" || true
adb logcat -d | grep -iE "$P|digital|TWA|FATAL" | tail -40 > shots/log.txt || true
