#!/usr/bin/env bash
# Installs an app, opens it, and records whether the emulator stays up.
set -uo pipefail
APP="$1"
ROOT="$(pwd)"
OUT="$ROOT/test-output"
mkdir -p "$OUT"
PKG=$(node -e 'process.stdout.write(require(process.argv[1]).appId)' "$ROOT/apps/$APP/app.json")
APK=$(ls "$ROOT"/out/*.apk | head -1)
{
  echo "gpu: $(adb shell getprop ro.hardware.egl) $(adb shell getprop ro.kernel.qemu.gles)"
  timeout 180 adb install -r -g "$APK"
  adb logcat -c
  timeout 60 adb shell am start -W -n "$PKG/app.teacherapps.shell.MainActivity"
  for t in 5 10 20 30 45 60; do
    sleep 5
    echo "t=$t pid=$(timeout 10 adb shell pidof "$PKG" | tr -d '\r') state=$(timeout 10 adb get-state 2>&1)"
  done
  timeout 60 adb exec-out screencap -p > "$OUT/opened.png" && echo "screenshot ok"
  timeout 60 adb logcat -d > "$OUT/logcat-full.txt"
  grep -E "chromium|WebConsole|AndroidRuntime|FATAL|SIGSEGV|tombstone|crash" "$OUT/logcat-full.txt" | grep -v "SplashScreen" | head -80
} 2>&1 | tee "$OUT/open.txt"
exit 0
