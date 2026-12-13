// The deck's colors taken from its board photo (the picture the Morph journey travels over), so the cards belong to
// the scene: a main color that matches the photo, a darker shade, soft tints, and a complementary accent ("pop").
// Every color that carries white text is darkened until the text is easy to read on a TV.

import type { SlideTheme } from './slides';

type Rgb = [number, number, number];

function hex(c: Rgb): string {
    return c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function fromHex(h: string): Rgb {
    const n = parseInt(h.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHsl([r, g, b]: Rgb): [number, number, number] {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    return [h, s, l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function luminance([r, g, b]: Rgb): number {
    const f = (v: number) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: string, b: string): number {
    const la = luminance(fromHex(a));
    const lb = luminance(fromHex(b));
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The color at this hue and saturation, as light as it can be while text in `on` keeps at least `ratio` contrast. */
function readable(h: number, s: number, l: number, on: string, ratio: number, darker = true): string {
    let c = hex(fromHsl(h, s, l));
    for (let i = 0; i < 60 && contrast(c, on) < ratio; i++) {
        l += darker ? -0.01 : 0.01;
        c = hex(fromHsl(h, s, Math.max(0.02, Math.min(0.98, l))));
    }
    return c;
}

/**
 * The deck's theme from the photo's main color (hex): main color, its dark shade, soft tints, and a complementary
 * accent. Grey photos (e.g. a stormy sky) give a calm slate in the photo's own hue.
 */
export function themeFromColor(main: string, base: SlideTheme): SlideTheme {
    const [h, s0] = toHsl(fromHex(main));
    const grey = s0 < 0.12;
    const s = grey ? 0.28 : Math.max(0.42, Math.min(0.72, s0 * 1.1));
    const accent = readable(h, s, 0.4, 'FFFFFF', 5.5);
    const dark = readable(h, Math.min(0.6, s), 0.2, 'FFFFFF', 11);
    // The complementary accent: warm and bright, for numbers, tags and highlights (dark text never sits on it).
    const h2 = grey ? 38 : (h + 180) % 360;
    const highlight = readable(h2, 0.85, 0.45, 'FFFFFF', 3.2);
    const pop = readable(h2, 0.9, 0.62, accent, 3.0, false);
    // The reference look: an off-white page, a soft muted band, a deep heading color and a lighter second tone.
    const muted = Math.min(0.3, s * 0.55);
    return {
        ...base,
        id: base.id,
        accent,
        dark,
        soft: hex(fromHsl(h, muted, 0.86)),
        bg: hex(fromHsl(h, Math.min(0.2, s * 0.4), 0.965)),
        highlight,
        pop,
        mid: readable(h, Math.max(0.25, s * 0.6), 0.5, hex(fromHsl(h, Math.min(0.2, s * 0.4), 0.965)), 3.0),
        text: '2A2F2B',
    };
}

/** The main color of a photo (data URL), from its saturated pixels; null when it cannot be read (e.g. no canvas). */
export function photoMainColor(dataUrl: string): Promise<string | null> {
    return new Promise((resolve) => {
        if (typeof document === 'undefined' || typeof Image === 'undefined') {
            resolve(null);
            return;
        }
        const img = new Image();
        img.onload = () => {
            try {
                const n = 48;
                const c = document.createElement('canvas');
                c.width = n;
                c.height = n;
                const ctx = c.getContext('2d');
                if (!ctx) {
                    resolve(null);
                    return;
                }
                ctx.drawImage(img, 0, 0, n, n);
                const px = ctx.getImageData(0, 0, n, n).data;
                const bins = Array.from({ length: 36 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
                let gr = 0;
                let gg = 0;
                let gb = 0;
                for (let i = 0; i < px.length; i += 4) {
                    const rgb: Rgb = [px[i], px[i + 1], px[i + 2]];
                    gr += rgb[0];
                    gg += rgb[1];
                    gb += rgb[2];
                    const [h, s, l] = toHsl(rgb);
                    if (s < 0.15 || l < 0.08 || l > 0.92) continue;
                    const w = s * (1 - Math.abs(l - 0.5));
                    const bin = bins[Math.floor(h / 10) % 36];
                    bin.w += w;
                    bin.r += rgb[0] * w;
                    bin.g += rgb[1] * w;
                    bin.b += rgb[2] * w;
                }
                const total = bins.reduce((a, b) => a + b.w, 0);
                const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
                // Mostly grey photos: their average color (a slate in their own hue).
                if (total < (n * n) * 0.06 || best.w === 0) {
                    const k = n * n;
                    resolve(hex([gr / k, gg / k, gb / k]));
                    return;
                }
                resolve(hex([best.r / best.w, best.g / best.w, best.b / best.w]));
            } catch {
                resolve(null);
            }
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
    });
}

/** A brighter companion of a deep color, in the same family (deep green -> lime, deep blue -> sky): Geometric's sliver. */
export function brightOf(color: string): string {
    const [h, s] = toHsl(fromHex(color));
    // Greens lean toward lime, teals toward green, blues toward sky; reds and browns toward warm orange. Vivid, light.
    const h2 = h > 80 && h <= 190 ? h - Math.min(55, (h - 80) * 0.6) : h > 190 && h <= 260 ? h - 15 : h <= 40 || h > 330 ? h + 18 : h;
    return hex(fromHsl(h2, Math.max(0.55, Math.min(0.85, s + 0.25)), 0.55));
}
