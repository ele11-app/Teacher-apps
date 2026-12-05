// The AI behind the app. Google Gemini (free tier) when a key is set: a teacher's own key sent with the request,
// or the app's GEMINI_API_KEY secret. Without a key, AppDeploy's built-in AI (which uses AppDeploy credits).
import { ai, secrets } from '@appdeploy/sdk';

/** The platform stops a request after 30 seconds; give up a little earlier so the app gets a clear message. */
export const AI_TIME_LIMIT_MS = 26000;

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

/**
 * Passed instead of a key when the browser asks for the backup AI (AppDeploy's built-in AI, which uses AppDeploy credits),
 * because Gemini could not answer (busy for a while, or today's free limit used up).
 */
export const BACKUP_AI = 'use-backup-ai';

let appKey: { value: string; at: number } | null = null;

/** The teacher's own key if sent, else the app's key (re-read every 5 minutes), else '' (= AppDeploy's built-in AI). */
async function geminiKey(teacherKey: string): Promise<string> {
    const own = (teacherKey || '').trim();
    if (own === BACKUP_AI) return '';
    if (own) return own;
    if (appKey && Date.now() - appKey.at < 5 * 60 * 1000) return appKey.value;
    let value = '';
    try {
        const names = await secrets.listSecretNames();
        if (names.includes('GEMINI_API_KEY')) value = (await secrets.readSecret('GEMINI_API_KEY')).trim();
    } catch {
        value = '';
    }
    appKey = { value, at: Date.now() };
    return value;
}

// ---------- Gemini ----------

const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
/** Preferred models (free-tier Flash models first). The list is checked against the models the key can use. */
const PREFERRED = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

const modelCache = new Map<string, { models: string[]; at: number }>();

/** Models that were overloaded or too slow recently: tried last for a minute, so requests go to a model that answers. */
const busyUntil = new Map<string, number>();
const BUSY_MS = 60 * 1000;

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
                ? "Today's free Gemini limit is used up. It resets at 4:00 PM (Philippine time). Use \"Retry failed parts\" after that, or add your own free Gemini key in step 7."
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
}

/** One generateContent call, trying the next model when one is gone, overloaded, or its free limit is used up. */
async function gemini(key: string, req: GeminiReq): Promise<string> {
    const deadline = Date.now() + AI_TIME_LIMIT_MS;
    const all = await modelsFor(key, deadline);
    const now = Date.now();
    const isBusy = (m: string) => (busyUntil.get(m) || 0) > now;
    const models = [...all.filter((m) => !isBusy(m)), ...all.filter(isBusy)];
    let useSchema = !!req.schema;
    let useThinking = true;
    let lastErr: Error | null = null;
    for (let i = 0; i < models.length; i++) {
        if (deadline - Date.now() < 3000) break;
        const parts = req.parts.slice();
        if (req.schema && !useSchema && typeof parts[0].text === 'string') {
            parts[0] = { text: parts[0].text + '\n\nReturn only JSON that matches this JSON Schema:\n' + JSON.stringify(req.schema) };
        }
        const generationConfig: Record<string, unknown> = { maxOutputTokens: Math.min(16000, req.maxTokens + 2048) };
        if (req.schema) generationConfig.responseMimeType = 'application/json';
        if (req.schema && useSchema) generationConfig.responseSchema = geminiSchema(req.schema);
        if (useThinking) generationConfig.thinkingConfig = versionOf(models[i]) >= 3 ? { thinkingLevel: 'minimal' } : { thinkingBudget: 0 };
        const body: Record<string, unknown> = { contents: [{ role: 'user', parts }], generationConfig };
        if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
        let res: Response;
        try {
            res = await fetchTimeout(
                BASE + 'models/' + models[i] + ':generateContent',
                { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) },
                deadline - Date.now(),
            );
        } catch (e) {
            // Too slow (usually high demand): the next request starts with another model.
            if ((e as Error).message === 'TIMEOUT') busyUntil.set(models[i], Date.now() + BUSY_MS);
            throw e;
        }
        if (res.ok) {
            const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] };
            const c = (data.candidates || [])[0];
            const text = ((c && c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
            if (!text && c && c.finishReason && c.finishReason !== 'STOP') throw new Error('Gemini stopped (' + c.finishReason + '). Please try again.');
            return text;
        }
        const err = (await geminiError(res)) as Error & { modelGone?: boolean; schemaProblem?: boolean; thinkingProblem?: boolean };
        lastErr = err;
        if (err instanceof AiSetupError) throw err;
        if (err instanceof AiBusyError) {
            busyUntil.set(models[i], Date.now() + BUSY_MS);
            if (i + 1 < models.length) continue;
            throw err;
        }
        if (err instanceof AiQuotaError) {
            // Each model has its own free limits (per minute and per day): try the next one.
            if (i + 1 < models.length) continue;
            throw err;
        }
        if (err.thinkingProblem && useThinking) {
            useThinking = false;
            i--;
            continue;
        }
        if (err.schemaProblem && useSchema) {
            useSchema = false;
            i--;
            continue;
        }
        if (err.modelGone) {
            modelCache.delete(keyTag(key));
            continue;
        }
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
}

/** A structured (JSON) answer. */
export async function aiJson(o: JsonOpts): Promise<unknown> {
    const key = await geminiKey(o.key || '');
    let parsed: unknown;
    if (key) {
        const text = await gemini(key, {
            system: o.system,
            parts: [{ text: o.content ? o.prompt + '\n\nCONTENT TO READ:\n' + o.content : o.prompt }],
            maxTokens: o.maxTokens,
            schema: o.schema,
        });
        parsed = parseJson(text);
    } else if (o.content !== undefined) {
        const result = await withTimeout(
            ai.extract({
                system: o.system,
                prompt: o.prompt,
                content: o.content,
                schema: o.schema,
                maxTokens: o.maxTokens,
                temperature: o.temperature,
                maxRetries: 0,
                thinkingMode: 'NONE',
            }),
            AI_TIME_LIMIT_MS,
        );
        parsed = result.data;
    } else {
        const result = await withTimeout(
            ai.generate({
                system: o.system,
                prompt: o.prompt,
                schema: o.schema,
                maxTokens: o.maxTokens,
                temperature: o.temperature,
                thinkingMode: 'FAST',
                cache: !o.fresh,
            }),
            AI_TIME_LIMIT_MS,
        );
        parsed = parseJson(result.text);
    }
    if (!parsed || typeof parsed !== 'object') throw new Error('The AI returned an incomplete answer. Please try again.');
    return parsed;
}

/** Text read from page images. */
export async function aiOcr(o: { images: Img[]; prompt: string; maxTokens: number; key?: string }): Promise<string> {
    const key = await geminiKey(o.key || '');
    if (key) {
        return gemini(key, {
            parts: [{ text: o.prompt }, ...o.images.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } }))],
            maxTokens: o.maxTokens,
        });
    }
    const result = await withTimeout(ai.ocr({ images: o.images, prompt: o.prompt, maxTokens: o.maxTokens, maxRetries: 0, thinkingMode: 'NONE' }), AI_TIME_LIMIT_MS);
    return result.text || '';
}

/** Which AI the app uses, and whether the Gemini key works (lists models only; uses no free requests). */
export async function aiStatus(teacherKey: string): Promise<{ provider: string; source: string; model: string; ok: boolean; message: string }> {
    const own = (teacherKey || '').trim();
    const key = await geminiKey(own);
    if (!key) return { provider: 'appdeploy', source: 'none', model: '', ok: true, message: "No Gemini key is set, so the app uses AppDeploy's built-in AI (AppDeploy credits)." };
    const source = own ? 'teacher' : 'app';
    try {
        const models = await modelsFor(key, Date.now() + 10000);
        return { provider: 'gemini', source, model: models[0] || '', ok: true, message: 'Google Gemini is ready (' + (models[0] || 'Flash') + ').' };
    } catch (e) {
        return { provider: 'gemini', source, model: '', ok: false, message: (e as Error).message === 'TIMEOUT' ? 'Gemini did not answer in time.' : (e as Error).message };
    }
}
