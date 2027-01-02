// The Philippine plotting map: real coastlines (Natural Earth) under a latitude/longitude grid, drawn like a printed
// weather-bureau tracking chart. Learners plot typhoon positions, PAR corners or places on it, so every 1° has a
// grid line, every major line is labelled on all four sides, and the map keeps true proportions.

import type { DiagramSpec } from './diagram';
import { PH_LAND, REGION_LAND } from './phMapData';
import { WORLD_LAND } from './worldMapData';

const FONT = 'Arial, Helvetica, sans-serif';
const INK = '#14213d';
const SEA_TOP = '#d6ebf7';
const SEA_BOTTOM = '#bcdcef';
const LAND = '#e6e3da';
const LAND_EDGE = '#9d998c';
const PH = '#f2dfa7';
const PH_EDGE = '#7a5b1e';
const SEA_TEXT = '#2b6a92';

function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtDeg(v: number, unit: string): string {
    return String(Math.round(v * 100) / 100) + unit;
}

/** Text with a white halo so it reads over coastlines and grid lines. */
function halo(x: number, y: number, s: string, size: number, opt: { fill?: string; weight?: string; italic?: boolean; anchor?: string; spacing?: number; halo?: string } = {}): string {
    return (
        '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-family="' + FONT + '" font-size="' + size + '"' +
        (opt.weight ? ' font-weight="' + opt.weight + '"' : '') +
        (opt.italic ? ' font-style="italic"' : '') +
        (opt.spacing ? ' letter-spacing="' + opt.spacing + '"' : '') +
        ' text-anchor="' + (opt.anchor || 'middle') + '" dominant-baseline="middle" fill="' + (opt.fill || INK) + '" stroke="' + (opt.halo || '#ffffff') +
        '" stroke-width="' + Math.max(3, size / 4.5).toFixed(1) + '" stroke-linejoin="round" paint-order="stroke">' + esc(s) + '</text>'
    );
}

/** Grid steps for the map: labelled major lines and minor lines to plot between (1° on regional maps). */
function steps(span: number, given: number): { major: number; minor: number } {
    const nice = [1, 2, 5, 10, 15, 20, 30, 45, 60, 90];
    const major = given > 0 && span / given <= 12 && span / given >= 2 ? given : nice.find((n) => span / n <= 9) || 90;
    const minorOf: Record<number, number> = { 1: 1, 2: 1, 5: 1, 10: 2, 15: 5, 20: 5, 30: 10, 45: 15, 60: 15, 90: 30 };
    let minor = minorOf[major] || major;
    while (span / minor > 60) minor = minor === 1 ? 5 : minor * 2;
    return { major, minor: Math.min(minor, major) };
}

/** Longitude as people write it: 120°E, 75°W, 0°, 180°. */
function lonText(v: number): string {
    let l = ((((v + 180) % 360) + 360) % 360) - 180;
    if (Math.abs(l + 180) < 1e-9 && v > 0) l = 180;
    const r = Math.round(Math.abs(l) * 100) / 100;
    return r === 0 || r === 180 ? r + '°' : r + '°' + (l > 0 ? 'E' : 'W');
}

/** Latitude as people write it: 15°N, 30°S, 0°. */
function latText(v: number): string {
    const r = Math.round(Math.abs(v) * 100) / 100;
    return r === 0 ? '0°' : r + '°' + (v > 0 ? 'N' : 'S');
}

interface Placed {
    text: string;
    lon: number;
    lat: number;
    kind: 'country' | 'sea' | 'group' | 'big';
    /** Shown on maps at most this many degrees wide (default: Philippine-region maps, 50°). */
    maxSpan?: number;
    minSpan?: number;
}

const LABELS: Placed[] = [
    { text: 'Luzon', lon: 121.35, lat: 16.75, kind: 'group' },
    { text: 'Visayas', lon: 123.2, lat: 11.35, kind: 'group' },
    { text: 'Mindanao', lon: 124.95, lat: 7.75, kind: 'group' },
    { text: 'Palawan', lon: 117.3, lat: 9.9, kind: 'group' },
    { text: 'West Philippine Sea', lon: 116.6, lat: 14.6, kind: 'sea' },
    { text: 'Philippine Sea', lon: 129.0, lat: 13.2, kind: 'sea' },
    { text: 'Sulu Sea', lon: 120.4, lat: 8.6, kind: 'sea' },
    { text: 'Celebes Sea', lon: 122.6, lat: 4.4, kind: 'sea' },
    { text: 'Luzon Strait', lon: 121.2, lat: 20.6, kind: 'sea' },
    { text: 'Pacific Ocean', lon: 137.5, lat: 9.0, kind: 'sea' },
    { text: 'TAIWAN', lon: 121.0, lat: 23.75, kind: 'country' },
    { text: 'CHINA', lon: 113.5, lat: 24.8, kind: 'country' },
    { text: 'VIETNAM', lon: 106.3, lat: 13.8, kind: 'country' },
    { text: 'MALAYSIA', lon: 116.9, lat: 5.3, kind: 'country' },
    { text: 'INDONESIA', lon: 121.3, lat: 0.9, kind: 'country' },
    { text: 'JAPAN', lon: 128.2, lat: 26.7, kind: 'country' },
    // Wider maps: countries around the Pacific, then continents and oceans.
    { text: 'Philippines', lon: 129.5, lat: 12.5, kind: 'group', minSpan: 50, maxSpan: 140 },
    { text: 'JAPAN', lon: 140.5, lat: 41.5, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'CHINA', lon: 104, lat: 33, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'INDIA', lon: 78.5, lat: 21, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'INDONESIA', lon: 114, lat: -1.5, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'PAPUA NEW GUINEA', lon: 144, lat: -10.5, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'AUSTRALIA', lon: 134, lat: -25, kind: 'country', minSpan: 50 },
    { text: 'NEW ZEALAND', lon: 172, lat: -36.5, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'RUSSIA', lon: 100, lat: 62, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'USA', lon: -100, lat: 39, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'MEXICO', lon: -103, lat: 23.5, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'CHILE', lon: -76.5, lat: -32, kind: 'country', minSpan: 50, maxSpan: 140 },
    { text: 'ASIA', lon: 95, lat: 48, kind: 'big', minSpan: 140 },
    { text: 'EUROPE', lon: 18, lat: 52, kind: 'big', minSpan: 140 },
    { text: 'AFRICA', lon: 20, lat: 6, kind: 'big', minSpan: 140 },
    { text: 'NORTH AMERICA', lon: -102, lat: 45, kind: 'big', minSpan: 140 },
    { text: 'SOUTH AMERICA', lon: -60, lat: -12, kind: 'big', minSpan: 140 },
    { text: 'ANTARCTICA', lon: 30, lat: -80, kind: 'big', minSpan: 140 },
    { text: 'Pacific Ocean', lon: -150, lat: 8, kind: 'sea', minSpan: 50 },
    { text: 'Pacific Ocean', lon: 165, lat: 20, kind: 'sea', minSpan: 50 },
    { text: 'Atlantic Ocean', lon: -38, lat: 22, kind: 'sea', minSpan: 50 },
    { text: 'Atlantic Ocean', lon: -18, lat: -25, kind: 'sea', minSpan: 50 },
    { text: 'Indian Ocean', lon: 78, lat: -22, kind: 'sea', minSpan: 50 },
    { text: 'Southern Ocean', lon: 90, lat: -58, kind: 'sea', minSpan: 140 },
    { text: 'Arctic Ocean', lon: -10, lat: 83, kind: 'sea', minSpan: 140 },
];

const CITIES = [
    { text: 'Manila', lon: 120.98, lat: 14.6 },
    { text: 'Cebu', lon: 123.89, lat: 10.32 },
    { text: 'Davao', lon: 125.61, lat: 7.07 },
];

/** The map as an SVG with its size (proportions follow the latitude/longitude range). */
export function phMapSvg(spec: DiagramSpec): { svg: string; width: number; height: number } {
    return geoMapSvg(spec);
}

/** True when a map of this range is the detailed Philippine-region map (otherwise the world map). */
function regional(x0: number, x1: number, y0: number, y1: number): boolean {
    return x1 - x0 <= 50 && y1 - y0 <= 50 && x0 >= 95 && x1 <= 155 && y0 >= -7 && y1 <= 37;
}

/** Where everything of a latitude/longitude map is: its size, and where a longitude and latitude fall on it. */
export function geoLayout(spec: DiagramSpec) {
    // Degrees west and south written as positive numbers with a W or S unit become negative.
    const west = /W/.test(spec.xUnit) && !/E/.test(spec.xUnit);
    const south = /S/.test(spec.yUnit) && !/N/.test(spec.yUnit);
    if (west || south) {
        spec = {
            ...spec,
            xMin: west ? -spec.xMax : spec.xMin,
            xMax: west ? -spec.xMin : spec.xMax,
            yMin: south ? -spec.yMax : spec.yMin,
            yMax: south ? -spec.yMin : spec.yMax,
            points: spec.points.map((p) => ({ ...p, x: west ? -p.x : p.x, y: south ? -p.y : p.y })),
        };
    }
    let x0 = Math.min(spec.xMin, spec.xMax);
    let x1 = Math.max(spec.xMin, spec.xMax);
    let y0 = Math.min(spec.yMin, spec.yMax);
    let y1 = Math.max(spec.yMin, spec.yMax);
    // Points need room around them: a point on (or past) the edge widens the map by a degree or two on that side.
    spec.points.forEach((p) => {
        if (p.x < x0 + 1) x0 = Math.floor(p.x) - 1;
        if (p.x > x1 - 1) x1 = Math.ceil(p.x) + 1;
        if (p.y < y0 + 1) y0 = Math.floor(p.y) - 1;
        if (p.y > y1 - 1) y1 = Math.ceil(p.y) + 1;
    });
    y0 = Math.max(-90, y0);
    y1 = Math.min(90, y1);
    const span = x1 - x0;
    const local = regional(x0, x1, y0, y1);
    const sx = steps(x1 - x0, spec.xStep);
    const sy = steps(y1 - y0, spec.yStep);

    // Equal degrees across and down (true shape at these low latitudes), at most 1400 x 1500 for the map itself.
    const hasTitle = !!spec.title.trim();
    const top = spec.big ? 32 : hasTitle ? 120 : 70;
    const left = spec.big ? 138 : 128;
    const right = spec.big ? 58 : 70;
    const bottom = spec.big ? 78 : 150;
    let pxPerDeg = 1400 / (x1 - x0);
    if ((y1 - y0) * pxPerDeg > 1500) pxPerDeg = 1500 / (y1 - y0);
    const mw = (x1 - x0) * pxPerDeg;
    const mh = (y1 - y0) * pxPerDeg;
    const width = Math.round(left + mw + right);
    const height = Math.round(top + mh + bottom);
    const X = (lon: number) => left + (lon - x0) * pxPerDeg;
    const Y = (lat: number) => top + (y1 - lat) * pxPerDeg;
    return { spec, x0, x1, y0, y1, span, local, sx, sy, hasTitle, top, left, right, bottom, pxPerDeg, mw, mh, width, height, X, Y };
}

/** A longitude and latitude as fractions (0-1) of the map picture's width and height (for shapes drawn over it). */
export function geoFrac(spec: DiagramSpec): (lon: number, lat: number) => [number, number] {
    const g = geoLayout(spec);
    const west = /W/.test(spec.xUnit) && !/E/.test(spec.xUnit);
    const south = /S/.test(spec.yUnit) && !/N/.test(spec.yUnit);
    return (lon, lat) => [g.X(west ? -lon : lon) / g.width, g.Y(south ? -lat : lat) / g.height];
}

/** A latitude/longitude map of any range: real coastlines under the grid. */
export function geoMapSvg(spec: DiagramSpec): { svg: string; width: number; height: number } {
    const g = geoLayout(spec);
    spec = g.spec;
    const { x0, x1, y0, y1, span, local, sx, sy, hasTitle, top, left, right, pxPerDeg, mw, mh, width, height, X, Y } = g;
    const inMap = (lon: number, lat: number, padDeg = 0) => lon >= x0 + padDeg && lon <= x1 - padDeg && lat >= y0 + padDeg && lat <= y1 - padDeg;

    // Rings in hundredths (regional) or tenths (world) of a degree; drawn again 360° left or right where the map
    // runs past 180° (a Pacific-centred map), and only where they reach the map.
    const ringPath = (rings: number[][], unit: number) => {
        let d = '';
        rings.forEach((r) => {
            let a = Infinity;
            let b = -Infinity;
            let c = Infinity;
            let e = -Infinity;
            for (let i = 0; i < r.length; i += 2) {
                a = Math.min(a, r[i]);
                b = Math.max(b, r[i]);
                c = Math.min(c, r[i + 1]);
                e = Math.max(e, r[i + 1]);
            }
            if (e / unit < y0 - 1 || c / unit > y1 + 1) return;
            for (const shift of [-720, -360, 0, 360, 720]) {
                if (b / unit + shift < x0 - 1 || a / unit + shift > x1 + 1) continue;
                for (let i = 0; i < r.length; i += 2) d += (i ? 'L' : 'M') + X(r[i] / unit + shift).toFixed(1) + ' ' + Y(r[i + 1] / unit).toFixed(1);
                d += 'Z';
            }
        });
        return d;
    };

    let s =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
        '<defs>' +
        '<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + SEA_TOP + '"/><stop offset="1" stop-color="' + SEA_BOTTOM + '"/></linearGradient>' +
        '<clipPath id="map"><rect x="' + left + '" y="' + top + '" width="' + mw.toFixed(1) + '" height="' + mh.toFixed(1) + '"/></clipPath>' +
        '<filter id="shadow" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="2" dy="3" stdDeviation="2.5" flood-color="#33506b" flood-opacity="0.35"/></filter>' +
        '</defs>' +
        '<rect width="' + width + '" height="' + height + '" fill="#ffffff"/>';
    if (hasTitle) s += '<text x="' + width / 2 + '" y="58" font-family="' + FONT + '" font-size="38" font-weight="bold" text-anchor="middle" fill="' + INK + '">' + esc(spec.title.trim()) + '</text>';

    // Sea, land, the Philippines.
    s += '<g clip-path="url(#map)">';
    s += '<rect x="' + left + '" y="' + top + '" width="' + mw.toFixed(1) + '" height="' + mh.toFixed(1) + '" fill="url(#sea)"/>';
    s += '<path d="' + (local ? ringPath(REGION_LAND, 100) : ringPath(WORLD_LAND, 10)) + '" fill="' + LAND + '" stroke="' + LAND_EDGE + '" stroke-width="' + (local ? 1.2 : 0.9) + '" stroke-linejoin="round"/>';
    s += '<path d="' + ringPath(PH_LAND, 100) + '" fill="' + PH + '" stroke="' + PH_EDGE + '" stroke-width="' + (local ? 1.5 : 0.9) + '" stroke-linejoin="round"' + (local ? ' filter="url(#shadow)"' : '') + '/>';

    // The grid: thin lines every minor step to plot between, stronger labelled lines every major step.
    const lines = (xs: number, ys: number, color: string, w: number) => {
        let g = '';
        for (let v = Math.ceil(x0 / xs - 1e-9) * xs; v <= x1 + 1e-9; v += xs) g += 'M' + X(v).toFixed(1) + ' ' + top + 'V' + (top + mh).toFixed(1);
        for (let v = Math.ceil(y0 / ys - 1e-9) * ys; v <= y1 + 1e-9; v += ys) g += 'M' + left + ' ' + Y(v).toFixed(1) + 'H' + (left + mw).toFixed(1);
        return '<path d="' + g + '" stroke="' + color + '" stroke-width="' + w + '" fill="none"/>';
    };
    const minor = Math.min(sx.minor, sy.minor);
    s += lines(minor, minor, 'rgba(28,64,104,0.24)', 1);
    s += lines(sx.major, sy.major, 'rgba(28,64,104,0.62)', 1.8);
    // The Equator, and the tropics on wide maps.
    const parallel = (lat: number, name: string, dash: string, w: number) => {
        if (lat <= y0 || lat >= y1) return;
        s += '<path d="M' + left + ' ' + Y(lat).toFixed(1) + 'H' + (left + mw).toFixed(1) + '" stroke="#b23a2b" stroke-width="' + w + '" stroke-dasharray="' + dash + '" opacity="0.85"/>';
        s += halo(left + 10, Y(lat) - 13, name, 16, { anchor: 'start', fill: '#b23a2b', weight: 'bold', halo: 'rgba(255,255,255,0.85)' });
    };
    parallel(0, 'Equator', '12 6', 2.2);
    if (y1 - y0 >= 40) {
        parallel(23.44, 'Tropic of Cancer', '6 6', 1.4);
        parallel(-23.44, 'Tropic of Capricorn', '6 6', 1.4);
    }

    // Place names: only where they fit inside the map.
    const sizeOf = (k: Placed['kind']) => (k === 'big' ? 30 : k === 'group' ? 21 : k === 'sea' ? 22 : 19);
    LABELS.forEach((l0) => {
        const shown = l0.minSpan === undefined ? local : span >= l0.minSpan && span <= (l0.maxSpan ?? 1000);
        if (!shown) return;
        const lon = [l0.lon, l0.lon + 360, l0.lon - 360].find((v) => v > x0 && v < x1);
        if (lon === undefined) return;
        const l = { ...l0, lon };
        const size = l.kind === 'big' && !local ? 22 : sizeOf(l.kind);
        const spacing = l.kind === 'big' ? 6 : l.kind === 'country' ? 4 : 0;
        const half = (l.text.length * (size * 0.36 + spacing / 2) + 8) / pxPerDeg;
        if (!inMap(l.lon - half, l.lat) || !inMap(l.lon + half, l.lat) || !inMap(l.lon, l.lat, 0.4)) return;
        // Leave plotted points and their labels clear.
        if (spec.points.some((p) => Math.abs(p.y - l.lat) < 0.9 && p.x > l.lon - half - 0.8 && p.x < l.lon + half + 0.8)) return;
        if (l.kind === 'sea') s += halo(X(l.lon), Y(l.lat), l.text, size, { fill: SEA_TEXT, italic: true, halo: 'rgba(255,255,255,0.75)' });
        else if (l.kind === 'big') s += halo(X(l.lon), Y(l.lat), l.text, size, { fill: '#7a5b1e', weight: 'bold', spacing: 6, halo: 'rgba(255,255,255,0.8)' });
        else if (l.kind === 'group') s += halo(X(l.lon), Y(l.lat), l.text, size, { fill: '#5c4413', weight: 'bold', halo: 'rgba(255,248,225,0.9)' });
        else s += halo(X(l.lon), Y(l.lat), l.text, size, { fill: '#77736a', weight: 'bold', spacing: 4, halo: 'rgba(255,255,255,0.7)' });
    });
    CITIES.forEach((c) => {
        if (!local || !inMap(c.lon, c.lat, 0.6)) return;
        s += '<rect x="' + (X(c.lon) - 5) + '" y="' + (Y(c.lat) - 5) + '" width="10" height="10" fill="#b23a2b" stroke="#ffffff" stroke-width="2"/>';
        s += halo(X(c.lon) - 10, Y(c.lat) + 1, c.text, 16, { anchor: 'end', fill: '#3a2a0c', halo: 'rgba(255,255,255,0.9)' });
    });

    // Points and a boundary the lesson gives (for a visual aid); an empty grid for learners has none.
    const byLabel = new Map(spec.points.map((p) => [p.label, p] as const));
    const path = spec.shape.map((l) => byLabel.get(l)).filter((p): p is NonNullable<typeof p> => !!p);
    if (path.length >= 2) {
        s += '<path d="' + path.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('') + (spec.shapeClosed ? 'Z' : '') + '" fill="' + (spec.shapeClosed ? 'rgba(178,58,43,0.06)' : 'none') + '" stroke="#b23a2b" stroke-width="4" stroke-dasharray="14 8" stroke-linejoin="round"/>';
        if (spec.shapeLabel) {
            const cx = path.reduce((a, p) => a + X(p.x), 0) / path.length;
            const cy = path.reduce((a, p) => a + Y(p.y), 0) / path.length;
            s += halo(cx, cy - 40, spec.shapeLabel, 24, { fill: '#b23a2b', weight: 'bold' });
        }
    }
    spec.points.forEach((p) => {
        const px = X(p.x);
        const py = Y(p.y);
        s += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="8" fill="#b23a2b" stroke="#ffffff" stroke-width="3"/>';
        if (p.label) {
            const rightSide = px < left + mw - 160;
            s += halo(rightSide ? px + 13 : px - 13, py - 16, p.label, local ? 20 : 18, { anchor: rightSide ? 'start' : 'end', weight: 'bold' });
        }
    });
    s += '</g>';

    // Map border: a thin inner line, then a band of alternating black and white degrees, like a printed chart.
    const band = 9;
    const bx = left - band;
    const by = top - band;
    s += '<rect x="' + bx + '" y="' + by + '" width="' + (mw + 2 * band).toFixed(1) + '" height="' + (mh + 2 * band).toFixed(1) + '" fill="none" stroke="' + INK + '" stroke-width="2"/>';
    let bars = '';
    const deg = Math.min(sx.minor, sy.minor);
    let k = 0;
    for (let v = x0; v < x1 - 1e-9; v += deg, k++) {
        if (k % 2) continue;
        const a = X(v);
        const b = X(Math.min(x1, v + deg));
        bars += 'M' + a.toFixed(1) + ' ' + by + 'H' + b.toFixed(1) + 'V' + top + 'H' + a.toFixed(1) + 'Z';
        bars += 'M' + a.toFixed(1) + ' ' + (top + mh).toFixed(1) + 'H' + b.toFixed(1) + 'V' + (top + mh + band).toFixed(1) + 'H' + a.toFixed(1) + 'Z';
    }
    k = 0;
    for (let v = y1; v > y0 + 1e-9; v -= deg, k++) {
        if (k % 2) continue;
        const a = Y(v);
        const b = Y(Math.max(y0, v - deg));
        bars += 'M' + bx + ' ' + a.toFixed(1) + 'H' + left + 'V' + b.toFixed(1) + 'H' + bx + 'Z';
        bars += 'M' + (left + mw).toFixed(1) + ' ' + a.toFixed(1) + 'H' + (left + mw + band).toFixed(1) + 'V' + b.toFixed(1) + 'H' + (left + mw).toFixed(1) + 'Z';
    }
    s += '<path d="' + bars + '" fill="' + INK + '"/>';
    s += '<rect x="' + left + '" y="' + top + '" width="' + mw.toFixed(1) + '" height="' + mh.toFixed(1) + '" fill="none" stroke="' + INK + '" stroke-width="1.5"/>';

    // Degree labels on all four sides, at every major line.
    for (let v = Math.ceil(x0 / sx.major - 1e-9) * sx.major; v <= x1 + 1e-9; v += sx.major) {
        s += '<text x="' + X(v).toFixed(1) + '" y="' + (top + mh + band + (spec.big ? 42 : 26)) + '" font-family="' + FONT + '" font-size="' + (spec.big ? 38 : 20) + '" font-weight="bold" text-anchor="middle" fill="' + INK + '">' + esc(lonText(v)) + '</text>';
        if (!spec.big) s += '<text x="' + X(v).toFixed(1) + '" y="' + (by - 10) + '" font-family="' + FONT + '" font-size="17" text-anchor="middle" fill="#4a5568">' + esc(lonText(v)) + '</text>';
    }
    for (let v = Math.ceil(y0 / sy.major - 1e-9) * sy.major; v <= y1 + 1e-9; v += sy.major) {
        s += '<text x="' + (bx - 8) + '" y="' + Y(v).toFixed(1) + '" font-family="' + FONT + '" font-size="' + (spec.big ? 38 : 20) + '" font-weight="bold" text-anchor="end" dominant-baseline="middle" fill="' + INK + '">' + esc(latText(v)) + '</text>';
        if (!spec.big) s += '<text x="' + (left + mw + band + 6) + '" y="' + Y(v).toFixed(1) + '" font-family="' + FONT + '" font-size="17" text-anchor="start" dominant-baseline="middle" fill="#4a5568">' + esc(latText(v)) + '</text>';
    }

    // North arrow (top right, inside the map) and a scale bar (bottom left, inside the map).
    const nx = left + mw - 52;
    const ny = top + 62;
    s +=
        '<g><circle cx="' + nx + '" cy="' + ny + '" r="36" fill="rgba(255,255,255,0.85)" stroke="' + INK + '" stroke-width="1.5"/>' +
        '<path d="M' + nx + ' ' + (ny - 28) + 'L' + (nx + 11) + ' ' + (ny + 10) + 'L' + nx + ' ' + (ny + 3) + 'Z" fill="' + INK + '"/>' +
        '<path d="M' + nx + ' ' + (ny - 28) + 'L' + (nx - 11) + ' ' + (ny + 10) + 'L' + nx + ' ' + (ny + 3) + 'Z" fill="#ffffff" stroke="' + INK + '" stroke-width="1.2"/>' +
        '<text x="' + nx + '" y="' + (ny + 26) + '" font-family="' + FONT + '" font-size="16" font-weight="bold" text-anchor="middle" fill="' + INK + '">N</text></g>';
    if (span <= 60) {
    const kmPerDeg = 111.32 * Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
    const kmTarget = (mw / pxPerDeg) * kmPerDeg * 0.22;
    const km = [100, 200, 250, 500, 1000, 2000].reduce((a, b) => (Math.abs(b - kmTarget) < Math.abs(a - kmTarget) ? b : a));
    const barPx = (km / kmPerDeg) * pxPerDeg;
    const sbx = left + 24;
    const sby = top + mh - 34;
    s += '<rect x="' + (sbx - 10) + '" y="' + (sby - 30) + '" width="' + (barPx + 70).toFixed(1) + '" height="52" rx="6" fill="rgba(255,255,255,0.85)"/>';
    s += '<rect x="' + sbx + '" y="' + sby + '" width="' + (barPx / 2).toFixed(1) + '" height="8" fill="' + INK + '"/><rect x="' + (sbx + barPx / 2).toFixed(1) + '" y="' + sby + '" width="' + (barPx / 2).toFixed(1) + '" height="8" fill="#ffffff" stroke="' + INK + '" stroke-width="1.5"/>';
    s += '<text x="' + sbx + '" y="' + (sby - 10) + '" font-family="' + FONT + '" font-size="15" text-anchor="middle" fill="' + INK + '">0</text>';
    s += '<text x="' + (sbx + barPx).toFixed(1) + '" y="' + (sby - 10) + '" font-family="' + FONT + '" font-size="15" text-anchor="middle" fill="' + INK + '">' + km + ' km</text>';
    }

    if (spec.big) return { svg: s + '</svg>', width, height };
    // Axis names and a reading note for learners.
    const xName = spec.xLabel.trim() || 'Longitude';
    const yName = spec.yLabel.trim() || 'Latitude';
    s += '<text x="' + (left + mw / 2).toFixed(1) + '" y="' + (top + mh + band + 64) + '" font-family="' + FONT + '" font-size="22" font-weight="bold" text-anchor="middle" fill="' + INK + '">' + esc(xName) + '</text>';
    s += '<text transform="translate(26 ' + (top + mh / 2).toFixed(1) + ') rotate(-90)" font-family="' + FONT + '" font-size="22" font-weight="bold" text-anchor="middle" dominant-baseline="middle" fill="' + INK + '">' + esc(yName) + '</text>';
    const sq = Math.min(sx.minor, sy.minor);
    s +=
        '<text x="' + left + '" y="' + (height - 26) + '" font-family="' + FONT + '" font-size="17" fill="#4a5568">Each small square is ' + fmtDeg(sq, '°') + ' × ' + fmtDeg(sq, '°') +
        '. Find the longitude along the bottom, the latitude along the side, and mark where they meet.</text>';
    s += '<text x="' + (width - right) + '" y="' + (height - 26) + '" font-family="' + FONT + '" font-size="13" text-anchor="end" fill="#8a94a6">Coastlines: Natural Earth</text>';
    s += '</svg>';
    return { svg: s, width, height };
}
