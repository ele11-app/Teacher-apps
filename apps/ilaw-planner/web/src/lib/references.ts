import type { RefDoc } from '../types';

// ---------- Storage (IndexedDB: references can be large, so they stay out of localStorage) ----------

const DB_NAME = 'ilaw-references';
const STORE = 'refs';
/** Longest text kept per reference (about 150 pages of a learner's material). */
export const REF_MAX_CHARS = 300000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            try {
                const req = indexedDB.open(DB_NAME, 1);
                req.onupgradeneeded = () => {
                    if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error || new Error('Storage is not available.'));
            } catch (e) {
                reject(e);
            }
        });
        dbPromise.catch(() => {
            dbPromise = null;
        });
    }
    return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return openDb().then(
        (db) =>
            new Promise<T>((resolve, reject) => {
                const tx = db.transaction(STORE, mode);
                const req = fn(tx.objectStore(STORE));
                tx.oncomplete = () => resolve(req.result);
                tx.onerror = () => reject(tx.error || req.error || new Error('Storage error.'));
                tx.onabort = () => reject(tx.error || new Error('Storage is full.'));
            }),
    );
}

function clean(r: Partial<RefDoc>): RefDoc | null {
    if (!r || typeof r.id !== 'string' || typeof r.text !== 'string') return null;
    const rf = r.readFor && typeof r.readFor === 'object' ? r.readFor : { grade: '', area: '' };
    return {
        id: r.id,
        title: typeof r.title === 'string' ? r.title : r.fileName || 'Reference',
        fileName: typeof r.fileName === 'string' ? r.fileName : '',
        method: typeof r.method === 'string' ? r.method : '',
        pages: typeof r.pages === 'number' ? r.pages : 0,
        text: r.text,
        use: r.use !== false,
        readFor: { grade: String(rf.grade || ''), area: String(rf.area || '') },
        addedAt: typeof r.addedAt === 'number' ? r.addedAt : 0,
    };
}

/** All saved references, oldest first. */
export async function loadRefs(): Promise<RefDoc[]> {
    try {
        const all = await run<Partial<RefDoc>[]>('readonly', (s) => s.getAll() as IDBRequest<Partial<RefDoc>[]>);
        return (all || [])
            .map(clean)
            .filter((r): r is RefDoc => !!r)
            .sort((a, b) => a.addedAt - b.addedAt);
    } catch {
        return [];
    }
}

/** Saves (or replaces) one reference. False when it could not be kept on the device. */
export async function saveRef(r: RefDoc): Promise<boolean> {
    try {
        await run('readwrite', (s) => s.put(r));
        return true;
    } catch {
        return false;
    }
}

export async function deleteRef(id: string): Promise<void> {
    try {
        await run('readwrite', (s) => s.delete(id));
    } catch {
        // nothing to remove
    }
}

// ---------- Finding the parts of the references that fit a session ----------

/** A line that starts a page: "[PDF page 12]", "[Photo 2]"; in a reference that is built in, a part: "[§ Section 5.1, ...]". */
const MARK = /^\[((?:PDF page|Photo|Page) \d+|§ [^\]]+)\]\s*$/;
const PASSAGE_CHARS = 1100;

interface Passage {
    ref: number;
    order: number;
    label: string;
    text: string;
    terms: Map<string, number>;
    len: number;
}

const STOP = new Set(
    (
        'the and for are with that this from have has was were will can into their they them its how what which who when where why ' +
        'use used using each also more than then about these those there other such not but all any one two may should would could ' +
        'your you our learners learner students student lesson activity activities page pages chapter module unit quarter week ' +
        'describe explain identify discuss determine give show list write state define cite based different various following ' +
        'ang mga para ito iyon nito niya kung ano siya sila kanilang ating natin din rin lamang lang mula tungkol upang ngunit ' +
        'pero kaya dahil bawat isang ibang iba gawain aralin pahina'
    ).split(' '),
);

function tokens(text: string): string[] {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w))
        .map(stem);
}

/** A very light English stemmer so "volcanoes" matches "volcano" and "eruptions" matches "eruption". */
function stem(w: string): string {
    if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && w.endsWith('es') && /(ch|sh|x|z|s|o)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
    return w;
}

function passagesOf(r: RefDoc, refIndex: number): Passage[] {
    const out: Passage[] = [];
    let label = '';
    let buf: string[] = [];
    let size = 0;
    const flush = () => {
        const text = buf.join('\n').trim();
        if (text.length > 40) {
            const terms = new Map<string, number>();
            const tk = tokens(text);
            tk.forEach((t) => terms.set(t, (terms.get(t) || 0) + 1));
            out.push({ ref: refIndex, order: out.length, label, text, terms, len: tk.length || 1 });
        }
        buf = [];
        size = 0;
    };
    const lines = r.text.split('\n');
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li].trim();
        const m = line.match(MARK);
        if (m) {
            flush();
            label = m[1].replace(/^§ /, '');
            // A page read with OCR notes its printed page number ("Printed page: 115"): cite that page.
            for (let j = li + 1; j < lines.length && !MARK.test(lines[j].trim()); j++) {
                const pg = lines[j].match(/Printed page:\s*([^\s,;]+)/i);
                if (pg) {
                    label += ', printed page ' + pg[1];
                    break;
                }
            }
            continue;
        }
        if (/^Printed page:/i.test(line)) continue;
        if (!line) {
            // A blank line ends a paragraph: a good place to start a new passage once this one has some length.
            if (size >= 250) flush();
            continue;
        }
        if (size + line.length > PASSAGE_CHARS && size > 300) flush();
        // A very long line (no line breaks) is cut by length.
        if (line.length > PASSAGE_CHARS * 1.5) {
            for (let i = 0; i < line.length; i += PASSAGE_CHARS) {
                buf.push(line.slice(i, i + PASSAGE_CHARS));
                size += PASSAGE_CHARS;
                flush();
            }
            continue;
        }
        buf.push(line);
        size += line.length + 1;
    }
    flush();
    return out;
}

const passageCache = new Map<string, Passage[]>();

function cachedPassages(r: RefDoc, i: number): Passage[] {
    const key = r.id + ':' + r.text.length + ':' + i;
    let p = passageCache.get(key);
    if (!p) {
        p = passagesOf(r, i);
        passageCache.set(key, p);
    }
    return p;
}

/**
 * The parts of the references that best match a query (BM25 ranking), as a text block for the AI, at most `budget`
 * characters. `main` weighs fully (e.g., the session's focus and objectives); `context` weighs half (e.g., the
 * competency). Empty when nothing matches, so an unrelated reference never steers the plan.
 */
export function pickExcerpt(refs: RefDoc[], main: string, budget: number, context = ''): string {
    if (!refs.length || budget < 200) return '';
    const all = refs.flatMap((r, i) => cachedPassages(r, i));
    if (!all.length) return '';
    const weights = new Map<string, number>();
    tokens(context).forEach((t) => weights.set(t, Math.max(weights.get(t) || 0, 0.5)));
    tokens(main).forEach((t) => weights.set(t, 1));
    if (!weights.size) return '';
    const N = all.length;
    const avg = all.reduce((sum, p) => sum + p.len, 0) / N;
    const df = new Map<string, number>();
    weights.forEach((_, t) => df.set(t, all.filter((p) => p.terms.has(t)).length));
    const k1 = 1.2;
    const b = 0.75;
    const scored = all
        .map((p) => {
            let score = 0;
            let hits = 0;
            weights.forEach((w, t) => {
                const tf = p.terms.get(t) || 0;
                if (!tf) return;
                hits += 1;
                const d = df.get(t) || 0;
                const idf = Math.log(1 + (N - d + 0.5) / (d + 0.5));
                score += w * idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * p.len) / avg)));
            });
            return { p, score, hits };
        })
        // At least two different query words, so a passage is not picked for one common word.
        .filter((x) => x.score > 0 && x.hits >= Math.min(2, weights.size))
        .sort((a, b2) => b2.score - a.score);
    if (!scored.length) return '';
    // Only passages scoring at least 30% of the best one: weak matches would pull the plan off its focus.
    const floor = scored[0].score * 0.3;
    const picked: Passage[] = [];
    let used = 0;
    for (const x of scored) {
        if (x.score < floor) break;
        const cost = x.p.text.length + 60;
        if (used + cost > budget) {
            if (picked.length) continue;
            // The best passage alone is too long: shorten it.
            picked.push({ ...x.p, text: x.p.text.slice(0, budget - 80) });
            break;
        }
        picked.push(x.p);
        used += cost;
        if (picked.length >= 12) break;
    }
    picked.sort((a, b2) => a.ref - b2.ref || a.order - b2.order);
    return picked.map((p) => 'SOURCE: ' + (refs[p.ref].title.trim() || 'Reference') + (p.label ? ' — ' + p.label : '') + '\n' + p.text).join('\n\n');
}

/** "Science 8 LM" from "Science 8 LM.pdf". */
export function titleFromFile(name: string): string {
    return name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim() || 'Reference';
}
