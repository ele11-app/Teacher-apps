// Pictures for the visual aids: found online (free-to-use photos with credit) or drawn by AI, kept on this device.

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

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('The picture could not be opened.'));
        img.src = src;
    });
}

function blobToDataUrl(b: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('The picture could not be read.'));
        r.readAsDataURL(b);
    });
}

/** A JPEG data URL at most 900 px on its longest side (white behind transparent parts), with its size. */
export async function toJpeg(src: string): Promise<{ dataUrl: string; width: number; height: number }> {
    const img = await loadImage(src);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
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

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), ms);
    try {
        return await fetch(url, { signal: ctl.signal, credentials: 'omit' });
    } finally {
        window.clearTimeout(t);
    }
}

/** Downloads an image and prepares it for the plan. */
async function download(url: string): Promise<{ dataUrl: string; width: number; height: number }> {
    const res = await fetchWithTimeout(url, 15000);
    if (!res.ok) throw new Error('Download failed (' + res.status + ').');
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) throw new Error('Not an image.');
    return toJpeg(await blobToDataUrl(blob));
}

// ---------- Searching free-to-use photos ----------

export interface FoundPicture {
    dataUrl: string;
    width: number;
    height: number;
    source: 'wikimedia' | 'openverse';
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
    source: 'wikimedia' | 'openverse';
    creator: string;
    license: string;
    link: string;
}

/** Up to `max` usable Wikimedia Commons results (pictures only, at least 300 px wide). */
async function commonsCandidates(query: string, max: number): Promise<PictureCandidate[]> {
    const url =
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
        '&generator=search&gsrnamespace=6&gsrlimit=12&gsrsearch=' +
        encodeURIComponent(query) +
        '&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=' +
        MAX_SIDE;
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return [];
    const data = (await res.json()) as { query?: { pages?: Record<string, { index?: number; imageinfo?: Record<string, unknown>[] }> } };
    const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    const out: PictureCandidate[] = [];
    for (const pg of pages) {
        if (out.length >= max) break;
        const ii = (pg.imageinfo && pg.imageinfo[0]) || {};
        const mime = String(ii.mime || '');
        const full = String(ii.thumburl || '');
        const w = Number(ii.thumbwidth || ii.width || 0);
        if (!OK_MIME.test(mime) || !full || w < 300) continue;
        const meta = (ii.extmetadata || {}) as Record<string, { value?: string }>;
        const v = (k: string) => (meta[k] && meta[k].value ? String(meta[k].value) : '');
        out.push({
            // Commons makes any width on request: a small one is enough for the check.
            thumbUrl: full.replace('/' + MAX_SIDE + 'px-', '/330px-'),
            fullUrl: full,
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
        if (!thumb && !full) continue;
        const lic = String(r.license || '');
        const licLabel = lic ? (lic === 'cc0' || lic === 'pdm' ? lic.toUpperCase() : 'CC ' + lic.toUpperCase() + (r.license_version ? ' ' + r.license_version : '')) : '';
        out.push({
            thumbUrl: thumb || full,
            fullUrl: thumb || full,
            source: 'openverse',
            creator: String(r.creator || '').slice(0, 120) || 'unknown creator',
            license: licLabel || 'open license',
            link: String(r.foreign_landing_url || full),
        });
    }
    return out;
}

/** Search results from both collections, without pictures this plan already uses. */
export async function findCandidates(query: string, used: Set<string>, max = 6): Promise<PictureCandidate[]> {
    const q = query.trim();
    if (!q) return [];
    const [commons, openverse] = await Promise.all([
        commonsCandidates(q, 4).catch(() => [] as PictureCandidate[]),
        openverseCandidates(q, 3).catch(() => [] as PictureCandidate[]),
    ]);
    const seen = new Set<string>();
    return [...commons, ...openverse]
        .filter((c) => {
            if (used.has(c.fullUrl) || seen.has(c.fullUrl)) return false;
            seen.add(c.fullUrl);
            return true;
        })
        .slice(0, max);
}

/** A small JPEG (at most 384 px) of a picture (data URL), as base64 for the AI. */
export async function shrinkForCheck(dataUrl: string): Promise<{ data: string; mimeType: string }> {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, 384 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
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
export async function candidateForCheck(c: PictureCandidate): Promise<{ data: string; mimeType: string } | null> {
    for (const src of Array.from(new Set([c.thumbUrl, c.fullUrl]))) {
        try {
            const res = await fetchWithTimeout(src, 12000);
            if (!res.ok) continue;
            const blob = await res.blob();
            if (!blob.type.startsWith('image/')) continue;
            return await shrinkForCheck(await blobToDataUrl(blob));
        } catch {
            // try the other size
        }
    }
    return null;
}

/** Downloads the chosen candidate for the plan. */
export async function downloadCandidate(c: PictureCandidate): Promise<FoundPicture> {
    const img = await download(c.fullUrl);
    return { ...img, source: c.source, creator: c.creator, license: c.license, link: c.link };
}

/** Saved plan HTML without the image data (the images stay in the device store and are put back when the plan opens). */
export function stripPictureData(html: string): string {
    if (html.indexOf('data-pic-id') < 0) return html;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('img[data-pic-id]').forEach((img) => {
        if ((img.getAttribute('src') || '').startsWith('data:')) img.removeAttribute('src');
    });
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
