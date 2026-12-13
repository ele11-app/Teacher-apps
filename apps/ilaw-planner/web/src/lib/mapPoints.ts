// The points learners plot on Activity Sheet C (from its answer key map or its data table), shared by the phone
// activity's map tasks and the PowerPoint's plotting animations.

import { isPhilippineGrid } from './diagram';
import type { SessionMaterials } from '../types';

export interface MapPoint {
    label: string;
    x: number;
    y: number;
}

/** "5°N", "12.5° S", "115°E" in a cell: the number with its sign (south and west negative), or null. */
function degree(cell: string, axis: 'lat' | 'lon'): number | null {
    const m = cell.match(axis === 'lat' ? /(-?\d+(?:\.\d+)?)\s*°\s*([NS])\b/i : /(-?\d+(?:\.\d+)?)\s*°\s*([EW])\b/i);
    if (!m) return null;
    const v = Number(m[1]);
    return /[SW]/i.test(m[2]) ? -Math.abs(v) : v;
}

/** A short point label: "Position 1 (P1)" -> "P1", "Point a" -> "a". */
function shortLabel(s: string): string {
    const par = s.match(/\(([^)]{1,6})\)/);
    if (par) return par[1].trim();
    const m = s.match(/^\s*(?:point|position|punto|posisyon|station|place|lugar)\s+(.{1,6})$/i);
    return (m ? m[1] : s).trim().slice(0, 12);
}

/**
 * The points learners plot on Activity Sheet C, split into a shape (e.g. the PAR corners, joined in order) and the
 * other positions (e.g. P1-P3): from the answer key map when the sheet has one, else from the rows of its data table.
 */
export function sheetMapPoints(mats: SessionMaterials | null): { shape: MapPoint[]; closed: boolean; shapeName: string; others: MapPoint[]; range: { x0: number; x1: number; y0: number; y1: number } } | null {
    if (!mats) return null;
    const as = mats.activitySheet;
    let pts: MapPoint[] = [];
    let shapeLabels: string[] = [];
    let closed = false;
    let shapeName = '';
    const key = as.answerGridKey;
    if (key && isPhilippineGrid(key) && key.points.length >= 2) {
        pts = key.points.map((p) => ({ label: p.label, x: p.x, y: p.y }));
        shapeLabels = key.shape;
        closed = key.shapeClosed;
        shapeName = key.shapeLabel;
    } else {
        // Table rows with a latitude and a longitude, e.g. "Point a | 5°N | 115°E | PAR Boundary".
        for (const r of as.tableRows || []) {
            const cells = r.cells.map((c) => String(c));
            let lat: number | null = null;
            let lon: number | null = null;
            for (const c of cells) {
                if (lat === null) lat = degree(c, 'lat');
                if (lon === null) lon = degree(c, 'lon');
            }
            if (lat !== null && lon !== null && cells[0]) pts.push({ label: shortLabel(cells[0]), x: lon, y: lat });
        }
        if (pts.length < 2) return null;
        // The first rows that share a name ("Point a", "Point b", ...) form the shape when there are 3 or more of them
        // and the sheet is about a boundary or area.
        const word = (i: number) => (as.tableRows[i] ? String(as.tableRows[i].cells[0] || '').trim().split(/\s+/)[0].toLowerCase() : '');
        let n = 0;
        while (n < pts.length && word(n) === word(0)) n++;
        const text = [as.title, ...as.instructions, ...as.tableRows.map((r) => r.cells.join(' '))].join(' ');
        if (n >= 3 && n < pts.length + 1 && /boundary|border|PAR\b|area|shape|polygon|hangganan/i.test(text)) {
            shapeLabels = pts.slice(0, n).map((p) => p.label);
            closed = true;
            shapeName = /PAR\b/.test(text) ? 'PAR' : '';
        }
    }
    if (pts.length < 2) return null;
    const ok = pts.every((p) => p.y >= -90 && p.y <= 90 && p.x >= -360 && p.x <= 360);
    if (!ok) return null;
    const inShape = new Set(shapeLabels.length >= 3 ? shapeLabels : []);
    const shape = shapeLabels.map((l) => pts.find((p) => p.label === l)).filter((p): p is MapPoint => !!p);
    const others = pts.filter((p) => !inShape.has(p.label));
    // The sheet's map range when it has one, else the points with a 2-degree margin, on whole degrees.
    const g = as.answerGrid && isPhilippineGrid(as.answerGrid) ? as.answerGrid : null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const range = {
        x0: Math.min(g ? g.xMin : Infinity, Math.floor(Math.min(...xs)) - 2),
        x1: Math.max(g ? g.xMax : -Infinity, Math.ceil(Math.max(...xs)) + 2),
        y0: Math.max(-90, Math.min(g ? g.yMin : Infinity, Math.floor(Math.min(...ys)) - 2)),
        y1: Math.min(90, Math.max(g ? g.yMax : -Infinity, Math.ceil(Math.max(...ys)) + 2)),
    };
    return { shape: shape.length >= 3 ? shape : [], closed, shapeName, others: shape.length >= 3 ? others : pts, range };
}

