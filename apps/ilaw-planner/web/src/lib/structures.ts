// Models of things that have parts (a nucleotide, DNA, an atom, a cell, the Earth…), drawn by the app as real PowerPoint
// shapes: built a part at a time on the slide, named by the class, compared with the learners' own model, and printed.
// Their parts, places and numbers are written here once and checked; the AI only writes the words of the lesson.
import type { FreeDeck, FreeSlide } from './freeDeck';
import type { ComposedSlide } from './slides';

/** One shape of a model. The drawing is 100 wide and 80 high. */
export interface Piece {
    s: 'ellipse' | 'rect' | 'roundRect' | 'pentagon' | 'triangle' | 'path' | 'line' | 'text';
    x: number;
    y: number;
    w: number;
    h: number;
    /** The step that brings it (0: there from the start). */
    step: number;
    /** The part it belongs to (for the slides about one part); -1: none. */
    part: number;
    /** A second part it belongs to (an outer electron is an electron and a valence electron). */
    also?: number;
    fill?: string;
    stroke?: string;
    /** Line width in points. */
    lw?: number;
    dash?: boolean;
    text?: string;
    fs?: number;
    color?: string;
    rot?: number;
    /** path: points in the same units; line: from (x, y) to (x+w, y+h). */
    pts?: [number, number][];
    close?: boolean;
}

export interface Part {
    name: string;
    /** What it is or does, in a few simple words. */
    job: string;
    /** The place on the drawing its label points to. */
    at: [number, number];
    /** The middle of its label. */
    label: [number, number];
    /** How the lesson may call it. */
    words: RegExp;
}

export interface Model {
    id: string;
    name: string;
    parts: Part[];
    pieces: Piece[];
    /** What each step says (default: a step for each part, its name and job). */
    steps?: string[];
    /** The step from which the label of each part shows (default: its own number). */
    labelAt?: number[];
    note?: string;
    /** How a lesson speaks of the whole thing. */
    topic?: RegExp;
}

const AMBER = 'F2B632';
const BLUE = '5AA9E6';
const INK = '1D2B2A';
const BASE: Record<string, string> = { A: 'E4572E', T: '3C8DAD', C: '5B8E3E', G: '9A62B5' };
const PAIR: Record<string, string> = { A: 'T', T: 'A', C: 'G', G: 'C' };

const disc = (cx: number, cy: number, r: number, step: number, part: number, fill: string, x: Partial<Piece> = {}): Piece => ({ s: 'ellipse', x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, step, part, fill, stroke: INK, lw: 1, ...x });
const line = (x1: number, y1: number, x2: number, y2: number, step: number, part: number, x: Partial<Piece> = {}): Piece => ({ s: 'line', x: x1, y: y1, w: x2 - x1, h: y2 - y1, step, part, stroke: INK, lw: 2, ...x });
const words = (t: string, cx: number, cy: number, w: number, h: number, step: number, part: number, fs: number, x: Partial<Piece> = {}): Piece => ({ s: 'text', x: cx - w / 2, y: cy - h / 2, w, h, step, part, text: t, fs, color: INK, ...x });

function nucleotide(): Model {
    return {
        id: 'nucleotide',
        name: 'nucleotide',
        parts: [
            { name: 'Deoxyribose sugar', job: 'It is in the middle. It holds the other two parts.', at: [47, 55], label: [47, 69], words: /deoxyribose|\bsugar/i },
            { name: 'Phosphate group', job: 'It joins one nucleotide to the next.', at: [20, 17], label: [22, 6], words: /phosphate/i },
            { name: 'Nitrogenous base', job: 'It can be A, T, C, or G.', at: [78, 34], label: [78, 20], words: /nitrogen(?:ous)? base|nitrogen-containing|\bbases?\b/i },
        ],
        pieces: [
            line(27, 29, 39, 41, 2, 1, { lw: 4 }),
            line(58, 43, 67, 43, 3, 2, { lw: 4 }),
            { s: 'pentagon', x: 34, y: 31, w: 26, h: 25, step: 1, part: 0, fill: BLUE, stroke: INK, lw: 1.5 },
            words('Sugar', 47, 46, 20, 8, 1, 0, 20, { color: 'FFFFFF' }),
            disc(20, 24, 10, 2, 1, AMBER, { lw: 1.5 }),
            words('P', 20, 24, 14, 12, 2, 1, 30),
            { s: 'roundRect', x: 66, y: 34, w: 24, h: 18, step: 3, part: 2, fill: '6DBE7B', stroke: INK, lw: 1.5 },
            words('Base', 78, 43, 22, 10, 3, 2, 22),
        ],
    };
}

/** Right-handed double helix, standing up, between y0 and y1. */
function helix(cx: number, amp: number, y0: number, y1: number, turns: number, step: number): Piece[] {
    const out: Piece[] = [];
    const end = turns * 2 * Math.PI;
    const Y = (t: number) => y0 + ((y1 - y0) * t) / end;
    const X = (t: number, ph: number) => cx + amp * Math.sin(t + ph);
    const strand = (from: number, to: number, ph: number, color: string, halo: boolean) => {
        const pts: [number, number][] = Array.from({ length: 13 }, (_, i) => {
            const t = from + ((to - from) * i) / 12;
            return [X(t, ph), Y(t)];
        });
        if (halo) out.push({ s: 'path', x: 0, y: 0, w: 0, h: 0, step, part: -1, stroke: 'FFFFFF', lw: 9, pts });
        out.push({ s: 'path', x: 0, y: 0, w: 0, h: 0, step, part: -1, stroke: color, lw: 5, pts });
    };
    const rungs = Math.round(turns * 9);
    // A strand is in front where it climbs to the right (that is what makes the helix right-handed).
    const halves = (front: boolean) =>
        [0, Math.PI].forEach((ph, i) => {
            for (let a = -Math.PI / 2 - ph; a < end; a += Math.PI) {
                const from = Math.max(0, a);
                const to = Math.min(end, a + Math.PI);
                if (to - from < 0.05) continue;
                if (Math.cos((from + to) / 2 + ph) < 0 === front) strand(from, to, ph, i ? BLUE : AMBER, front);
            }
        });
    halves(false);
    for (let i = 0; i < rungs; i++) {
        const t = ((i + 0.5) * end) / rungs;
        if (Math.abs(Math.sin(t)) < 0.25) continue;
        const mid = cx;
        const k = 'ATCGGCTA'[i % 8];
        out.push(line(X(t, 0), Y(t), mid, Y(t), step, -1, { stroke: BASE[k], lw: 3 }), line(mid, Y(t), X(t, Math.PI), Y(t), step, -1, { stroke: BASE[PAIR[k]], lw: 3 }));
    }
    halves(true);
    return out;
}

/** The ladder of DNA. `only`: the partner bases come one at a time (practice in pairing). */
function ladder(seq: string, practice: boolean): Model {
    const n = seq.length;
    const row = 72 / n;
    const pieces: Piece[] = [];
    const [L, R] = practice ? [14, 86] : [32, 94];
    const mid = (L + R) / 2;
    const bw = mid - L - 7;
    const Y = (i: number) => 5 + row * (i + 0.5);
    const ps = Math.min(4.4, row * 0.36);
    const sideStep = practice ? 0 : 1;
    // The sides: sugar and phosphate, one after the other. The right side runs the other way (its sugars are upside down).
    for (const right of [false, true]) {
        const x = right ? R : L;
        pieces.push(line(x, Y(0), x, Y(n - 1), sideStep, 0, { lw: 3 }));
        for (let i = 0; i < n; i++) {
            if (i < n - 1) pieces.push(disc(x, (Y(i) + Y(i + 1)) / 2, ps * 0.62, sideStep, 0, AMBER));
            pieces.push({ s: 'pentagon', x: x - ps, y: Y(i) - ps, w: 2 * ps, h: 2 * ps, step: sideStep, part: 0, fill: BLUE, stroke: INK, lw: 1, rot: right ? 180 : 0 });
        }
    }
    seq.split('').forEach((b, i) => {
        const p = PAIR[b];
        const h = Math.min(9, row * 0.68);
        const own = practice ? 0 : 2;
        const partner = practice ? i + 1 : 3;
        const bonds = b === 'A' || b === 'T' ? 2 : 3;
        for (let k = 0; k < bonds; k++) {
            const dy = (k - (bonds - 1) / 2) * 2;
            pieces.push(line(mid - 2.6, Y(i) + dy, mid + 2.6, Y(i) + dy, practice ? i + 1 : 4, 2, { lw: 1.75, dash: true }));
        }
        pieces.push({ s: 'rect', x: L + ps + 0.2, y: Y(i) - h / 2, w: bw - ps + 4, h, step: own, part: 1, fill: BASE[b], stroke: INK, lw: 1 }, words(b, L + ps + 0.2 + (bw - ps + 4) / 2, Y(i), 12, h, own, 1, 20, { color: 'FFFFFF' }));
        pieces.push({ s: 'rect', x: mid + 3, y: Y(i) - h / 2, w: bw - ps + 4, h, step: partner, part: 1, fill: BASE[p], stroke: INK, lw: 1 }, words(p, mid + 3 + (bw - ps + 4) / 2, Y(i), 12, h, partner, 1, 20, { color: 'FFFFFF' }));
    });
    if (!practice) pieces.push(...helix(13, 8.5, 4, 76, 1.75, 5));
    return practice
        ? { id: 'pairs:' + seq, name: 'DNA strand', parts: [], pieces, steps: seq.split('').map((b) => b + ' pairs with ' + PAIR[b]) }
        : {
              id: 'dna',
              name: 'DNA ladder',
              parts: [
                  { name: 'Backbone', job: 'The two sides of the ladder: sugar and phosphate, one after the other.', at: [L, Y(1)], label: [44, Y(0) + row / 2], words: /backbone|uprights?|\bsides\b|rails?/i },
                  { name: 'Base pair', job: 'The steps of the ladder. A pairs with T. C pairs with G.', at: [mid + 12, Y(2)], label: [mid + 15, Y(2) + row / 2], words: /base[- ]pair|\brungs?\b|paired bases|\bbases\b/i },
                  { name: 'Hydrogen bonds', job: 'They hold each pair together: 2 for A and T, 3 for C and G.', at: [mid, Y(3)], label: [mid, Y(3) + row / 2], words: /hydrogen bonds?/i },
              ],
              labelAt: [1, 3, 4],
              pieces,
              steps: ['The two sides are made of sugar and phosphate, one after the other.', 'Each sugar holds one base (A, T, C, or G).', 'A pairs with T. C pairs with G.', 'Hydrogen bonds hold each pair (2 for A and T, 3 for C and G).', 'Twist the ladder. That is the double helix.'],
          };
}

/** Name, symbol, protons, mass number of the most common atom: the first 20 elements. */
const ELEMENTS: [string, string, number][] = [
    ['hydrogen', 'H', 1], ['helium', 'He', 4], ['lithium', 'Li', 7], ['beryllium', 'Be', 9], ['boron', 'B', 11], ['carbon', 'C', 12], ['nitrogen', 'N', 14], ['oxygen', 'O', 16], ['fluorine', 'F', 19], ['neon', 'Ne', 20],
    ['sodium', 'Na', 23], ['magnesium', 'Mg', 24], ['aluminum', 'Al', 27], ['silicon', 'Si', 28], ['phosphorus', 'P', 31], ['sulfur', 'S', 32], ['chlorine', 'Cl', 35], ['argon', 'Ar', 40], ['potassium', 'K', 39], ['calcium', 'Ca', 40],
];
/** Electrons in each shell, for the first 20 elements. */
export function shellsOf(z: number): number[] {
    const out: number[] = [];
    let left = z;
    for (const cap of [2, 8, 8, 2]) {
        if (left <= 0) break;
        out.push(Math.min(cap, left));
        left -= cap;
    }
    return out;
}
function atom(z: number): Model {
    const [name, sym, a] = ELEMENTS[z - 1];
    const n = a - z;
    const shells = shellsOf(z);
    const cx = 50;
    const cy = 40;
    const r0 = 9.5;
    const gap = Math.min(10, 27 / shells.length);
    const pieces: Piece[] = [];
    const R = (i: number) => r0 + gap * (i + 1) + (shells.length === 1 ? 5 : 0);
    for (let i = shells.length - 1; i >= 0; i--) pieces.push(disc(cx, cy, R(i), 3, 2, 'FFFFFF', { stroke: '8A9A99', lw: 1.5, fill: undefined, also: i === shells.length - 1 ? 3 : undefined }));
    pieces.push(disc(cx, cy, r0, 1, 0, 'FBE3DC', { lw: 1.5 }), words(z + ' p⁺', cx, cy - 3.4, 18, 7, 1, 0, 19, { color: 'B3260F' }), words(n + ' n⁰', cx, cy + 3.6, 18, 7, 2, 1, 19, { color: '33506B' }));
    shells.forEach((count, i) => {
        for (let k = 0; k < count; k++) {
            const t = (2 * Math.PI * k) / count - Math.PI / 2 + i * 0.35;
            pieces.push(disc(cx + R(i) * Math.cos(t), cy + R(i) * Math.sin(t), 1.9, 3, 2, i === shells.length - 1 ? 'C4161C' : '2F6FB3', { stroke: 'FFFFFF', lw: 1, also: i === shells.length - 1 ? 3 : undefined }));
        }
    });
    const last = shells[shells.length - 1];
    const place = (i: number, k: number) => {
        const t = (2 * Math.PI * k) / shells[i] - Math.PI / 2 + i * 0.35;
        return [cx + R(i) * Math.cos(t), cy + R(i) * Math.sin(t)] as [number, number];
    };
    // The labels point to the outer electron farthest to the right, and to an inner electron at the left.
    const right = Array.from({ length: last }, (_, k) => place(shells.length - 1, k)).sort((p, q) => q[0] - p[0])[0];
    const inner = Array.from({ length: shells[0] }, (_, k) => place(0, k)).sort((p, q) => Math.hypot(p[0] - 13, p[1] - 8) - Math.hypot(q[0] - 13, q[1] - 8))[0];
    return {
        id: 'atom:' + z,
        name: name + ' atom (' + sym + ')',
        note: 'Not drawn to scale',
        parts: [
            { name: 'Protons', job: z + ' protons, each with a positive charge, in the nucleus.', at: [cx - 6, cy - 4], label: [10, 30], words: /protons?/i },
            { name: 'Neutrons', job: n ? n + ' neutrons, with no charge, in the nucleus.' : 'The common hydrogen atom has no neutron.', at: [cx - 6, cy + 4], label: [10, 52], words: /neutrons?/i },
            { name: 'Electrons', job: z + ' electron' + (z > 1 ? 's' : '') + ', each with a negative charge, around the nucleus: ' + shells.join(', ') + '.', at: inner, label: [13, 8], words: /(?<!valence )\belectrons?/i },
            { name: last === 1 ? 'Valence electron' : 'Valence electrons', job: last + ' in the outermost shell.', at: right, label: [86, right[1] < cy ? 6 : 74], words: /valence|outermost/i },
        ],
        pieces,
    };
}

function mitochondrion(cx: number, cy: number, step: number, part: number): Piece[] {
    const zig: [number, number][] = [-5, -3, -1, 1, 3, 5].map((d, i) => [cx + d, cy + (i % 2 ? 1.6 : -1.6)]);
    return [{ s: 'ellipse', x: cx - 7, y: cy - 3.6, w: 14, h: 7.2, step, part, fill: 'F08A5D', stroke: INK, lw: 1.25 }, { s: 'path', x: 0, y: 0, w: 0, h: 0, step, part, stroke: 'FFF1EA', lw: 2, pts: zig }];
}
const nucleus = (cx: number, cy: number, r: number, step: number, part: number): Piece[] => [disc(cx, cy, r, step, part, 'A98BD6', { lw: 1.5 }), disc(cx + 1.5, cy - 1, r * 0.35, step, part, '5B3A8E', { stroke: '5B3A8E' })];
const NUC = /\bnucleus\b/i;
const MEM = /(?:cell|plasma) membrane/i;
const CYT = /cytoplasm/i;
const MIT = /mitochondri/i;
const VAC = /vacuole/i;

function animalCell(): Model {
    const ribo = [[30, 32], [36, 60], [56, 62], [64, 30], [45, 24], [26, 46]];
    return {
        id: 'animal',
        name: 'animal cell',
        note: 'A simple model: a real cell has more parts',
        parts: [
            { name: 'Cell membrane', job: 'It controls what goes in and out.', at: [21, 27], label: [13, 8], words: MEM },
            { name: 'Cytoplasm', job: 'The jelly that holds the parts.', at: [34, 52], label: [12, 72], words: CYT },
            { name: 'Nucleus', job: 'It controls the cell. The DNA is here.', at: [52, 36], label: [50, 5], words: NUC },
            { name: 'Mitochondrion', job: 'It releases energy from food.', at: [70, 50], label: [86, 70], words: MIT },
            { name: 'Ribosomes', job: 'They make proteins.', at: [64, 30], label: [86, 12], words: /ribosome/i },
            { name: 'Vacuole', job: 'A small store of water, food, or waste.', at: [45, 63], label: [50, 76], words: VAC },
        ],
        pieces: [
            { s: 'ellipse', x: 15, y: 11, w: 70, h: 59, step: 1, part: 0, fill: 'FFFFFF', stroke: 'C0563B', lw: 4 },
            { s: 'ellipse', x: 16.4, y: 12.4, w: 67.2, h: 56.2, step: 2, part: 1, fill: 'FDE8DA', stroke: 'FDE8DA', lw: 0.5 },
            ...nucleus(50, 38, 10.5, 3, 2),
            ...mitochondrion(70, 50, 4, 3),
            ...mitochondrion(29, 39, 4, 3),
            ...ribo.map(([x, y]) => disc(x, y, 1, 5, 4, '33506B', { stroke: '33506B', lw: 0.5 })),
            disc(45, 60, 4, 6, 5, 'BFE3F2', { lw: 1.25 }),
        ],
    };
}
function plantCell(): Model {
    const leaf = (x: number, y: number): Piece[] => [{ s: 'ellipse', x: x - 6.5, y: y - 3.8, w: 13, h: 7.6, step: 5, part: 4, fill: '4E9F50', stroke: INK, lw: 1.25 }, line(x - 3.5, y - 1, x + 3.5, y - 1, 5, 4, { stroke: 'CDEBC4', lw: 2 }), line(x - 3.5, y + 1.2, x + 3.5, y + 1.2, 5, 4, { stroke: 'CDEBC4', lw: 2 })];
    return {
        id: 'plant',
        name: 'plant cell',
        note: 'A simple model: a real cell has more parts',
        parts: [
            { name: 'Cell wall', job: 'The stiff outer layer. It gives shape.', at: [18, 24], label: [9, 6], words: /cell wall/i },
            { name: 'Cell membrane', job: 'It controls what goes in and out.', at: [21, 60], label: [13, 76], words: MEM },
            { name: 'Cytoplasm', job: 'The jelly that holds the parts.', at: [40, 65], label: [43, 77], words: CYT },
            { name: 'Nucleus', job: 'It controls the cell. The DNA is here.', at: [32, 28], label: [37, 4], words: NUC },
            { name: 'Chloroplast', job: 'It makes food using sunlight.', at: [72, 20], label: [70, 4], words: /chloroplast/i },
            { name: 'Mitochondrion', job: 'It releases energy from food.', at: [72, 62], label: [78, 77], words: MIT },
            { name: 'Large vacuole', job: 'It stores water and keeps the cell firm.', at: [70, 42], label: [92, 42], words: VAC },
        ],
        pieces: [
            { s: 'rect', x: 17, y: 11, w: 66, h: 58, step: 1, part: 0, fill: 'FFFFFF', stroke: '3F7A38', lw: 7 },
            { s: 'roundRect', x: 19.5, y: 13.5, w: 61, h: 53, step: 2, part: 1, fill: 'FFFFFF', stroke: 'C0563B', lw: 2.5 },
            { s: 'roundRect', x: 20.5, y: 14.5, w: 59, h: 51, step: 3, part: 2, fill: 'EEF7DF', stroke: 'EEF7DF', lw: 0.5 },
            ...nucleus(31, 29, 7.5, 4, 3),
            ...leaf(52, 20), ...leaf(70, 20), ...leaf(30, 47),
            ...mitochondrion(70, 61, 6, 5),
            { s: 'roundRect', x: 43, y: 28, w: 33, h: 27, step: 7, part: 6, fill: 'BFE3F2', stroke: '3C8DAD', lw: 1.5 },
        ],
    };
}

function earth(): Model {
    // To scale: the Earth's radius is 6,371 km; the crust (at most about 70 km) is the thin outer line.
    const R = 37;
    const r = (km: number) => (R * km) / 6371;
    const cx = 40;
    const cy = 40;
    return {
        id: 'earth',
        name: 'layers of the Earth',
        parts: [
            { name: 'Crust', job: 'Thin and solid. We live on it. About 5 to 70 km thick.', at: [cx + R * 0.72, cy - R * 0.69], label: [84, 9], words: /\bcrust\b/i },
            { name: 'Mantle', job: 'Hot rock that flows very slowly. About 2,900 km thick.', at: [cx + 26, cy - 10], label: [87, 27], words: /\bmantle\b/i },
            { name: 'Outer core', job: 'Liquid iron and nickel. About 2,200 km thick.', at: [cx + 14, cy + 2], label: [88, 46], words: /outer core/i },
            { name: 'Inner core', job: 'Solid iron and nickel. The hottest part.', at: [cx + 2, cy + 3], label: [88, 65], words: /inner core/i },
        ],
        pieces: [
            disc(cx, cy, R, 1, 0, '7A4A24', { lw: 1 }),
            disc(cx, cy, R - 0.6, 2, 1, 'D9602B', { stroke: 'D9602B', lw: 0.5 }),
            disc(cx, cy, r(3480), 3, 2, 'F4A62A', { stroke: 'F4A62A', lw: 0.5 }),
            disc(cx, cy, r(1220), 4, 3, 'FFF0A8', { stroke: 'E9C94B', lw: 0.5 }),
        ],
    };
}

function wave(): Model {
    const A = 17;
    const y0 = 40;
    const X = (t: number) => 8 + (84 * t) / (4 * Math.PI);
    const pts: [number, number][] = Array.from({ length: 73 }, (_, i) => {
        const t = (4 * Math.PI * i) / 72;
        return [X(t), y0 - A * Math.sin(t)];
    });
    const c1 = X(Math.PI / 2);
    const c2 = X((5 * Math.PI) / 2);
    const tr = X((3 * Math.PI) / 2);
    const t2 = X((7 * Math.PI) / 2);
    return {
        id: 'wave',
        name: 'transverse wave',
        parts: [
            { name: 'Crest', job: 'The highest point of the wave.', at: [c1, y0 - A], label: [c1, 8], words: /\bcrests?\b/i },
            { name: 'Trough', job: 'The lowest point of the wave.', at: [tr, y0 + A], label: [tr, 70], words: /\btroughs?\b/i },
            { name: 'Wavelength', job: 'The distance from one crest to the next crest.', at: [(c1 + c2) / 2, 17], label: [(c1 + c2) / 2, 9], words: /wavelength/i },
            { name: 'Amplitude', job: 'The height from the middle line to a crest, or the depth to a trough.', at: [t2, y0 + A / 2], label: [t2, 70], words: /amplitude/i },
        ],
        pieces: [
            line(6, y0, 94, y0, 0, -1, { stroke: '8A9A99', lw: 1.5, dash: true }),
            { s: 'path', x: 0, y: 0, w: 0, h: 0, step: 0, part: -1, stroke: '2F6FB3', lw: 5, pts },
            disc(c1, y0 - A, 1.6, 1, 0, 'C4161C', { stroke: 'FFFFFF' }),
            disc(tr, y0 + A, 1.6, 2, 1, '1F6B43', { stroke: 'FFFFFF' }),
            line(c1, 17, c2, 17, 3, 2, { stroke: 'B3460B', lw: 3 }),
            line(c1, 15, c1, 19, 3, 2, { stroke: 'B3460B', lw: 3 }),
            line(c2, 15, c2, 19, 3, 2, { stroke: 'B3460B', lw: 3 }),
            line(t2, y0, t2, y0 + A, 4, 3, { stroke: '5B2A86', lw: 3.5 }),
        ],
    };
}

function circuit(): Model {
    return {
        id: 'circuit',
        name: 'simple electric circuit',
        parts: [
            { name: 'Battery', job: 'The source. It pushes the charges around.', at: [20, 40], label: [34, 40], words: /batter|dry cell|power source|energy source/i },
            { name: 'Wire', job: 'The path of the charges.', at: [50, 66], label: [50, 75], words: /\bwires?\b|conduct/i },
            { name: 'Bulb', job: 'The load. It changes electrical energy to light and heat.', at: [80, 40], label: [63, 40], words: /\bbulbs?\b|\bload\b|\blamp/i },
            { name: 'Switch', job: 'It opens and closes the path. Closed: the bulb lights.', at: [50, 13], label: [50, 25], words: /\bswitch/i },
        ],
        pieces: [
            line(20, 14, 20, 32, 2, 1, { lw: 4 }), line(20, 48, 20, 66, 2, 1, { lw: 4 }), line(20, 66, 80, 66, 2, 1, { lw: 4 }), line(80, 66, 80, 50, 2, 1, { lw: 4 }), line(80, 30, 80, 14, 2, 1, { lw: 4 }), line(80, 14, 58, 14, 2, 1, { lw: 4 }), line(42, 14, 20, 14, 2, 1, { lw: 4 }),
            { s: 'rect', x: 13, y: 32, w: 14, h: 16, step: 1, part: 0, fill: '3B4B57', stroke: INK, lw: 1 },
            { s: 'rect', x: 13, y: 32, w: 14, h: 5, step: 1, part: 0, fill: 'C98A2B', stroke: INK, lw: 1 },
            { s: 'rect', x: 17.5, y: 30, w: 5, h: 2, step: 1, part: 0, fill: '8A9A99', stroke: INK, lw: 1 },
            words('+', 20, 34.5, 10, 5, 1, 0, 18, { color: 'FFFFFF' }), words('−', 20, 44.5, 10, 5, 1, 0, 18, { color: 'FFFFFF' }),
            disc(80, 39, 15, 4, 2, 'FFE88A', { stroke: 'FFE88A', lw: 0.5 }),
            disc(80, 38, 8, 3, 2, 'FFF9DD', { lw: 1.5 }),
            { s: 'path', x: 0, y: 0, w: 0, h: 0, step: 3, part: 2, stroke: 'C0563B', lw: 2, pts: [[77, 46], [77, 39], [78.5, 36], [80, 39], [81.5, 36], [83, 39], [83, 46]] },
            { s: 'rect', x: 76, y: 46, w: 8, h: 5, step: 3, part: 2, fill: '8A9A99', stroke: INK, lw: 1 },
            line(42, 14, 58, 14, 4, 3, { stroke: 'C4161C', lw: 5 }), disc(42, 14, 1.8, 4, 3, INK), disc(58, 14, 1.8, 4, 3, INK),
        ],
    };
}

function eclipse(kind: 'solar' | 'lunar'): Model {
    const solar = kind === 'solar';
    const [mx, ex] = solar ? [57, 84] : [88, 62];
    const mr = 3.6;
    const er = 9;
    const sun = { x: 16, r: 14 };
    // The dark shadow: from the edges of the body in the middle, where the straight rays of the Sun cannot reach.
    const by = solar ? { x: mx, r: mr } : { x: ex, r: er };
    const far = solar ? ex - er + 0.3 : 97;
    const half = (x: number) => by.r - ((sun.r - by.r) * 0.16 * (x - by.x)) / (by.x - sun.x);
    return {
        id: kind,
        name: kind + ' eclipse',
        note: 'Sizes and distances are not to scale',
        parts: [
            { name: 'Sun', job: 'It gives the light.', at: [16, 30], label: [16, 15], words: /\bsun\b/i },
            ...(solar
                ? [
                      { name: 'Moon', job: 'The new moon is between the Sun and the Earth.', at: [mx, 37] as [number, number], label: [mx, 22] as [number, number], words: /\bmoon\b/i },
                      { name: 'Earth', job: 'The Moon’s shadow falls on a small part of it.', at: [ex, 32] as [number, number], label: [ex, 17] as [number, number], words: /\bearth\b/i },
                  ]
                : [
                      { name: 'Earth', job: 'It is between the Sun and the Moon.', at: [ex, 32] as [number, number], label: [ex, 17] as [number, number], words: /\bearth\b/i },
                      { name: 'Moon', job: 'The full moon passes through the Earth’s shadow.', at: [mx, 37] as [number, number], label: [mx, 22] as [number, number], words: /\bmoon\b/i },
                  ]),
            { name: 'Shadow', job: solar ? 'People inside it see the Sun covered.' : 'The Moon looks dark red inside it.', at: [solar ? 66 : 77, 41], label: [solar ? 66 : 77, 60], words: /shadow|umbra/i },
        ],
        pieces: [
            { s: 'path', x: 0, y: 0, w: 0, h: 0, step: 4, part: 3, fill: '4A5560', stroke: '4A5560', lw: 0.5, close: true, pts: [[by.x, 40 - by.r], [far, 40 - Math.max(0.8, half(far))], [far, 40 + Math.max(0.8, half(far))], [by.x, 40 + by.r]] },
            disc(sun.x, 40, sun.r, 1, 0, 'F9B625', { stroke: 'E58A00', lw: 2 }),
            disc(ex, 40, er, solar ? 3 : 2, solar ? 2 : 1, '3C8DAD', { lw: 1.25 }),
            disc(mx, 40, mr, solar ? 2 : 3, solar ? 1 : 2, solar ? 'B9C0C4' : 'A2543A', { lw: 1 }),
        ],
    };
}

const MADE: Record<string, () => Model> = { nucleotide, dna: () => ladder('ATCGA', false), animal: animalCell, plant: plantCell, earth, wave, circuit, solar: () => eclipse('solar'), lunar: () => eclipse('lunar') };
/** A model by its id ("nucleotide", "atom:11", "pairs:ATCG"). */
export function modelOf(id: string): Model | null {
    const [k, x] = id.split(':');
    if (k === 'atom') return Number(x) >= 1 && Number(x) <= 20 ? atom(Number(x)) : null;
    if (k === 'pairs') return /^[ATCG]{4,7}$/.test(x || '') ? ladder(x, true) : null;
    return MADE[k] ? MADE[k]() : null;
}
/** Clicks: how many things come one after the other. */
export const stepsOf = (m: Model): number => (m.steps ? m.steps.length : m.parts.length);

// ---------- Which lesson gets which model ----------

const textOf = (s: ComposedSlide) => [s.title, s.question, s.prompt || '', ...s.bullets, ...(s.reveal || []), ...(s.pairs || []).map((p) => p.q + ' ' + p.a)].join('\n');
const TOPIC: [string, RegExp][] = [
    ['nucleotide', /nucleotide/i],
    ['dna', /double helix|DNA ladder|base[- ]pair(?:s|ing)?|complementary bas|structure of DNA/i],
    ['plant', /plant cells?/i],
    ['animal', /animal cells?/i],
    ['earth', /layers? of the earth|earth[’']s (?:layers?|interior|structure)|interior of the earth/i],
    ['wave', /parts of a (?:transverse )?wave|transverse wave|wave ?length|characteristics of waves/i],
    ['circuit', /electric(?:al)? circuits?|simple circuit/i],
    ['solar', /solar (?:and lunar )?eclipse/i],
    ['lunar', /lunar (?:and solar )?eclipse/i],
];
/** How many slides speak of it. */
const count = (slides: ComposedSlide[], re: RegExp) => slides.filter((s) => s.kind !== 'title' && re.test(textOf(s))).length;
const named = (m: Model, t: string) => m.parts.filter((p) => p.words.test(t)).length;

/** The models that this lesson is about (at most two), the main one first. */
export function modelsFor(slides: ComposedSlide[], title: string): Model[] {
    const all = slides.map(textOf).join('\n');
    const own = title + '\n' + slides.filter((s) => s.kind === 'title').map(textOf).join('\n');
    const out: { m: Model; n: number; here: number }[] = [];
    const add = (m: Model | null, re: RegExp) => {
        if (!m) return;
        const here = count(slides, re);
        const n = here + (re.test(own) ? 2 : 0);
        // Its parts are taught in this session's own slides, and not only its name mentioned (or in the title of the unit).
        if (here >= 1 && n >= 3 && named(m, all) >= Math.max(2, Math.ceil(m.parts.length * 0.6))) out.push({ m: { ...m, topic: re }, n, here });
    };
    TOPIC.forEach(([id, re]) => add(modelOf(id), re));
    if (/\batom(?:s|ic)?\b/i.test(own + all) && /protons?/i.test(all) && /electrons?/i.test(all)) {
        // The element the lesson speaks of most; carbon when it names none.
        const best = ELEMENTS.map(([name], i) => ({ z: i + 1, n: (all.match(new RegExp('\\b' + name + '\\b', 'gi')) || []).length })).sort((a, b) => b.n - a.n)[0];
        add(atom(best.n ? best.z : 6), /\batom(?:s|ic)?\b|protons?|electrons?/i);
    }
    // A second one only when this session really teaches it too (not the next session's).
    return out
        .sort((a, b) => b.n - a.n)
        .filter((x, i) => !i || x.here >= 2)
        .slice(0, 2)
        .map((x) => x.m);
}

/** The lesson's slides with its models: built, named, compared and printed. The same slides when it has none. */
export function structureLesson(slides: ComposedSlide[], title: string, talk = false): ComposedSlide[] {
    const models = modelsFor(slides, title);
    if (!models.length) return slides;
    // The activity makes one of them: the one its own words name, else the lesson's main one.
    const work = slides.find(isWork);
    const made = (work && models.find((m) => m.topic && m.topic.test(textOf(work)))) || models[0];
    return models.reduceRight((l, m) => withModel(l, m, m === made, models.length > 1, talk), slides);
}

const GOALS = /\bi can\b|^(?:identify|describe|explain|recognize|assemble|value|demonstrate|learners)\b/im;
const note = (...t: string[]) => t.filter(Boolean).join('\n');

const isGoal = (s: ComposedSlide) => /target|objective|goals?\b/i.test(s.title) || (GOALS.test(s.bullets[0] || '') && GOALS.test(s.bullets[1] || ''));
const plain = (s: ComposedSlide) => s.kind === 'lesson' && !s.question && !s.demo && !s.reveal && !s.pairs && !s.table && !s.hidden && !isGoal(s) && s.bullets.length > 0;
/** The learners make or draw the thing. */
const isWork = (s: ComposedSlide) => plain(s) && (s.layout === 'steps' || !!s.numbered) && /assembl|build|make|model|draw|label|cut|glue|paste|construct/i.test(s.title + ' ' + s.bullets.join(' ')) && !/exit|quiz|check your understanding|evaluat|assess/i.test(s.title + ' ' + s.tag);
const isSummary = (s: ComposedSlide) => /summar|takeaway|remember|generali[sz]|conclusion|big idea|what we learned/i.test(s.title + ' ' + s.tag);

function withModel(slides: ComposedSlide[], m: Model, main: boolean, shared: boolean, talk: boolean): ComposedSlide[] {
    const many = Math.max(2, Math.ceil(m.parts.length * 0.6));
    const listing = (s: ComposedSlide) => plain(s) && s.layout !== 'steps' && !s.numbered && named(m, textOf(s)) >= many && (!shared || !m.topic || m.topic.test(textOf(s)));
    const onePart = (s: ComposedSlide) => {
        if (!plain(s) || s.layout === 'steps' || s.numbered) return -1;
        const hit = m.parts.flatMap((p, i) => (p.words.test(s.title) ? [i] : []));
        return hit.length === 1 ? hit[0] : -1;
    };
    const show = (b: ComposedSlide, x: Partial<ComposedSlide>): ComposedSlide => ({ kind: 'lesson', phase: b.phase, tag: b.tag, minutes: b.minutes, layout: 'picture', title: '', bullets: [], question: '', notes: b.notes, picture: null, ...x });
    const n = stepsOf(m);
    const build = (b: ComposedSlide, keep: boolean) =>
        show(b, {
            title: keep ? b.title : talk ? 'The ' + m.name : 'Build it: ' + m.name,
            demo: { kind: 'model', id: m.id, mode: 'build' },
            bullets: m.steps || m.parts.map((p) => p.name + ': ' + p.job),
            bulletAt: Array.from({ length: n }, (_, i) => i + 1),
            notes: note(b.notes, ...(keep ? b.bullets : []), talk ? 'Click once for each part and say what it does.' : 'ASK before each click: What comes next? What does it do? Then click once for each part.'),
        });
    const quiz = (b: ComposedSlide, keep: boolean) =>
        show(b, {
            title: 'Name the parts',
            minutes: keep ? b.minutes : undefined,
            demo: { kind: 'model', id: m.id, mode: 'quiz' },
            question: 'Write the name of each part in your notebook.',
            bullets: m.parts.map((p) => p.name),
            notes: note(...(keep ? [b.notes, ...b.bullets] : []), 'WE DO. Give learners 1 minute to write BEFORE you click. Call one learner to point to each number. One click for each answer.'),
        });
    const check = (b: ComposedSlide) =>
        show(b, {
            title: 'Check your model',
            minutes: undefined,
            demo: { kind: 'model', id: m.id, mode: 'show' },
            bullets: ['Compare this with your work.', 'Do you have all ' + m.parts.length + ' parts?', 'Is each part in the right place?', 'Fix your model if it looks different.'],
            notes: 'Show this only after the groups finish. Let them correct their own work.',
        });

    const workAt = talk ? -1 : slides.findIndex(isWork);
    const before = (i: number) => workAt < 0 || i < workAt;
    const lists = slides.flatMap((s, i) => (listing(s) && onePart(s) < 0 ? [i] : []));
    const firstPart = slides.findIndex((s) => onePart(s) >= 0);
    // Where the model is built: on the first slide that lists its parts; else before the first slide about one part, before
    // the activity, or after the first slide that speaks of it.
    const buildAt = lists.length && (firstPart < 0 || lists[0] < firstPart) ? lists[0] : -1;
    const topic = new RegExp(m.name.split(' (')[0].replace(/^(?:layers of the |simple |transverse )/, ''), 'i');
    const about = slides.findIndex((s) => s.kind !== 'title' && !isGoal(s) && (topic.test(textOf(s)) || named(m, textOf(s)) >= 2));
    const insertAt = buildAt >= 0 ? -1 : firstPart >= 0 ? firstPart : workAt >= 0 ? workAt : about >= 0 ? about + 1 : -1;
    if (buildAt < 0 && insertAt < 0) return slides;
    const from = buildAt >= 0 ? buildAt : insertAt;
    const canQuiz = m.parts.length >= 3 && !talk;
    // The last slide before the activity that lists the parts again becomes the practice; else the practice follows.
    const again = lists.filter((i) => i > from && before(i));
    const quizAt = canQuiz && again.length ? again[again.length - 1] : -1;
    let lastTaught = from;
    slides.forEach((s, i) => {
        if (i > from && before(i) && onePart(s) >= 0) lastTaught = i;
    });
    const out: ComposedSlide[] = [];
    let compared = false;
    slides.forEach((s, i) => {
        if (i === insertAt) out.push(build({ ...s, notes: '', minutes: undefined }, false));
        if (i === buildAt) out.push(build(s, true));
        else if (i === quizAt) out.push(quiz(s, true));
        else if (i > from && plain(s) && onePart(s) >= 0 && s.bullets.length <= 5) out.push(show(s, { title: s.title, bullets: s.bullets, demo: { kind: 'model', id: m.id, mode: 'show', part: onePart(s) } }));
        else if (i > from && !before(i) && listing(s) && (isSummary(s) || s.tag !== slides[workAt].tag) && s.bullets.length <= 5 && main && !out.some((x) => x.title === s.title)) out.push(show(s, { title: s.title, bullets: s.bullets, demo: { kind: 'model', id: m.id, mode: 'show' } }));
        else out.push(s);
        if (canQuiz && quizAt < 0 && i === (insertAt >= 0 && lastTaught === from ? from : lastTaught)) {
            // (A slide put in before slide i: the practice comes right after it, before slide i when i is the activity.)
            if (insertAt === i && i === workAt) out.splice(out.length - 1, 0, quiz({ ...s, notes: '' }, false));
            else out.push(quiz({ ...s, notes: '' }, false));
        }
        // After the activity (and its own reminders): the finished model to compare with.
        if (workAt >= 0 && !compared && i >= workAt && !(slides[i + 1] && slides[i + 1].tag === s.tag && plain(slides[i + 1]) && !isSummary(slides[i + 1])) && main) {
            compared = true;
            out.push(check(s));
        }
    });
    // A student's report shows the model; the practice and the pages to print are for a class.
    if (talk) return out;
    // Base pairs: practice in completing a strand, worked out by the app.
    if (m.id === 'dna') {
        const at = out.findIndex((s) => s.demo && s.demo.kind === 'model' && s.demo.id === 'dna' && s.demo.mode === 'quiz');
        const b = out[at >= 0 ? at : out.length - 1];
        const p = modelOf('pairs:GATTCA')!;
        out.splice((at >= 0 ? at : out.length - 1) + 1, 0, show(b, { title: 'Complete the other strand', minutes: undefined, demo: { kind: 'model', id: p.id, mode: 'build' }, bullets: p.steps!, bulletAt: p.steps!.map((_, i) => i + 1), notes: 'WE DO. Learners copy the left strand (G, A, T, T, C, A) and write its partner BEFORE you click. One click for each base.' }));
    }
    const last = out[out.length - 1];
    const page = { ...last, tag: 'For the teacher', notes: '' } as ComposedSlide;
    out.push(
        show(page, { title: 'To print: label the ' + m.name, demo: { kind: 'model', id: m.id, mode: 'blank' }, hidden: true, notes: 'This slide does not show during the lesson. In PowerPoint: File, Print, choose this slide only.' }),
        show(page, { title: 'Answer key: ' + m.name, demo: { kind: 'model', id: m.id, mode: 'show' }, bullets: m.parts.map((p, i) => i + 1 + ': ' + p.name), hidden: true, notes: 'For the teacher. This slide does not show during the lesson.' }),
    );
    return out;
}


// ---------- Other things with parts: a free labeled diagram ----------

const SHAPED = /\bparts?\b|structure|\blayers?\b|anatomy|\bsystem\b|\bcycle\b|diagram|cross[- ]?section|\bhow\b.*\bworks?\b|\bstages\b|\borgans?\b|\bprocess\b/i;
const VAGUE = /^(?:key |important |new )?(?:terms?|words?(?: to know)?|vocabulary|concepts?|ideas?|facts?|parts|structure|summary|review|discussion|main parts)\b(?! of )/i;
/** "The Parts of a Flower: What They Do" → "flower parts". */
function subjectOfTitle(t: string): string {
    const s = t.split(/[:–—?!]|\band (?:its|their|how|what)\b/)[0].trim();
    const parts = /\b(?:main |basic |major |different )*(?:parts?|structures?|layers?|organs?|stages?) of (?:an? |the )?(.+)$/i.exec(s);
    if (parts) return parts[1].trim() + ' ' + (/(layers|stages|structure)/i.exec(s) || ['parts'])[0].toLowerCase();
    const how = /^how (?:does |do )?(?:an? |the )?(.+?) works?$/i.exec(s);
    if (how) return how[1].trim();
    return s.replace(/^(?:the|an?|our|inside|understanding|exploring|what is|meet) (?:the |an? )?/i, '').trim();
}

export interface DiagramWish {
    slide: FreeSlide;
    search: string;
    subject: string;
}
/** The slides (at most two) that speak of parts, a structure or a process and would be clearer with a labeled diagram. */
export function diagramWishes(fd: FreeDeck): DiagramWish[] {
    // Only where a drawing of the thing is the same everywhere (not a government or a society, which differ by country).
    const science = /scien|biolog|chemis|physic|earth|health|agham|anatom|nurs|medic/i.test(fd.subject) && !/social/i.test(fd.subject);
    if (!science && !/\btle\b|\bepp\b|technology|livelihood|agri|home econ|industrial|\bict\b|\bpe\b|mapeh/i.test(fd.subject)) return [];
    const out: DiagramWish[] = [];
    for (const x of fd.slides) {
        if (out.length >= 2) break;
        if (x.question || x.answer || !(x.layout === 'terms' || x.layout === 'bullets' || x.layout === 'picture' || x.layout === 'steps') || x.bullets.length < 2 || /target|objective|goals?\b|activity|routine|homework|exit|quiz|summary|assign/i.test(x.title)) continue;
        if (!(SHAPED.test(x.title) || (science && x.layout === 'terms' && x.bullets.length >= 3))) continue;
        const what = VAGUE.test(x.title) ? subjectOfTitle(fd.title) : subjectOfTitle(x.title);
        const search = (what.length >= 4 ? what : x.pictureSearch).split(/\s+/).slice(0, 5).join(' ');
        if (!search || out.some((o) => o.search === search)) continue;
        const labels = x.bullets.map((b) => b.split(':')[0]).filter((b) => b.length <= 28).slice(0, 6).join(', ');
        out.push({ slide: x, search, subject: ('a clear, correct diagram of ' + what + ' with readable English labels' + (labels ? ' (such as ' + labels + ')' : '') + '; a drawing for school, not a photo, a table, a flow chart of text, or an old engraving').slice(0, 300) });
    }
    return out;
}
