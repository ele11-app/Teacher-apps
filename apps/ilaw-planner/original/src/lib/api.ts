import { api } from '@appdeploy/client';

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
    /** The request went to the backup AI. */
    backup?: boolean;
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

/**
 * When Gemini cannot answer (busy for a while, or today's free limit used up), requests go to the app's backup AI
 * (AppDeploy's built-in AI, which uses AppDeploy credits) until this time, then Gemini is tried again.
 */
let backupUntil = 0;
/** The backup AI failed too (e.g. AppDeploy credits used up): do not use it before this time. */
let backupPausedUntil = 0;

function useBackupFor(ms: number): void {
    if (Date.now() >= backupPausedUntil) backupUntil = Math.max(backupUntil, Date.now() + ms);
}

/** Tells the app (e.g. with a short note) that a part is waiting to be tried again. */
let retryListener: ((message: string) => void) | null = null;
export function setRetryListener(fn: ((message: string) => void) | null): void {
    retryListener = fn;
}

export async function post<T>(url: string, body: unknown): Promise<T> {
    // The teacher's own Gemini key (if set) goes with each request, so their own free limit is used.
    const own = loadOwnKey();
    const backup = Date.now() < backupUntil && url !== '/api/ai/status';
    const payload =
        body && typeof body === 'object' && !Array.isArray(body)
            ? { ...(body as Record<string, unknown>), ...(own ? { aiKey: own } : {}), ...(backup ? { useBackup: true } : {}) }
            : body;
    try {
        const res = await api.post(url, payload);
        return res.data as T;
    } catch (err) {
        const e = new Error(errorMessage(err)) as ApiError;
        const r = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
        const data = r && r.data && typeof r.data === 'object' ? (r.data as Record<string, unknown>) : {};
        e.status = r ? r.status : undefined;
        if (typeof data.retryAfter === 'number') e.retryAfter = data.retryAfter;
        if (data.daily === true) e.daily = true;
        if (data.setup === true) e.setup = true;
        if (backup) e.backup = true;
        throw e;
    }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** How long one part keeps trying before it is reported as failed. */
const KEEP_TRYING_MS = 5 * 60 * 1000;

/**
 * Keeps trying until the part is made, so a busy moment does not fail the plan:
 * - Gemini busy, too slow, or its per-minute free limit reached: wait (as long as Gemini asks) and try again;
 * - still failing on the next try, or today's free limit used up: use the backup AI for a while;
 * - the backup AI fails too: go back to Gemini and keep waiting.
 * Stops at once only for something the teacher must fix (e.g. a wrong key), and after about 5 minutes.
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
            if (e.backup) {
                backupUntil = 0;
                if (status !== 504) backupPausedUntil = Date.now() + 10 * 60 * 1000;
            } else if (e.daily) {
                useBackupFor(30 * 60 * 1000);
                // Nothing else can answer until Gemini's daily reset.
                if (Date.now() < backupPausedUntil) throw e;
            } else if (fails >= (status === 429 ? 4 : 2)) {
                // Busy or slow twice in a row (or the per-minute limit several times): let the backup AI answer for a while.
                useBackupFor(2 * 60 * 1000);
            }
            if (Date.now() - start > KEEP_TRYING_MS) throw e;
            let wait = Math.min(20, 2 * fails);
            if (status === 429 && !e.daily) wait = Math.min(45, Math.max(4, e.retryAfter || 15));
            else if (status === 503) wait = Math.min(30, Math.max(5, e.retryAfter || 8) + 3 * (fails - 1));
            if (Date.now() < backupUntil) wait = Math.min(wait, 2);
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
