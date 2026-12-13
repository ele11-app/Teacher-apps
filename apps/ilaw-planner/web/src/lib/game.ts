// The interactive group activity of a session: read what the AI wrote, check every task with the
// activity kit (the same code Classroom Quiz runs), and package it for Classroom Quiz.
import { AK } from './activityKit';
import type { ActivityItem } from './activityKit';
import { diagramLabelBoxes, diagramPng, isPhilippineGrid } from './diagram';
import type { DiagramSpec } from './diagram';
import type { GameResults, GroupActivity, MediaWant, SessionMaterials } from '../types';
import { savePicture } from './pictures';
import { loadPlans, newId, savePlan } from './storage';

const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max = 600): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const strs = (v: unknown, max = 600): string[] => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean) : []);

/** What a session's materials give the AI to build the activity from. */
export function gameSource(k: number, use: 'main' | 'assessment', focus: string, objectives: string[], mats: SessionMaterials | null) {
    const dg = mats && mats.visualAid.diagram;
    const stages = dg && (dg.kind === 'cycle' || dg.kind === 'flow') ? dg.items.map((x) => x.label).filter(Boolean) : [];
    return {
        session: k,
        use,
        focus,
        objectives,
        keyConcepts: mats ? mats.teacherNotes.keyConcepts : [],
        workedExamples: mats ? mats.teacherNotes.workedExamples : [],
        keyTerms: mats ? mats.reading.keyTerms.map((t) => t.term + ': ' + t.meaning) : [],
        reading: mats ? mats.reading.text.slice(0, 2500) : '',
        activityTitle: mats ? mats.activitySheet.title : '',
        activitySteps: mats ? mats.activitySheet.instructions : [],
        activityTasks: mats ? mats.activitySheet.tasks : [],
        activityTable: mats ? [mats.activitySheet.tableHeaders.join(' | '), ...mats.activitySheet.tableRows.map((r) => r.cells.join(' | '))].filter((x) => x.trim()) : [],
        answerKey: mats ? mats.activitySheet.answerKey : [],
        visual: mats ? [mats.visualAid.title, mats.visualAid.picture && mats.visualAid.picture.caption ? 'picture: ' + mats.visualAid.picture.caption : ''].filter(Boolean).join(' - ') : '',
        diagramStages: stages.length >= 3 ? stages : [],
        activityMap: mapText(mats),
    };
}

/** The activity sheet's latitude/longitude map in words: its range, and the correct points with their labels and joins. */
function mapText(mats: SessionMaterials | null): string {
    const g = mats && mats.activitySheet.answerGrid;
    if (!g || !isPhilippineGrid(g)) return '';
    const key = mats!.activitySheet.answerGridKey;
    const pts = key ? key.points.map((p) => (p.label ? p.label + ' ' : '') + '(' + p.y + '°N, ' + p.x + '°E)').join(', ') : '';
    return 'longitude ' + g.xMin + ' to ' + g.xMax + '°E, latitude ' + g.yMin + ' to ' + g.yMax + '°N' + (pts ? '; the correct points: ' + pts + (key && key.shape.length ? (key.shapeClosed ? ' (joined as a closed shape' : ' (joined as a path') + (key.shapeLabel ? ': ' + key.shapeLabel : '') + ')' : '') : '');
}

/** "Label the diagram": the visual aid's diagram drawn without its stage names, which the groups drag back. */
async function diagramItem(raw: Record<string, unknown>, dg: DiagramSpec): Promise<Record<string, unknown> | null> {
    const boxes = diagramLabelBoxes(dg);
    if (boxes.length < 3) return null;
    // the boxes are drawn empty; each box shows its stage's description as the clue until a name is dropped on it
    const blank = { ...dg, items: dg.items.map(() => ({ label: ' ', detail: '' })) };
    const img = await diagramPng(blank);
    // kept in the phone's picture store, like the other pictures of the plan
    const id = newId();
    const src = (await savePicture(id, img.dataUrl)) ? 'idb:' + id : img.dataUrl;
    return {
        type: 'place',
        text: str(raw.prompt, 600) || 'Drag each name to its place in the diagram.',
        points: boxes.length,
        hint: str(raw.hint, 400),
        explain: str(raw.explain, 900),
        scene: { image: src, ratio: img.width / img.height },
        zones: boxes.map((b) => ({ name: b.label, x: b.x, y: b.y, w: b.w, h: b.h, hint: b.detail })),
        tokens: boxes.map((b) => ({ text: b.label, zones: [b.label], why: b.detail ? b.label + ': ' + b.detail : '' })),
    };
}

/**
 * Group activities made before version 1.0.34 printed each stage's description small inside the diagram's
 * boxes, where the dropped names covered it. Such tasks are drawn again the new way: empty boxes, and the
 * descriptions as large numbered clues under the picture. Boxes and cards keep their ids, so answers
 * already given still count. Null when nothing needed it.
 */
export async function upgradeDiagramItems(g: GroupActivity, mats: SessionMaterials | null): Promise<GroupActivity | null> {
    const dg = mats && mats.visualAid.diagram ? mats.visualAid.diagram : null;
    if (!dg) return null;
    const labels = diagramLabelBoxes(dg).map((b) => b.label);
    if (labels.length < 3) return null;
    let changed = false;
    const items: ActivityItem[] = [];
    for (const it of g.items) {
        const x = it as unknown as Record<string, unknown>;
        const zones = (Array.isArray(x.zones) ? x.zones : []) as Record<string, unknown>[];
        const tokens = (Array.isArray(x.tokens) ? x.tokens : []) as Record<string, unknown>[];
        const scene = o(x.scene);
        const old =
            x.type === 'place' &&
            typeof scene.image === 'string' &&
            zones.length === labels.length &&
            zones.every((z) => !z.hint && labels.includes(String(z.name)));
        if (!old) {
            items.push(it);
            continue;
        }
        let fresh: Record<string, unknown> | null = null;
        try {
            fresh = await diagramItem({ prompt: x.text, hint: x.hint, explain: x.explain }, dg);
        } catch {
            fresh = null;
        }
        if (!fresh) {
            items.push(it);
            continue;
        }
        const zoneId = new Map(zones.map((z) => [String(z.name), z.id]));
        const tokenId = new Map(tokens.map((t) => [String(t.text), t.id]));
        fresh.id = x.id;
        fresh.points = x.points;
        fresh.zones = (fresh.zones as Record<string, unknown>[]).map((z) => ({ ...z, id: zoneId.get(String(z.name)) }));
        fresh.tokens = (fresh.tokens as Record<string, unknown>[]).map((t) => ({ ...t, id: tokenId.get(String(t.text)) }));
        const item = AK.normalize(fresh, []);
        if (!item) {
            items.push(it);
            continue;
        }
        items.push(item);
        changed = true;
    }
    return changed ? { ...g, items } : null;
}

// ---------- map tasks made by the app from Activity Sheet C's coordinates ----------

interface MapPoint {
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
        for (const r of as.tableRows) {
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

const degText = (p: MapPoint) => {
    const lat = Math.abs(p.y) + '°' + (p.y < 0 ? 'S' : 'N');
    const lon = Math.abs(p.x > 180 ? p.x - 360 : p.x) + '°' + ((p.x > 180 ? p.x - 360 : p.x) < 0 ? 'W' : 'E');
    return lat + ', ' + lon;
};

/** The map tasks for Activity Sheet C's points: one for the shape (tap its corners in order), one for the other positions. */
export function mapTasks(mats: SessionMaterials | null, fil: boolean): ActivityItem[] {
    const m = sheetMapPoints(mats);
    if (!m) return [];
    const axes = {
        x: { label: fil ? 'Longhitud' : 'Longitude', unit: '°E', min: m.range.x0, max: m.range.x1, step: 5 },
        y: { label: fil ? 'Latitud' : 'Latitude', unit: '°N', min: m.range.y0, max: m.range.y1, step: 5 },
    };
    const out: ActivityItem[] = [];
    const list = (ps: MapPoint[]) => ps.map((p) => p.label + ' (' + degText(p) + ')').join(', ');
    if (m.shape.length >= 3) {
        const name = m.shapeName || (fil ? 'hugis' : 'shape');
        const raw = {
            type: 'plot',
            map: 'geo',
            join: m.closed ? 'closed' : 'path',
            text: fil
                ? 'I-tap sa mapa ang mga sulok ng ' + name + ' ayon sa pagkakasunod: ' + list(m.shape) + '. Pagkatapos, pindutin ang Connect para pagdugtungin ang mga ito.'
                : 'Tap the corners of the ' + name + ' on the map, in order: ' + list(m.shape) + '. Then press Connect to join them into the ' + (m.shapeName ? m.shapeName + ' boundary' : 'shape') + '.',
            points: Math.min(4, Math.max(2, Math.round(m.shape.length / 2))),
            hint: fil ? 'Hanapin muna ang longhitud sa itaas o ibaba, saka ang latitud sa gilid. Mag-zoom para tumpak.' : 'Find the longitude along the top or bottom first, then the latitude along the side. Zoom in to tap exactly on the crossing.',
            explain: fil ? 'Ang mga sulok ay nasa eksaktong tagpuan ng mga linya ng latitud at longhitud.' : 'Each corner is exactly where its latitude and longitude lines cross.',
            ...axes,
            marks: m.shape.map((p) => ({ x: p.x, y: p.y, label: p.label })),
        };
        const it = AK.normalize(raw, []);
        if (it) out.push(it);
    }
    if (m.others.length >= 1) {
        const raw = {
            type: 'plot',
            map: 'geo',
            join: 'none',
            text: fil ? 'I-plot sa mapa ang mga posisyon: ' + list(m.others) + '.' : 'Plot these positions on the map: ' + list(m.others) + '.',
            points: Math.min(3, Math.max(1, m.others.length)),
            hint: fil ? 'Mag-zoom at i-tap kung saan nagtatagpo ang latitud at longhitud.' : 'Zoom in and tap where the latitude and the longitude meet.',
            explain: fil ? 'Ang bawat posisyon ay nasa tagpuan ng latitud at longhitud nito.' : 'Each position is where its latitude and longitude meet.',
            ...axes,
            marks: m.others.map((p) => ({ x: p.x, y: p.y, label: p.label })),
        };
        const it = AK.normalize(raw, []);
        if (it) out.push(it);
    }
    return out;
}

/**
 * A phone activity always has Activity Sheet C's map tasks when the sheet has points to plot: they go right after the
 * first task (the warm-up), replacing nothing the AI made except what would make the activity too long (at most 6 tasks).
 * Returns null when nothing changes.
 */
export function withMapTasks(items: ActivityItem[], mats: SessionMaterials | null, fil: boolean): ActivityItem[] | null {
    const isMap = (it: ActivityItem) => (it as unknown as Record<string, unknown>).type === 'plot' && !!(it as unknown as Record<string, unknown>).geo;
    if (items.some(isMap)) return null;
    const add = mapTasks(mats, fil);
    if (!add.length) return null;
    const rest = items.slice(1);
    const keep = Math.max(1, 6 - 1 - add.length);
    return [...items.slice(0, 1), ...add, ...rest.slice(0, keep)];
}

/** A saved phone activity made before map tasks: the map tasks added (null when nothing changes). */
export function upgradeMapTasks(g: GroupActivity, mats: SessionMaterials | null, fil: boolean): GroupActivity | null {
    const items = withMapTasks(g.items, mats, fil);
    return items ? { ...g, items } : null;
}

/** The AI's task in the activity kit's words. */
function toKit(r: Record<string, unknown>): Record<string, unknown> {
    const t = str(r.type, 12);
    const x: Record<string, unknown> = {
        type: t,
        text: str(r.prompt, 1200),
        points: r.points,
        hint: r.hint,
        explain: r.explain,
    };
    if (r.table) x.table = r.table;
    if (t === 'mc' || t === 'tf' || t === 'short') Object.assign(x, { choices: r.choices, answer: r.answer, choiceWhy: r.choiceWhy });
    if (t === 'order') x.items = r.steps;
    if (t === 'sort') Object.assign(x, { groups: r.groups, cards: r.cards });
    if (t === 'match') Object.assign(x, { pairs: r.pairs, extras: r.extras });
    if (t === 'place' || t === 'tap') {
        // the AI draws on a square 100 x 100 grid
        x.scene = { ...o(r.scene), ratio: 1, image: undefined };
        Object.assign(x, { zones: r.zones, tokens: r.tokens, multi: r.multi, targets: r.targets, why: r.why });
    }
    if (t === 'slider') Object.assign(x, { vars: r.vars, outputs: r.outputs, goal: r.goal, view: r.view });
    if (t === 'build') Object.assign(x, { parts: r.parts, readouts: r.readouts, max: r.max, why: r.why });
    if (t === 'plot') Object.assign(x, { x: r.xAxis, y: r.numberLine ? null : r.yAxis, numberLine: r.numberLine, marks: r.marks, line: r.line, map: r.map === 'geo' ? 'geo' : undefined, join: r.join, why: r.why });
    return x;
}

/** A checked group activity, or an error saying what was wrong. Tasks the kit cannot use are left out. */
export async function normalizeGame(raw: unknown, k: number, use: 'main' | 'assessment', mats: SessionMaterials | null, fil = false): Promise<GroupActivity> {
    const r = o(raw);
    const problems: string[] = [];
    const items: ActivityItem[] = [];
    const wants: MediaWant[] = [];
    const dg = mats && mats.visualAid.diagram ? mats.visualAid.diagram : null;
    for (const it of Array.isArray(r.items) ? r.items.slice(0, 10) : []) {
        const ri = o(it);
        let x: Record<string, unknown> | null = toKit(ri);
        if (ri.type === 'diagram') {
            try {
                x = dg ? await diagramItem(ri, dg) : null;
            } catch {
                x = null;
            }
            if (!x) continue;
        }
        const p: string[] = [];
        const item = AK.normalize(x, p);
        if (item) {
            items.push(item);
            wants.push(...wantsOf(ri, item, wants.some((w) => w.kind === 'video')));
        } else problems.push((str(ri.prompt, 50) || String(ri.type)) + ': ' + p.join(', '));
    }
    // Activity Sheet C's points are always on the phones as map tasks (made by the app, not left to the AI).
    const withMaps = withMapTasks(items, mats, fil);
    if (withMaps) items.splice(0, items.length, ...withMaps);
    if (items.length < 3) throw new Error('The group activity came back with too few usable tasks' + (problems.length ? ' (' + problems.slice(0, 3).join('; ') + ')' : '') + '. Please retry.');
    const minutes = Math.round(Number(r.minutes));
    return {
        id: newId(),
        session: k,
        title: str(r.title, 120) || 'Group Challenge',
        use,
        minutes: Number.isFinite(minutes) ? Math.max(3, Math.min(40, minutes)) : 10,
        goal: str(r.goal, 600),
        intro: str(r.intro, 800),
        items,
        reportOut: strs(r.reportOut, 300).slice(0, 4),
        made: Date.now(),
        wants: wants.slice(0, 8),
    };
}

/** The real photos and clip the AI asked for on one task. */
function wantsOf(raw: Record<string, unknown>, item: ActivityItem, hasVideo: boolean): MediaWant[] {
    const out: MediaWant[] = [];
    const ask = (v: unknown) => {
        const x = o(v);
        const subject = str(x.subject, 300);
        return subject ? { subject, search: str(x.search, 100) || subject.slice(0, 60) } : null;
    };
    const photo = ask(raw.photo);
    if (photo && item.type === 'place' && !(item.scene as Record<string, unknown>).image) {
        const parts = ((item.zones as { name: string }[]) || []).map((z) => z.name).filter(Boolean);
        if (parts.length >= 2) out.push({ item: item.id, kind: 'photo', ...photo, parts });
    }
    if (photo && item.type === 'tap') {
        const parts = strs(raw.tapParts, 80);
        if (parts.length) out.push({ item: item.id, kind: 'photo', ...photo, parts });
    }
    const video = ask(raw.video);
    if (video && !hasVideo) out.push({ item: item.id, kind: 'video', ...video });
    else {
        const picture = ask(raw.picture);
        if (picture && item.type !== 'place' && item.type !== 'tap') out.push({ item: item.id, kind: 'picture', ...picture });
    }
    return out;
}

/** Ids of the pictures and clips of an activity kept in the phone's picture store ("idb:<id>"). */
export function gameMediaIds(g: GroupActivity | null | undefined): string[] {
    if (!g) return [];
    return Array.from(new Set((JSON.stringify(g.items).match(/idb:[a-z0-9]+/g) || []).map((x) => x.slice(4))));
}

/** The activity with its stored pictures and clips put back in (for previews, printing and Classroom Quiz). */
export async function resolveGame(g: GroupActivity): Promise<GroupActivity> {
    const ids = gameMediaIds(g);
    if (!ids.length) return g;
    const { loadPictures } = await import('./pictures');
    const found = await loadPictures(ids);
    const fix = (v: unknown): unknown => {
        if (typeof v === 'string' && v.startsWith('idb:')) return found[v.slice(4)] || '';
        if (Array.isArray(v)) return v.map(fix);
        if (v && typeof v === 'object') {
            const out: Record<string, unknown> = {};
            for (const [k, x] of Object.entries(v)) out[k] = fix(x);
            // a picture or clip that is no longer stored is left out
            if ('src' in out && out.src === '') return undefined;
            return out;
        }
        return v;
    };
    return { ...g, items: g.items.map((it) => fix(it) as ActivityItem) };
}

/** What the lesson flow and the formative check need to know about the activity. */
export function gameSummary(g: GroupActivity) {
    return {
        title: g.title,
        use: g.use,
        minutes: g.minutes,
        tasks: g.items.map((it) => '[' + ((AK.TYPES[it.type] || { name: it.type }).name) + '] ' + it.text.slice(0, 180)),
    };
}

/** The file Classroom Quiz imports (sent straight to it on Android, or saved and imported there). */
export function quizPackage(g: GroupActivity, lessonTitle: string): string {
    return JSON.stringify({
        kind: 'classroom-quiz-activity',
        app: 'ilaw',
        version: 1,
        activities: [
            {
                title: (lessonTitle ? lessonTitle + ' · S' + g.session + ': ' : '') + g.title,
                instructions: g.intro,
                minutes: g.minutes,
                source: { app: 'ilaw', gameId: g.id, session: g.session, lesson: lessonTitle },
                questions: g.items,
            },
        ],
    });
}

export const QUIZ_APP = 'app.teacherapps.classroomquiz';

/** Sends the activity to Classroom Quiz on this phone; false when it must be imported from a file instead. */
export async function sendToQuiz(stored: GroupActivity, lessonTitle: string): Promise<boolean> {
    const g = await resolveGame(stored);
    const bridge = (window as unknown as { AndroidBridge?: { sendToApp?: (a: string, b: string, c: string, d: string) => string } }).AndroidBridge;
    const name = 'ILAW group activity - ' + g.title.replace(/[^\w\s.-]/g, '').slice(0, 50) + '.json';
    if (bridge && bridge.sendToApp) {
        try {
            if (bridge.sendToApp(QUIZ_APP, name, 'application/json', quizPackage(g, lessonTitle)) === 'ok') return true;
        } catch {
            // fall back to the file
        }
    }
    const blob = new Blob([quizPackage(g, lessonTitle)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return false;
}

/** Classroom Quiz's results file, or null when the text is something else. */
export function readResults(text: string): { gameId: string; results: GameResults } | null {
    let d: Record<string, unknown>;
    try {
        d = o(JSON.parse(text));
    } catch {
        return null;
    }
    if (d.kind !== 'classroom-quiz-results') return null;
    const act = o(d.activity);
    const src = o(act.source);
    const gameId = str(src.gameId, 60);
    if (!gameId) return null;
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    return {
        gameId,
        results: {
            at: Date.now(),
            className: str(d.className, 120),
            groups: (Array.isArray(d.groups) ? d.groups : []).map((g) => {
                const x = o(g);
                return { name: str(x.name, 60), members: strs(x.members, 80), score: num(x.score) || 0, max: num(x.max) || 0 };
            }),
            items: (Array.isArray(d.items) ? d.items : []).map((i) => {
                const x = o(i);
                return { id: str(x.id, 40), text: str(x.text, 300), type: str(x.type, 12), points: num(x.points) || 0, percentCorrect: num(x.percentCorrect), average: num(x.average) };
            }),
            students: Array.isArray(d.students) ? d.students.length : 0,
        },
    };
}

/** One line for the Reflections part of the plan, e.g. "Eagles 18/20 · Owls 15/20 ... Least correct: task 3 (25%)". */
export function resultsLine(r: GameResults): string {
    const groups = r.groups
        .slice()
        .sort((a, b) => b.score - a.score)
        .map((g) => g.name + ' ' + g.score + '/' + g.max)
        .join(' · ');
    const weak = r.items
        .map((it, i) => ({ n: i + 1, p: it.percentCorrect }))
        .filter((x) => x.p !== null && (x.p as number) < 50)
        .map((x) => 'task ' + x.n + ' (' + x.p + '% correct)');
    return (groups || 'No group submitted') + (weak.length ? '. Reteach: ' + weak.join(', ') + '.' : '.');
}

const ROLE_CARDS = [
    ['📱', 'Phone handler', 'Holds the phone and taps the answers the group agrees on.'],
    ['📖', 'Reader', 'Reads each task aloud to the group.'],
    ['✅', 'Checker', 'Makes sure everyone agrees before the group moves on.'],
    ['✍️', 'Recorder', "Writes the group's answers on paper."],
    ['🎤', 'Reporter', "Explains the group's answers to the class at the end."],
];

/** The paper version (for when a phone or the hotspot fails), the role cards and the answer key, ready to print. */
export function paperHtml(g: GroupActivity, lessonTitle: string, groups = 6): string {
    // the paper version needs resolved pictures (see resolveGame)
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
    const head =
        '<div class="gp-head"><div class="gp-kicker">' + esc(lessonTitle) + ' · Session ' + g.session + '</div><h1>👥 ' + esc(g.title) + '</h1>' +
        '<p>Group: ________________ &nbsp; Members: __________________________________________</p>' +
        (g.intro ? '<p class="gp-intro">' + esc(g.intro) + '</p>' : '') + '</div>';
    const tasks = g.items.map((it, i) => '<div class="gp-task">' + AK.printHtml(it, { number: i + 1 }) + '</div>').join('');
    const report = g.reportOut.length ? '<h3>Report-out</h3><ol>' + g.reportOut.map((q) => '<li>' + esc(q) + '<div class="ak-line"></div></li>').join('') + '</ol>' : '';
    const cards =
        '<div class="gp-page"><h2>Role cards</h2><p class="gp-note">Cut out one set for each group. Roles change every session.</p><div class="gp-cards">' +
        Array.from({ length: groups }, () => ROLE_CARDS.map((r) => '<div class="gp-card"><div class="gp-ico">' + r[0] + '</div><b>' + r[1] + '</b><div>' + esc(r[2]) + '</div></div>').join('')).join('') +
        '</div></div>';
    const key =
        '<div class="gp-page"><h2>Answer key · ' + esc(g.title) + '</h2><ol class="gp-key">' +
        g.items.map((it) => '<li><b>' + esc(it.text) + '</b><br>' + esc(AK.answerText(it)) + (it.explain ? '<div class="gp-why">' + esc(it.explain) + '</div>' : '') + '</li>').join('') +
        '</ol></div>';
    return '<div class="gp-paper">' + head + tasks + report + '</div>' + cards + key;
}

export const PAPER_CSS = [
    '.gp-print{font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff}',
    '.gp-print h1{font-size:22px;margin:4px 0 8px}.gp-print h2{font-size:19px;margin:0 0 8px}.gp-print h3{font-size:16px}',
    '.gp-kicker{font-size:12px;color:#555;text-transform:uppercase;letter-spacing:.04em}',
    '.gp-intro{background:#f6f4ef;border-radius:10px;padding:8px 10px}',
    '.gp-task{border-top:1px solid #ccc;padding:10px 0;break-inside:avoid}',
    '.gp-page{break-before:page;page-break-before:always;padding-top:6px}',
    '.gp-note{font-size:13px;color:#555}',
    '.gp-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}',
    '.gp-card{border:1.5px dashed #888;border-radius:10px;padding:8px;text-align:center;font-size:12.5px;break-inside:avoid}',
    '.gp-card b{display:block;font-size:15px;margin:2px 0}.gp-ico{font-size:26px}',
    '.gp-key li{margin:8px 0;break-inside:avoid}.gp-why{font-size:13px;color:#444;margin-top:2px}',
    '.gp-print .ak-scene{max-width:420px;margin-left:auto;margin-right:auto}',
    '.gp-print .ak-plot{max-width:420px}',
].join('\n');

/** Puts Classroom Quiz results into the saved plan that has the group activity; returns its title, or '' when none has it. */
export function saveResultsToPlans(gameId: string, results: GameResults): string {
    for (const p of loadPlans()) {
        const d = p.data;
        if (!d || !d.games || !d.games.some((g) => g && g.id === gameId)) continue;
        savePlan({ ...p, data: { ...d, gameResults: { ...(d.gameResults || {}), [gameId]: results } } });
        return p.title;
    }
    return '';
}

export const RESULTS_EVENT = 'ilaw-game-results';

/**
 * A results file from Classroom Quiz (sent on the phone, or chosen by the teacher): saved into its plan,
 * and announced to the open plan. Returns a message for the teacher.
 */
export function receiveResults(text: string): string {
    const r = readResults(text);
    if (!r) return 'This is not a results file from Classroom Quiz.';
    const title = saveResultsToPlans(r.gameId, r.results);
    const ev = new CustomEvent(RESULTS_EVENT, { detail: { ...r, savedIn: title } });
    window.dispatchEvent(ev);
    const handled = (ev as CustomEvent & { handled?: boolean }).handled;
    if (title || handled) return 'Classroom Quiz results saved' + (title ? ' in "' + title + '"' : '') + '. They are in the Reflections part of the plan.';
    return 'The plan with this group activity is not on this device.';
}
