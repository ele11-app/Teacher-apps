import { route } from '../server/router';
import { aiKey, countUse } from './account';

export function errorMessage(err: unknown): string {
    const e = err as {
        response?: { status?: number; data?: { error?: string; message?: string } | string };
        message?: string;
    } | null;
    const data = e && e.response ? e.response.data : undefined;
    if (data && typeof data === 'object') {
        if (data.error) return data.error;
        if (data.message) return data.message;
    }
    if (typeof data === 'string' && data.length < 300 && data.trim()) return data;
    if (e && e.response && e.response.status) return 'Server error (' + e.response.status + '). Please try again.';
    if (e && e.message && /network error|timeout/i.test(e.message)) {
        return 'The connection dropped or the server took too long to answer. Please check your internet and try again.';
    }
    if (e && e.message) return e.message;
    return 'Something went wrong. Please try again.';
}

/** A failed request, with what the app needs to decide whether to wait and try again. */
export interface ApiError extends Error {
    status?: number;
    /** Seconds to wait (Gemini's per-minute free limit). */
    retryAfter?: number;
    /** Gemini's free limit for today is used up. */
    daily?: boolean;
    /** Something the teacher must fix (e.g. a wrong key); trying again will not help. */
    setup?: boolean;
}

const KEY_STORE = 'ilaw.geminiKey';

/** The teacher's own Gemini key, kept only on this device. */
export function loadOwnKey(): string {
    try {
        return localStorage.getItem(KEY_STORE) || '';
    } catch {
        return '';
    }
}

export function saveOwnKey(key: string): void {
    try {
        if (key.trim()) localStorage.setItem(KEY_STORE, key.trim());
        else localStorage.removeItem(KEY_STORE);
    } catch {
        // storage blocked
    }
}

/** Tells the app (e.g. with a short note) that a part is waiting to be tried again. */
let retryListener: ((message: string) => void) | null = null;
export function setRetryListener(fn: ((message: string) => void) | null): void {
    retryListener = fn;
}

export async function post<T>(url: string, body: unknown): Promise<T> {
    // The teacher's own Gemini key goes with each request, so their own free limit is used.
    const own = loadOwnKey();
    if (url !== '/api/ai/status' && typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offline = new Error('You are offline. Making a plan needs the internet (for the AI). Connect to Wi-Fi or mobile data and try again.') as ApiError;
        offline.setup = true;
        throw offline;
    }
    // With ILAW accounts, the admin decides: AI on or paused, and the key (the one they gave, or the teacher's own).
    let key = own;
    try {
        key = await aiKey(own);
    } catch (e) {
        const blocked = new Error((e as Error).message) as ApiError;
        blocked.setup = true;
        throw blocked;
    }
    const ai = url !== '/api/ai/status';
    if (ai) countUse('request');
    const payload =
        body && typeof body === 'object' && !Array.isArray(body)
            ? { ...(body as Record<string, unknown>), ...(key ? { aiKey: key } : {}) }
            : body;
    let res: { status: number; data: unknown };
    try {
        // Runs on this phone (src/server/router.ts); only the AI request itself goes online, to Google Gemini.
        res = await route(url, payload);
    } catch (err) {
        throw new Error(errorMessage(err)) as ApiError;
    }
    if (res.status >= 200 && res.status < 300) {
        // what was made, for the admin's counts
        if (url === '/api/plan/session' && (body as { step?: string } | null)?.step === 'flow') countUse('session');
        if (url === '/api/plan/game') countUse('activity');
        return res.data as T;
    }
    const data = res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : {};
    const e = new Error(errorMessage({ response: { status: res.status, data: res.data } })) as ApiError;
    e.status = res.status;
    if (typeof data.retryAfter === 'number') e.retryAfter = data.retryAfter;
    if (data.daily === true) e.daily = true;
    if (data.setup === true) e.setup = true;
    throw e;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** How long one part keeps trying before it is reported as failed. */
const KEEP_TRYING_MS = 5 * 60 * 1000;

/**
 * Keeps trying until the part is made, so a busy moment does not fail the plan:
 * Gemini busy, too slow, or its per-minute free limit reached: wait (as long as Gemini asks) and try again.
 * Stops at once for something the teacher must fix (e.g. no key, a wrong key, no internet) or when today's
 * free limit is used up, and after about 5 minutes.
 */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
    const start = Date.now();
    let fails = 0;
    let fixed = 0;
    for (;;) {
        try {
            return await fn();
        } catch (err) {
            const e = err as ApiError;
            fails += 1;
            if (e.setup) throw e;
            const status = e.status || 0;
            // A request the server cannot use (e.g. too large): one more try, then report it.
            if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
                if (fixed >= 1) throw e;
                fixed += 1;
                await sleep(1500);
                continue;
            }
            // Nothing can answer until Gemini's daily reset.
            if (e.daily) throw e;
            if (Date.now() - start > KEEP_TRYING_MS) throw e;
            let wait = Math.min(20, 2 * fails);
            if (status === 429 && !e.daily) wait = Math.min(45, Math.max(4, e.retryAfter || 15));
            else if (status === 503) wait = Math.min(30, Math.max(5, e.retryAfter || 8) + 3 * (fails - 1));
            if (retryListener) retryListener('The AI is busy right now. The app is waiting and trying again; please keep this page open.');
            await sleep(wait * 1000 + Math.random() * 1500);
        }
    }
}

export async function runPool(jobs: (() => Promise<void>)[], limit: number): Promise<void> {
    let next = 0;
    const worker = async () => {
        while (next < jobs.length) {
            const job = jobs[next];
            next += 1;
            await job();
        }
    };
    const workers = Array.from({ length: Math.min(limit, jobs.length) }, () => worker());
    await Promise.all(workers);
}
