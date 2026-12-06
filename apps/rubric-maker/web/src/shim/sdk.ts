// Stand-in for the AppDeploy server SDK, so the Rubric Maker's original server code runs inside the app:
// router/json/error answer like before, and the AI calls go to Google Gemini with the teacher's own key.

import { AI_TIME_LIMIT_MS, AiQuotaError, AiSetupError, geminiCall, parseJson } from './gemini';
import type { Thinking } from './gemini';
import { nativeGet } from './native';

export interface Reply {
    status: number;
    data: unknown;
}

export function json(data: unknown, status = 200): Reply {
    return { status, data };
}

export function error(message: string, status = 500): Reply {
    return { status, data: { error: message } };
}

type Handler = (ctx: { body: unknown }) => Promise<Reply> | Reply;
export type Routes = Record<string, Handler[]>;

export function router(routes: Routes): Routes {
    return routes;
}

interface Img {
    data: string;
    mimeType: string;
}

interface ExtractOpts {
    system?: string;
    prompt: string;
    content?: string;
    images?: Img[];
    schema?: Record<string, unknown>;
    maxTokens?: number;
    temperature?: number;
    thinkingMode?: Thinking;
    maxRetries?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tries again after a short wait when Gemini is busy or answered badly (not when the key or daily limit is the problem). */
async function retrying<T>(times: number, run: () => Promise<T>): Promise<T> {
    let last: unknown = null;
    for (let i = 0; i <= Math.max(0, times); i++) {
        try {
            return await run();
        } catch (e) {
            last = e;
            if (e instanceof AiSetupError || (e instanceof AiQuotaError && e.daily)) throw e;
            if (i < times) await sleep(e instanceof AiQuotaError ? Math.min(30, e.retryAfter || 15) * 1000 : 2000);
        }
    }
    throw last;
}

function userTurn(o: ExtractOpts): Record<string, unknown> {
    const parts: Record<string, unknown>[] = [{ text: o.prompt }];
    if (o.content) parts.push({ text: '\n\nCONTENT TO READ:\n' + o.content });
    (o.images || []).forEach((im) => parts.push({ inlineData: { mimeType: im.mimeType, data: im.data } }));
    return { role: 'user', parts };
}

interface Tool {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
}

/** HTML of a web page as readable text. */
function pageText(html: string): { title: string; text: string } {
    try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('script,style,noscript,svg,iframe').forEach((n) => n.remove());
        // Keep links visible so search results can be followed.
        doc.querySelectorAll('a[href]').forEach((a) => {
            const href = a.getAttribute('href') || '';
            if (/^https?:\/\//.test(href)) a.append(' (' + href + ')');
        });
        const text = (doc.body ? doc.body.innerText || doc.body.textContent || '' : '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
        return { title: (doc.title || '').trim(), text };
    } catch {
        return { title: '', text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
    }
}

/** AI problems so far (the server code turns them into general messages; the app shows the real reason). */
export const aiProblems: { count: number; last: Error | null } = { count: 0, last: null };

function noting<T>(p: Promise<T>): Promise<T> {
    return p.catch((e: unknown) => {
        aiProblems.count += 1;
        aiProblems.last = e as Error;
        throw e;
    });
}

export const ai = {
    /** A structured (JSON) answer about a prompt, an optional document and photos. */
    async extract(o: ExtractOpts): Promise<{ data: unknown; text: string }> {
        return noting(retrying(o.maxRetries ?? 1, async () => {
            const r = await geminiCall({
                system: o.system,
                contents: [userTurn(o)],
                maxTokens: o.maxTokens || 4000,
                temperature: o.temperature,
                thinking: o.thinkingMode,
                schema: o.schema,
            });
            const data = parseJson(r.text);
            if (!data || typeof data !== 'object') throw new Error('The AI returned an incomplete answer. Please try again.');
            return { data, text: r.text };
        }));
    },

    /** Text (or JSON text, when a schema is given). */
    async generate(o: ExtractOpts): Promise<{ data: unknown; text: string }> {
        return noting(retrying(o.maxRetries ?? 1, async () => {
            const r = await geminiCall({
                system: o.system,
                contents: [userTurn(o)],
                maxTokens: o.maxTokens || 4000,
                temperature: o.temperature,
                thinking: o.thinkingMode,
                schema: o.schema,
            });
            return { data: o.schema ? parseJson(r.text) : null, text: r.text };
        }));
    },

    /** A short research task: the AI calls the given tools (e.g. web search) and finishes with emit_result. */
    async run(o: {
        system?: string;
        prompt: string;
        tools: Tool[];
        onToolCall: (name: string, args: Record<string, unknown>) => Promise<unknown>;
        maxSteps?: number;
        maxTokens?: number;
        temperature?: number;
        thinkingMode?: Thinking;
    }): Promise<{ data: unknown; text: string }> {
        const contents: Record<string, unknown>[] = [{ role: 'user', parts: [{ text: o.prompt }] }];
        const steps = Math.max(1, o.maxSteps || 4);
        for (let step = 0; step <= steps; step++) {
            const last = step === steps;
            const r = await geminiCall({
                system: o.system + (last ? ' You have no more tool calls left: call emit_result now with what you found.' : ''),
                contents,
                maxTokens: o.maxTokens || 2000,
                temperature: o.temperature,
                thinking: o.thinkingMode,
                functions: last ? o.tools.filter((t) => t.name === 'emit_result') : o.tools,
            });
            const done = r.calls.find((c) => c.name === 'emit_result');
            if (done) return { data: done.args, text: r.text };
            if (!r.calls.length) return { data: parseJson(r.text) || {}, text: r.text };
            contents.push(r.content);
            const answers: Record<string, unknown>[] = [];
            for (const c of r.calls) {
                let result: unknown;
                try {
                    result = await o.onToolCall(c.name, c.args);
                } catch (e) {
                    result = { error: (e as Error).message };
                }
                answers.push({ functionResponse: { name: c.name, response: { content: result } } });
            }
            contents.push({ role: 'user', parts: answers });
        }
        return { data: {}, text: '' };
    },

    /** Reads a web page (done by the Android app itself, so any site can be read). */
    async scrape(o: { url: string }): Promise<{ status: number; title: string; text: string }> {
        const res = await nativeGet(o.url, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36' }, Math.min(30000, AI_TIME_LIMIT_MS));
        const type = res.headers.get('Content-Type') || '';
        const raw = await res.text();
        const page = /html/i.test(type) || /^\s*</.test(raw) ? pageText(raw) : { title: '', text: raw };
        return { status: res.status, title: page.title, text: page.text };
    },
};
