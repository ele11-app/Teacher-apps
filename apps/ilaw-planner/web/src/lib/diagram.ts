// Diagrams the app draws itself from the lesson's facts: the AI gives the exact
// data (points, values, stages), and this file turns it into a clear picture.
// Used for visual aids that are maps on a grid, graphs, cycles, processes or
// timelines, where a photo from the internet is rarely accurate.

import { geoFrac, phMapSvg } from './phMap';

export type DiagramKind = 'none' | 'coordinates' | 'bar' | 'line' | 'cycle' | 'flow' | 'timeline' | 'cards';
export const DIAGRAM_KINDS: DiagramKind[] = ['none', 'coordinates', 'bar', 'line', 'cycle', 'flow', 'timeline', 'cards'];

export interface DiagramPoint {
    label: string;
    x: number;
    y: number;
}

export interface DiagramItem {
    label: string;
    detail: string;
}

export interface DiagramSpec {
    kind: DiagramKind;
    title: string;
    xLabel: string;
    yLabel: string;
    xMin: number;
    xMax: number;
    xStep: number;
    yMin: number;
    yMax: number;
    yStep: number;
    /** Unit written after each x value, e.g. "°E". */
    xUnit: string;
    /** Unit written after each y value, e.g. "°N" or " mm". */
    yUnit: string;
    /** coordinates: the points to plot; line: the data points; bar: one bar per point (label and y). */
    points: DiagramPoint[];
    /** coordinates: labels of points joined in this order by a thick line (e.g. a boundary). */
    shape: string[];
    shapeClosed: boolean;
    shapeLabel: string;
    /** cycle, flow, timeline: the stages or events in order; cards: the kinds, parts or ideas shown side by side. */
    items: DiagramItem[];
    /** A map for a slide: the numbers large enough to read from the back of the room, without the small print. */
    big?: boolean;
    /** cards: the one line to remember, across the bottom. */
    note?: string;
}

const W = 1200;
const H = 800;
const FONT = 'Arial, Helvetica, sans-serif';
const INK = '#1d3557';
const ACCENT = '#d62828';
const SOFT = '#e9eef6';
/** Dark enough for white letters. */
const CARD_FILLS = ['#1f7a70', '#b5452c', '#2f6690', '#6a4c93', '#8a5a12', '#264653'];
const FILLS = ['#2a9d8f', '#e76f51', '#457b9d', '#f4a261', '#6a4c93', '#8ab17d', '#e9c46a', '#264653'];

// ---------- Reading what the AI sent ----------

const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const text = (v: unknown, max = 80): string => {
    if (typeof v !== 'string') return '';
    const t = v.replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    // Cut at a word, never in the middle of one.
    const cut = t.slice(0, max);
    const sp = cut.lastIndexOf(' ');
    return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:–-]+$/, '');
};

/** A stage name without the number the AI may have put in front ("1. Warm water", "Step 2: ..."): the app numbers stages itself. */
export function plainLabel(label: string): string {
    return label.replace(/^\s*(?:(?:step|hakbang|stage|yugto|phase|bahagi)\s*\d+\s*[.):\-–]?|\d+\s*[.):\-–])\s*/i, '').trim() || label.trim();
}

/** A clean diagram, or null when there is nothing usable to draw. */
export function readDiagram(raw: unknown, blank = false): DiagramSpec | null {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const kind = DIAGRAM_KINDS.includes(o.kind as DiagramKind) ? (o.kind as DiagramKind) : 'none';
    if (kind === 'none') return null;
    const points = (Array.isArray(o.points) ? o.points : [])
        .map((p) => {
            const q = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
            return { label: text(q.label, 40), x: num(q.x), y: num(q.y) };
        })
        .filter((p) => Number.isFinite(p.y) && (kind === 'bar' || Number.isFinite(p.x)))
        .slice(0, 16);
    const items = (Array.isArray(o.items) ? o.items : [])
        .map((p) => {
            const q = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
            return { label: plainLabel(text(q.label, 60)), detail: text(q.detail, 160) };
        })
        .filter((i) => i.label)
        .slice(0, 8);
    const spec: DiagramSpec = {
        kind,
        title: text(o.title, 90),
        xLabel: text(o.xLabel, 50),
        yLabel: text(o.yLabel, 50),
        xMin: num(o.xMin),
        xMax: num(o.xMax),
        xStep: num(o.xStep),
        yMin: num(o.yMin),
        yMax: num(o.yMax),
        yStep: num(o.yStep),
        xUnit: text(o.xUnit, 8),
        yUnit: text(o.yUnit, 8),
        points,
        shape: (Array.isArray(o.shape) ? o.shape : []).map((s) => text(s, 40)).filter(Boolean).slice(0, 20),
        shapeClosed: o.shapeClosed === true,
        shapeLabel: text(o.shapeLabel, 40),
        items: kind === 'cards' ? items.slice(0, 6) : items,
        ...(kind === 'cards' ? { note: text(o.note, 140) } : {}),
    };
    if (blank) {
        // An empty grid to plot on: it needs a usable range on both axes.
        const ok = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b) && b > a;
        if (kind === 'coordinates' || kind === 'line') return ok(spec.xMin, spec.xMax) && ok(spec.yMin, spec.yMax) ? { ...spec, points: [], shape: [], items: [] } : null;
        return null;
    }
    if ((kind === 'coordinates' || kind === 'line') && points.length < 2) return null;
    if (kind === 'bar' && points.length < 2) return null;
    if ((kind === 'cycle' || kind === 'flow' || kind === 'timeline') && items.length < 3) return null;
    if (kind === 'cards' && items.length < 2) return null;
    return spec;
}

// ---------- Drawing helpers ----------

function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Splits text into lines that fit `width` pixels at `size` px (approximate; bold letters are wider). */
function wrap(s: string, width: number, size: number, maxLines = 3, bold = false): string[] {
    const perLine = Math.max(4, Math.floor(width / (size * (bold ? 0.6 : 0.55))));
    const words = s.split(' ');
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
        if (!line) line = w;
        else if ((line + ' ' + w).length <= perLine) line += ' ' + w;
        else {
            lines.push(line);
            line = w;
        }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
        const kept = lines.slice(0, maxLines);
        kept[maxLines - 1] = kept[maxLines - 1].replace(/.{0,2}$/, '…');
        return kept;
    }
    return lines;
}

function textBlock(lines: string[], x: number, y: number, size: number, opts: { anchor?: string; weight?: string; fill?: string } = {}): string {
    const anchor = opts.anchor || 'middle';
    const lh = size * 1.2;
    const top = y - ((lines.length - 1) * lh) / 2;
    return (
        '<text x="' + x + '" y="' + top + '" font-family="' + FONT + '" font-size="' + size + '" text-anchor="' + anchor + '" dominant-baseline="middle"' +
        (opts.weight ? ' font-weight="' + opts.weight + '"' : '') + ' fill="' + (opts.fill || INK) + '">' +
        lines.map((l, i) => '<tspan x="' + x + '" dy="' + (i === 0 ? 0 : lh) + '">' + esc(l) + '</tspan>').join('') +
        '</text>'
    );
}

/** A tidy step (1, 2, 2.5, 5 × 10^n) giving about `target` grid lines. */
function niceStep(span: number, target: number): number {
    const raw = span / Math.max(1, target);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / mag;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}

interface Axis {
    min: number;
    max: number;
    step: number;
}

/** The axis range: the AI's values when they make sense, otherwise one that fits the data. */
function axis(min: number, max: number, step: number, values: number[], fromZero: boolean): Axis {
    let lo = Number.isFinite(min) ? min : Math.min(...values);
    let hi = Number.isFinite(max) ? max : Math.max(...values);
    if (fromZero) lo = Math.min(0, lo);
    const dataLo = Math.min(...values);
    const dataHi = Math.max(...values);
    if (!(hi > lo) || dataLo < lo || dataHi > hi) {
        lo = Math.min(lo, dataLo);
        hi = Math.max(hi, dataHi);
        if (hi === lo) hi = lo + 1;
    }
    let st = Number.isFinite(step) && step > 0 && (hi - lo) / step <= 30 ? step : niceStep(hi - lo, 8);
    if ((hi - lo) / st < 2) st = niceStep(hi - lo, 6);
    lo = Math.floor(lo / st + 1e-9) * st;
    hi = Math.ceil(hi / st - 1e-9) * st;
    return { min: lo, max: hi, step: st };
}

function fmt(v: number): string {
    const r = Math.round(v * 100) / 100;
    return String(r);
}

function frame(title: string, body: string): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<rect width="' + W + '" height="' + H + '" fill="#ffffff"/>' +
        (title ? textBlock(wrap(title, W - 120, 38, 2), W / 2, 50, 38, { weight: 'bold' }) : '') +
        body +
        '</svg>'
    );
}

function arrowDefs(color: string): string {
    return (
        '<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
        '<path d="M0,0 L10,5 L0,10 z" fill="' + color + '"/></marker></defs>'
    );
}

// ---------- The kinds of diagram ----------

function plotArea() {
    return { left: 130, right: W - 50, top: 120, bottom: H - 110 };
}

function axes(ax: Axis, ay: Axis, spec: DiagramSpec, labels?: string[]): { body: string; sx: (v: number) => number; sy: (v: number) => number } {
    const p = plotArea();
    const sx = (v: number) => p.left + ((v - ax.min) / (ax.max - ax.min)) * (p.right - p.left);
    const sy = (v: number) => p.bottom - ((v - ay.min) / (ay.max - ay.min)) * (p.bottom - p.top);
    let body = '<rect x="' + p.left + '" y="' + p.top + '" width="' + (p.right - p.left) + '" height="' + (p.bottom - p.top) + '" fill="' + SOFT + '" stroke="' + INK + '" stroke-width="2"/>';
    // Labels every grid line, or every 2nd, 5th... line when they would touch.
    const every = (px: number, need: number) => [1, 2, 5, 10, 20].find((n) => n * px >= need) || 50;
    const yEvery = every(Math.abs(sy(ay.min + ay.step) - sy(ay.min)), 26);
    let yi = 0;
    for (let v = ay.min; v <= ay.max + 1e-9; v += ay.step, yi++) {
        const y = sy(v);
        body += '<line x1="' + p.left + '" y1="' + y + '" x2="' + p.right + '" y2="' + y + '" stroke="#b8c4d6" stroke-width="1.5"/>';
        if (yi % yEvery === 0) body += textBlock([fmt(v) + spec.yUnit], p.left - 12, y, 20, { anchor: 'end' });
    }
    if (!labels) {
        const labelW = Math.max(fmt(ax.min).length, fmt(ax.max).length) * 11 + spec.xUnit.length * 12 + 14;
        const xEvery = every(sx(ax.min + ax.step) - sx(ax.min), labelW);
        let xi = 0;
        for (let v = ax.min; v <= ax.max + 1e-9; v += ax.step, xi++) {
            const x = sx(v);
            body += '<line x1="' + x + '" y1="' + p.top + '" x2="' + x + '" y2="' + p.bottom + '" stroke="#b8c4d6" stroke-width="1.5"/>';
            if (xi % xEvery === 0) body += textBlock([fmt(v) + spec.xUnit], x, p.bottom + 24, 20);
        }
    }
    if (spec.xLabel) body += textBlock([spec.xLabel], (p.left + p.right) / 2, H - 40, 24, { weight: 'bold' });
    if (spec.yLabel) {
        body += '<g transform="translate(34 ' + (p.top + p.bottom) / 2 + ') rotate(-90)">' + textBlock([spec.yLabel], 0, 0, 24, { weight: 'bold' }) + '</g>';
    }
    return { body, sx, sy };
}

/** True when the grid is latitude and longitude (anywhere on Earth), so it is drawn as a real map with coastlines. */
export function isPhilippineGrid(spec: DiagramSpec): boolean {
    const lon = /°\s*[EW]|^\s*[EW]\s*$/i.test(spec.xUnit) || /long|longhitud|longitud/i.test(spec.xLabel) || (/°/.test(spec.xUnit) && /°/.test(spec.yUnit));
    const lat = /°\s*[NS]|^\s*[NS]\s*$/i.test(spec.yUnit) || /lat/i.test(spec.yLabel) || (/°/.test(spec.xUnit) && /°/.test(spec.yUnit));
    const inRange = Math.min(spec.yMin, spec.yMax) >= -90 && Math.max(spec.yMin, spec.yMax) <= 90 && Math.min(spec.xMin, spec.xMax) >= -360 && Math.max(spec.xMin, spec.xMax) <= 360;
    // Temperature-like units (°C, °F) are not maps.
    const notTemp = !/°\s*[CF]\b/i.test(spec.xUnit + ' ' + spec.yUnit);
    return lon && lat && inRange && notTemp && Math.abs(spec.xMax - spec.xMin) >= 1 && Math.abs(spec.yMax - spec.yMin) >= 1;
}
function coordinates(spec: DiagramSpec): string {
    const ax = axis(spec.xMin, spec.xMax, spec.xStep, spec.points.map((p) => p.x), false);
    const ay = axis(spec.yMin, spec.yMax, spec.yStep, spec.points.map((p) => p.y), false);
    const { body: grid, sx, sy } = axes(ax, ay, spec);
    let body = grid;
    const byLabel = new Map(spec.points.map((p) => [p.label.toLowerCase(), p]));
    const path = spec.shape.map((l) => byLabel.get(l.toLowerCase())).filter((p): p is DiagramPoint => !!p);
    if (path.length >= 2) {
        const pts = path.map((p) => sx(p.x) + ',' + sy(p.y)).join(' ');
        body += spec.shapeClosed
            ? '<polygon points="' + pts + '" fill="' + ACCENT + '" fill-opacity="0.10" stroke="' + ACCENT + '" stroke-width="5" stroke-linejoin="round"/>'
            : '<polyline points="' + pts + '" fill="none" stroke="' + ACCENT + '" stroke-width="5" stroke-linejoin="round"/>';
        if (spec.shapeLabel) {
            const cx = path.reduce((s, p) => s + sx(p.x), 0) / path.length;
            const cy = path.reduce((s, p) => s + sy(p.y), 0) / path.length;
            body += textBlock(wrap(spec.shapeLabel, 300, 28, 2), cx, cy, 28, { weight: 'bold', fill: ACCENT });
        }
    }
    const p = plotArea();
    spec.points.forEach((pt) => {
        const x = sx(pt.x);
        const y = sy(pt.y);
        body += '<circle cx="' + x + '" cy="' + y + '" r="9" fill="' + INK + '" stroke="#ffffff" stroke-width="3"/>';
        if (pt.label) {
            // Labels go to the right of the point, or to the left near the right edge.
            const right = x < p.right - 220;
            const ly = Math.max(p.top + 16, Math.min(p.bottom - 16, y - 22));
            body +=
                '<text x="' + (right ? x + 14 : x - 14) + '" y="' + ly + '" font-family="' + FONT + '" font-size="22" font-weight="bold" text-anchor="' + (right ? 'start' : 'end') +
                '" dominant-baseline="middle" fill="' + INK + '" stroke="#ffffff" stroke-width="5" paint-order="stroke">' + esc(pt.label) + '</text>';
        }
    });
    return frame(spec.title, body);
}

function bar(spec: DiagramSpec): string {
    const ay = axis(spec.yMin, spec.yMax, spec.yStep, spec.points.map((p) => p.y), true);
    const { body: grid, sy } = axes({ min: 0, max: 1, step: 1 }, ay, spec, spec.points.map((p) => p.label));
    const p = plotArea();
    const n = spec.points.length;
    const slot = (p.right - p.left) / n;
    const bw = Math.min(110, slot * 0.6);
    let body = grid;
    spec.points.forEach((pt, i) => {
        const cx = p.left + slot * (i + 0.5);
        const top = sy(Math.max(pt.y, ay.min));
        const base = sy(Math.max(0, ay.min));
        body += '<rect x="' + (cx - bw / 2) + '" y="' + Math.min(top, base) + '" width="' + bw + '" height="' + Math.abs(base - top) + '" fill="' + FILLS[i % FILLS.length] + '" rx="4"/>';
        body += textBlock([fmt(pt.y) + spec.yUnit], cx, Math.min(top, base) - 18, 20, { weight: 'bold' });
        body += textBlock(wrap(pt.label, slot - 8, 19, 2), cx, p.bottom + 30, 19);
    });
    return frame(spec.title, body);
}

function line(spec: DiagramSpec): string {
    const pts = spec.points.slice().sort((a, b) => a.x - b.x);
    const ax = axis(spec.xMin, spec.xMax, spec.xStep, pts.map((p) => p.x), false);
    const ay = axis(spec.yMin, spec.yMax, spec.yStep, pts.map((p) => p.y), false);
    const { body: grid, sx, sy } = axes(ax, ay, spec);
    let body = grid;
    body += '<polyline points="' + pts.map((p) => sx(p.x) + ',' + sy(p.y)).join(' ') + '" fill="none" stroke="' + ACCENT + '" stroke-width="5" stroke-linejoin="round"/>';
    pts.forEach((pt) => {
        body += '<circle cx="' + sx(pt.x) + '" cy="' + sy(pt.y) + '" r="8" fill="' + INK + '" stroke="#ffffff" stroke-width="3"/>';
        if (pt.label) body += textBlock([pt.label], sx(pt.x), sy(pt.y) - 26, 19, { weight: 'bold' });
    });
    return frame(spec.title, body);
}

/**
 * The biggest text that shows a stage's whole name and description inside its box (so nothing is cut off and it can
 * be read from the back of a classroom): name 34 px down to 18 px, description a little smaller.
 */
function fitBox(label: string, detail: string, w: number, h: number): { label: string[]; detail: string[]; ls: number; ds: number } {
    const inner = w - 30;
    for (let ls = 34; ls >= 18; ls -= 2) {
        const ds = Math.max(15, Math.round(ls * 0.78));
        const l = wrap(label, inner, ls, 99, true);
        const d = detail ? wrap(detail, inner, ds, 99) : [];
        const total = l.length * ls * 1.2 + (d.length ? 8 + d.length * ds * 1.2 : 0);
        if (l.length <= 3 && total <= h - 26) return { label: l, detail: d, ls, ds };
    }
    // Very long text: the smallest size, as many lines as the box holds.
    const ls = 18;
    const ds = 15;
    const l = wrap(label, inner, ls, 3, true);
    const room = Math.max(1, Math.floor((h - 26 - l.length * ls * 1.2 - 8) / (ds * 1.2)));
    return { label: l, detail: detail ? wrap(detail, inner, ds, room) : [], ls, ds };
}

function box(x: number, y: number, w: number, h: number, item: DiagramItem, color: string, number?: number): string {
    let s = '<rect x="' + (x - w / 2) + '" y="' + (y - h / 2) + '" width="' + w + '" height="' + h + '" rx="18" fill="#ffffff" stroke="' + color + '" stroke-width="5"/>';
    const f = fitBox((number ? number + '. ' : '') + plainLabel(item.label), item.detail || '', w, h);
    const lh = f.ls * 1.2;
    const dh = f.ds * 1.2;
    const total = f.label.length * lh + (f.detail.length ? 8 + f.detail.length * dh : 0);
    const top = y - total / 2;
    s += textBlock(f.label, x, top + (f.label.length * lh) / 2, f.ls, { weight: 'bold', fill: color });
    if (f.detail.length) s += textBlock(f.detail, x, top + f.label.length * lh + 8 + (f.detail.length * dh) / 2, f.ds, { fill: '#333333' });
    return s;
}

/** Where the boxes of a cycle go (shared by the drawing and the "label the diagram" activity). */
function cycleLayout(n: number): { centers: { x: number; y: number; a: number }[]; bw: number; bh: number; cx: number; cy: number; rx: number; ry: number } {
    const cx = W / 2;
    const cy = H / 2 + 40;
    const rx = n <= 4 ? 360 : 400;
    const ry = n <= 4 ? 230 : 250;
    const bw = n <= 4 ? 330 : n <= 6 ? 270 : 220;
    const bh = n <= 4 ? 170 : n <= 6 ? 150 : 130;
    const centers = Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
        return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), a };
    });
    return { centers, bw, bh, cx, cy, rx, ry };
}

/**
 * Where the boxes of a flow go: up to 3 stages in one row; 4 in two rows of 2 (big boxes, big text); more in two rows
 * that run like a snake (left to right, then right to left).
 */
function flowLayout(n: number): { centers: { x: number; y: number }[]; bw: number; bh: number } {
    const rows = n <= 3 ? 1 : 2;
    const perRow = Math.ceil(n / rows);
    const gap = rows === 1 ? 70 : perRow === 2 ? 130 : 60;
    const bw = Math.min(rows === 1 ? 340 : 440, (W - 80 - gap * (perRow - 1)) / perRow);
    const bh = rows === 1 ? 300 : 255;
    const rowY = rows === 1 ? [H / 2 + 30] : [130 + 20 + bh / 2, 130 + 20 + bh + 90 + bh / 2];
    const totalW = perRow * bw + (perRow - 1) * gap;
    const x0 = (W - totalW) / 2 + bw / 2;
    const centers = Array.from({ length: n }, (_, i) => {
        const r = Math.floor(i / perRow);
        let c = i % perRow;
        if (r === 1) c = perRow - 1 - c; // second row runs right to left, like a snake
        return { x: x0 + c * (bw + gap), y: rowY[r] };
    });
    return { centers, bw, bh };
}

function cycle(spec: DiagramSpec): string {
    const n = spec.items.length;
    const { centers: pos, bw, bh, cx, cy, rx, ry } = cycleLayout(n);
    let body = arrowDefs(INK);
    // Arrows run around the circle between the boxes, clockwise.
    for (let i = 0; i < n; i++) {
        const a1 = pos[i].a + (Math.PI / n) * 0.55;
        const a2 = pos[(i + 1) % n].a - (Math.PI / n) * 0.55 + (i + 1 === n ? 2 * Math.PI : 0);
        const x1 = cx + rx * Math.cos(a1);
        const y1 = cy + ry * Math.sin(a1);
        const x2 = cx + rx * Math.cos(a2);
        const y2 = cy + ry * Math.sin(a2);
        body += '<path d="M' + x1 + ',' + y1 + ' A' + rx + ',' + ry + ' 0 0 1 ' + x2 + ',' + y2 + '" fill="none" stroke="' + INK + '" stroke-width="5" marker-end="url(#arrow)"/>';
    }
    spec.items.forEach((it, i) => {
        body += box(pos[i].x, pos[i].y, bw, bh, it, FILLS[i % FILLS.length]);
    });
    return frame(spec.title, body);
}

function flow(spec: DiagramSpec): string {
    const n = spec.items.length;
    const { centers, bw, bh } = flowLayout(n);
    let body = arrowDefs(INK);
    for (let i = 0; i + 1 < n; i++) {
        const a = centers[i];
        const b = centers[i + 1];
        if (a.y === b.y) {
            const dir = b.x > a.x ? 1 : -1;
            body += '<line x1="' + (a.x + (dir * bw) / 2 + dir * 4) + '" y1="' + a.y + '" x2="' + (b.x - (dir * bw) / 2 - dir * 6) + '" y2="' + b.y + '" stroke="' + INK + '" stroke-width="5" marker-end="url(#arrow)"/>';
        } else {
            body += '<line x1="' + a.x + '" y1="' + (a.y + bh / 2 + 4) + '" x2="' + b.x + '" y2="' + (b.y - bh / 2 - 6) + '" stroke="' + INK + '" stroke-width="5" marker-end="url(#arrow)"/>';
        }
    }
    spec.items.forEach((it, i) => {
        body += box(centers[i].x, centers[i].y, bw, bh, it, FILLS[i % FILLS.length], i + 1);
    });
    return frame(spec.title, body);
}

/** Kinds, parts or ideas side by side (no order), with the line to remember below: a poster for the board. */
function cards(spec: DiagramSpec): string {
    const n = spec.items.length;
    const rows = n <= 3 ? 1 : 2;
    const perRow = Math.ceil(n / rows);
    const gap = 36;
    const note = spec.note ? wrap(spec.note, W - 160, 32, 2, true) : [];
    const noteH = note.length ? 34 + note.length * 40 : 0;
    const top = 116;
    const room = H - top - (noteH ? noteH + 60 : 36);
    const bh = Math.min(rows === 1 ? 440 : 270, (room - gap * (rows - 1)) / rows);
    const bw = Math.min(perRow === 2 ? 480 : 540, (W - 80 - gap * (perRow - 1)) / perRow);
    const y0 = top + (room - (bh * rows + gap * (rows - 1))) / 2;
    let body = '';
    spec.items.forEach((it, i) => {
        const r = Math.floor(i / perRow);
        const inRow = r === rows - 1 ? n - perRow * (rows - 1) : perRow;
        const x = (W - (inRow * bw + (inRow - 1) * gap)) / 2 + (i % perRow) * (bw + gap);
        const y = y0 + r * (bh + gap);
        const color = CARD_FILLS[i % CARD_FILLS.length];
        // The name on a colored band, its meaning below: each in the biggest letters that fit.
        let ls = 38;
        let label = wrap(plainLabel(it.label), bw - 36, ls, 99, true);
        while (label.length > 2 && ls > 22) label = wrap(plainLabel(it.label), bw - 36, (ls -= 2), 99, true);
        label = label.slice(0, 3);
        const band = Math.max(76, 30 + label.length * ls * 1.2);
        let ds = 32;
        let detail = it.detail ? wrap(it.detail, bw - 44, ds, 99) : [];
        while (detail.length * ds * 1.25 > bh - band - 24 && ds > 17) detail = wrap(it.detail, bw - 44, (ds -= 1), 99);
        body += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="18" fill="#ffffff" stroke="' + color + '" stroke-width="5"/>';
        body += '<path d="M' + x + ',' + (y + band) + ' v' + -(band - 18) + ' a18,18 0 0 1 18,-18 h' + (bw - 36) + ' a18,18 0 0 1 18,18 v' + (band - 18) + ' z" fill="' + color + '"/>';
        body += textBlock(label, x + bw / 2, y + band / 2 + 2, ls, { weight: 'bold', fill: '#ffffff' });
        if (detail.length) body += textBlock(detail, x + bw / 2, y + band + (bh - band) / 2, ds, { fill: '#222222' });
    });
    if (note.length) {
        const y = H - 30 - noteH;
        body += '<rect x="40" y="' + y + '" width="' + (W - 80) + '" height="' + noteH + '" rx="16" fill="' + INK + '"/>' + textBlock(note, W / 2, y + noteH / 2 + 2, 32, { weight: 'bold', fill: '#ffffff' });
    }
    return frame(spec.title, body);
}

/**
 * A poster made from a visual aid's own board parts ("Left Box: 1. Speeding Up (velocity increases)"), for when no
 * photo was found and nothing else can be drawn; null when the parts are not a set of labelled boxes.
 */
export function cardsFromLayout(title: string, layout: string[]): DiagramSpec | null {
    const PLACE = /^\s*(?:(?:the|on the|sa)\s+)?((?:top|upper|bottom|lower|left|right|middle|center|centre|first|second|third|fourth|fifth|sixth|main|header|heading|title|banner|footer|box|column|row|panel|section|part|card|circle|kahon|hanay|itaas|ibaba|kaliwa|kanan|gitna|pamagat|bahagi|\d+|[ivx]+)\b[\s-]*)+:\s*/i;
    let head = '';
    let note = '';
    const items: DiagramItem[] = [];
    for (const raw of layout) {
        const place = (raw.match(PLACE) || [''])[0];
        const t = raw.slice(place.length).replace(/\s+/g, ' ').trim();
        if (!t) continue;
        if (!head && !items.length && /top|upper|header|heading|title|itaas|pamagat/i.test(place)) {
            head = t;
            continue;
        }
        if (items.length && /bottom|lower|banner|footer|ibaba/i.test(place)) {
            note = note || t;
            continue;
        }
        const m = t.match(/^(.{2,60}?)\s*(?:\((.+)\)\.?|(?::|=| [\u2013\u2014-]) (.+))$/);
        if (!m) return null;
        items.push({ label: m[1], detail: (m[2] || m[3] || '').trim() });
    }
    if (items.length < 2 || items.length > 6) return null;
    const words = (head || title).replace(/^["\u201c]|["\u201d]$/g, '');
    return readDiagram({ kind: 'cards', title: words, items, note });
}

function timeline(spec: DiagramSpec): string {
    const n = spec.items.length;
    const left = 90;
    const right = W - 90;
    const y = H / 2 + 30;
    let body = arrowDefs(INK) + '<line x1="' + left + '" y1="' + y + '" x2="' + right + '" y2="' + y + '" stroke="' + INK + '" stroke-width="6" marker-end="url(#arrow)"/>';
    const step = (right - left - 60) / Math.max(1, n - 1);
    const colW = Math.min(240, step * 1.8);
    spec.items.forEach((it, i) => {
        const x = left + 30 + step * i;
        const up = i % 2 === 0;
        const color = FILLS[i % FILLS.length];
        body += '<circle cx="' + x + '" cy="' + y + '" r="13" fill="' + color + '" stroke="#ffffff" stroke-width="4"/>';
        body += '<line x1="' + x + '" y1="' + (up ? y - 16 : y + 16) + '" x2="' + x + '" y2="' + (up ? y - 70 : y + 70) + '" stroke="' + color + '" stroke-width="3"/>';
        const label = wrap(plainLabel(it.label), colW, 24, 3, true);
        const detail = it.detail ? wrap(it.detail, colW, 18, 5) : [];
        if (up) {
            body += textBlock(detail, x, y - 90 - (detail.length * 22) / 2, 18, { fill: '#333333' });
            body += textBlock(label, x, y - 100 - detail.length * 22 - (label.length * 29) / 2, 24, { weight: 'bold', fill: color });
        } else {
            body += textBlock(label, x, y + 90 + (label.length * 29) / 2, 24, { weight: 'bold', fill: color });
            body += textBlock(detail, x, y + 100 + label.length * 29 + (detail.length * 22) / 2, 18, { fill: '#333333' });
        }
    });
    return frame(spec.title, body);
}

/**
 * Where the stage names are in a cycle or flow diagram (in % of the picture), for a
 * "label the diagram" activity: the picture is drawn without the names and learners drag them back.
 */
export function diagramLabelBoxes(spec: DiagramSpec): { label: string; detail: string; x: number; y: number; w: number; h: number }[] {
    // Each stage's whole box (in % of the picture): the groups drop the stage names there.
    const n = spec.items.length;
    let centers: { x: number; y: number }[] = [];
    let bw = 0;
    let bh = 0;
    if (spec.kind === 'cycle') {
        const l = cycleLayout(n);
        centers = l.centers;
        bw = l.bw;
        bh = l.bh;
    } else if (spec.kind === 'flow') {
        const l = flowLayout(n);
        centers = l.centers;
        bw = l.bw;
        bh = l.bh;
    } else return [];
    const pct = (v: number, of: number) => Math.round((v / of) * 1000) / 10;
    return spec.items.map((it, i) => ({
        label: plainLabel(it.label),
        detail: it.detail,
        x: pct(centers[i].x, W),
        y: pct(centers[i].y, H),
        w: pct(bw - 8, W),
        h: pct(bh - 8, H),
    }));
}

/** The diagram as an SVG document (1200 × 800). */
/** The diagram's SVG with its size: a Philippine latitude/longitude grid is a real map in its own proportions. */
export function diagramImage(spec: DiagramSpec): { svg: string; width: number; height: number } {
    if (spec.kind === 'coordinates' && isPhilippineGrid(spec)) return phMapSvg(spec);
    return { svg: diagramSvg(spec), width: W, height: H };
}

export function diagramSvg(spec: DiagramSpec): string {
    if (spec.kind === 'coordinates' && isPhilippineGrid(spec)) return phMapSvg(spec).svg;
    switch (spec.kind) {
        case 'coordinates':
            return coordinates(spec);
        case 'bar':
            return bar(spec);
        case 'line':
            return line(spec);
        case 'cycle':
            return cycle(spec);
        case 'flow':
            return flow(spec);
        case 'timeline':
            return timeline(spec);
        case 'cards':
            return cards(spec);
        default:
            return frame(spec.title, '');
    }
}

/** The diagram as a PNG picture (data URL), ready for the plan, Word and PowerPoint. */
export function diagramPng(spec: DiagramSpec): Promise<{ dataUrl: string; width: number; height: number }> {
    const { svg, width: w, height: h } = diagramImage(spec);
    // Maps are drawn at twice their size so the fine grid stays sharp when printed.
    const k = w !== W || h !== H ? 2 : 1;
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = w * k;
            canvas.height = h * k;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error('The diagram could not be drawn.'));
                return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w * k, h * k);
            ctx.drawImage(img, 0, 0, w * k, h * k);
            resolve({ dataUrl: canvas.toDataURL('image/png'), width: w * k, height: h * k });
        };
        img.onerror = () => reject(new Error('The diagram could not be drawn.'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
}

const KIND_WORDS: Record<Exclude<DiagramKind, 'none'>, string> = {
    coordinates: 'a map grid with coordinates',
    bar: 'a bar graph',
    line: 'a line graph',
    cycle: 'a cycle diagram',
    flow: 'a step-by-step flow diagram',
    timeline: 'a timeline',
    cards: 'a poster of labelled cards side by side',
};

const withUnit = (v: number, unit: string) => String(Math.round(v * 100) / 100) + (unit || '');

/**
 * What a drawn diagram shows, in words, for the lesson flow and the slides: so they talk about what is really on the
 * picture (its stages, points or values), not about a photo the AI first had in mind.
 */
export function diagramSummary(d: DiagramSpec): string {
    if (d.kind === 'none') return '';
    let body = '';
    if (d.kind === 'cycle' || d.kind === 'flow' || d.kind === 'timeline') {
        body = d.items.map((it, i) => i + 1 + '. ' + plainLabel(it.label) + (it.detail ? ' (' + it.detail + ')' : '')).join(' -> ');
        if (d.kind === 'cycle' && d.items.length) body += ' -> back to 1';
    } else if (d.kind === 'cards') {
        body = d.items.map((it) => plainLabel(it.label) + (it.detail ? ' (' + it.detail + ')' : '')).join('; ') + (d.note ? '. Bottom line: ' + d.note : '');
    } else if (d.kind === 'coordinates') {
        body = d.points.map((p) => p.label + ' at ' + withUnit(p.x, d.xUnit) + ', ' + withUnit(p.y, d.yUnit)).join('; ');
        if (d.shape.length) body += (body ? '. ' : '') + (d.shapeLabel || 'A boundary') + ' joins ' + d.shape.join(', ');
    } else {
        body =
            (d.yLabel ? d.yLabel : 'values') + (d.xLabel ? ' by ' + d.xLabel : '') + ': ' +
            d.points.map((p) => (p.label || withUnit(p.x, d.xUnit)) + ' = ' + withUnit(p.y, d.yUnit)).join('; ');
    }
    return (KIND_WORDS[d.kind] + ' drawn by the app (not a photo), "' + d.title + '": ' + body).slice(0, 700);
}

/**
 * Where a point (x, y in the grid's own units, or longitude and latitude on a map) falls on the drawn picture, as
 * fractions (0-1) of its width and height; null for diagrams that are not grids. Used to draw on top of the picture
 * on slides (a line sliding to a coordinate, a dot dropping onto a crossing).
 */
export function pointFrac(spec: DiagramSpec): ((x: number, y: number) => [number, number]) | null {
    if (spec.kind === 'coordinates' && isPhilippineGrid(spec)) return geoFrac(spec);
    if (spec.kind === 'coordinates' || spec.kind === 'line') {
        const pts = spec.points;
        const ax = axis(spec.xMin, spec.xMax, spec.xStep, pts.map((p) => p.x), false);
        const ay = axis(spec.yMin, spec.yMax, spec.yStep, pts.map((p) => p.y), false);
        const p = plotArea();
        return (x, y) => [(p.left + ((x - ax.min) / (ax.max - ax.min)) * (p.right - p.left)) / W, (p.bottom - ((y - ay.min) / (ay.max - ay.min)) * (p.bottom - p.top)) / H];
    }
    return null;
}
