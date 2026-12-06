// Short free-to-use video clips for group activities: Pixabay (with the teacher's free key) and
// Wikimedia Commons. The AI checks each clip's first frame (like a photo) before one is used, and the
// clip is kept on the phone so Classroom Quiz can play it offline.
import { blobToDataUrl, fetchWithTimeout, loadPhotoKeys } from './pictures';
import type { PictureCandidate } from './pictures';

export interface VideoCandidate extends PictureCandidate {
    /** The small video file to download. */
    videoUrl: string;
    /** Approximate size in bytes (0 = unknown). */
    size: number;
}

/** Largest clip kept (the phone's own downloader also stops at 8 MB). */
export const MAX_VIDEO_BYTES = 7.5 * 1024 * 1024;

const plain = (html: string) => {
    const div = document.createElement('div');
    div.innerHTML = html || '';
    return (div.textContent || '').replace(/\s+/g, ' ').trim();
};

async function pixabayVideos(query: string, key: string, max: number): Promise<VideoCandidate[]> {
    const url = 'https://pixabay.com/api/videos/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(query.slice(0, 100)) + '&safesearch=true&per_page=12&lang=en';
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return [];
    const data = (await res.json()) as { hits?: Record<string, unknown>[] };
    const out: VideoCandidate[] = [];
    for (const h of data.hits || []) {
        if (out.length >= max) break;
        const v = (h.videos || {}) as Record<string, { url?: string; size?: number; thumbnail?: string }>;
        const pick = [v.tiny, v.small].find((x) => x && x.url && (x.size || 0) > 0 && (x.size || 0) <= MAX_VIDEO_BYTES);
        const duration = Number(h.duration || 0);
        if (!pick || !pick.url || duration > 60) continue;
        const thumb = String((v.tiny && v.tiny.thumbnail) || pick.thumbnail || '');
        if (!thumb) continue;
        out.push({
            videoUrl: pick.url,
            size: pick.size || 0,
            thumbUrl: thumb,
            fullUrl: pick.url,
            source: 'pixabay',
            creator: String(h.user || '').slice(0, 120) || 'Pixabay contributor',
            license: 'Pixabay Content License',
            link: String(h.pageURL || 'https://pixabay.com'),
        });
    }
    return out;
}

async function commonsVideos(query: string, max: number): Promise<VideoCandidate[]> {
    const url =
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
        '&generator=search&gsrnamespace=6&gsrlimit=10&gsrsearch=' +
        encodeURIComponent(query + ' filetype:video') +
        '&prop=videoinfo&viprop=url|mime|size|derivatives|extmetadata&viurlwidth=480';
    const res = await fetchWithTimeout(url, 12000);
    if (!res.ok) return [];
    const data = (await res.json()) as { query?: { pages?: Record<string, { index?: number; videoinfo?: Record<string, unknown>[] }> } };
    const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    const out: VideoCandidate[] = [];
    for (const pg of pages) {
        if (out.length >= max) break;
        const vi = (pg.videoinfo && pg.videoinfo[0]) || {};
        const thumb = String(vi.thumburl || '');
        const ders = (Array.isArray(vi.derivatives) ? vi.derivatives : []) as { src?: string; type?: string; height?: number; bandwidth?: number }[];
        // a small rendition that phones play: MP4 or WebM, at most 480 lines
        const ok = ders
            .filter((d) => d.src && /^video\/(mp4|webm)/.test(String(d.type || '')) && (d.height || 999) <= 480)
            .sort((a, b) => (/mp4/.test(String(b.type)) ? 1 : 0) - (/mp4/.test(String(a.type)) ? 1 : 0) || (a.height || 0) - (b.height || 0));
        const d = ok.find((x) => (x.height || 0) >= 240) || ok[0];
        if (!d || !d.src || !thumb) continue;
        const meta = (vi.extmetadata || {}) as Record<string, { value?: string }>;
        const m = (k: string) => (meta[k] && meta[k].value ? String(meta[k].value) : '');
        out.push({
            videoUrl: d.src,
            size: 0,
            thumbUrl: thumb,
            fullUrl: d.src,
            source: 'wikimedia',
            creator: plain(m('Artist')).slice(0, 120) || 'Wikimedia Commons contributor',
            license: plain(m('LicenseShortName')) || 'see the file page',
            link: String(vi.descriptionurl || ''),
        });
    }
    return out;
}

/** Clips that may show the subject (the AI still has to check them). */
export async function findVideoCandidates(query: string, used: Set<string>, max = 5): Promise<VideoCandidate[]> {
    const q = query.trim();
    if (!q) return [];
    const keys = loadPhotoKeys();
    const none = [] as VideoCandidate[];
    const [px, cm] = await Promise.all([
        keys.pixabay ? pixabayVideos(q, keys.pixabay, 4).catch(() => none) : none,
        commonsVideos(q, 4).catch(() => none),
    ]);
    return [...px, ...cm].filter((c) => !used.has(c.videoUrl)).slice(0, max);
}

/** Downloads a chosen clip as a data URL (refuses clips that are too large). */
export async function downloadVideo(c: VideoCandidate): Promise<{ dataUrl: string; bytes: number }> {
    const res = await fetchWithTimeout(c.videoUrl, 60000);
    if (!res.ok) throw new Error('Download failed (' + res.status + ').');
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_VIDEO_BYTES) throw new Error('The clip is too large.');
    const blob = await res.blob();
    if (blob.size > MAX_VIDEO_BYTES) throw new Error('The clip is too large.');
    const type = /^video\//.test(blob.type) ? blob.type : /\.webm(\?|$)/.test(c.videoUrl) ? 'video/webm' : 'video/mp4';
    const typed = blob.type === type ? blob : new Blob([blob], { type });
    return { dataUrl: await blobToDataUrl(typed), bytes: blob.size };
}
