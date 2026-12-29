// PanindutAi's library: every PowerPoint the app makes, kept on the device, sorted by subject and term, in folders the
// teacher makes. The files are large (photos), so they live in IndexedDB: the list (small) in one store, the files in
// another, so the list opens fast. Folders are small and live in the same database.
import { newId } from './storage';

const DB_NAME = 'ilaw-decks';
const META = 'meta';
const FILES = 'files';
const FOLDERS = 'folders';
export const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export interface DeckEntry {
    id: string;
    /** The file name, e.g. "ILAW - Tracking Typhoons - Session 1.pptx". */
    name: string;
    subjectKey: string;
    subject: string;
    /** "1", "2", "3" ... or "none". */
    termKey: string;
    grade: string;
    /** The folder it is in ('' = none: straight in its term). */
    folderId: string;
    planId: string;
    planTitle: string;
    session: number;
    design: string;
    slides: number;
    size: number;
    madeAt: number;
}

export interface DeckFolder {
    id: string;
    name: string;
    subjectKey: string;
    subject: string;
    termKey: string;
    madeAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            try {
                const req = indexedDB.open(DB_NAME, 1);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    for (const s of [META, FILES, FOLDERS]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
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

/** One transaction over the given stores; resolves when it is written. */
function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (s: Record<string, IDBObjectStore>) => IDBRequest<T> | void): Promise<T> {
    return openDb().then(
        (db) =>
            new Promise<T>((resolve, reject) => {
                const t = db.transaction(stores, mode);
                const map: Record<string, IDBObjectStore> = {};
                stores.forEach((s) => (map[s] = t.objectStore(s)));
                const req = fn(map);
                t.oncomplete = () => resolve(req ? req.result : (undefined as T));
                t.onerror = () => reject(t.error || new Error('Storage error.'));
                t.onabort = () => reject(t.error || new Error('The storage on this device is full.'));
            }),
    );
}

/** Tells the screens that the library changed (another screen saved a PowerPoint). */
export const DECKS_EVENT = 'ilaw-decks-changed';
const changed = () => {
    try {
        window.dispatchEvent(new Event(DECKS_EVENT));
    } catch {
        // no window (tests)
    }
};

export async function listDecks(): Promise<DeckEntry[]> {
    try {
        const all = await tx<DeckEntry[]>([META], 'readonly', (s) => s[META].getAll() as IDBRequest<DeckEntry[]>);
        return (all || []).sort((a, b) => b.madeAt - a.madeAt);
    } catch {
        return [];
    }
}

export async function listFolders(): Promise<DeckFolder[]> {
    try {
        const all = await tx<DeckFolder[]>([FOLDERS], 'readonly', (s) => s[FOLDERS].getAll() as IDBRequest<DeckFolder[]>);
        return (all || []).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
        return [];
    }
}

/**
 * Keeps a PowerPoint in the library. A deck of the same plan, session and design replaces the older one (it stays in
 * the older one's folder), so making it again does not pile up copies.
 */
export async function saveDeck(meta: Omit<DeckEntry, 'id' | 'folderId' | 'madeAt' | 'size'>, data: ArrayBuffer): Promise<DeckEntry | null> {
    try {
        const old = (await listDecks()).find((x) => x.planId === meta.planId && x.session === meta.session && x.design === meta.design && !!meta.planId);
        const entry: DeckEntry = { ...meta, id: old ? old.id : newId(), folderId: old ? old.folderId : '', madeAt: Date.now(), size: data.byteLength };
        await tx([META, FILES], 'readwrite', (s) => {
            s[META].put(entry);
            s[FILES].put({ id: entry.id, data });
        });
        changed();
        return entry;
    } catch {
        return null;
    }
}

export async function deckData(id: string): Promise<ArrayBuffer | null> {
    try {
        const r = await tx<{ data: ArrayBuffer } | undefined>([FILES], 'readonly', (s) => s[FILES].get(id) as IDBRequest<{ data: ArrayBuffer } | undefined>);
        return r ? r.data : null;
    } catch {
        return null;
    }
}

export async function updateDeck(id: string, change: Partial<Pick<DeckEntry, 'name' | 'folderId'>>): Promise<boolean> {
    try {
        const all = await listDecks();
        const d = all.find((x) => x.id === id);
        if (!d) return false;
        await tx([META], 'readwrite', (s) => s[META].put({ ...d, ...change }));
        changed();
        return true;
    } catch {
        return false;
    }
}

export async function deleteDeck(id: string): Promise<boolean> {
    try {
        await tx([META, FILES], 'readwrite', (s) => {
            s[META].delete(id);
            s[FILES].delete(id);
        });
        changed();
        return true;
    } catch {
        return false;
    }
}

export async function makeFolder(f: Omit<DeckFolder, 'id' | 'madeAt'>): Promise<DeckFolder | null> {
    try {
        const folder: DeckFolder = { ...f, name: f.name.trim().slice(0, 60) || 'New folder', id: newId(), madeAt: Date.now() };
        await tx([FOLDERS], 'readwrite', (s) => s[FOLDERS].put(folder));
        changed();
        return folder;
    } catch {
        return null;
    }
}

export async function renameFolder(id: string, name: string): Promise<boolean> {
    try {
        const f = (await listFolders()).find((x) => x.id === id);
        if (!f) return false;
        await tx([FOLDERS], 'readwrite', (s) => s[FOLDERS].put({ ...f, name: name.trim().slice(0, 60) || f.name }));
        changed();
        return true;
    } catch {
        return false;
    }
}

/** Deletes a folder. Its PowerPoints are kept (they go back to the term) unless withDecks is true. */
export async function deleteFolder(id: string, withDecks: boolean): Promise<boolean> {
    try {
        const inside = (await listDecks()).filter((d) => d.folderId === id);
        await tx([META, FILES, FOLDERS], 'readwrite', (s) => {
            s[FOLDERS].delete(id);
            inside.forEach((d) => {
                if (withDecks) {
                    s[META].delete(d.id);
                    s[FILES].delete(d.id);
                } else s[META].put({ ...d, folderId: '' });
            });
        });
        changed();
        return true;
    } catch {
        return false;
    }
}

/** Saves a PowerPoint file to the phone (the phone then offers to open it in PowerPoint or another app). */
export function downloadFile(data: ArrayBuffer, name: string) {
    const blob = new Blob([data], { type: PPTX_TYPE });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = /\.pptx$/i.test(name) ? name : name + '.pptx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function sizeText(n: number): string {
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}
