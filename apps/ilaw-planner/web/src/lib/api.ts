import { route } from '../server/router';
import { accountsOn, aiKey, cachedAccount, callServer, countUse } from './account';
import { creditsReady } from './credits';
import { noteCalls } from '../server/llm';
import type { AiCall } from '../server/llm';
import { AI_MODELS, DEFAULT_GEMINI, readAllowed } from './models';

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

const CLAUDE_KEY_STORE = 'ilaw.claudeKey';
const CLAUDE_ON_STORE = 'ilaw.useClaude';

/** The teacher's own Claude key (platform.claude.com), kept only on this device. */
export function loadClaudeKey(): string {
    try {
        return localStorage.getItem(CLAUDE_KEY_STORE) || '';
    } catch {
        return '';
    }
}

export function saveClaudeKey(key: string): void {
    try {
        if (key.trim()) localStorage.setItem(CLAUDE_KEY_STORE, key.trim());
        else localStorage.removeItem(CLAUDE_KEY_STORE);
    } catch {
        // storage blocked
    }
}

const AI_MODE_STORE = 'ilaw.aiMode';
const GEMINI_MODEL_STORE = 'ilaw.geminiModel';

/** The AI models this teacher may choose (the ILAW admin decides; without accounts, all of them). */
export function allowedModelsNow(): string[] {
    if (!accountsOn()) return AI_MODELS.map((m) => m.id);
    const a = cachedAccount();
    return readAllowed(a ? a.allowed_models : null);
}

/** The Gemini model the teacher chose, if the admin still allows it; else the first allowed one. */
export function loadGeminiModel(): string {
    const allowed = allowedModelsNow().filter((m) => m.startsWith('gemini-'));
    let m = '';
    try {
        m = localStorage.getItem(GEMINI_MODEL_STORE) || '';
    } catch {
        // storage blocked
    }
    if (m && allowed.includes(m)) return m;
    return allowed.includes(DEFAULT_GEMINI) ? DEFAULT_GEMINI : allowed[0] || DEFAULT_GEMINI;
}

export function saveGeminiModel(m: string): void {
    try {
        localStorage.setItem(GEMINI_MODEL_STORE, m);
    } catch {
        // storage blocked
    }
}
const GEMINI_PAID_STORE = 'ilaw.geminiPaid';

/** The teacher's main Gemini key is on a paid plan (billing on, Tier 1): much higher limits. */
export function geminiPaid(): boolean {
    try {
        return localStorage.getItem(GEMINI_PAID_STORE) === '1';
    } catch {
        return false;
    }
}

export function setGeminiPaid(on: boolean): void {
    try {
        if (on) localStorage.setItem(GEMINI_PAID_STORE, '1');
        else localStorage.removeItem(GEMINI_PAID_STORE);
    } catch {
        // storage blocked
    }
}

/**
 * Which AI writes the plans: Gemini; Claude only (Gemini is never used); or Claude with the Gemini key as the backup
 * for a part Claude cannot make.
 */
export type AiMode = 'gemini' | 'claude' | 'claude+gemini';

export function loadAiMode(): AiMode {
    try {
        // Once, with the version made for a paid Gemini key: back to Gemini (Claude stays one tap away).
        if (!localStorage.getItem('ilaw.aiModeBackToGemini')) {
            localStorage.setItem('ilaw.aiModeBackToGemini', '1');
            if (localStorage.getItem(AI_MODE_STORE) || localStorage.getItem(CLAUDE_ON_STORE)) {
                localStorage.setItem(AI_MODE_STORE, 'gemini');
                localStorage.removeItem(CLAUDE_ON_STORE);
            }
        }
        const m = localStorage.getItem(AI_MODE_STORE);
        if (m === 'gemini' || m === 'claude' || m === 'claude+gemini') return m;
        // Before the choice existed: Claude switched on meant Claude.
        return localStorage.getItem(CLAUDE_ON_STORE) === '1' ? 'claude' : 'gemini';
    } catch {
        return 'gemini';
    }
}

export function saveAiMode(m: AiMode): void {
    try {
        localStorage.setItem(AI_MODE_STORE, m);
        localStorage.removeItem(CLAUDE_ON_STORE);
    } catch {
        // storage blocked
    }
}

/** Claude writes the plans (the teacher chose it, has a Claude key, and the admin allows Claude). */
export function claudeOn(): boolean {
    return loadAiMode() !== 'gemini' && !!loadClaudeKey() && allowedModelsNow().includes('claude-haiku-5-5');
}

/** Claude only: no Gemini key is sent at all. */
export function claudeOnly(): boolean {
    return loadAiMode() === 'claude' && claudeOn();
}

/** Parts of a plan that can use their own Gemini key (from a separate Google Cloud project, so they have their own free limit). */
export type KeyPart = 'intentions' | 'flow' | 'checks' | 'ims' | 'slides' | 'activity' | 'test' | 'review';

/** In the order a plan is made. */
export const KEY_PARTS: { id: KeyPart; label: string; uses: string }[] = [
    { id: 'intentions', label: 'Intentions', uses: 'objectives, scope, learner context, resources, references' },
    { id: 'ims', label: 'Learning materials (IMs)', uses: "teacher's notes, readings, activity sheets, visual aids and their pictures" },
    { id: 'activity', label: 'Group activities on phones', uses: 'the Classroom Quiz activities and their photos' },
    { id: 'flow', label: 'Lesson flow', uses: 'the phases, main activity and examples of each session' },
    { id: 'checks', label: 'Checks', uses: 'differentiation, synthesis, formative checks and ways forward of each session' },
    { id: 'slides', label: 'PowerPoint', uses: 'the slides of each session' },
    { id: 'test', label: 'Test and performance task', uses: 'the end-of-lesson test and the performance task' },
    { id: 'review', label: 'Final check', uses: 'the last check of each finished session' },
];

const PART_KEYS_STORE = 'ilaw.geminiKeys';

/** Which part a request belongs to (other requests, e.g. reading the BoW or photos, use the main key). */
export function partOf(url: string, body?: unknown): KeyPart | null {
    if (url === '/api/plan/frame' || url === '/api/plan/frame-extras') return 'intentions';
    if (url === '/api/plan/session') return body && typeof body === 'object' && (body as { step?: unknown }).step === 'support' ? 'checks' : 'flow';
    if (url === '/api/plan/assessment' || url === '/api/plan/ptask') return 'test';
    if (url === '/api/plan/review') return 'review';
    if (url === '/api/plan/slides' || url === '/api/deck/art') return 'slides';
    if (url === '/api/plan/materials' || url === '/api/plan/differentiate' || url === '/api/pictures/choose') return 'ims';
    if (url === '/api/plan/game' || url === '/api/plan/activity' || url === '/api/plan/locate') return 'activity';
    return null;
}

/** The separate keys saved on this device (empty = that part uses the main key). */
export function loadPartKeys(): Partial<Record<KeyPart, string>> {
    try {
        const v = JSON.parse(localStorage.getItem(PART_KEYS_STORE) || '{}') as Record<string, unknown>;
        const out: Partial<Record<KeyPart, string>> = {};
        KEY_PARTS.forEach((p) => {
            if (typeof v[p.id] === 'string' && (v[p.id] as string).trim()) out[p.id] = (v[p.id] as string).trim();
        });
        return out;
    } catch {
        return {};
    }
}

export function savePartKey(part: KeyPart, key: string): void {
    try {
        const all = loadPartKeys();
        if (key.trim()) all[part] = key.trim();
        else delete all[part];
        if (Object.keys(all).length) localStorage.setItem(PART_KEYS_STORE, JSON.stringify(all));
        else localStorage.removeItem(PART_KEYS_STORE);
    } catch {
        // storage blocked
    }
}

/** Tells the app (e.g. with a short note) that a part is waiting to be tried again. */
let retryListener: ((message: string) => void) | null = null;
export function setRetryListener(fn: ((message: string) => void) | null): void {
    retryListener = fn;
}

/** A stand-in for "no Gemini key, but Claude is chosen", so the account check lets the request through. */
const CLAUDE_ONLY = '\u0000claude-only';

/** What was made, for the admin's counts. */
function countMade(url: string, body: unknown): void {
    if (url === '/api/plan/session' && (body as { step?: string } | null)?.step === 'flow') countUse('session');
    if (url === '/api/plan/game' || url === '/api/plan/activity') countUse('activity');
}

function failed(status: number, data: Record<string, unknown>, message: string): ApiError {
    const e = new Error(message) as ApiError;
    e.status = status;
    if (typeof data.retryAfter === 'number') e.retryAfter = data.retryAfter;
    if (data.daily === true) e.daily = true;
    if (data.setup === true) e.setup = true;
    return e;
}

async function viaServer<T>(url: string, body: unknown): Promise<T> {
    const { lesson, ...rest } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    countUse('request');
    let res: { status: number; data: unknown; calls?: unknown[] };
    try {
        res = await callServer(url, typeof lesson === 'string' ? lesson : '', rest);
    } catch (e) {
        throw failed(0, { setup: true }, (e as Error).message);
    }
    if (res.calls) noteCalls(res.calls as AiCall[]);
    if (res.status >= 200 && res.status < 300) {
        countMade(url, body);
        return res.data as T;
    }
    const data = res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : {};
    throw failed(res.status, data, errorMessage({ response: { status: res.status, data: res.data } }));
}

/** One AI request. body.lesson: the purchase it belongs to (with credits; see credits.ts). */
export async function post<T>(url: string, body: unknown, keyPart?: KeyPart): Promise<T> {
    // The teacher's own Gemini key goes with each request, so their own free limit is used.
    // PowerPoint, learning materials and group activities use their own key when the teacher saved one for them.
    const part = keyPart || partOf(url, body);
    // With a paid main key, every part uses it (the separate free keys would only bring back the free limits).
    const paid = geminiPaid();
    const partKey = part && !paid ? loadPartKeys()[part] || '' : '';
    const own = partKey || loadOwnKey();
    if (url !== '/api/ai/status' && typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offline = new Error('You are offline. Making a plan needs the internet (for the AI). Connect to Wi-Fi or mobile data and try again.') as ApiError;
        offline.setup = true;
        throw offline;
    }
    // With credits: made on ILAW's server, with ILAW's key. Nothing about keys leaves (or is on) this device.
    if (await creditsReady()) return viaServer<T>(url, body);
    // Claude, when the teacher chose it (their own key, so only where the ILAW admin allows own keys).
    let claude = claudeOn() ? loadClaudeKey() : '';
    if (accountsOn() && claude) {
        const a = cachedAccount();
        if (a && !a.own_key_allowed) claude = '';
    }
    // With ILAW accounts, the admin decides: AI on or paused, and the key (the one they gave, or the teacher's own).
    let key = own;
    try {
        // Claude only: the account check still runs (AI on, own keys allowed), but no Gemini key goes with the request.
        key = await aiKey(claude && claudeOnly() ? CLAUDE_ONLY : own || (claude ? CLAUDE_ONLY : ''));
        if (key === CLAUDE_ONLY || (claude && claudeOnly())) key = '';
    } catch (e) {
        const blocked = new Error((e as Error).message) as ApiError;
        blocked.setup = true;
        throw blocked;
    }
    const ai = url !== '/api/ai/status';
    if (ai) countUse('request');
    const payload =
        body && typeof body === 'object' && !Array.isArray(body)
            ? {
                  ...(body as Record<string, unknown>),
                  ...(key ? { aiKey: key, aiModel: loadGeminiModel() } : {}),
                  ...(claude ? { aiClaudeKey: claude } : {}),
                  ...(paid && key ? { aiPaid: true } : {}),
              }
            : body;
    let res: { status: number; data: unknown };
    try {
        // Runs on this phone (src/server/router.ts); only the AI request itself goes online, to Google Gemini.
        res = await route(url, payload);
    } catch (err) {
        throw new Error(errorMessage(err)) as ApiError;
    }
    if (res.status >= 200 && res.status < 300) {
        countMade(url, body);
        return res.data as T;
    }
    const data = res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : {};
    // Say which key it was, so the teacher knows which project's limit or key to look at.
    const whose = partKey && key === partKey ? (KEY_PARTS.find((x) => x.id === part) as { label: string }).label + ' key: ' : '';
    throw failed(res.status, data, whose + errorMessage({ response: { status: res.status, data: res.data } }));
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Waits before trying a part again (Gemini busy or at its per-minute limit), for the speed report. */
const waits: { at: number; ms: number }[] = [];

export function waitsSince(since: number): { at: number; ms: number }[] {
    return waits.filter((w) => w.at >= since);
}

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
    // A part that timed out or came back unreadable: two more tries, then it is reported (not five minutes of tries).
    let stuck = 0;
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
            if (status === 502 || status === 504) {
                stuck += 1;
                if (stuck > 2) throw e;
            }
            if (Date.now() - start > KEEP_TRYING_MS) throw e;
            let wait = Math.min(20, 2 * fails);
            if (status === 429 && !e.daily) wait = Math.min(45, Math.max(4, e.retryAfter || 15));
            else if (status === 503) wait = Math.min(30, Math.max(5, e.retryAfter || 8) + 3 * (fails - 1));
            if (retryListener) {
                retryListener(
                    status === 503 || status === 429
                        ? 'The AI is busy right now. The app is waiting and trying again; please keep this page open.'
                        : 'A part did not come through (' + (e.message || 'error').slice(0, 90) + '). The app is trying again; please keep this page open.',
                );
            }
            const ms = wait * 1000 + Math.random() * 1500;
            waits.push({ at: Date.now(), ms });
            if (waits.length > 400) waits.splice(0, waits.length - 400);
            await sleep(ms);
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
