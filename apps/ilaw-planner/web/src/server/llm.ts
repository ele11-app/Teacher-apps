// The AI behind the app: Google Gemini (free tier), called straight from the phone
// with the teacher's own free key (saved only on this phone).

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

const modelCache = new Map<string, { models: string[]; at: number }>();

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
type Think = 'minimal' | 'low' | 'budget0' | 'none';
const thinkLearned = new Map<string, Think>();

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
    if (t === 'minimal') return 'low';
    if (t === 'low' || t === 'budget0') return 'none';
    return null;
}

function thinkingConfig(t: Think): Record<string, unknown> | null {
    if (t === 'minimal' || t === 'low') return { thinkingLevel: t };
    if (t === 'budget0') return { thinkingBudget: 0 };
    return null;
}

/** Models that refuse ILAW's answer format (a JSON schema): the schema is sent as text to them from then on. */
const noSchema = new Set<string>();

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
}

const calls: AiCall[] = [];

/** The AI requests made since `since` (newest last), for the speed report. */
export function aiCallsSince(since: number): AiCall[] {
    return calls.filter((c) => c.at >= since);
}

function logCall(c: AiCall): void {
    calls.push(c);
    if (calls.length > 400) calls.splice(0, calls.length - 400);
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
    modelCache.set(tag, { models, at: Date.now() });
    return models;
}

async function geminiError(res: Response): Promise<Error> {
    let body: { error?: { message?: string; status?: string; details?: Record<string, unknown>[] } } = {};
    try {
        body = await res.json();
    } catch {
        // no body
    }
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
}

/** One generateContent call, trying the next model when one is gone, overloaded, or its free limit is used up. */
async function gemini(key: string, req: GeminiReq): Promise<string> {
    const start = Date.now();
    const listed = await modelsFor(key, start + timeLimit(req.maxTokens));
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
    const models = pool.map((m, i) => ({ m, i, r: rank(m) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.m);
    // A model that thinks a little (3.8 Flash) gets a little more time.
    const thinks = models.length > 0 && ['low', 'none'].includes(thinkFor(models[0]));
    const deadline = start + timeLimit(req.maxTokens) + (thinks ? 15000 : 0);
    let lastErr: Error | null = null;
    for (let i = 0; i < models.length; i++) {
        if (deadline - Date.now() < 3000) break;
        // The models that work for this key have reached their free limit, and the rest were just busy or too slow:
        // say so now (the app waits for the limit, or tells the teacher) instead of waiting on a struggling model.
        if (lastErr instanceof AiQuotaError && (isBusy(models[i]) || shaky(models[i]))) break;
        const think = thinkFor(models[i]);
        const useSchema = !!req.schema && !noSchema.has(models[i]);
        const parts = req.parts.slice();
        if (req.schema && !useSchema && typeof parts[0].text === 'string') {
            parts[0] = { text: parts[0].text + '\n\nReturn only JSON that matches this JSON Schema:\n' + JSON.stringify(req.schema) };
        }
        // Thinking counts toward the answer's length limit, so a model that thinks gets more room.
        const room = think === 'minimal' || think === 'budget0' ? 2048 : 4096;
        const generationConfig: Record<string, unknown> = { maxOutputTokens: Math.min(16000, req.maxTokens + room) };
        if (req.schema) generationConfig.responseMimeType = 'application/json';
        if (req.schema && useSchema) generationConfig.responseSchema = geminiSchema(req.schema);
        const tc = thinkingConfig(think);
        if (tc) generationConfig.thinkingConfig = tc;
        const body: Record<string, unknown> = { contents: [{ role: 'user', parts }], generationConfig };
        if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
        let res: Response;
        const t0 = Date.now();
        const done = (ok: boolean, why?: string, detail?: string) => logCall({ at: t0, ms: Date.now() - t0, model: models[i], ok, why, detail });
        // A model that was busy or too slow lately gets less time when another model can take over: a full answer of
        // this length normally comes well within it, and waiting the whole minute for a struggling model costs the most.
        const left = deadline - Date.now();
        const budget = shaky(models[i]) && i + 1 < models.length ? Math.min(left, 20000 + req.maxTokens * 4) : left;
        try {
            res = await fetchTimeout(
                BASE + 'models/' + models[i] + ':generateContent',
                { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) },
                budget,
            );
        } catch (e) {
            const timedOut = (e as Error).message === 'TIMEOUT';
            // Too slow (usually high demand): the next requests start with another model for a while.
            if (timedOut) markTrouble(models[i], true);
            done(false, timedOut ? 'slow' : 'network', timedOut ? undefined : 'no connection');
            // Cut short on purpose: the next model takes over in the time that is left.
            if (timedOut && budget < left - 1000 && deadline - Date.now() > 8000) continue;
            throw e;
        }
        if (res.ok) {
            const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] };
            const c = (data.candidates || [])[0];
            const text = ((c && c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
            if (!text && c && c.finishReason && c.finishReason !== 'STOP') {
                done(false, 'other', 'stopped (' + c.finishReason + ')');
                throw new Error('Gemini stopped (' + c.finishReason + '). Please try again.');
            }
            done(true);
            clearTrouble(models[i]);
            return text;
        }
        const err = (await geminiError(res)) as Error & { modelGone?: boolean; schemaProblem?: boolean; thinkingProblem?: boolean };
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
                thinkLearned.set(models[i], next);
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
    throw lastErr || new Error('TIMEOUT');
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
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
        try {
            return JSON.parse(t.slice(start, end + 1));
        } catch {
            return null;
        }
    }
    return null;
}

export interface JsonOpts {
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
}

/** A structured (JSON) answer. */
export async function aiJson(o: JsonOpts): Promise<unknown> {
    const key = await geminiKey(o.key || '');
    if (!key) throw new AiSetupError(NO_KEY_MESSAGE);
    const text = await gemini(key, {
        system: o.system,
        parts: [{ text: o.content ? o.prompt + '\n\nCONTENT TO READ:\n' + o.content : o.prompt }],
        maxTokens: o.maxTokens,
        schema: o.schema,
        prefer: o.prefer,
    });
    const parsed = parseJson(text);
    if (!parsed || typeof parsed !== 'object') throw new Error('The AI returned an incomplete answer. Please try again.');
    return parsed;
}

/** A structured (JSON) answer about text and pictures sent together (e.g. which photo fits a slide). */
export async function aiJsonParts(o: { system: string; parts: Record<string, unknown>[]; schema: Record<string, unknown>; maxTokens: number; key?: string; prefer?: 'lite' }): Promise<unknown> {
    const key = await geminiKey(o.key || '');
    if (!key) throw new AiSetupError(NO_KEY_MESSAGE);
    const text = await gemini(key, { system: o.system, parts: o.parts, maxTokens: o.maxTokens, schema: o.schema, prefer: o.prefer });
    const parsed = parseJson(text);
    if (!parsed || typeof parsed !== 'object') throw new Error('The AI returned an incomplete answer. Please try again.');
    return parsed;
}

/** Text read from page images. */
export async function aiOcr(o: { images: Img[]; prompt: string; maxTokens: number; key?: string }): Promise<string> {
    const key = await geminiKey(o.key || '');
    if (!key) throw new AiSetupError(NO_KEY_MESSAGE);
    return gemini(key, {
        parts: [{ text: o.prompt }, ...o.images.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } }))],
        maxTokens: o.maxTokens,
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
