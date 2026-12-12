// Copies the pages into dist/ (the APK's www folder) together with the QR reader.
// The pages are plain HTML and JavaScript, so there is nothing to compile.
import { cpSync, mkdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
copyFileSync(require.resolve('jsqr/dist/jsQR.js'), 'dist/jsQR.js');
// The Android helper (downloads, printing). scripts/build-apk.sh only copies it for apps
// whose web/index.html mentions it, and this app keeps its pages in public/.
if (existsSync('../../../shared/android-bridge.js')) {
  copyFileSync('../../../shared/android-bridge.js', 'dist/android-bridge.js');
}
// The interactive activity types, shared with ILAW Planner.
copyFileSync('../../../shared/activity-kit.js', 'dist/activity-kit.js');
copyFileSync('../../../shared/geo-land.js', 'dist/geo-land.js');
console.log('Built dist/');
