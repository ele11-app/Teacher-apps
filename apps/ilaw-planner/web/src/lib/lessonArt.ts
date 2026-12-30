// The lesson's own pictures for its PowerPoint: the topic drawn by Gemini in the chosen design's style (a paid Gemini
// key draws; Google's free tier cannot). Drawn once per lesson, session and design, then kept on this phone.
import { post } from './api';
import { creditState } from './credits';
import type { DesignId } from './designs';

export interface LessonArt {
    /** The cover picture (16:9; the left side calm for the title). */
    cover?: string;
    /** A wide scene (about 21:9) behind the slides as they move. */
    wide?: string;
    /** Windows of the wide scene (16:9), one after another for the part title slides. */
    parts?: string[];
}

const DB = 'ilaw-art';
const STORE = 'art';

function openDb(): Promise<IDBDatabase | null> {
    return new Promise((res) => {
        try {
            if (typeof indexedDB === 'undefined') return res(null);
            const r = indexedDB.open(DB, 1);
            r.onupgradeneeded = () => {
                if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
            };
            r.onsuccess = () => res(r.result);
            r.onerror = () => res(null);
        } catch {
            res(null);
        }
    });
}
async function getArt(key: string): Promise<string> {
    const db = await openDb();
    if (!db) return '';
    return new Promise((res) => {
        try {
            const q = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
            q.onsuccess = () => res(typeof q.result === 'string' ? q.result : '');
            q.onerror = () => res('');
        } catch {
            res('');
        }
    });
}
async function putArt(key: string, value: string): Promise<void> {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((res) => {
        try {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(value, key);
            tx.oncomplete = () => res();
            tx.onerror = () => res();
        } catch {
            res();
        }
    });
}

function load(url: string): Promise<HTMLImageElement | null> {
    return new Promise((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = url;
    });
}

/** The picture as a JPEG, at most `max` pixels wide, cut to the shape w:h from the left share `at` (0..1) of the rest. */
async function cut(url: string, max: number, shape?: number, at = 0.5): Promise<string> {
    if (typeof document === 'undefined') return url;
    const im = await load(url);
    if (!im) return '';
    let sw = im.naturalWidth;
    let sh = im.naturalHeight;
    let sx = 0;
    let sy = 0;
    if (shape) {
        if (sw / sh > shape) {
            const w = sh * shape;
            sx = (sw - w) * at;
            sw = w;
        } else {
            const h = sw / shape;
            sy = (sh - h) / 2;
            sh = h;
        }
    }
    const k = Math.min(1, max / sw);
    const c = document.createElement('canvas');
    c.width = Math.round(sw * k);
    c.height = Math.round(sh * k);
    const g = c.getContext('2d');
    if (!g) return url;
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
}

/**
 * The lesson's pictures for its PowerPoint. Never fails: a picture that cannot be drawn (no key, a free key, offline)
 * is left out, and the deck uses the lesson's photo instead.
 */
export async function lessonArt(o: { design: DesignId; title: string; subject: string; grade: string; session?: number }): Promise<LessonArt> {
    if (typeof document === 'undefined' || !o.title.trim()) return {};
    const base = [o.design, o.title.trim().toLowerCase(), o.subject.trim().toLowerCase(), o.grade.trim().toLowerCase(), o.session || 0].join('|');
    const one = async (kind: 'cover' | 'wide'): Promise<string> => {
        const key = base + '|' + kind;
        const kept = await getArt(key);
        if (kept) return kept;
        try {
            const r = await post<{ image?: string }>('/api/deck/art', { design: o.design, title: o.title, subject: o.subject, grade: o.grade, kind });
            if (!r || !r.image) return '';
            const small = await cut(r.image, kind === 'wide' ? 1600 : 1600, kind === 'wide' ? 0 : 16 / 9);
            if (small) await putArt(key, small);
            return small;
        } catch {
            return '';
        }
    };
    // With credits, the admin decides how many pictures the AI draws for a PowerPoint (they cost much more than text).
    const credit = creditState();
    const most = credit ? credit.art : 2;
    const [cover, wide] = await Promise.all([most >= 1 ? one('cover') : '', most >= 2 ? one('wide') : '']);
    const out: LessonArt = {};
    if (cover) out.cover = cover;
    if (wide) {
        out.wide = wide;
        out.parts = (await Promise.all([0, 0.35, 0.7, 1, 0.15, 0.55, 0.85].map((at) => cut(wide, 1600, 16 / 9, at)))).filter(Boolean);
    }
    return out;
}
