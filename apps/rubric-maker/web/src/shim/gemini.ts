// The AI behind the app: Google Gemini (free tier), called straight from the phone with the teacher's own
// free key (kept only on this phone). Same engine as ILAW Planner: it picks the best Flash model the key can use,
// moves to another model when one is busy or its free limit is used up, and explains problems in plain words.

import { loadGeminiKey } from './keys';

/** How long one AI request may take (photos of learners' work on mobile data can be slow). */
export const AI_TIME_LIMIT_MS = 90000;

export const NO_KEY_MESSAGE =
    'Add your free Gemini key first: tap "Gemini key" at the top of the app and paste the key from aistudio.google.com/apikey.';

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

/** A problem the teacher can fix (no key, or a wrong key). */
export class AiSetupError extends Error {}

/** Gemini is overloaded right now. Another model or a short wait usually helps. */
export class AiBusyError extends Error {}

const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
/** Preferred models (free-tier Flash models first). The list is checked against the models the key can use. */
const PREFERRED = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

const modelCache = new Map<string, { models: string[]; at: number }>();
const busyUntil = new Map<string, number>();
const BUSY_MS = 60 * 1000;

async function fetchTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), Math.max(1000, ms));
    try {
        return await fetch(url, { ...init, signal: ctl.signal });
    } catch (e) {
        if ((e as Error).name === 'AbortError') throw new Error('TIMEOUT');
        if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AiSetupError('This phone is offline. Connect to the internet to use the AI.');
        throw new Error('Gemini could not be reached. Check the internet connection and try again.');
    } finally {
        clearTimeout(t);
    }
}

const keyTag = (key: string) => key.slice(0, 6) + key.length + key.slice(-4);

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
    const ordered = Array.from(new Set([...flash.slice(0, 3), ...PREFERRED.filter((p) => names.includes(p)), ...lite.slice(0, 3)]));
    const models = ordered.length ? ordered : PREFERRED;
    modelCache.set(tag, { models, at: Date.now() });
    return models;
}

async function geminiError(res: Response): Promise<Error> {
    let body: { error?: { message?: string } } = {};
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
                ? "Today's free Gemini limit is used up. It resets at 4:00 PM (Philippine time). Please try again after that."
                : 'The free Gemini limit allows only a few requests per minute. Please wait a minute, then try again.',
            retry,
            daily,
        );
    }
    if (res.status === 500 || res.status === 503 || res.status === 504) return new AiBusyError('Gemini is very busy right now. Please wait a minute, then try again.');
    if (res.status === 400 && /api key not valid|API_KEY_INVALID/i.test(raw)) {
        return new AiSetupError('The Gemini API key is not valid. Copy it again from Google AI Studio (aistudio.google.com/apikey).');
    }
    if (res.status === 403) return new AiSetupError('This Gemini API key may not be used here (' + (msg || 'permission denied') + '). Check it in Google AI Studio.');
    const e = new Error('Gemini: ' + (msg || 'error ' + res.status)) as Error & { modelGone?: boolean; schemaProblem?: boolean; thinkingProblem?: boolean };
    e.modelGone = res.status === 404 || (res.status === 400 && /model/i.test(msg) && /not (found|supported)|unknown/i.test(msg));
    e.schemaProblem = res.status === 400 && /schema/i.test(msg);
    e.thinkingProblem = res.status === 400 && /thinking/i.test(msg);
    return e;
}

/** A JSON Schema in Gemini's format (upper-case types, keys kept in order). */
export function geminiSchema(s: Record<string, unknown>): Record<string, unknown> {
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

export type Thinking = 'NONE' | 'FAST' | 'DEEP';

export interface GeminiCall {
    system?: string;
    /** The conversation so far (one user turn for a single question). */
    contents: Record<string, unknown>[];
    maxTokens: number;
    temperature?: number;
    thinking?: Thinking;
    schema?: Record<string, unknown>;
    /** Functions the AI may call (for a research step). */
    functions?: { name: string; description: string; parameters: Record<string, unknown> }[];
}

export interface GeminiReply {
    /** The model's turn as Gemini returned it (keep it in the conversation when functions are used). */
    content: { role?: string; parts?: Record<string, unknown>[] };
    text: string;
    calls: { name: string; args: Record<string, unknown> }[];
}

function thinkingConfig(model: string, t: Thinking): Record<string, unknown> {
    if (versionOf(model) >= 3) return { thinkingLevel: t === 'DEEP' ? 'low' : 'minimal' };
    return { thinkingBudget: t === 'DEEP' ? 2048 : 0 };
}

/** One generateContent call, trying the next model when one is gone, overloaded, or its free limit is used up. */
export async function geminiCall(req: GeminiCall): Promise<GeminiReply> {
    const key = loadGeminiKey();
    if (!key) throw new AiSetupError(NO_KEY_MESSAGE);
    const deadline = Date.now() + AI_TIME_LIMIT_MS;
    const listed = await modelsFor(key, deadline);
    const now = Date.now();
    const isBusy = (m: string) => (busyUntil.get(m) || 0) > now;
    const models = [...listed.filter((m) => !isBusy(m)), ...listed.filter(isBusy)];
    let useSchema = !!req.schema;
    let useThinking = true;
    let lastErr: Error | null = null;
    for (let i = 0; i < models.length; i++) {
        if (deadline - Date.now() < 3000) break;
        let contents = req.contents;
        if (req.schema && !useSchema) {
            contents = contents.slice();
            const first = contents[0] as { role: string; parts: Record<string, unknown>[] };
            contents[0] = { ...first, parts: [...first.parts, { text: '\n\nReturn only JSON that matches this JSON Schema:\n' + JSON.stringify(req.schema) }] };
        }
        const generationConfig: Record<string, unknown> = { maxOutputTokens: Math.min(16000, req.maxTokens + 2048) };
        if (typeof req.temperature === 'number') generationConfig.temperature = req.temperature;
        if (req.schema) generationConfig.responseMimeType = 'application/json';
        if (req.schema && useSchema) generationConfig.responseSchema = geminiSchema(req.schema);
        if (useThinking) generationConfig.thinkingConfig = thinkingConfig(models[i], req.thinking || 'FAST');
        const body: Record<string, unknown> = { contents, generationConfig };
        if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
        if (req.functions && req.functions.length) {
            body.tools = [{ functionDeclarations: req.functions.map((f) => ({ name: f.name, description: f.description, parameters: geminiSchema(f.parameters) })) }];
        }
        let res: Response;
        try {
            res = await fetchTimeout(
                BASE + 'models/' + models[i] + ':generateContent',
                { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) },
                deadline - Date.now(),
            );
        } catch (e) {
            if ((e as Error).message === 'TIMEOUT') {
                busyUntil.set(models[i], Date.now() + BUSY_MS);
                throw new Error('Gemini took too long to answer. Please try again (fewer or smaller photos help).');
            }
            throw e;
        }
        if (res.ok) {
            const data = (await res.json()) as {
                candidates?: { content?: { role?: string; parts?: Record<string, unknown>[] }; finishReason?: string }[];
                promptFeedback?: { blockReason?: string };
            };
            const c = (data.candidates || [])[0];
            if (!c) throw new Error('Gemini did not answer' + (data.promptFeedback && data.promptFeedback.blockReason ? ' (' + data.promptFeedback.blockReason + ')' : '') + '. Please try again.');
            const parts = (c.content && c.content.parts) || [];
            const text = parts
                .filter((p) => !p.thought && typeof p.text === 'string')
                .map((p) => p.text as string)
                .join('');
            const calls = parts
                .filter((p) => p.functionCall && typeof p.functionCall === 'object')
                .map((p) => {
                    const fc = p.functionCall as { name?: string; args?: Record<string, unknown> };
                    return { name: String(fc.name || ''), args: fc.args || {} };
                });
            if (!text && !calls.length && c.finishReason && c.finishReason !== 'STOP') throw new Error('Gemini stopped (' + c.finishReason + '). Please try again.');
            return { content: { role: 'model', parts }, text, calls };
        }
        const err = (await geminiError(res)) as Error & { modelGone?: boolean; schemaProblem?: boolean; thinkingProblem?: boolean };
        lastErr = err;
        if (err instanceof AiSetupError) throw err;
        if (err instanceof AiBusyError || err instanceof AiQuotaError) {
            if (err instanceof AiBusyError) busyUntil.set(models[i], Date.now() + BUSY_MS);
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
    throw lastErr || new Error('Gemini took too long to answer. Please try again.');
}

/** JSON inside an AI answer (also when wrapped in ``` fences or surrounded by words). */
export function parseJson(text: string): unknown {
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

/** Which model the key will use, and whether it works (lists models only; uses no free requests). */
export async function geminiStatus(): Promise<{ ok: boolean; model: string; message: string }> {
    const key = loadGeminiKey();
    if (!key) return { ok: false, model: '', message: 'No Gemini key yet. Add your free key to make and check rubrics.' };
    try {
        const models = await modelsFor(key, Date.now() + 15000);
        return { ok: true, model: models[0] || '', message: 'Google Gemini is ready' + (models[0] ? ' (' + models[0] + ')' : '') + '.' };
    } catch (e) {
        return { ok: false, model: '', message: (e as Error).message === 'TIMEOUT' ? 'Gemini did not answer in time.' : (e as Error).message };
    }
}
