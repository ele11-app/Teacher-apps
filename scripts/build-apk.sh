#!/usr/bin/env bash
# Builds one classroom app into an APK, and for release builds also an AAB
# (Android App Bundle) for uploading to Google Play.
# Usage: scripts/build-apk.sh <app-folder> <build-number> [test]
set -euo pipefail
APP="$1"
BUILD_NUMBER="${2:-1}"
VARIANT="${3:-release}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="$ROOT/apps/$APP/app.json"
get() { node -e 'const c = require(process.argv[1]); process.stdout.write(String(c[process.argv[2]] ?? ""))' "$CONF" "$1"; }

ASSETS="$ROOT/android/web-assets/$APP"
rm -rf "$ASSETS"
mkdir -p "$ASSETS/www"
cp -R "$ROOT/apps/$APP/web/dist/." "$ASSETS/www/"
# Apps that load the shared Android helper always get its latest version.
if grep -q 'android-bridge.js' "$ROOT/apps/$APP/web/index.html"; then
  cp "$ROOT/shared/android-bridge.js" "$ASSETS/www/android-bridge.js"
fi

WEB_DEBUG=false
SUFFIX=""
TASKS="assembleRelease bundleRelease"
if [ "$VARIANT" = "test" ]; then WEB_DEBUG=true; SUFFIX="-test"; TASKS="assembleRelease"; fi

cd "$ROOT/android"
gradle --no-daemon --console=plain $TASKS \
  -PappId="$(get appId)" \
  -PappName="$(get appName)" \
  -PthemeColor="$(get themeColor)" \
  -PbackgroundColor="$(get backgroundColor)" \
  -Porientation="$(get orientation)" \
  -PversionCode="$BUILD_NUMBER" \
  -PversionName="1.0.$BUILD_NUMBER" \
  -PwebDebug="$WEB_DEBUG" \
  -PlocalServer="$(get localServer)" \
  -PwebAssets="$ASSETS" \
  -PappRes="$ROOT/apps/$APP/android-res"

mkdir -p "$ROOT/out"
NAME="$(get appName | tr -c 'A-Za-z0-9\n' '-')"
cp app/build/outputs/apk/release/app-release.apk "$ROOT/out/$NAME-1.0.$BUILD_NUMBER$SUFFIX.apk"
if [ "$VARIANT" != "test" ]; then
  cp app/build/outputs/bundle/release/app-release.aab "$ROOT/out/$NAME-1.0.$BUILD_NUMBER.aab"
fi
ls -la "$ROOT/out"
