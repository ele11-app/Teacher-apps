// The points the teacher models and practises with the class before the activity: never the activity's own points.
// Modeling "point a" or showing where each corner goes before the groups plot them gives the activity's answers
// away. Whatever the topic, every point the activity (or the test) asks learners to plot, find or name is kept for
// them; the simulations use the plan's own practice points when they are free, else clean points on the same grid.
import type { DiagramSpec } from './diagram';

export interface PracticePoint {
    label: string;
    x: number;
    y: number;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Every coordinate pair in a text: "12°N, 128°E" (or "128°E, 12°N") on a map, "(3, -2)" on a graph. */
export function coordsIn(text: string, map: boolean): { x: number; y: number; raw: string }[] {
    const out: { x: number; y: number; raw: string }[] = [];
    const t = String(text || '');
    if (map) {
        const re = /(\d+(?:\.\d+)?)\s*°\s*([NSEW])\b[\s,;/and&at]{0,8}?(\d+(?:\.\d+)?)\s*°\s*([NSEW])\b/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(t))) {
            const a = { v: Number(m[1]), h: m[2].toUpperCase() };
            const b = { v: Number(m[3]), h: m[4].toUpperCase() };
            const lat = /[NS]/.test(a.h) ? a : /[NS]/.test(b.h) ? b : null;
            const lon = /[EW]/.test(a.h) ? a : /[EW]/.test(b.h) ? b : null;
            if (!lat || !lon || lat === lon) continue;
            out.push({ y: lat.h === 'S' ? -lat.v : lat.v, x: lon.h === 'W' ? -lon.v : lon.v, raw: m[0] });
        }
    } else {
        const re = /\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(t))) out.push({ x: Number(m[1]), y: Number(m[2]), raw: m[0] });
    }
    return out;
}

/** The points of a set that are the same as (or right next to) a kept point. */
export const isReserved = (p: { x: number; y: number }, reserved: { x: number; y: number }[]) => reserved.some((r) => near(r.x, p.x) && near(r.y, p.y));

/** Whether a point lies on the grid (inside its axes, not on the border). */
function onGrid(p: { x: number; y: number }, spec: DiagramSpec): boolean {
    const x0 = Math.min(spec.xMin, spec.xMax);
    const x1 = Math.max(spec.xMin, spec.xMax);
    const y0 = Math.min(spec.yMin, spec.yMax);
    const y1 = Math.max(spec.yMin, spec.yMax);
    return p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1;
}

/**
 * Practice points on the grid, none of them the activity's: the plan's own ones first (when free), then clean
 * points of its own, on whole values, away from the edges and from every kept point (and from each other), with
 * values of their own on both axes where the grid allows.
 */
export function practicePoints(spec: DiagramSpec, reserved: { x: number; y: number }[], preferred: PracticePoint[], count: number, usedLabels: string[]): PracticePoint[] {
    const out: PracticePoint[] = [];
    const taken = new Set(usedLabels.map((l) => l.toLowerCase()));
    preferred.forEach((p) => {
        if (out.length < count && onGrid(p, spec) && !isReserved(p, reserved) && !isReserved(p, out)) {
            out.push(p);
            taken.add(p.label.toLowerCase());
        }
    });
    if (out.length >= count) return out;
    const x0 = Math.min(spec.xMin, spec.xMax);
    const x1 = Math.max(spec.xMin, spec.xMax);
    const y0 = Math.min(spec.yMin, spec.yMax);
    const y1 = Math.max(spec.yMin, spec.yMax);
    // Whole numbers (or the grid's own step when it is finer than 1).
    const unit = (lo: number, hi: number, step: number) => (step > 0 && step < 1 ? step : hi - lo > 40 ? Math.max(1, Math.round(step / 2)) : 1);
    const ux = unit(x0, x1, Math.abs(spec.xStep || 1));
    const uy = unit(y0, y1, Math.abs(spec.yStep || 1));
    const xs: number[] = [];
    const ys: number[] = [];
    for (let v = Math.ceil((x0 + (x1 - x0) * 0.12) / ux) * ux; v <= x1 - (x1 - x0) * 0.12; v += ux) xs.push(Math.round(v * 1000) / 1000);
    for (let v = Math.ceil((y0 + (y1 - y0) * 0.12) / uy) * uy; v <= y1 - (y1 - y0) * 0.12; v += uy) ys.push(Math.round(v * 1000) / 1000);
    const usedX = new Set(reserved.map((r) => r.x));
    const usedY = new Set(reserved.map((r) => r.y));
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) / (x1 - x0 || 1), (a.y - b.y) / (y1 - y0 || 1));
    const labels = ['P', 'Q', 'R', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'K', 'M', 'N'].filter((l) => !taken.has(l.toLowerCase()));
    let li = 0;
    while (out.length < count) {
        let best: { x: number; y: number } | null = null;
        let bestScore = -Infinity;
        for (const x of xs)
            for (const y of ys) {
                const p = { x, y };
                if (isReserved(p, reserved) || isReserved(p, out)) continue;
                const fromKept = reserved.length ? Math.min(...reserved.map((r) => dist(p, r))) : 1;
                const fromOwn = out.length ? Math.min(...out.map((r) => dist(p, r))) : 1;
                // Away from the answers and from each other; values of their own; nice round values a little better.
                const score = Math.min(fromKept, 0.35) * 3 + Math.min(fromOwn, 0.4) * 2 - (usedX.has(x) ? 0.25 : 0) - (usedY.has(y) ? 0.25 : 0) + (x % 5 === 0 ? 0.02 : 0) + (y % 5 === 0 ? 0.02 : 0) - Math.abs(dist(p, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 })) * 0.1;
                if (score > bestScore) {
                    bestScore = score;
                    best = p;
                }
            }
        if (!best) break;
        out.push({ label: labels[li++] || 'P' + (out.length + 1), ...best });
    }
    return out;
}

/** "12°N" / "128°E" (map) or the number (graph), as the plan writes them. */
export function latText(v: number): string {
    return Math.round(Math.abs(v) * 100) / 100 + '°' + (v < 0 ? 'S' : 'N');
}
export function lonText(v: number): string {
    const l = ((((v + 180) % 360) + 360) % 360) - 180;
    return Math.round(Math.abs(l) * 100) / 100 + '°' + (l < 0 ? 'W' : 'E');
}

/** A text with one point's coordinates changed to another's (both together, and each value on its own). */
export function swapPoint(text: string, from: { x: number; y: number }, to: { x: number; y: number }, map: boolean): string {
    let t = String(text || '');
    if (map) {
        const num = (v: number) => String(Math.round(Math.abs(v) * 100) / 100).replace('.', '\\.');
        const lat = (v: number) => new RegExp('\\b' + num(v) + '\\s*°\\s*' + (v < 0 ? 'S' : 'N') + '\\b', 'g');
        const lon = (v: number) => {
            const l = ((((v + 180) % 360) + 360) % 360) - 180;
            return new RegExp('\\b' + num(l) + '\\s*°\\s*' + (l < 0 ? 'W' : 'E') + '\\b', 'g');
        };
        t = t.replace(lat(from.y), latText(to.y)).replace(lon(from.x), lonText(to.x));
    } else {
        t = t.replace(new RegExp('\\(\\s*' + from.x + '\\s*,\\s*' + from.y + '\\s*\\)', 'g'), '(' + to.x + ', ' + to.y + ')');
        t = t.replace(new RegExp('\\bx\\s*=\\s*' + from.x + '\\b', 'g'), 'x = ' + to.x).replace(new RegExp('\\by\\s*=\\s*' + from.y + '\\b', 'g'), 'y = ' + to.y);
    }
    return t;
}

/** The point's name in a text ("Point X at 12°N, 128°E" -> "X"), else ''. */
export function pointName(text: string, raw: string): string {
    const i = text.indexOf(raw);
    const before = (i >= 0 ? text.slice(Math.max(0, i - 40), i) : text).trim();
    const m = before.match(/\b(?:point|punto|position|storm|bagyo|place|lugar)\s+([A-Za-z]{1,2}\d{0,2})\b[^A-Za-z0-9]*(?:at|sa|is|ay|:)?\s*\(?$/i);
    return m ? m[1] : '';
}

/**
 * A practice path of n points (e.g. a storm's positions in time order): a smooth track across the grid (east to
 * west on a map, left to right on a graph), on whole values, none of them a kept point.
 */
export function practicePath(spec: DiagramSpec, reserved: { x: number; y: number }[], avoid: { x: number; y: number }[], n: number, map: boolean, labels: string[]): PracticePoint[] {
    const x0 = Math.min(spec.xMin, spec.xMax);
    const x1 = Math.max(spec.xMin, spec.xMax);
    const y0 = Math.min(spec.yMin, spec.yMax);
    const y1 = Math.max(spec.yMin, spec.yMax);
    const out: PracticePoint[] = [];
    for (let k = 0; k < n; k++) {
        const t = n > 1 ? k / (n - 1) : 0;
        const fx = map ? 0.82 - 0.55 * t : 0.18 + 0.6 * t;
        const fy = 0.22 + 0.42 * t + 0.06 * Math.sin(t * 3.2);
        let p = { x: Math.round(x0 + (x1 - x0) * fx), y: Math.round(y0 + (y1 - y0) * fy) };
        for (let tries = 0; tries < 4 && (isReserved(p, reserved) || isReserved(p, avoid) || isReserved(p, out)); tries++) p = { x: p.x, y: p.y + 1 };
        out.push({ label: labels[k] || 'T' + (k + 1), ...p });
    }
    return out;
}
