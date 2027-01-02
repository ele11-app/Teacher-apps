// Pictures for the visual aids: found online (free-to-use photos with credit) or drawn by AI, kept on this device.

import { stripMath } from './mathDraw';

// ---------- Device store (IndexedDB; images are too big for the plan list in localStorage) ----------

const DB_NAME = 'ilaw-pictures';
const STORE = 'pics';

interface StoredPicture {
    id: string;
    dataUrl: string;
    savedAt: number;
}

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

export async function savePicture(id: string, dataUrl: string): Promise<boolean> {
    try {
        await run('readwrite', (s) => s.put({ id, dataUrl, savedAt: Date.now() } as StoredPicture));
        return true;
    } catch {
        return false;
    }
}

/** The stored images for these ids (missing ones are left out). */
export async function loadPictures(ids: string[]): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const id of ids) {
        try {
            const r = await run<StoredPicture | undefined>('readonly', (s) => s.get(id) as IDBRequest<StoredPicture | undefined>);
            if (r && r.dataUrl) out[id] = r.dataUrl;
        } catch {
            // not available
        }
    }
    return out;
}

/** Removes pictures that no saved plan uses and that are older than `minAgeMs` (the plan being made keeps its own). */
export async function prunePictures(keep: Set<string>, minAgeMs: number): Promise<void> {
    try {
        const all = await run<StoredPicture[]>('readonly', (s) => s.getAll() as IDBRequest<StoredPicture[]>);
        const old = (all || []).filter((p) => !keep.has(p.id) && Date.now() - (p.savedAt || 0) > minAgeMs).map((p) => p.id);
        for (const id of old) await run('readwrite', (s) => s.delete(id));
    } catch {
        // nothing to clean
    }
}

// ---------- Images ----------

const MAX_SIDE = 900;
/** Longest side of a photo shown full screen (the PowerPoint's background), so it stays sharp. */
const BIG_SIDE = 2400;

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('The picture could not be opened.'));
        img.src = src;
    });
}

export function blobToDataUrl(b: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('The picture could not be read.'));
        r.readAsDataURL(b);
    });
}

/** A JPEG data URL at most 900 px (or maxSide) on its longest side (white behind transparent parts), with its size. */
export async function toJpeg(src: string, maxSide = MAX_SIDE): Promise<{ dataUrl: string; width: number; height: number }> {
    const img = await loadImage(src);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot prepare pictures.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), width: w, height: h };
}

// ---------- Downloading (with the Android app's own downloader as a fallback) ----------

interface NativeReply {
    status?: number;
    type?: string;
    data?: string;
    error?: string;
}
type NativeBridge = { httpGet?: (url: string, headers: string, id: string) => void };
const nativeWaiting = new Map<string, (r: NativeReply) => void>();
let nativeCount = 0;

function nativeBridge(): NativeBridge | null {
    const b = (window as unknown as { AndroidBridge?: NativeBridge }).AndroidBridge;
    return b && typeof b.httpGet === 'function' ? b : null;
}

if (typeof window !== 'undefined') {
    (window as unknown as { __androidHttp?: (id: string, r: NativeReply) => void }).__androidHttp = (id, r) => {
        const done = nativeWaiting.get(id);
        if (done) {
            nativeWaiting.delete(id);
            done(r);
        }
    };
}

/** A download done by the Android app itself, for sites whose files a web page may not read directly. */
function nativeGet(url: string, headers: Record<string, string>, ms: number): Promise<Response> {
    const bridge = nativeBridge();
    if (!bridge || !bridge.httpGet) return Promise.reject(new Error('Download failed.'));
    return new Promise((resolve, reject) => {
        nativeCount += 1;
        const id = 'h' + nativeCount + '-' + Date.now();
        const timer = window.setTimeout(() => {
            nativeWaiting.delete(id);
            reject(new Error('TIMEOUT'));
        }, ms + 5000);
        nativeWaiting.set(id, (r) => {
            window.clearTimeout(timer);
            if (r.error || typeof r.status !== 'number') {
                reject(new Error(r.error || 'Download failed.'));
                return;
            }
            const bin = atob(r.data || '');
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const type = (r.type || '').split(';')[0].trim() || 'application/octet-stream';
            const status = r.status >= 200 && r.status <= 599 ? r.status : 500;
            resolve(new Response(new Blob([bytes], { type }), { status, headers: { 'Content-Type': type } }));
        });
        bridge.httpGet!(url, JSON.stringify(headers), id);
    });
}

export async function fetchWithTimeout(url: string, ms: number, headers: Record<string, string> = {}): Promise<Response> {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), ms);
    try {
        return await fetch(url, { signal: ctl.signal, credentials: 'omit', headers });
    } catch (e) {
        // The browser may refuse to hand over files from some sites; the Android app can fetch them itself.
        if ((e as Error).name !== 'AbortError' && nativeBridge()) return nativeGet(url, headers, ms);
        throw e;
    } finally {
        window.clearTimeout(t);
    }
}

async function download(url: string, maxSide = MAX_SIDE): Promise<{ dataUrl: string; width: number; height: number }> {
    const res = await fetchWithTimeout(url, maxSide > MAX_SIDE ? 25000 : 15000);
    if (!res.ok) throw new Error('Download failed (' + res.status + ').');
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) throw new Error('Not an image.');
    return toJpeg(await blobToDataUrl(blob), maxSide);
}

// ---------- Searching free-to-use photos ----------

export interface FoundPicture {
    dataUrl: string;
    width: number;
    height: number;
    source: 'wikimedia' | 'openverse' | 'pixabay' | 'pexels';
    creator: string;
    license: string;
    link: string;
}

const plain = (html: string) => {
    const div = document.createElement('div');
    div.innerHTML = html || '';
    return (div.textContent || '').replace(/\s+/g, ' ').trim();
};

const OK_MIME = /^image\/(jpeg|png|webp|svg\+xml)$/;

/** Wikimedia Commons: every file there is free to use with credit. Takes the top search result that is a usable picture. */
async function fromCommons(query: string): Promise<FoundPicture | null> {
    const url =
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
        '&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=' +
        encodeURIComponent(query) +
        '&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=' +
        MAX_SIDE;
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return null;
    const data = (await res.json()) as { query?: { pages?: Record<string, { index?: number; title?: string; imageinfo?: Record<string, unknown>[] }> } };
    const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const pg of pages) {
        const ii = (pg.imageinfo && pg.imageinfo[0]) || {};
        const mime = String(ii.mime || '');
        const thumb = String(ii.thumburl || '');
        const w = Number(ii.thumbwidth || ii.width || 0);
        if (!OK_MIME.test(mime) || !thumb || w < 300) continue;
        const meta = (ii.extmetadata || {}) as Record<string, { value?: string }>;
        const v = (k: string) => (meta[k] && meta[k].value ? String(meta[k].value) : '');
        try {
            const img = await download(thumb);
            return {
                ...img,
                source: 'wikimedia',
                creator: plain(v('Artist')).slice(0, 120) || 'Wikimedia Commons contributor',
                license: plain(v('LicenseShortName')) || 'see the file page',
                link: String(ii.descriptionurl || ''),
            };
        } catch {
            // try the next result
        }
    }
    return null;
}

/** Openverse: openly licensed photos from many collections (Flickr, museums, ...). Takes the top usable result. */
async function fromOpenverse(query: string): Promise<FoundPicture | null> {
    const url = 'https://api.openverse.org/v1/images/?page_size=8&mature=false&q=' + encodeURIComponent(query);
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: Record<string, unknown>[] };
    for (const r of data.results || []) {
        const thumb = String(r.thumbnail || '');
        const full = String(r.url || '');
        const lic = String(r.license || '');
        const licLabel = lic ? (lic === 'cc0' || lic === 'pdm' ? lic.toUpperCase() : 'CC ' + lic.toUpperCase() + (r.license_version ? ' ' + r.license_version : '')) : '';
        for (const src of [thumb, full].filter(Boolean)) {
            try {
                const img = await download(src);
                if (img.width < 300 && img.height < 300) break;
                return {
                    ...img,
                    source: 'openverse',
                    creator: String(r.creator || '').slice(0, 120) || 'unknown creator',
                    license: licLabel || 'open license',
                    link: String(r.foreign_landing_url || full),
                };
            } catch {
                // try the next size or result
            }
        }
    }
    return null;
}

/** The top free-to-use picture online for the search words (Wikimedia Commons first, then Openverse), or null. */
export async function findFreePicture(query: string): Promise<FoundPicture | null> {
    const q = query.trim();
    if (!q) return null;
    for (const search of [fromCommons, fromOpenverse]) {
        try {
            const found = await search(q);
            if (found) return found;
        } catch {
            // the next source
        }
    }
    return null;
}

// ---------- Candidates for the AI to look at ----------

/** One search result: a small version for the AI to check, and the larger one used in the plan. */
export interface PictureCandidate {
    thumbUrl: string;
    fullUrl: string;
    /** A larger version, for a photo shown full screen (the PowerPoint's background). */
    bigUrl?: string;
    /** Width / height of the original, when the collection says. */
    aspect?: number;
    source: 'wikimedia' | 'openverse' | 'pixabay' | 'pexels';
    creator: string;
    license: string;
    link: string;
}

const LANGS = 'Tamil|Hindi|Bengali|Telugu|Kannada|Malayalam|Marathi|Gujarati|Punjabi|Urdu|Nepali|Sinhala|Arabic|Persian|Hebrew|Turkish|Russian|Ukrainian|Greek|Chinese|Japanese|Korean|Thai|Lao|Khmer|Burmese|Vietnamese|Indonesian|Malay|German|French|Spanish|Portuguese|Italian|Dutch|Polish|Czech|Slovak|Hungarian|Romanian|Bulgarian|Serbian|Croatian|Slovenian|Swedish|Norwegian|Danish|Finnish|Estonian|Latvian|Lithuanian|Catalan|Basque|Galician|Esperanto|Swahili|Afrikaans|Macedonian|Armenian|Georgian|Kazakh';
const OTHER_LANGUAGE = new RegExp('\\b(?:' + LANGS + ')[- ]language\\b|\\b(?:in|SVG|diagrams?|version|labels?)[ :(]+(?:' + LANGS + ')\\b|\\((?:' + LANGS + ')\\)', 'i');
const LANGUAGE_FILE = /[-_ .(](?:ta|hi|bn|te|kn|ml|mr|gu|pa|ur|ne|si|ar|fa|he|tr|ru|uk|el|zh|ja|ko|th|lo|km|vi|id|ms|de|fr|es|pt|it|nl|pl|cs|sk|hu|ro|bg|sr|hr|sl|sv|nb|fi|et|lv|lt|ca|eu|gl|eo|mk|hy|ka|kk|mn|is|ln|an|as|ku|da|no|af|az|be|bs|cy|ga|ha|ig|jv|ms|or|sq|sw|tt|ug|uz|yo|zu|nn|nds|ast|oc|br|lb|lmo|zh-tw|zh-hans|zh-hant|zh-cn|pt-br|sr-latn|sh|tg|ky|ce|su|war|ceb|ilo|hyw|arz)\)?\.(?:svg|png|jpe?g|gif|webp)$/;
/** A picture whose name says that its labels are in another language ("Cyclone-ta.svg", "Water cycle in German", a Tamil title). */
export function otherLanguage(name: string, categories = ''): boolean {
    return /[\u0370-\u1cff\u2e80-\ud7ff\uf900-\ufdff\ufe70-\ufeff]{2,}/.test(name) || LANGUAGE_FILE.test(name.trim()) || OTHER_LANGUAGE.test(name) || OTHER_LANGUAGE.test(categories);
}

/**
 * How promising a file's name is for a class that reads English labels: "… en.svg" and "with labels" first; never the
 * versions without labels, with numbers only, or the engravings of old books.
 */
export function diagramRank(name: string): number {
    if (/unlabel|without (?:label|text)|no[- ]labels?|number(?:s|ed)?\b|blank|block diagram|\bi18n?\b|\bEB1911\b|\b(?:18\d\d|19[0-4]\d)\b|\bfig(?:ure)?\.? ?\d|\b[a-z]{2,3} labels\b/i.test(name)) return -99;
    let n = 0;
    if (/[-_ .(]en(?:g|glish)?\)?\.(?:svg|png|jpe?g)$/i.test(name) || /\benglish\b/i.test(name)) n += 4;
    if (/label/i.test(name)) n += 2;
    if (/diagram|structure|scheme|parts|anatomy|cross.?section|cycle|system/i.test(name)) n += 1;
    if (/\.svg$/i.test(name)) n += 1;
    return n;
}

/** Labeled drawings of a thing or process, from Wikimedia Commons (all free to use with credit). */
export async function findDiagrams(query: string, used: Set<string>, max = 6): Promise<PictureCandidate[]> {
    const q = query.trim();
    if (!q) return [];
    const none = [] as PictureCandidate[];
    const [a, b] = await Promise.all([commonsCandidates(q + ' diagram english', max, true).catch(() => none), commonsCandidates(q + ' labeled diagram', 3, true).catch(() => none)]);
    const seen = new Set<string>();
    return [...a.slice(0, 4), ...b, ...a.slice(4)].filter((c) => !used.has(c.fullUrl) && !seen.has(c.fullUrl) && !!seen.add(c.fullUrl)).slice(0, max);
}

/** Up to `max` usable Wikimedia Commons results (pictures only, at least 300 px wide). */
async function commonsCandidates(query: string, max: number, diagram = false): Promise<PictureCandidate[]> {
    const url =
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
        '&generator=search&gsrnamespace=6&gsrlimit=' + (diagram ? 40 : 12) + '&gsrsearch=' +
        encodeURIComponent(query) +
        '&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=' +
        MAX_SIDE;
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return [];
    const data = (await res.json()) as { query?: { pages?: Record<string, { index?: number; title?: string; imageinfo?: Record<string, unknown>[] }> } };
    let pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    if (diagram) pages = pages.map((pg) => ({ pg, n: diagramRank(String(pg.title || '')) - (pg.index || 0) * 0.12 })).filter((x) => x.n > -50).sort((a, b) => b.n - a.n).map((x) => x.pg);
    const out: PictureCandidate[] = [];
    for (const pg of pages) {
        if (out.length >= max) break;
        const ii = (pg.imageinfo && pg.imageinfo[0]) || {};
        const mime = String(ii.mime || '');
        const full = String(ii.thumburl || '');
        const w = Number(ii.thumbwidth || ii.width || 0);
        if (!OK_MIME.test(mime) || !full || w < 300) continue;
        const ow = Number(ii.width || 0);
        const oh = Number(ii.height || 0);
        const meta = (ii.extmetadata || {}) as Record<string, { value?: string }>;
        const v = (k: string) => (meta[k] && meta[k].value ? String(meta[k].value) : '');
        if (otherLanguage(String(pg.title || ''), v('Categories'))) continue;
        out.push({
            // Commons makes any width on request: a small one is enough for the check.
            thumbUrl: full.replace('/' + MAX_SIDE + 'px-', '/330px-'),
            fullUrl: full,
            bigUrl: ow >= BIG_SIDE && full.indexOf('/' + MAX_SIDE + 'px-') >= 0 ? full.replace('/' + MAX_SIDE + 'px-', '/' + BIG_SIDE + 'px-') : String(ii.url || full),
            aspect: ow && oh ? ow / oh : undefined,
            source: 'wikimedia',
            creator: plain(v('Artist')).slice(0, 120) || 'Wikimedia Commons contributor',
            license: plain(v('LicenseShortName')) || 'see the file page',
            link: String(ii.descriptionurl || ''),
        });
    }
    return out;
}

/** Up to `max` usable Openverse results. */
async function openverseCandidates(query: string, max: number): Promise<PictureCandidate[]> {
    const url = 'https://api.openverse.org/v1/images/?page_size=10&mature=false&q=' + encodeURIComponent(query);
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: Record<string, unknown>[] };
    const out: PictureCandidate[] = [];
    for (const r of data.results || []) {
        if (out.length >= max) break;
        const thumb = String(r.thumbnail || '');
        const full = String(r.url || '');
        if ((!thumb && !full) || otherLanguage(String(r.title || ''))) continue;
        const lic = String(r.license || '');
        const licLabel = lic ? (lic === 'cc0' || lic === 'pdm' ? lic.toUpperCase() : 'CC ' + lic.toUpperCase() + (r.license_version ? ' ' + r.license_version : '')) : '';
        const ow = Number(r.width || 0);
        const oh = Number(r.height || 0);
        out.push({
            thumbUrl: thumb || full,
            fullUrl: thumb || full,
            bigUrl: full || thumb,
            aspect: ow && oh ? ow / oh : undefined,
            source: 'openverse',
            creator: String(r.creator || '').slice(0, 120) || 'unknown creator',
            license: licLabel || 'open license',
            link: String(r.foreign_landing_url || full),
        });
    }
    return out;
}

// ---------- Pixabay and Pexels (optional free keys, saved on this phone) ----------

const PHOTO_KEYS = 'ilaw.photoKeys';

export interface PhotoKeys {
    pixabay: string;
    pexels: string;
}

export function loadPhotoKeys(): PhotoKeys {
    try {
        const v = JSON.parse(localStorage.getItem(PHOTO_KEYS) || '{}') as Partial<PhotoKeys>;
        return { pixabay: typeof v.pixabay === 'string' ? v.pixabay : '', pexels: typeof v.pexels === 'string' ? v.pexels : '' };
    } catch {
        return { pixabay: '', pexels: '' };
    }
}

export function savePhotoKeys(keys: PhotoKeys): void {
    try {
        localStorage.setItem(PHOTO_KEYS, JSON.stringify({ pixabay: keys.pixabay.trim(), pexels: keys.pexels.trim() }));
    } catch {
        // storage blocked: the keys are used for this visit only
    }
}

/** Up to `max` Pixabay results (free Pixabay License; the pictures are saved in the plan, as Pixabay asks). */
async function pixabayCandidates(query: string, max: number, key: string): Promise<PictureCandidate[]> {
    const url =
        'https://pixabay.com/api/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(query.slice(0, 100)) +
        '&image_type=all&safesearch=true&per_page=10&lang=en';
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return [];
    const data = (await res.json()) as { hits?: Record<string, unknown>[] };
    return (data.hits || [])
        .filter((h) => h.webformatURL)
        .slice(0, max)
        .map((h) => ({
            thumbUrl: String(h.webformatURL),
            fullUrl: String(h.largeImageURL || h.webformatURL),
            bigUrl: String(h.largeImageURL || h.webformatURL),
            aspect: Number(h.imageWidth) && Number(h.imageHeight) ? Number(h.imageWidth) / Number(h.imageHeight) : undefined,
            source: 'pixabay' as const,
            creator: String(h.user || '').slice(0, 120) || 'Pixabay contributor',
            license: 'Pixabay Content License',
            link: String(h.pageURL || 'https://pixabay.com'),
        }));
}

/** Up to `max` Pexels results (free Pexels License; photographer and Pexels are credited). */
async function pexelsCandidates(query: string, max: number, key: string): Promise<PictureCandidate[]> {
    const url = 'https://api.pexels.com/v1/search?per_page=8&query=' + encodeURIComponent(query.slice(0, 100));
    const res = await fetchWithTimeout(url, 12000, { Authorization: key });
    if (!res.ok) return [];
    const data = (await res.json()) as { photos?: { url?: string; photographer?: string; width?: number; height?: number; src?: Record<string, string> }[] };
    return (data.photos || [])
        .filter((p) => p.src && (p.src.medium || p.src.large))
        .slice(0, max)
        .map((p) => ({
            thumbUrl: String((p.src && (p.src.medium || p.src.large)) || ''),
            fullUrl: String((p.src && (p.src.large || p.src.medium)) || ''),
            bigUrl: String((p.src && (p.src.large2x || p.src.large || p.src.medium)) || ''),
            aspect: p.width && p.height ? p.width / p.height : undefined,
            source: 'pexels' as const,
            creator: String(p.photographer || '').slice(0, 120) || 'Pexels photographer',
            license: 'Pexels License',
            link: String(p.url || 'https://www.pexels.com'),
        }));
}

/** Search results from all the collections, without pictures this plan already uses. */
export async function findCandidates(query: string, used: Set<string>, max = 6): Promise<PictureCandidate[]> {
    const q = query.trim();
    if (!q) return [];
    const keys = loadPhotoKeys();
    const extra = !!(keys.pixabay || keys.pexels);
    const none = [] as PictureCandidate[];
    const [commons, openverse, pixabay, pexels] = await Promise.all([
        commonsCandidates(q, extra ? 3 : 4).catch(() => none),
        openverseCandidates(q, extra ? 1 : 3).catch(() => none),
        keys.pixabay ? pixabayCandidates(q, 2, keys.pixabay).catch(() => none) : none,
        keys.pexels ? pexelsCandidates(q, 2, keys.pexels).catch(() => none) : none,
    ]);
    const seen = new Set<string>();
    return [...commons, ...pixabay, ...pexels, ...openverse]
        .filter((c) => {
            if (used.has(c.fullUrl) || seen.has(c.fullUrl)) return false;
            seen.add(c.fullUrl);
            return true;
        })
        .slice(0, max);
}

/** A small JPEG (at most 320 px) of a picture (data URL), as base64 for the AI. */
export async function shrinkForCheck(dataUrl: string, side = 320): Promise<{ data: string; mimeType: string }> {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, side / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The picture could not be prepared.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.7);
    return { data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg' };
}

/** A small JPEG (at most 384 px) of a candidate, as base64 for the AI, or null if it cannot be downloaded. */
/** (A diagram is checked larger: the AI has to read its labels.) */
export async function candidateForCheck(c: PictureCandidate, diagram = false): Promise<{ data: string; mimeType: string } | null> {
    for (const src of Array.from(new Set(diagram ? [c.fullUrl, c.thumbUrl] : [c.thumbUrl, c.fullUrl]))) {
        try {
            const res = await fetchWithTimeout(src, 12000);
            if (!res.ok) continue;
            const blob = await res.blob();
            if (!blob.type.startsWith('image/')) continue;
            return await shrinkForCheck(await blobToDataUrl(blob), diagram ? 720 : 320);
        } catch {
            // try the other size
        }
    }
    return null;
}

/** Downloads the chosen candidate for the plan. */
/** Downloads a chosen picture; big = the larger version (for a full-screen background), else the usual size. */
export async function downloadCandidate(c: PictureCandidate, big = false, side = BIG_SIDE): Promise<FoundPicture> {
    let img: { dataUrl: string; width: number; height: number } | null = null;
    if (big && c.bigUrl && c.bigUrl !== c.fullUrl) {
        try {
            img = await download(c.bigUrl, side);
        } catch {
            img = null;
        }
    }
    if (!img) img = await download(c.fullUrl, big ? side : MAX_SIDE);
    return { ...img, source: c.source, creator: c.creator, license: c.license, link: c.link };
}

/** Saved plan HTML without the image data (the images stay in the device store and are put back when the plan opens). */
export function stripPictureData(html: string): string {
    if (html.indexOf('data-pic-id') < 0 && html.indexOf('data-m=') < 0) return html;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('img[data-pic-id]').forEach((img) => {
        if ((img.getAttribute('src') || '').startsWith('data:')) img.removeAttribute('src');
    });
    stripMath(tpl.content);
    return tpl.innerHTML;
}

/** Puts the stored images back into a plan shown on screen (saved plans keep only the picture ids). */
export async function hydratePictures(root: HTMLElement | null, known: Record<string, string>): Promise<void> {
    if (!root) return;
    const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-pic-id]')).filter((i) => !i.getAttribute('src'));
    if (!imgs.length) return;
    const missing = imgs.map((i) => i.getAttribute('data-pic-id') || '').filter((id) => id && !known[id]);
    const loaded = missing.length ? await loadPictures(Array.from(new Set(missing))) : {};
    imgs.forEach((img) => {
        const id = img.getAttribute('data-pic-id') || '';
        const src = known[id] || loaded[id];
        if (src) img.setAttribute('src', src);
    });
}
