// Diagrams the app draws itself from the lesson's facts: the AI gives the exact
// data (points, values, stages), and this file turns it into a clear picture.
// Used for visual aids that are maps on a grid, graphs, cycles, processes or
// timelines, where a photo from the internet is rarely accurate.

export type DiagramKind = 'none' | 'coordinates' | 'bar' | 'line' | 'cycle' | 'flow' | 'timeline';
export const DIAGRAM_KINDS: DiagramKind[] = ['none', 'coordinates', 'bar', 'line', 'cycle', 'flow', 'timeline'];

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
    /** cycle, flow, timeline: the stages or events in order. */
    items: DiagramItem[];
}

const W = 1200;
const H = 800;
const FONT = 'Arial, Helvetica, sans-serif';
const INK = '#1d3557';
const ACCENT = '#d62828';
const SOFT = '#e9eef6';
const FILLS = ['#2a9d8f', '#e76f51', '#457b9d', '#f4a261', '#6a4c93', '#8ab17d', '#e9c46a', '#264653'];

// ---------- Reading what the AI sent ----------

const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const text = (v: unknown, max = 80): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** A clean diagram, or null when there is nothing usable to draw. */
export function readDiagram(raw: unknown): DiagramSpec | null {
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
            return { label: text(q.label, 40), detail: text(q.detail, 90) };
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
        items,
    };
    if ((kind === 'coordinates' || kind === 'line') && points.length < 2) return null;
    if (kind === 'bar' && points.length < 2) return null;
    if ((kind === 'cycle' || kind === 'flow' || kind === 'timeline') && items.length < 3) return null;
    return spec;
}

// ---------- Drawing helpers ----------

function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Splits text into lines that fit `width` pixels at `size` px (approximate). */
function wrap(s: string, width: number, size: number, maxLines = 3): string[] {
    const perLine = Math.max(4, Math.floor(width / (size * 0.55)));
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
    for (let v = ay.min; v <= ay.max + 1e-9; v += ay.step) {
        const y = sy(v);
        body += '<line x1="' + p.left + '" y1="' + y + '" x2="' + p.right + '" y2="' + y + '" stroke="#b8c4d6" stroke-width="1.5"/>';
        body += textBlock([fmt(v) + spec.yUnit], p.left - 12, y, 20, { anchor: 'end' });
    }
    if (!labels) {
        for (let v = ax.min; v <= ax.max + 1e-9; v += ax.step) {
            const x = sx(v);
            body += '<line x1="' + x + '" y1="' + p.top + '" x2="' + x + '" y2="' + p.bottom + '" stroke="#b8c4d6" stroke-width="1.5"/>';
            body += textBlock([fmt(v) + spec.xUnit], x, p.bottom + 24, 20);
        }
    }
    if (spec.xLabel) body += textBlock([spec.xLabel], (p.left + p.right) / 2, H - 40, 24, { weight: 'bold' });
    if (spec.yLabel) {
        body += '<g transform="translate(34 ' + (p.top + p.bottom) / 2 + ') rotate(-90)">' + textBlock([spec.yLabel], 0, 0, 24, { weight: 'bold' }) + '</g>';
    }
    return { body, sx, sy };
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

function box(x: number, y: number, w: number, h: number, item: DiagramItem, color: string, number?: number): string {
    let s = '<rect x="' + (x - w / 2) + '" y="' + (y - h / 2) + '" width="' + w + '" height="' + h + '" rx="18" fill="#ffffff" stroke="' + color + '" stroke-width="5"/>';
    const label = wrap((number ? number + '. ' : '') + item.label, w - 24, 24, 2);
    const detail = item.detail ? wrap(item.detail, w - 24, 18, 3) : [];
    const total = label.length * 29 + (detail.length ? 8 + detail.length * 22 : 0);
    const top = y - total / 2;
    s += textBlock(label, x, top + (label.length * 29) / 2, 24, { weight: 'bold', fill: color });
    if (detail.length) s += textBlock(detail, x, top + label.length * 29 + 8 + (detail.length * 22) / 2, 18, { fill: '#333333' });
    return s;
}

function cycle(spec: DiagramSpec): string {
    const n = spec.items.length;
    const cx = W / 2;
    const cy = H / 2 + 40;
    const rx = n <= 4 ? 360 : 400;
    const ry = n <= 4 ? 230 : 250;
    const bw = n <= 4 ? 300 : n <= 6 ? 250 : 210;
    const bh = n <= 6 ? 130 : 115;
    const pos = spec.items.map((_, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
        return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), a };
    });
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
    const rows = n <= 4 ? 1 : 2;
    const perRow = Math.ceil(n / rows);
    const gap = 60;
    const bw = Math.min(280, (W - 80 - gap * (perRow - 1)) / perRow);
    const bh = rows === 1 ? 220 : 190;
    const rowY = rows === 1 ? [H / 2 + 30] : [300, 590];
    let body = arrowDefs(INK);
    const centers: { x: number; y: number }[] = [];
    spec.items.forEach((_, i) => {
        const r = Math.floor(i / perRow);
        let c = i % perRow;
        if (r === 1) c = perRow - 1 - c; // second row runs right to left, like a snake
        const totalW = perRow * bw + (perRow - 1) * gap;
        const x0 = (W - totalW) / 2 + bw / 2;
        centers.push({ x: x0 + c * (bw + gap), y: rowY[r] });
    });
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
        const label = wrap(it.label, colW, 24, 2);
        const detail = it.detail ? wrap(it.detail, colW, 18, 4) : [];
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
    const n = spec.items.length;
    let centers: { x: number; y: number }[] = [];
    let bw = 0;
    if (spec.kind === 'cycle') {
        const cx = W / 2;
        const cy = H / 2 + 40;
        const rx = n <= 4 ? 360 : 400;
        const ry = n <= 4 ? 230 : 250;
        bw = n <= 4 ? 300 : n <= 6 ? 250 : 210;
        centers = spec.items.map((_, i) => {
            const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
            return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
        });
    } else if (spec.kind === 'flow') {
        const rows = n <= 4 ? 1 : 2;
        const perRow = Math.ceil(n / rows);
        const gap = 60;
        bw = Math.min(280, (W - 80 - gap * (perRow - 1)) / perRow);
        const rowY = rows === 1 ? [H / 2 + 30] : [300, 590];
        centers = spec.items.map((_, i) => {
            const r = Math.floor(i / perRow);
            let c = i % perRow;
            if (r === 1) c = perRow - 1 - c;
            const totalW = perRow * bw + (perRow - 1) * gap;
            const x0 = (W - totalW) / 2 + bw / 2;
            return { x: x0 + c * (bw + gap), y: rowY[r] };
        });
    } else return [];
    return spec.items.map((it, i) => {
        // the name's line is at the top of the text block (one blank line, then the detail)
        const detail = it.detail ? wrap(it.detail, bw - 24, 18, 3) : [];
        const total = 29 + (detail.length ? 8 + detail.length * 22 : 0);
        const top = centers[i].y - total / 2;
        const zh = 46;
        return {
            label: it.label,
            detail: it.detail,
            x: Math.round((centers[i].x / W) * 1000) / 10,
            y: Math.round(((top + 14) / H) * 1000) / 10,
            w: Math.round(((bw - 16) / W) * 1000) / 10,
            h: Math.round((zh / H) * 1000) / 10,
        };
    });
}

/** The diagram as an SVG document (1200 × 800). */
export function diagramSvg(spec: DiagramSpec): string {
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
        default:
            return frame(spec.title, '');
    }
}

/** The diagram as a PNG picture (data URL), ready for the plan, Word and PowerPoint. */
export function diagramPng(spec: DiagramSpec): Promise<{ dataUrl: string; width: number; height: number }> {
    const svg = diagramSvg(spec);
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error('The diagram could not be drawn.'));
                return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, W, H);
            ctx.drawImage(img, 0, 0, W, H);
            resolve({ dataUrl: canvas.toDataURL('image/png'), width: W, height: H });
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
        body = d.items.map((it, i) => i + 1 + '. ' + it.label + (it.detail ? ' (' + it.detail + ')' : '')).join(' -> ');
        if (d.kind === 'cycle' && d.items.length) body += ' -> back to 1';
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
