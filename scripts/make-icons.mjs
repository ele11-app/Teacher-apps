// Renders Android launcher icons for one app from its web icons.
// Usage: node scripts/make-icons.mjs apps/<app> <icon.svg> <maskable.svg>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_PATH || 'sharp');
const [appDir, iconSvg, maskableSvg, artScale = '0.78'] = process.argv.slice(2);

// Shrink the artwork (everything after the full-size background rectangle) so
// it stays inside the circle that Android launchers may cut icons to.
const shrinkArt = svgText => {
  const match = svgText.match(/<rect[^>]*width="512"[^>]*height="512"[^>]*\/>/);
  if (!match) return svgText;
  const at = match.index + match[0].length;
  const end = svgText.lastIndexOf('</svg>');
  return svgText.slice(0, at) +
    `<g transform="translate(256 256) scale(${artScale}) translate(-256 -256)">` +
    svgText.slice(at, end) + '</g>' + svgText.slice(end);
};
const foregroundSvg = Buffer.from(shrinkArt(readFileSync(maskableSvg, 'utf8')));
const res = join(appDir, 'android-res');
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

for (const [name, scale] of Object.entries(densities)) {
  const dir = join(res, 'mipmap-' + name);
  mkdirSync(dir, { recursive: true });
  // Classic icon (48dp) for Android 7 and older launchers.
  await sharp(readFileSync(iconSvg), { density: 384 })
    .resize(Math.round(48 * scale), Math.round(48 * scale))
    .png().toFile(join(dir, 'ic_launcher.png'));
  // Full-bleed layer (108dp) for Android 8+ adaptive icons.
  await sharp(foregroundSvg, { density: 384 })
    .resize(Math.round(108 * scale), Math.round(108 * scale))
    .png().toFile(join(dir, 'ic_launcher_foreground.png'));
}
mkdirSync(join(res, 'mipmap-anydpi-v26'), { recursive: true });
writeFileSync(join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/brand" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`);
console.log('icons written to', res);
