#!/bin/bash
# 喺 GitHub 嘅機開 Android 14 模擬器，等到開機完成
set -e
mkdir -p shots
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm; sleep 2
IMG='system-images;android-34;google_apis;x86_64'
export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
export ANDROID_AVD_HOME=$HOME/.android/avd; mkdir -p "$ANDROID_AVD_HOME"
yes | sdkmanager --install emulator platform-tools "$IMG" >/dev/null
echo no | avdmanager create avd -n t -k "$IMG" -d pixel_6 --force
ls -l /dev/kvm
nohup emulator -avd t -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 4 >shots/emu.log 2>&1 &
for i in $(seq 100); do
  [ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && { echo "booted after ${SECONDS}s"; exit 0; }
  sleep 5
done
echo "emulator did not boot"; tail -50 shots/emu.log; exit 1
