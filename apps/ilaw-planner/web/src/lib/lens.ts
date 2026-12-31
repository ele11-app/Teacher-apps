// Thick glass: the edge of a rounded box bends what is behind it, as a real slab of glass does. The bend is drawn as a
// picture (red = sideways, green = up and down) that an SVG filter reads. Only browsers built on Chromium (Chrome, Edge,
// the Android app) can use such a filter behind an element; the others get plain frosted glass from the style sheet.
export const canBend = () => /Chrome\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url(#x)');

export interface Lens {
    bend: string;
    /** White in the middle (frosted), black at the edge (clear). */
    core: string;
    /** The light and the shade on the curve of the edge. */
    shine: string;
}

export function drawLens(w: number, h: number, radius: number, rim: number): Lens {
    const k = 1;
    const W = Math.max(2, Math.round(w * k));
    const H = Math.max(2, Math.round(h * k));
    const r = radius * k;
    const e = rim * k;
    const make = () => {
        const m = document.createElement('canvas');
        m.width = W;
        m.height = H;
        return m;
    };
    const a = make();
    const b = make();
    const c = make();
    const ax = a.getContext('2d')!;
    const bx = b.getContext('2d')!;
    const ai = ax.createImageData(W, H);
    const bi = bx.createImageData(W, H);
    const cx = c.getContext('2d')!;
    const ci = cx.createImageData(W, H);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const px = x + 0.5 - W / 2;
            const py = y + 0.5 - H / 2;
            const qx = Math.abs(px) - (W / 2 - r);
            const qy = Math.abs(py) - (H / 2 - r);
            // How far inside the rounded box this point is, and which way is out.
            const ox = Math.max(qx, 0);
            const oy = Math.max(qy, 0);
            const corner = Math.hypot(ox, oy);
            const inside = r - corner - Math.min(Math.max(qx, qy), 0);
            let nx = 0;
            let ny = 0;
            if (corner > 0 && qx > 0 && qy > 0) {
                nx = ox / corner;
                ny = oy / corner;
            } else if (qx > qy) nx = 1;
            else ny = 1;
            const t = Math.min(1, Math.max(0, inside / e));
            const lift = 1 - Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
            const i = (y * W + x) * 4;
            ai.data[i] = 127.5 - Math.sign(px) * nx * lift * 127;
            ai.data[i + 1] = 127.5 - Math.sign(py) * ny * lift * 127;
            ai.data[i + 2] = 127;
            ai.data[i + 3] = 255;
            // Light from the top left lands on the shoulder there, passes through the glass and leaves at the bottom right.
            const steep = 1 - t;
            const face = (Math.sign(px) * nx * -0.5 + Math.sign(py) * ny * -0.866) * steep;
            const ring = Math.exp(-(((t - 0.62) / 0.16) ** 2));
            const light = Math.max(0, face) ** 1.5 * 0.62 + Math.max(0, -face) ** 1.7 * 0.6 + ring * 0.07 * (0.4 + Math.abs(face) * 2);
            const dark = 0.32 * steep * t * 4 * (1 - Math.min(1, Math.abs(face) * 1.5));
            ci.data[i] = ci.data[i + 1] = ci.data[i + 2] = light + dark > 0 ? (255 * light) / (light + dark) : 255;
            ci.data[i + 3] = Math.min(0.86, light + dark) * 255;
            const s = Math.min(1, Math.max(0, (inside / e - 0.55) / 0.75));
            bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = 255;
            bi.data[i + 3] = s * s * (3 - 2 * s) * 255;
        }
    ax.putImageData(ai, 0, 0);
    bx.putImageData(bi, 0, 0);
    cx.putImageData(ci, 0, 0);
    return { bend: a.toDataURL(), core: b.toDataURL(), shine: c.toDataURL() };
}
