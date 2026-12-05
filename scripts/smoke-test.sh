#!/usr/bin/env bash
# Installs the test APK on the emulator, opens it and runs the checks in emulator-test.mjs.
set -uo pipefail
APP="$1"
ROOT="$(pwd)"
OUT="$ROOT/test-output"
mkdir -p "$OUT"
PKG=$(node -e 'process.stdout.write(require(process.argv[1]).appId)' "$ROOT/apps/$APP/app.json")
APK=$(ls "$ROOT"/out/*-test.apk | head -1)
# A freshly started emulator is often busy for a while; let it settle and
# keep "isn't responding" pop-ups from covering the app.
adb shell settings put global hide_error_dialogs 1 || true
sleep 25
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null 2>&1 || true
echo "Installing $APK ($PKG)"
timeout 180 adb install -r -g "$APK" 2>&1 | tee "$OUT/install.txt"
adb logcat -c
timeout 900 node "$ROOT/scripts/emulator-test.mjs" "$PKG" "$OUT" "$ROOT/apps/$APP/app.json" 2>&1 | tee "$OUT/checks.txt"
STATUS=${PIPESTATUS[0]}
timeout 60 adb shell ls -la /sdcard/Download > "$OUT/downloads.txt" 2>&1
timeout 60 adb logcat -d > "$OUT/logcat-full.txt"
grep -E "WebConsole|AndroidRuntime|TeacherApp" "$OUT/logcat-full.txt" > "$OUT/logcat.txt" || true
exit $STATUS
