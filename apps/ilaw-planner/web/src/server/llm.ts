// The AI behind the app: Google Gemini (free tier), called straight from the phone
// with the teacher's own free key (saved only on this phone).
import { mathDeep } from '../lib/mathText';

/** How long one AI request may take (phones on mobile data can be slow). Longer answers get more time (see timeLimit). */
export const AI_TIME_LIMIT_MS = 45000;

/**
 * Time for one request, by how long its answer may be: a long answer (e.g. materials with learning stations and an
 * experiment) that is cut off at 45 seconds is lost and must start over, which made such plans much slower.
 */
function timeLimit(maxTokens: number): number {
    return Math.min(120000, AI_TIME_LIMIT_MS + Math.max(0, maxTokens - 4000) * 15);
}

/** Shown when no key is saved yet. */
export const NO_KEY_MESSAGE =
    'Add your free Gemini key first: in step 7, under "AI service", tap "Add my own key" and paste the key from aistudio.google.com/apikey.';

export interface Img {
    data: string;
    mimeType: string;
}

/** Gemini's free limit was reached. `daily`: until the daily reset (midnight Pacific = 4 PM Philippine time). */
export class AiQuotaError extends Error {
    retryAfter: number;
    daily: boolean;
    constructor(message: string, retryAfter: number, daily: boolean) {
        super(message);
        this.retryAfter = retryAfter;
        this.daily = daily;
    }
}

/** A problem the teacher can fix (e.g. a wrong key). */
export class AiSetupError extends Error {}

/** Gemini is overloaded right now ("high demand", 500/503/504). Another model or a short wait usually helps. */
export class AiBusyError extends Error {
    retryAfter = 10;
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
        p.then(
            (v) => {
                clearTimeout(timer);
                resolve(v);
            },
            (e) => {
                clearTimeout(timer);
                reject(e);
            },
        );
    });
}

// ---------- Which key ----------

/** The teacher's own key (there is no app key or backup AI in the phone version). */
async function geminiKey(teacherKey: string): Promise<string> {
    return (teacherKey || '').trim();
}

// ---------- Gemini ----------

const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
/** Preferred models (free-tier Flash models first). The list is checked against the models the key can use. */
const PREFERRED = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

const modelCache = new Map<string, { models: string[]; names: string[]; at: number }>();

/** Models that were overloaded or too slow recently: tried last for a while, so requests go to a model that answers. */
const busyUntil = new Map<string, number>();
const BUSY_MS = 60 * 1000;
/** A model that is busy again and again (e.g. the newest Flash on free keys) is skipped for 10 minutes. */
const LONG_SKIP_MS = 10 * 60 * 1000;
/** A model that was too slow to answer in time is skipped longer: waiting for it again costs the most. */
const SLOW_MS = 10 * 60 * 1000;

/** When each model was busy or too slow in the last half hour (one mark per 5 seconds: requests sent together hear the same "busy"). */
const trouble = new Map<string, number[]>();
const TROUBLE_WINDOW_MS = 30 * 60 * 1000;
const TROUBLE_STORE = 'ilaw.aiTrouble';

// Remembered across restarts of the app, so the next plan does not start by asking a model that was just busy.
try {
    const saved = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(TROUBLE_STORE)) || '{}') as {
        until?: Record<string, number>;
        marks?: Record<string, number[]>;
    };
    const now = Date.now();
    Object.entries(saved.until || {}).forEach(([m, t]) => {
        if (typeof t === 'number' && t > now) busyUntil.set(m, Math.min(t, now + SLOW_MS));
    });
    Object.entries(saved.marks || {}).forEach(([m, list]) => {
        const recent = (Array.isArray(list) ? list : []).filter((t) => typeof t === 'number' && now - t < TROUBLE_WINDOW_MS);
        if (recent.length) trouble.set(m, recent);
    });
} catch {
    // nothing saved, or storage not available
}

function saveTrouble(): void {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(TROUBLE_STORE, JSON.stringify({ until: Object.fromEntries(busyUntil), marks: Object.fromEntries(trouble) }));
    } catch {
        // storage full or not available: only this run remembers
    }
}

/** A model was busy (or too slow): skip it for a minute, for 10 minutes when it keeps happening or when it was too slow. */
function markTrouble(model: string, slow: boolean): void {
    const now = Date.now();
    const list = (trouble.get(model) || []).filter((t) => now - t < TROUBLE_WINDOW_MS);
    if (!list.length || now - list[list.length - 1] > 5000) list.push(now);
    trouble.set(model, list);
    const skip = slow ? SLOW_MS : list.length >= 2 ? LONG_SKIP_MS : BUSY_MS;
    busyUntil.set(model, Math.max(busyUntil.get(model) || 0, now + skip));
    saveTrouble();
}

/** The model was busy or too slow in the last half hour. */
function shaky(model: string): boolean {
    const now = Date.now();
    return (trouble.get(model) || []).some((t) => now - t < TROUBLE_WINDOW_MS);
}

/** The model answered: it is no longer counted as troubled. */
function clearTrouble(model: string): void {
    if (!trouble.has(model)) return;
    trouble.delete(model);
    saveTrouble();
}

/** Models whose free limit this key has used up (per key and model): skipped until the limit resets, so no request is wasted on them. */
const limitUntil = new Map<string, number>();


/** Models this key cannot use (not found or not offered to it): skipped for hours instead of failing every request. */
const goneUntil = new Map<string, number>();
const GONE_MS = 6 * 60 * 60 * 1000;

/**
 * How much a model may think before it answers. Less thinking answers sooner; the plan's structure, rules and the
 * teacher's choices come from ILAW's prompts, so the lowest level a model accepts is used:
 * minimal for Gemini 3 to 3.7 Flash and Flash-Lite, low for 3.8 Flash and later (they refuse minimal),
 * no thinking (budget 0) for Gemini 2.x. When a model refuses its setting, the next one is used and remembered,
 * so the same refusal does not happen on every request.
 */
type Think = 'minimal' | 'low' | 'medium' | 'budget0' | 'none';
const thinkLearned = new Map<string, Think>();
/** The same for the final checks, which need a model to work every answer out again before it says what is wrong. */
const carefulLearned = new Map<string, Think>();

function carefulThinkFor(model: string): Think {
    const known = carefulLearned.get(model);
    if (known) return known;
    const v = versionOf(model);
    return v >= 3 || v === 0 ? 'medium' : thinkFor(model);
}

function thinkFor(model: string): Think {
    const known = thinkLearned.get(model);
    if (known) return known;
    const v = versionOf(model);
    if (v >= 3.8) return 'low';
    if (v >= 3) return 'minimal';
    // Names such as gemini-flash-latest point to the newest model, which may refuse minimal.
    if (v === 0) return /lite/.test(model) ? 'minimal' : 'low';
    return 'budget0';
}

function nextThink(t: Think): Think | null {
    if (t === 'medium' || t === 'minimal') return 'low';
    if (t === 'low' || t === 'budget0') return 'none';
    return null;
}

function thinkingConfig(t: Think): Record<string, unknown> | null {
    if (t === 'minimal' || t === 'low' || t === 'medium') return { thinkingLevel: t };
    if (t === 'budget0') return { thinkingBudget: 0 };
    return null;
}

/** Models that refuse ILAW's answer format (a JSON schema): the schema is sent as text to them from then on. */
const noSchema = new Set<string>();

/**
 * Answer formats that took too long to prepare (the AI prepares a big format before writing a word; for a session
 * with an experiment and learning stations this can take minutes): asked as text from then on, remembered across
 * restarts. Keys: "<model>:<format>".
 */
const slowFormats = new Map<string, number>();
const SLOW_FORMATS_STORE = 'ilaw.slowFormats';
/** A slow format is asked as text for 3 days, then tried again (the slowness may have been a busy moment). */
const SLOW_FORMAT_MS = 3 * 24 * 60 * 60 * 1000;
try {
    const saved = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(SLOW_FORMATS_STORE)) || '{}') as unknown;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        Object.entries(saved as Record<string, unknown>).forEach(([k, t]) => {
            if (typeof t === 'number' && Date.now() - t < SLOW_FORMAT_MS) slowFormats.set(k, t);
        });
    }
} catch {
    // nothing saved
}
function isSlowFormat(k: string): boolean {
    const t = slowFormats.get(k);
    return t !== undefined && Date.now() - t < SLOW_FORMAT_MS;
}
function unmarkSlowFormat(k: string): void {
    if (!slowFormats.delete(k)) return;
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(SLOW_FORMATS_STORE, JSON.stringify(Object.fromEntries(slowFormats.entries())));
    } catch {
        // only this run remembers
    }
}
function markSlowFormat(k: string): void {
    slowFormats.set(k, Date.now());
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(SLOW_FORMATS_STORE, JSON.stringify(Object.fromEntries(Array.from(slowFormats.entries()).slice(-200))));
    } catch {
        // only this run remembers
    }
}

/** Which AI an error came from, for the message the teacher sees. */
function fromAi<E>(e: E, name: string): E {
    if (e && typeof e === 'object' && !(e as { aiName?: string }).aiName) (e as { aiName?: string }).aiName = name;
    return e;
}

/** One AI request, for the speed report. */
export interface AiCall {
    at: number;
    ms: number;
    model: string;
    ok: boolean;
    /** Why it failed: busy, slow, limit, network, other. */
    why?: string;
    /** For other failures: what Gemini said, in short (for the speed report). */
    detail?: string;
    /** Tokens read and written (thinking included), as the AI reported them. */
    inTok?: number;
    outTok?: number;
    /** On ILAW's server: the teacher's request it was made for (many run at the same time there). */
    run?: string;
}

const calls: AiCall[] = [];

/** On ILAW's server: the AI requests made for one teacher's request, for what it cost. */
export function takeCallsOf(run: string): AiCall[] {
    const mine = calls.filter((c) => c.run === run);
    for (let i = calls.length - 1; i >= 0; i--) if (calls[i].run === run) calls.splice(i, 1);
    return mine;
}

/** Requests made on ILAW's server for this device (told to the admin only), for the speed report. */
export function noteCalls(list: AiCall[]): void {
    list.forEach(logCall);
}

/** The AI requests made since `since` (newest last), for the speed report. */
export function aiCallsSince(since: number): AiCall[] {
    return calls.filter((c) => c.at >= since);
}

function logCall(c: AiCall): void {
    calls.push(c);
    if (calls.length > 1000) calls.splice(0, calls.length - 1000);
}

/** When the free daily limit resets: midnight Pacific time (about 3 or 4 PM in the Philippines); 6 hours is a safe wait. */
const DAY_SKIP_MS = 6 * 60 * 60 * 1000;

async function fetchTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), Math.max(1000, ms));
    try {
        return await fetch(url, { ...init, signal: ctl.signal });
    } catch (e) {
        if ((e as Error).name === 'AbortError') throw new Error('TIMEOUT');
        throw e;
    } finally {
        clearTimeout(t);
    }
}

/** How long a streamed answer may pause between pieces before it counts as stalled. */
const IDLE_MS = 30000;
/** The longest one answer may take in all, even while it keeps coming. */
const TOTAL_MS = 5 * 60 * 1000;

function feedLines(text: string, onEvent: (d: unknown) => void): void {
    text.split(/\r?\n/).forEach((line) => {
        if (!line.startsWith('data:')) return;
        const d = line.slice(5).trim();
        if (d && d !== '[DONE]') onEvent(JSON.parse(d));
    });
}

/**
 * Sends a request whose answer is streamed in pieces. Waits up to `firstMs` for the first piece, then keeps reading
 * as long as pieces keep coming: a long answer that is still being written is never cut off by a clock, and one that
 * stalls (nothing for 30 seconds) is noticed at once. An answer sent whole (not streamed) is read too.
 */
async function postStream(url: string, init: RequestInit, firstMs: number, onEvent: (d: unknown) => void, totalMs = TOTAL_MS, stop?: AbortSignal): Promise<Response> {
    const ctl = new AbortController();
    if (stop) stop.addEventListener('abort', () => ctl.abort());
    let timer = setTimeout(() => ctl.abort(), Math.max(1000, firstMs));
    const total = setTimeout(() => ctl.abort(), Math.max(1000, Math.min(TOTAL_MS, totalMs)));
    const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => ctl.abort(), IDLE_MS);
    };
    try {
        const res = await fetch(url, { ...init, signal: ctl.signal });
        if (!res.ok) return res;
        const ct = res.headers.get('content-type') || '';
        if (!res.body || !/event-stream/i.test(ct)) {
            const t = await res.text();
            if (/^\s*(data:|event:)/.test(t)) feedLines(t, onEvent);
            else onEvent(JSON.parse(t));
            return res;
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let nl = buf.indexOf('\n');
            while (nl >= 0) {
                const line = buf.slice(0, nl).replace(/\r$/, '');
                buf = buf.slice(nl + 1);
                if (line.startsWith('data:')) {
                    const d = line.slice(5).trim();
                    if (d && d !== '[DONE]') {
                        onEvent(JSON.parse(d));
                        arm();
                    }
                }
                nl = buf.indexOf('\n');
            }
        }
        buf += dec.decode();
        if (buf.trim()) feedLines(buf, onEvent);
        return res;
    } catch (e) {
        if (ctl.signal.aborted || (e as Error).name === 'AbortError') throw new Error('TIMEOUT');
        throw e;
    } finally {
        clearTimeout(timer);
        clearTimeout(total);
    }
}

function keyTag(key: string): string {
    return key.slice(0, 6) + key.length + key.slice(-4);
}

function versionOf(name: string): number {
    const m = name.match(/^gemini-(\d+(?:\.\d+)?)-/);
    return m ? Number(m[1]) : 0;
}

/** The models this key can use for text, best first (cached 30 minutes). Also checks the key and the connection. */
async function modelsFor(key: string, deadline: number): Promise<string[]> {
    const tag = keyTag(key);
    const hit = modelCache.get(tag);
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.models;
    const res = await fetchTimeout(BASE + 'models?pageSize=1000', { headers: { 'x-goog-api-key': key } }, deadline - Date.now());
    if (!res.ok) throw await geminiError(res);
    const data = (await res.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
    const names = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((n) => /^gemini-/.test(n) && !/(image|tts|audio|live|embed|vision|thinking|exp|robotics|computer)/i.test(n));
    const flash = names.filter((n) => /-flash(-\d+)?$/.test(n)).sort((a, b) => versionOf(b) - versionOf(a));
    const lite = names.filter((n) => /-flash-lite(-\d+)?$/.test(n)).sort((a, b) => versionOf(b) - versionOf(a));
    const ordered = Array.from(new Set([...PREFERRED.filter((p) => names.includes(p)), ...flash.slice(0, 3), ...lite.slice(0, 3)]));
    const models = ordered.length ? ordered : PREFERRED;
    modelCache.set(tag, { models, names, at: Date.now() });
    return models;
}

async function geminiError(res: Response): Promise<Error> {
    let body: { error?: { message?: string; status?: string; details?: Record<string, unknown>[] } } = {};
    try {
        body = await res.json();
    } catch {
        // no body
    }
    return geminiErrorOf({ status: res.status }, body);
}

function geminiErrorOf(res: { status: number }, body: { error?: { message?: string; status?: string; details?: Record<string, unknown>[] } }): Error {
    const msg = (body.error && body.error.message) || '';
    const raw = JSON.stringify(body);
    if (res.status === 429) {
        const daily = /PerDay|per day|daily/i.test(raw);
        const m = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
        const retry = m ? Math.ceil(Number(m[1])) : daily ? 0 : 20;
        return new AiQuotaError(
            daily
                ? "Today's free Gemini limit is used up. It resets at 4:00 PM (Philippine time). Use \"Retry failed parts\" after that."
                : 'The free Gemini limit allows only a few requests per minute. Please wait a minute, then use "Retry failed parts".',
            retry,
            daily,
        );
    }
    // A prepaid Gemini account without balance: every key of it stops until more is bought. Trying again does not help.
    if (res.status === 402) {
        return new AiSetupError('The prepaid Gemini balance of this key is used up. Buy more in Google AI Studio (Billing); it works again after that.');
    }
    if (res.status === 500 || res.status === 503 || res.status === 504) {
        return new AiBusyError('Gemini is very busy right now. Please wait a minute, then use "Retry failed parts".');
    }
    if (res.status === 400 && /api key not valid|API_KEY_INVALID/i.test(raw)) {
        return new AiSetupError('The Gemini API key is not valid. Copy it again from Google AI Studio (aistudio.google.com/apikey).');
    }
    if (res.status === 403) {
        return new AiSetupError('This Gemini API key may not be used here (' + (msg || 'permission denied') + '). Check it in Google AI Studio.');
    }
    const e = new Error('Gemini: ' + (msg || 'error ' + res.status)) as Error & { statusCode?: number; modelGone?: boolean; schemaProblem?: boolean; thinkingProblem?: boolean };
    e.statusCode = res.status;
    e.modelGone = res.status === 404 || (res.status === 400 && /model/i.test(msg) && /not (found|supported)|unknown/i.test(msg));
    e.schemaProblem = res.status === 400 && /schema/i.test(msg);
    e.thinkingProblem = res.status === 400 && /thinking/i.test(msg);
    return e;
}

/** Schema in Gemini's format (upper-case types; keys kept in order). */
function geminiSchema(s: Record<string, unknown>): Record<string, unknown> {
    const type = String(s.type || 'string').toUpperCase();
    const out: Record<string, unknown> = { type };
    if (typeof s.description === 'string') out.description = s.description;
    if (Array.isArray(s.enum)) out.enum = s.enum;
    if (type === 'OBJECT' && s.properties && typeof s.properties === 'object') {
        const props = s.properties as Record<string, Record<string, unknown>>;
        const mapped: Record<string, unknown> = {};
        Object.keys(props).forEach((k) => {
            mapped[k] = geminiSchema(props[k]);
        });
        out.properties = mapped;
        out.propertyOrdering = Object.keys(props);
        if (Array.isArray(s.required)) out.required = s.required;
    }
    if (type === 'ARRAY' && s.items && typeof s.items === 'object') out.items = geminiSchema(s.items as Record<string, unknown>);
    return out;
}

interface GeminiReq {
    system?: string;
    parts: Record<string, unknown>[];
    maxTokens: number;
    schema?: Record<string, unknown>;
    /** 'lite': try the faster Flash-Lite models first (for quick checks such as choosing pictures). */
    prefer?: 'lite';
    /** A final check: the model thinks longer, because it must solve everything again to find what is wrong. */
    careful?: boolean;
    /** The model the teacher chose (and the admin allows), tried first for the main parts when this key can use it. */
    model?: string;
    run?: string;
    /** The time (ms) when the answer must be there: ILAW's server is stopped after some minutes. */
    until?: number;
    /** Two requests race (see raced): told the model being asked, told when its answer starts, and stopped when the other one won. */
    onModel?: (model: string) => void;
    onFirst?: () => void;
    stop?: AbortSignal;
    /** The second of the two: another full Flash model than this one, never a lighter one. */
    otherThan?: string;
}

/** What is left until `until`, or no limit. */
function leftOf(until?: number): number {
    return until ? until - Date.now() : TOTAL_MS;
}

/** One generateContent call, trying the next model when one is gone, overloaded, or its free limit is used up. */
async function gemini(key: string, req: GeminiReq): Promise<string> {
    const start = Date.now();
    const capped = (t: number) => (req.until ? Math.min(t, req.until) : t);
    const listed = await modelsFor(key, capped(start + timeLimit(req.maxTokens)));
    const all = req.prefer === 'lite' ? [...listed.filter((m) => /lite/.test(m)), ...listed.filter((m) => !/lite/.test(m))] : listed;
    const now = Date.now();
    const tag = keyTag(key);
    const isBusy = (m: string) => (busyUntil.get(m) || 0) > now || (limitUntil.get(tag + m) || 0) > now;
    const isGone = (m: string) => (goneUntil.get(tag + m) || 0) > now;
    // Best model first, except: models that were busy or too slow in the last half hour come after the ones that have
    // been answering (so a struggling model is tried again only every half hour, not on every request), models being
    // skipped now (busy, or at a free limit) come last, and models this key cannot use are left out.
    const usable = all.filter((m) => !isGone(m));
    const pool = usable.length ? usable : all;
    // A lighter model never moves ahead of a full Flash model for the main parts (or the other way round for quick checks).
    const tier = (m: string) => (/lite/.test(m) === (req.prefer === 'lite') ? 0 : 1);
    const rank = (m: string) => (isBusy(m) ? 4 : 0) + tier(m) * 2 + (shaky(m) ? 1 : 0);
    let models = pool.map((m, i) => ({ m, i, r: rank(m) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.m);
    // The teacher's chosen model goes first for the main parts (quick checks keep Flash-Lite), unless it is being
    // skipped now; the usual models stay behind it as the backup. Stronger models (e.g. Gemini 4 Neon) are used only
    // when chosen: they are never in the usual list.
    const hit = modelCache.get(tag);
    const chosen = req.model && req.prefer !== 'lite' && hit && hit.names.includes(req.model) && !isBusy(req.model) && !isGone(req.model) ? req.model : '';
    if (chosen) models = [chosen, ...models.filter((m) => m !== chosen)];
    if (req.otherThan) {
        models = models.filter((m) => !/lite|latest/.test(m) && m !== req.otherThan && !isBusy(m));
        if (!models.length) throw new Error('No other model.');
    }
    // A model that thinks a little (3.8 Flash) gets a little more time.
    const thinks = models.length > 0 && ['low', 'none'].includes(thinkFor(models[0]));
    // The stronger Gemini 4 models think longer before they write.
    const slowThinker = models.length > 0 && /^gemini-4-(neon|carbon|argon)/.test(models[0]);
    let deadline = capped(start + timeLimit(req.maxTokens) + (req.careful ? 45000 : thinks ? 15000 : 0) + (slowThinker ? 60000 : 0));
    let lastErr: Error | null = null;
    // The format being tried as text after it was too slow (if that is slow too, the model was the cause, not the format).
    let formatRetry = '';
    for (let i = 0; i < models.length; i++) {
        if (deadline - Date.now() < 3000) break;
        // The models that work for this key have reached their free limit, and the rest were just busy or too slow:
        // say so now (the app waits for the limit, or tells the teacher) instead of waiting on a struggling model.
        if (lastErr instanceof AiQuotaError && (isBusy(models[i]) || shaky(models[i]))) break;
        const think = req.careful ? carefulThinkFor(models[i]) : thinkFor(models[i]);
        const fmt = req.schema ? models[i] + ':' + schemaSig(req.schema) : '';
        const useSchema = !!req.schema && !noSchema.has(models[i]) && !isSlowFormat(fmt);
        const parts = req.parts.slice();
        if (req.schema && !useSchema && typeof parts[0].text === 'string') {
            parts[0] = { text: parts[0].text + '\n\nReturn only JSON that matches this JSON Schema:\n' + JSON.stringify(req.schema) };
        }
        // Thinking counts toward the answer's length limit, so a model that thinks gets more room.
        const room = think === 'minimal' || think === 'budget0' ? 2048 : think === 'medium' ? 14000 : 4096;
        const generationConfig: Record<string, unknown> = { maxOutputTokens: Math.min(think === 'medium' ? 24000 : 16000, req.maxTokens + room) };
        if (req.schema) generationConfig.responseMimeType = 'application/json';
        if (req.schema && useSchema) generationConfig.responseSchema = geminiSchema(req.schema);
        const tc = thinkingConfig(think);
        if (tc) generationConfig.thinkingConfig = tc;
        const body: Record<string, unknown> = { contents: [{ role: 'user', parts }], generationConfig };
        if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
        if (req.stop && req.stop.aborted) throw new Error('STOPPED');
        if (req.onModel) req.onModel(models[i]);
        let res: Response;
        const t0 = Date.now();
        const done = (ok: boolean, why?: string, detail?: string, tok?: { inTok: number; outTok: number }) =>
            logCall({ at: t0, ms: Date.now() - t0, model: models[i], ok, why, detail, run: req.run, ...(tok || {}) });
        // A model that was busy or too slow lately gets less time when another model can take over: a full answer of
        // this length normally comes well within it, and waiting the whole minute for a struggling model costs the most.
        const left = deadline - Date.now();
        const budget = shaky(models[i]) && i + 1 < models.length ? Math.min(left, 20000 + req.maxTokens * 4) : left;
        // The answer streams in pieces: it may take as long as it keeps coming (see postStream).
        let streamed = '';
        let finish = '';
        let usage: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } = {};
        let streamErr: { code?: number; message?: string; status?: string } | null = null;
        try {
            res = await postStream(
                BASE + 'models/' + models[i] + ':streamGenerateContent?alt=sse',
                { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) },
                budget,
                (ev) => {
                    const d = ev as {
                        error?: { code?: number; message?: string; status?: string };
                        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
                        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
                    };
                    if (d.error) streamErr = d.error;
                    const c = (d.candidates || [])[0];
                    if (c) {
                        streamed += ((c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
                        if (streamed && req.onFirst) req.onFirst();
                        if (c.finishReason) finish = c.finishReason;
                    }
                    if (d.usageMetadata) usage = d.usageMetadata;
                },
                leftOf(req.until),
                req.stop,
            );
        } catch (e) {
            // The other request answered first: this model did nothing wrong.
            if (req.stop && req.stop.aborted) {
                done(false, 'other', 'another model answered first', { inTok: usage.promptTokenCount || 0, outTok: (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0) });
                throw new Error('STOPPED');
            }
            const timedOut = (e as Error).message === 'TIMEOUT';
            // Nothing came at all while a big answer format was in use: the format is the likely cause. Ask the same
            // model again at once with the format as text (remembered for next time).
            // Only when the model has been answering (a struggling model is the likelier cause) and had its full time.
            if (timedOut && useSchema && !streamed && !shaky(models[i]) && budget >= left - 1000) {
                done(false, 'slow', 'answer format too slow to prepare; asked as text');
                formatRetry = fmt;
                markSlowFormat(fmt);
                // The asking-as-text try gets its own full time.
                deadline = capped(Date.now() + timeLimit(req.maxTokens) + (thinks ? 15000 : 0));
                i--;
                continue;
            }
            if (timedOut && formatRetry && !streamed) {
                unmarkSlowFormat(formatRetry);
                formatRetry = '';
            }
            // Too slow (usually high demand): the next requests start with another model for a while.
            if (timedOut) markTrouble(models[i], true);
            done(false, timedOut ? 'slow' : 'network', timedOut ? undefined : 'no connection');
            // Cut short on purpose: the next model takes over in the time that is left.
            if (timedOut && budget < left - 1000 && deadline - Date.now() > 8000) continue;
            throw e;
        }
        if (res.ok && !streamErr) {
            const u = usage;
            const tok = { inTok: u.promptTokenCount || 0, outTok: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
            const text = streamed;
            if ((!text || finish === 'MAX_TOKENS') && finish && finish !== 'STOP') {
                done(false, 'other', 'stopped (' + finish + ')', tok);
                throw new Error('Gemini stopped (' + finish + '). Please try again.');
            }
            done(true, undefined, undefined, tok);
            clearTrouble(models[i]);
            return text;
        }
        const se = streamErr as { code?: number; message?: string; status?: string } | null;
        const err = (se ? geminiErrorOf({ status: se.code || 500 }, { error: se }) : await geminiError(res)) as Error & {
            modelGone?: boolean;
            schemaProblem?: boolean;
            thinkingProblem?: boolean;
        };
        // A missing model says less than an earlier "busy" or "limit reached", so it does not replace that message.
        if (!(err.modelGone && lastErr)) lastErr = err;
        if (err instanceof AiSetupError) {
            done(false, 'other', 'key problem');
            throw err;
        }
        if (err instanceof AiBusyError) {
            done(false, 'busy');
            markTrouble(models[i], false);
            if (i + 1 < models.length) continue;
            throw err;
        }
        if (err instanceof AiQuotaError) {
            // Each model has its own free limits (per minute and per day): try the next one, and skip this one until its limit resets.
            done(false, 'limit');
            limitUntil.set(tag + models[i], Date.now() + (err.daily ? DAY_SKIP_MS : Math.max(20, err.retryAfter || 20) * 1000));
            if (i + 1 < models.length) continue;
            throw err;
        }
        if (err.thinkingProblem) {
            done(false, 'other', 'thinking setting "' + think + '" refused');
            const next = nextThink(think);
            if (next) {
                (req.careful ? carefulLearned : thinkLearned).set(models[i], next);
                i--;
            }
            continue;
        }
        if (err.schemaProblem && useSchema) {
            done(false, 'other', 'answer format refused');
            noSchema.add(models[i]);
            i--;
            continue;
        }
        if (err.modelGone) {
            done(false, 'other', 'model not available to this key');
            goneUntil.set(tag + models[i], Date.now() + GONE_MS);
            continue;
        }
        done(false, 'other', 'error ' + ((err as Error & { statusCode?: number }).statusCode || '') + ': ' + err.message.replace(/^Gemini: /, '').slice(0, 80));
        throw err;
    }
    throw fromAi(lastErr || new Error('TIMEOUT'), 'Gemini');
}

/** How long the first model may stay silent before another one is asked too; a careful check thinks longer first. */
const RACE_MS = 9000;
const RACE_CAREFUL_MS = 35000;

/**
 * On ILAW's server (a paid key): when the model has not started to answer, another full Flash model is asked the same
 * thing and the first complete answer is used, so one crowded model does not hold up the whole plan.
 */
function raced(key: string, req: GeminiReq): Promise<string> {
    if (!req.run || req.prefer === 'lite') return gemini(key, req);
    return new Promise<string>((resolve, reject) => {
        const a = new AbortController();
        const b = new AbortController();
        let model = '';
        let over = false;
        let second = false;
        let failed: unknown = null;
        const win = (t: string, other: AbortController) => {
            if (over) return;
            over = true;
            clearTimeout(timer);
            other.abort();
            resolve(t);
        };
        const timer = setTimeout(() => {
            if (over || !model) return;
            second = true;
            gemini(key, { ...req, otherThan: model, stop: b.signal }).then(
                (t) => win(t, a),
                () => {
                    second = false;
                    if (failed && !over) reject(failed);
                },
            );
        }, req.careful ? RACE_CAREFUL_MS : RACE_MS);
        gemini(key, { ...req, onModel: (m) => (model = m), onFirst: () => clearTimeout(timer), stop: a.signal }).then(
            (t) => win(t, b),
            (e) => {
                clearTimeout(timer);
                failed = e;
                if (!second && !over) reject(e);
            },
        );
    });
}

// ---------- Claude (optional, paid: the teacher's own key from platform.claude.com) ----------

/** The Claude model ILAW writes with: Haiku 5.5, fast and the cheapest. */
export const CLAUDE_MODEL = 'claude-haiku-5-5';
const CLAUDE_URL = 'https://api.anthropic.com/v1/';

function claudeHeaders(key: string): Record<string, string> {
    return {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
        // ILAW calls Claude straight from the phone with the teacher's own key, as it does Gemini.
        'anthropic-dangerous-direct-browser-access': 'true',
    };
}

/** Claude cannot be used now (key refused or credits used up): skipped until then, so the plan goes on with Gemini at once. */
const claudeOffUntil = new Map<string, number>();
const CLAUDE_OFF_MS = 10 * 60 * 1000;

/** Answer formats Claude could not take as a schema: sent as text in the prompt from then on. */
const claudeNoSchema = new Set<string>();

function schemaSig(s: Record<string, unknown>): string {
    const t = JSON.stringify(s);
    let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return t.length + ':' + h;
}

/** Schema in Claude's format: every object lists all its fields as required and allows no others. */
function claudeSchema(s: Record<string, unknown>): Record<string, unknown> {
    const type = String(s.type || 'string').toLowerCase();
    const out: Record<string, unknown> = { type };
    if (typeof s.description === 'string') out.description = s.description;
    if (Array.isArray(s.enum)) out.enum = s.enum;
    if (type === 'object') {
        const props = (s.properties && typeof s.properties === 'object' ? s.properties : {}) as Record<string, Record<string, unknown>>;
        const mapped: Record<string, unknown> = {};
        Object.keys(props).forEach((k) => {
            mapped[k] = claudeSchema(props[k]);
        });
        out.properties = mapped;
        out.required = Object.keys(props);
        out.additionalProperties = false;
    }
    if (type === 'array' && s.items && typeof s.items === 'object') out.items = claudeSchema(s.items as Record<string, unknown>);
    return out;
}

/** Claude may change the capital letters of a fixed choice ("Bullets" for "bullets"): put back the schema's own spelling. */
export function fixEnums(v: unknown, s: Record<string, unknown> | undefined): unknown {
    if (!s || v == null) return v;
    if (Array.isArray(s.enum) && typeof v === 'string') {
        const hit = (s.enum as unknown[]).find((e) => typeof e === 'string' && e.toLowerCase() === v.toLowerCase());
        return hit !== undefined ? hit : v;
    }
    if (Array.isArray(v) && s.items && typeof s.items === 'object') return v.map((x) => fixEnums(x, s.items as Record<string, unknown>));
    if (typeof v === 'object' && !Array.isArray(v) && s.properties && typeof s.properties === 'object') {
        const props = s.properties as Record<string, Record<string, unknown>>;
        const o = v as Record<string, unknown>;
        Object.keys(o).forEach((k) => {
            if (props[k]) o[k] = fixEnums(o[k], props[k]);
        });
    }
    return v;
}

const CLAUDE_IMAGES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/** The request's text and pictures as Claude content blocks. */
function claudeContent(parts: Record<string, unknown>[], schemaText: string): Record<string, unknown>[] {
    const blocks: Record<string, unknown>[] = [];
    parts.forEach((p) => {
        if (typeof p.text === 'string') blocks.push({ type: 'text', text: p.text });
        const inline = p.inlineData as { mimeType?: string; data?: string } | undefined;
        if (inline && typeof inline.data === 'string') {
            const mt = String(inline.mimeType || 'image/jpeg').toLowerCase();
            if (mt === 'application/pdf') blocks.push({ type: 'document', source: { type: 'base64', media_type: mt, data: inline.data } });
            else blocks.push({ type: 'image', source: { type: 'base64', media_type: CLAUDE_IMAGES.includes(mt) ? mt : 'image/jpeg', data: inline.data } });
        }
    });
    if (schemaText) blocks.push({ type: 'text', text: schemaText });
    if (!blocks.length) blocks.push({ type: 'text', text: '' });
    return blocks;
}

async function claudeError(res: Response): Promise<Error> {
    let body: { error?: { type?: string; message?: string } } = {};
    try {
        body = await res.json();
    } catch {
        // no body
    }
    const msg = (body.error && body.error.message) || '';
    const kind = (body.error && body.error.type) || '';
    if (res.status === 401) return new AiSetupError('The Claude API key is not valid. Copy it again from platform.claude.com (API keys).');
    if (res.status === 403) return new AiSetupError('This Claude API key may not be used here (' + (msg || 'permission denied') + ').');
    if (/credit balance|billing|purchase credits/i.test(msg)) {
        return new AiSetupError('Your Claude credits are used up. Add credits at platform.claude.com (Billing).');
    }
    if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after') || '') || 20;
        return new AiQuotaError('Claude allows only so many requests per minute. Please wait a minute, then use "Retry failed parts".', ra, false);
    }
    if (res.status === 529 || res.status >= 500 || kind === 'overloaded_error') return new AiBusyError('Claude is very busy right now. Please wait a minute, then use "Retry failed parts".');
    if (res.status === 404) return new AiSetupError('Claude Haiku 5.5 is not available to this Claude key (' + (msg || 'not found') + ').');
    const e = new Error('Claude: ' + (msg || 'error ' + res.status)) as Error & { statusCode?: number; schemaProblem?: boolean };
    e.statusCode = res.status;
    e.schemaProblem = res.status === 400 && !/max_tokens/i.test(msg) && /schema|output_config|format|compil|complex/i.test(msg);
    return e;
}

/**
 * Room for Claude's answer. Claude counts text in smaller pieces than Gemini (more tokens for the same words), so the
 * limits made for Gemini cut Claude's answers off. Only the tokens actually written are paid, so the room is generous.
 */
function claudeRoom(maxTokens: number): number {
    return Math.min(CLAUDE_MAX_OUT, Math.round(maxTokens * 2) + 2000);
}
/** The most Claude may write in one answer (lowered if the model says its limit is smaller). */
let CLAUDE_MAX_OUT = 32000;

/** One Claude request (Haiku 5.5). Schemas Claude cannot take are sent as text instead (once, then remembered). */
async function claude(key: string, req: GeminiReq, room?: number): Promise<string> {
    const tag = keyTag(key);
    if ((claudeOffUntil.get(tag) || 0) > Date.now()) throw new AiSetupError('Claude is not available with this key right now.');
    const sig = req.schema ? schemaSig(req.schema) : '';
    const useSchema = !!req.schema && !claudeNoSchema.has(sig) && !isSlowFormat(CLAUDE_MODEL + ':' + sig);
    const schemaText =
        req.schema && !useSchema
            ? 'Return only one JSON object (no markdown, no comments, no other text) that matches this JSON Schema. Escape quotes and line breaks inside strings.\nJSON Schema:\n' +
              JSON.stringify(req.schema)
            : '';
    const body: Record<string, unknown> = {
        model: CLAUDE_MODEL,
        max_tokens: room || claudeRoom(req.maxTokens),
        messages: [{ role: 'user', content: claudeContent(req.parts, schemaText) }],
    };
    if (req.system) body.system = req.system;
    if (req.schema && useSchema) body.output_config = { format: { type: 'json_schema', schema: claudeSchema(req.schema) } };
    // Streamed: a long answer may take as long as it keeps coming (see postStream).
    body.stream = true;
    const t0 = Date.now();
    const done = (ok: boolean, why?: string, detail?: string, tok?: { inTok: number; outTok: number }) =>
        logCall({ at: t0, ms: Date.now() - t0, model: CLAUDE_MODEL, ok, why, detail, run: req.run, ...(tok || {}) });
    let res: Response;
    let text = '';
    let stop = '';
    const usage: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number } = {};
    let streamErr: { type?: string; message?: string } | null = null;
    try {
        // A new answer format is prepared by Claude before it starts writing, so the first piece may take a while.
        res = await postStream(CLAUDE_URL + 'messages', { method: 'POST', headers: claudeHeaders(key), body: JSON.stringify(body) }, useSchema ? 60000 : 45000, (ev) => {
            const d = ev as {
                type?: string;
                message?: { usage?: typeof usage };
                delta?: { type?: string; text?: string; stop_reason?: string };
                usage?: typeof usage;
                error?: { type?: string; message?: string };
                content?: { type?: string; text?: string }[];
                stop_reason?: string;
            };
            if (d.type === 'message_start' && d.message && d.message.usage) Object.assign(usage, d.message.usage);
            else if (d.type === 'content_block_delta' && d.delta && d.delta.type === 'text_delta') text += d.delta.text || '';
            else if (d.type === 'message_delta') {
                if (d.delta && d.delta.stop_reason) stop = d.delta.stop_reason;
                if (d.usage) Object.assign(usage, d.usage);
            } else if (d.type === 'error') streamErr = d.error || { message: 'error' };
            else if (d.type === 'message') {
                // the whole answer at once (not streamed)
                text = (d.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
                stop = d.stop_reason || '';
                if (d.usage) Object.assign(usage, d.usage);
            }
        });
    } catch (e) {
        const timedOut = (e as Error).message === 'TIMEOUT';
        // Nothing written yet while the answer format was being prepared: ask again at once with the format as text
        // (remembered for next time).
        if (timedOut && useSchema && !text) {
            done(false, 'slow', 'answer format too slow to prepare; asked as text');
            markSlowFormat(CLAUDE_MODEL + ':' + sig);
            try {
                return await claude(key, req, room);
            } catch (e2) {
                // Slow as text too: Claude itself was slow, not the format.
                if ((e2 as Error).message === 'TIMEOUT') unmarkSlowFormat(CLAUDE_MODEL + ':' + sig);
                throw e2;
            }
        }
        done(false, timedOut ? 'slow' : 'network', timedOut ? undefined : 'no connection');
        throw fromAi(e, 'Claude Haiku 5.5');
    }
    const se = streamErr as { type?: string; message?: string } | null;
    if (se) {
        // An error in the middle of the answer (usually "overloaded").
        const busy = /overloaded|api_error/i.test(se.type || '');
        done(false, busy ? 'busy' : 'other', busy ? undefined : 'stopped: ' + (se.message || se.type || 'error').slice(0, 60));
        if (busy) throw new AiBusyError('Claude is very busy right now. Please wait a minute, then use "Retry failed parts".');
        throw new Error('Claude: ' + (se.message || 'the answer stopped'));
    }
    if (res.ok) {
        const u = usage;
        const tok = { inTok: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), outTok: u.output_tokens || 0 };
        const data = { stop_reason: stop };
        // Cut off: once more with twice the room (only the tokens written are paid).
        const had = body.max_tokens as number;
        if (data.stop_reason === 'max_tokens' && had < CLAUDE_MAX_OUT) {
            done(false, 'other', 'answer too long, asked again with more room', tok);
            return claude(key, req, Math.min(CLAUDE_MAX_OUT, had * 2));
        }
        if (data.stop_reason === 'max_tokens' || data.stop_reason === 'refusal') {
            done(false, 'other', 'stopped (' + data.stop_reason + ')', tok);
            throw new Error(data.stop_reason === 'refusal' ? 'Claude did not write this part. Please try again.' : 'Claude\'s answer was too long and was cut off. Please try again.');
        }
        done(true, undefined, undefined, tok);
        return text;
    }
    const err = (await claudeError(res)) as Error & { schemaProblem?: boolean; statusCode?: number };
    if (err instanceof AiSetupError) {
        done(false, 'other', /credits/.test(err.message) ? 'credits used up' : /not valid/.test(err.message) ? 'key not valid' : 'key problem');
        claudeOffUntil.set(tag, Date.now() + CLAUDE_OFF_MS);
        throw err;
    }
    if (err instanceof AiBusyError) {
        done(false, 'busy');
        throw err;
    }
    if (err instanceof AiQuotaError) {
        done(false, 'limit');
        throw err;
    }
    if (err.schemaProblem && useSchema) {
        done(false, 'other', 'answer format refused');
        claudeNoSchema.add(sig);
        return claude(key, req, room);
    }
    // The model can write less than asked: use its own limit from now on.
    const lim = err.message.match(/max_tokens[^0-9]*\d+[^0-9]+(\d{4,6})/i);
    if (err.statusCode === 400 && lim && Number(lim[1]) < (body.max_tokens as number)) {
        done(false, 'other', 'answer room too large, using ' + lim[1]);
        CLAUDE_MAX_OUT = Number(lim[1]);
        return claude(key, req, Math.min(CLAUDE_MAX_OUT, body.max_tokens as number));
    }
    done(false, 'other', 'error ' + (err.statusCode || '') + ': ' + err.message.replace(/^Claude: /, '').slice(0, 80));
    throw err;
}

/**
 * Claude when the teacher chose it, else Gemini. When Claude cannot answer (no credits, key refused, busy, too slow,
 * an error), the same request goes to Gemini, so the plan still finishes; the speed report shows which model wrote what.
 */
async function ask(key: string, claudeKey: string, req: GeminiReq): Promise<string> {
    return askRead(key, claudeKey, req, (t) => t);
}

/** Like ask, and `read` turns the answer into what the caller needs; an answer it cannot read also goes to the backup. */
async function askRead<T>(key: string, claudeKey: string, req: GeminiReq, read: (text: string) => T): Promise<T> {
    const viaGemini = async () => {
        try {
            return read(await raced(key, req));
        } catch (e) {
            throw fromAi(e, 'Gemini');
        }
    };
    if (!claudeKey) return viaGemini();
    try {
        return read(await claude(claudeKey, req));
    } catch (e) {
        if (!key) throw fromAi(e, 'Claude Haiku 5.5');
        return viaGemini();
    }
}

/** A JSON answer as an object, or an error the app reports (and tries once or twice more). */
function readJson(text: string): object {
    const parsed = parseJson(text);
    if (!parsed || typeof parsed !== 'object') throw new Error('The AI returned an incomplete answer. Please try again.');
    return parsed;
}

/** Puts back fixed-choice spellings after Claude (harmless for Gemini answers). */
function cleanParsed(parsed: unknown, schema: Record<string, unknown> | undefined, stack = false): unknown {
    // Formulas with real characters (mv², not mv^2), for everything the AI writes.
    return mathDeep(fixEnums(parsed, schema), stack);
}

// ---------- What the handlers call ----------

function parseJson(text: string): unknown {
    if (!text) return null;
    let t = text.trim();
    if (t.startsWith('```')) t = t.replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim();
    try {
        return JSON.parse(t);
    } catch {
        // fall through
    }
    // JSON with words around it (an answer written as text): try each "{" from the start, up to the last "}".
    const end = t.lastIndexOf('}');
    let start = t.indexOf('{');
    for (let n = 0; start >= 0 && start < end && n < 25; n++) {
        try {
            return JSON.parse(t.slice(start, end + 1));
        } catch {
            start = t.indexOf('{', start + 1);
        }
    }
    return null;
}

export interface JsonOpts {
    /** The answer is shown on slides or in the plan, where fractions are drawn stacked (else they stay on one line). */
    stack?: boolean;
    system: string;
    prompt: string;
    /** A document to read (sent after the prompt). */
    content?: string;
    schema: Record<string, unknown>;
    maxTokens: number;
    temperature: number;
    fresh: boolean;
    /** The teacher's own Gemini key, if any. */
    key?: string;
    /** 'lite': try the faster Flash-Lite models first (smaller side parts), leaving Flash's free limit for the main parts. */
    prefer?: 'lite';
    /** A final check: the model thinks longer. */
    careful?: boolean;
    /** The teacher's own Claude key, when they chose Claude (Gemini is then used only when Claude cannot answer). */
    claudeKey?: string;
    /** The Gemini model the teacher chose. */
    model?: string;
    run?: string;
    until?: number;
}

/** A structured (JSON) answer. */
export async function aiJson(o: JsonOpts): Promise<unknown> {
    const key = await geminiKey(o.key || '');
    const ck = (o.claudeKey || '').trim();
    if (!key && !ck) throw new AiSetupError(NO_KEY_MESSAGE);
    const parsed = await askRead(
        key,
        ck,
        {
            system: o.system,
            parts: [{ text: o.content ? o.prompt + '\n\nCONTENT TO READ:\n' + o.content : o.prompt }],
            maxTokens: o.maxTokens,
            schema: o.schema,
            prefer: o.prefer,
            careful: o.careful,
            model: o.model,
            run: o.run,
            until: o.until,
        },
        readJson,
    );
    return cleanParsed(parsed, o.schema, o.stack);
}

/** A structured (JSON) answer about text and pictures sent together (e.g. which photo fits a slide). */
export async function aiJsonParts(o: {
    system: string;
    parts: Record<string, unknown>[];
    schema: Record<string, unknown>;
    maxTokens: number;
    key?: string;
    prefer?: 'lite';
    claudeKey?: string;
    model?: string;
    run?: string;
    until?: number;
}): Promise<unknown> {
    const key = await geminiKey(o.key || '');
    const ck = (o.claudeKey || '').trim();
    if (!key && !ck) throw new AiSetupError(NO_KEY_MESSAGE);
    const parsed = await askRead(key, ck, { system: o.system, parts: o.parts, maxTokens: o.maxTokens, schema: o.schema, prefer: o.prefer, model: o.model, run: o.run, until: o.until }, readJson);
    return cleanParsed(parsed, o.schema);
}

/** Text read from page images. */
export async function aiOcr(o: { images: Img[]; prompt: string; maxTokens: number; key?: string; claudeKey?: string; model?: string; run?: string; until?: number }): Promise<string> {
    const key = await geminiKey(o.key || '');
    const ck = (o.claudeKey || '').trim();
    if (!key && !ck) throw new AiSetupError(NO_KEY_MESSAGE);
    return ask(key, ck, {
        parts: [{ text: o.prompt }, ...o.images.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } }))],
        maxTokens: o.maxTokens,
        model: o.model,
        run: o.run,
        until: o.until,
    });
}

/** Which AI the app uses, and whether the Gemini key works (lists models only; uses no free requests). */
export async function aiStatus(teacherKey: string): Promise<{ provider: string; source: string; model: string; ok: boolean; message: string }> {
    const own = (teacherKey || '').trim();
    const key = await geminiKey(own);
    if (!key) return { provider: 'none', source: 'none', model: '', ok: false, message: 'No Gemini key yet. Add your free key below to start making plans.' };
    const source = 'teacher';
    try {
        const models = await modelsFor(key, Date.now() + 10000);
        return { provider: 'gemini', source, model: models[0] || '', ok: true, message: 'Google Gemini is ready (' + (models[0] || 'Flash') + ').' };
    } catch (e) {
        return { provider: 'gemini', source, model: '', ok: false, message: (e as Error).message === 'TIMEOUT' ? 'Gemini did not answer in time.' : (e as Error).message };
    }
}

/** Whether the teacher's Claude key works (lists the models; uses no credits). */
export async function aiClaudeStatus(claudeKey: string): Promise<{ provider: string; source: string; model: string; ok: boolean; message: string }> {
    const key = (claudeKey || '').trim();
    if (!key) return { provider: 'claude', source: 'none', model: '', ok: false, message: 'No Claude key yet.' };
    try {
        const res = await fetchTimeout(CLAUDE_URL + 'models?limit=100', { headers: claudeHeaders(key) }, 10000);
        if (!res.ok) throw await claudeError(res);
        const data = (await res.json()) as { data?: { id?: string }[] };
        const ids = (data.data || []).map((m) => String(m.id || ''));
        if (ids.length && !ids.includes(CLAUDE_MODEL)) {
            return { provider: 'claude', source: 'teacher', model: '', ok: false, message: 'This Claude key works, but Claude Haiku 5.5 is not in its model list.' };
        }
        claudeOffUntil.delete(keyTag(key));
        return { provider: 'claude', source: 'teacher', model: CLAUDE_MODEL, ok: true, message: 'Claude is ready (Haiku 5.5).' };
    } catch (e) {
        return { provider: 'claude', source: 'teacher', model: '', ok: false, message: (e as Error).message === 'TIMEOUT' ? 'Claude did not answer in time.' : (e as Error).message };
    }
}

// ---------- Pictures drawn by Gemini (paid keys only: Google's free tier cannot draw) ----------

/** Models that draw, the good low-cost ones first. */
const IMAGE_PREFERRED = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-nano-banana-3', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'];
const imageModelCache = new Map<string, { models: string[]; at: number }>();

/** The drawing models this key can use (cached 30 minutes; the preferred list when the key's list cannot be read). */
async function imageModelsFor(key: string, deadline: number): Promise<string[]> {
    const tag = keyTag(key);
    const hit = imageModelCache.get(tag);
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.models;
    let names: string[] = [];
    try {
        const res = await fetchTimeout(BASE + 'models?pageSize=1000', { headers: { 'x-goog-api-key': key } }, Math.max(5000, deadline - Date.now()));
        if (!res.ok) throw await geminiError(res);
        const data = (await res.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
        names = (data.models || [])
            .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
            .map((m) => String(m.name || '').replace(/^models\//, ''))
            .filter((n) => /image|banana/i.test(n) && !/(pro|edit|preview|exp)/i.test(n));
    } catch (e) {
        if (e instanceof AiSetupError) throw e;
    }
    const listed = IMAGE_PREFERRED.filter((m) => names.includes(m));
    const models = names.length ? [...listed, ...names.filter((n) => !listed.includes(n))] : IMAGE_PREFERRED;
    imageModelCache.set(tag, { models, at: Date.now() });
    return models;
}

/** One picture drawn from a description, in the given shape ('16:9', '21:9'...). */
export async function aiImage(o: { key: string; prompt: string; aspect: string; run?: string; until?: number }): Promise<Img> {
    const key = (o.key || '').trim();
    if (!key) throw new AiSetupError(NO_KEY_MESSAGE);
    const deadline = Math.min(Date.now() + 150000, o.until || Infinity);
    const models = await imageModelsFor(key, deadline);
    let last: Error | null = null;
    for (const m of models) {
        // The shape is asked for in the current way first, then the older way, then not at all (cropped later).
        for (const cfg of [{ responseFormat: { image: { aspectRatio: o.aspect, imageSize: '1K' } } }, { imageConfig: { aspectRatio: o.aspect, imageSize: '1K' } }, {}] as Record<string, unknown>[]) {
            if (Date.now() > deadline - 5000) throw last || new Error('TIMEOUT');
            const t0 = Date.now();
            const res = await fetchTimeout(
                BASE + 'models/' + m + ':generateContent',
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
                    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: o.prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], ...cfg } }),
                },
                Math.min(90000, deadline - Date.now()),
            );
            let body: Record<string, unknown> = {};
            try {
                body = (await res.json()) as Record<string, unknown>;
            } catch {
                // no body
            }
            if (res.ok) {
                const cands = (body.candidates as { content?: { parts?: Record<string, unknown>[] } }[]) || [];
                for (const c of cands) {
                    for (const p of (c.content && c.content.parts) || []) {
                        const inline = p.inlineData as { mimeType?: string; data?: string } | undefined;
                        if (inline && inline.data && !p.thought && /^image\//.test(inline.mimeType || 'image/png')) {
                            if (o.run) logCall({ at: t0, ms: Date.now() - t0, model: m, ok: true, run: o.run });
                            return { data: inline.data, mimeType: inline.mimeType || 'image/png' };
                        }
                    }
                }
                last = new Error('Gemini answered without a picture.');
                break;
            }
            const raw = JSON.stringify(body);
            // The request's way of asking for the shape is not known to this model: ask the next way.
            if (res.status === 400 && Object.keys(cfg).length && /Unknown name|Invalid JSON payload|imageConfig|responseFormat|aspect|imageSize/i.test(raw)) continue;
            // A free key: Google's free tier cannot draw (limit 0). No model will.
            if (res.status === 429 && /limit: 0|free_tier/i.test(raw)) throw new AiSetupError('Drawing pictures needs a paid Gemini key (Google’s free tier cannot draw pictures).');
            const err = geminiErrorOf({ status: res.status }, body as { error?: { message?: string; status?: string; details?: Record<string, unknown>[] } });
            if (err instanceof AiSetupError) throw err;
            last = err;
            break;
        }
    }
    throw last || new Error('No Gemini model could draw the picture.');
}
