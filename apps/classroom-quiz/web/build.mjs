// Copies the pages into dist/ (the APK's www folder) together with the QR reader.
// The pages are plain HTML and JavaScript, so there is nothing to compile.
import { cpSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
copyFileSync(require.resolve('jsqr/dist/jsQR.js'), 'dist/jsQR.js');
console.log('Built dist/');
