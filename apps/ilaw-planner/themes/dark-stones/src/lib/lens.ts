// Thick glass, worked out once and kept as a picture: every point of the slab looks up which point of the background it
// shows. The rounded edge bends the background strongly; the middle is frosted, so
// words on it stay easy to read. The light on the curve of the edge is painted in the same pass.
export interface Slab {
    /** Where the slab is on the screen, and the size of the screen that the background covers. */
    x: number;
    y: number;
    w: number;
    h: number;
    screenW: number;
    screenH: number;
    radius: number;
    /** How wide the rounded edge is, and how far it bends what is behind it. */
    rim: number;
    pull: number;
}

/** Paints the slab on the canvas. False when the browser does not let us read the picture (then the style sheet's frosted glass stays). */
export function paintSlab(canvas: HTMLCanvasElement, picture: HTMLImageElement, s: Slab): boolean {
    const W = Math.round(s.w);
    const H = Math.round(s.h);
    if (W < 2 || H < 2 || !picture.naturalWidth) return false;
    const layer = (w: number, h: number) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true })!;
        x.imageSmoothingQuality = 'high';
        return { c, x };
    };
    // The part of the background behind the slab, sharp and frosted (made small and large again: a soft blur in every browser).
    const fit = Math.max(s.screenW / picture.naturalWidth, s.screenH / picture.naturalHeight);
    const sharp = layer(W, H);
    sharp.x.drawImage(picture, (s.screenW - picture.naturalWidth * fit) / 2 - s.x, (s.screenH - picture.naturalHeight * fit) / 2 - s.y, picture.naturalWidth * fit, picture.naturalHeight * fit);
    const soft = layer(W, H);
    let from = sharp.c;
    for (const by of [4, 14, 26]) {
        const small = layer(Math.max(2, Math.round(W / by)), Math.max(2, Math.round(H / by)));
        small.x.drawImage(from, 0, 0, small.c.width, small.c.height);
        from = small.c;
    }
    const mid = layer(Math.max(2, Math.round(W / 9)), Math.max(2, Math.round(H / 9)));
    mid.x.drawImage(from, 0, 0, mid.c.width, mid.c.height);
    soft.x.drawImage(mid.c, 0, 0, W, H);

    let a: Uint8ClampedArray;
    let b: Uint8ClampedArray;
    try {
        a = sharp.x.getImageData(0, 0, W, H).data;
        b = soft.x.getImageData(0, 0, W, H).data;
    } catch {
        return false;
    }
    // Take the thin bright lines out of the sharp picture: squeezed into the edge, they would show as hard specks.
    const raw = a.slice();
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            if (raw[i] < b[i] + 22) continue;
            let from = i;
            for (const [dx, dy] of [[0, -16], [0, 16], [-16, 0], [16, 0]]) {
                const n = (Math.min(H - 1, Math.max(0, y + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))) * 4;
                if (raw[n] < raw[from]) from = n;
            }
            for (let c = 0; c < 3; c++) a[i + c] = raw[from + c];
        }
    const at = (x: number, y: number, c: number) => {
        x = x < 0 ? 0 : x > W - 1.001 ? W - 1.001 : x;
        y = y < 0 ? 0 : y > H - 1.001 ? H - 1.001 : y;
        const x0 = x | 0;
        const y0 = y | 0;
        const fx = x - x0;
        const fy = y - y0;
        const i = (y0 * W + x0) * 4 + c;
        return (a[i] * (1 - fx) + a[i + 4] * fx) * (1 - fy) + (a[i + W * 4] * (1 - fx) + a[i + W * 4 + 4] * fx) * fy;
    };
    canvas.width = W;
    canvas.height = H;
    const x2 = canvas.getContext('2d')!;
    const image = x2.createImageData(W, H);
    const o = image.data;
    const { radius: r, rim } = s;
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const px = x + 0.5 - W / 2;
            const py = y + 0.5 - H / 2;
            const qx = Math.abs(px) - (W / 2 - r);
            const qy = Math.abs(py) - (H / 2 - r);
            const cornerX = qx > 0 ? qx : 0;
            const cornerY = qy > 0 ? qy : 0;
            const corner = Math.sqrt(cornerX * cornerX + cornerY * cornerY);
            const inside = r - corner - Math.min(Math.max(qx, qy), 0);
            const t = inside <= 0 ? 0 : inside >= rim ? 1 : inside / rim;
            // How much of the frosted middle shows here.
            let f = (inside / rim - 0.5) / 0.75;
            f = f < 0 ? 0 : f > 1 ? 1 : f * f * (3 - 2 * f);
            let light = 0;
            let dark = 0;
            let bendX = 0;
            let bendY = 0;
            if (t < 1) {
                let nx = 0;
                let ny = 0;
                if (qx > 0 && qy > 0) {
                    nx = cornerX / corner;
                    ny = cornerY / corner;
                } else if (qx > qy) nx = 1;
                else ny = 1;
                if (px < 0) nx = -nx;
                if (py < 0) ny = -ny;
                const steep = 1 - t;
                const bend = 1 - Math.sqrt(1 - steep * steep);
                bendX = nx * bend * s.pull;
                bendY = ny * bend * s.pull;
                // Light from the top left lands on the shoulder there, passes through and leaves at the bottom right.
                const face = -(nx * 0.5 + ny * 0.866) * steep;
                const ring = Math.exp(-(((t - 0.62) / 0.16) ** 2));
                light = (face > 0 ? face ** 1.5 * 0.62 : (-face) ** 1.7 * 0.6) + ring * 0.07 * (0.4 + Math.abs(face) * 2);
                dark = 0.32 * steep * t * 4 * (1 - Math.min(1, Math.abs(face) * 1.5));
            }
            for (let c = 0; c < 3; c++) {
                const seen = f >= 1 ? b[i + c] : at(x - bendX, y - bendY, c) * (1 - f) + b[i + c] * f;
                // A little brighter and clearer than the background, as light gathers in the glass; then the smoke in it.
                const v = ((seen * 1.6 - 127.5) * 1.1 + 127.5) * 0.58 + 6;
                o[i + c] = v * (1 - Math.min(0.86, dark)) + (255 - v) * Math.min(0.86, light);
            }
            o[i + 3] = 255;
        }
    x2.putImageData(image, 0, 0);
    return true;
}
