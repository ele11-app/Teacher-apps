// Stand-in for the AppDeploy browser client: api.post runs the Rubric Maker's server code inside the app,
// and image.resizeIfNeeded prepares photos on the phone.

import { handler } from '../server/backend';
import { AiQuotaError, AiSetupError, NO_KEY_MESSAGE } from './gemini';
import { loadGeminiKey } from './keys';
import { aiProblems } from './sdk';

export class ApiError extends Error {
    response: { status: number; data: unknown };
    constructor(status: number, data: unknown) {
        const msg = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : 'Request failed (' + status + ')';
        super(msg);
        this.response = { status, data };
    }
}

/** Errors the teacher must act on (no key, wrong key, daily limit) are shown as they are, not as "try again". */
function plainError(e: unknown): ApiError | null {
    if (e instanceof AiSetupError || e instanceof AiQuotaError) return new ApiError(e instanceof AiQuotaError ? 429 : 400, { error: e.message });
    return null;
}

async function call(method: string, path: string, body: unknown): Promise<{ data: unknown }> {
    const route = handler[method + ' ' + path];
    if (!route) throw new ApiError(404, { error: 'Not found: ' + path });
    // Every task of the app uses the AI, so ask for the key before starting.
    if (method === 'POST' && !loadGeminiKey()) throw new ApiError(400, { error: NO_KEY_MESSAGE });
    const seen = aiProblems.count;
    try {
        let reply: { status: number; data: unknown } | null = null;
        for (const h of route) reply = await h({ body });
        if (!reply) throw new ApiError(500, { error: 'No answer.' });
        const why = aiProblems.last;
        if (reply.status >= 500 && aiProblems.count > seen && why) {
            // Show the real reason (e.g. the free limit) instead of a general "could not be generated".
            if (why instanceof AiSetupError || why instanceof AiQuotaError || /busy|too long|reached|offline|limit/i.test(why.message)) {
                throw new ApiError(why instanceof AiQuotaError ? 429 : reply.status, { error: why.message });
            }
        }
        if (reply.status >= 400) throw new ApiError(reply.status, reply.data);
        return { data: reply.data };
    } catch (e) {
        if (e instanceof ApiError) throw e;
        const plain = plainError(e);
        if (plain) throw plain;
        throw new ApiError(500, { error: (e as Error).message || 'Something went wrong. Please try again.' });
    }
}

export const api = {
    post: (path: string, body?: unknown) => call('POST', path, body ?? {}),
    get: (path: string) => call('GET', path, {}),
};

export interface PreparedPhoto {
    data: string;
    mimeType: string;
    width: number;
    height: number;
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('The photo could not be opened. Use a JPG or PNG photo.'));
        };
        img.src = url;
    });
}

export const image = {
    /** The photo as JPEG base64 (no "data:" prefix), at most maxDimension px on its longest side and maxPixels in all. */
    async resizeIfNeeded(file: Blob, o: { maxDimension?: number; maxPixels?: number; quality?: number } = {}): Promise<PreparedPhoto> {
        const img = await loadImage(file);
        const w0 = img.naturalWidth;
        const h0 = img.naturalHeight;
        const maxSide = o.maxDimension || 2000;
        const maxPx = o.maxPixels || 3_000_000;
        const scale = Math.min(1, maxSide / Math.max(w0, h0), Math.sqrt(maxPx / Math.max(1, w0 * h0)));
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const g = canvas.getContext('2d');
        if (!g) throw new Error('The photo could not be prepared.');
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, w, h);
        g.drawImage(img, 0, 0, w, h);
        const url = canvas.toDataURL('image/jpeg', o.quality || 0.85);
        return { data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg', width: w, height: h };
    },
};
