// Where the time of the last plan went: the AI requests (which model, how long, which failed) and the waits.
import { aiCallsSince } from '../server/llm';
import { geminiPaid, waitsSince } from './api';

export interface SpeedReport {
    /** Drafting the intentions (0 when the plan was not started from the form). */
    intentionsMs: number;
    /** Building the sessions, test and other parts. */
    buildMs: number;
    requests: number;
    /** Average time of the requests that were answered. */
    avgMs: number;
    /** Time spent waiting before trying again (Gemini busy or at its per-minute limit). */
    waitedMs: number;
    /** Answered requests per model, most first. */
    models: { model: string; count: number; avgMs: number }[];
    busy: number;
    slow: number;
    limit: number;
    /** Other failed requests, by model and reason, most first. */
    errors: { model: string; detail: string; count: number }[];
    /** Tokens read and written by all requests (as the AI reported them). */
    inTok: number;
    outTok: number;
    /** Cost of the Claude requests (always paid), in US dollars. */
    claudeUsd: number;
    /** What the Gemini requests would cost on a paid Gemini key (free keys pay nothing), in US dollars; null when a model's price is not known. */
    geminiUsd: number | null;
    /** The Gemini key is paid (so the Gemini cost is real). */
    geminiPaid: boolean;
}

/** Prices in US dollars per million tokens (input, output), from the companies' price pages in December 2026. */
function priceOf(model: string, at: number): { inp: number; out: number } | null {
    if (/^claude-haiku-5-5/.test(model)) return { inp: 0.1, out: 0.5 };
    if (/^claude-sonnet-5-5/.test(model)) return { inp: 2, out: 10 };
    // Gemini 3.x Flash: introductory price until 31 December 2026, then double.
    if (/^gemini-(3\.\d+-flash|flash-latest)$/.test(model)) return at < Date.UTC(2027, 0, 1) ? { inp: 0.75, out: 3.75 } : { inp: 1.5, out: 7.5 };
    if (/^gemini-4-hydrogen/.test(model)) return { inp: 1.5, out: 7.5 };
    if (/^gemini-4-neon/.test(model)) return { inp: 3, out: 15 };
    if (/^gemini-4-(carbon|argon)/.test(model)) return { inp: 4, out: 20 };
    // Flash-Lite (the quick picture checks): about the price of 3.1 Flash-Lite.
    if (/^gemini-(3\.\d+-flash-lite|flash-lite-latest)$/.test(model)) return { inp: 0.25, out: 1.5 };
    if (/^gemini-2\.5-flash-lite/.test(model)) return { inp: 0.1, out: 0.4 };
    return null;
}

/** About how many pesos a dollar buys (for a rough peso figure only). */
const PESO_PER_USD = 58;

/** "$0.05 (about ₱3)" */
export function money(usd: number): string {
    const peso = usd * PESO_PER_USD;
    return '$' + (usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)) + ' (about ₱' + (peso < 10 ? peso.toFixed(1) : Math.round(peso)) + ')';
}

export function speedReport(runStart: number, intentionsMs: number, intentionsStart = 0): SpeedReport {
    const since = (intentionsStart && intentionsMs ? Math.min(intentionsStart, runStart) : runStart) - 1000;
    const calls = aiCallsSince(since);
    const ok = calls.filter((c) => c.ok);
    const by = new Map<string, { count: number; ms: number }>();
    ok.forEach((c) => {
        const m = by.get(c.model) || { count: 0, ms: 0 };
        m.count += 1;
        m.ms += c.ms;
        by.set(c.model, m);
    });
    return {
        intentionsMs,
        buildMs: Date.now() - runStart,
        requests: calls.length,
        avgMs: ok.length ? Math.round(ok.reduce((a, c) => a + c.ms, 0) / ok.length) : 0,
        waitedMs: Math.round(waitsSince(since).reduce((a, w) => a + w.ms, 0)),
        models: Array.from(by.entries())
            .map(([model, v]) => ({ model, count: v.count, avgMs: Math.round(v.ms / v.count) }))
            .sort((a, b) => b.count - a.count),
        busy: calls.filter((c) => c.why === 'busy').length,
        slow: calls.filter((c) => c.why === 'slow').length,
        limit: calls.filter((c) => c.why === 'limit').length,
        inTok: calls.reduce((a, c) => a + (c.inTok || 0), 0),
        outTok: calls.reduce((a, c) => a + (c.outTok || 0), 0),
        claudeUsd: calls
            .filter((c) => /^claude-/.test(c.model))
            .reduce((a, c) => {
                const p = priceOf(c.model, c.at);
                return a + (p ? ((c.inTok || 0) * p.inp + (c.outTok || 0) * p.out) / 1e6 : 0);
            }, 0),
        geminiUsd: (() => {
            const g = calls.filter((c) => /^gemini-/.test(c.model) && ((c.inTok || 0) > 0 || (c.outTok || 0) > 0));
            let sum = 0;
            for (const c of g) {
                const p = priceOf(c.model, c.at);
                if (!p) return null;
                sum += ((c.inTok || 0) * p.inp + (c.outTok || 0) * p.out) / 1e6;
            }
            return sum;
        })(),
        geminiPaid: geminiPaid(),
        errors: Array.from(
            calls
                .filter((c) => !c.ok && (c.why === 'other' || c.why === 'network'))
                .reduce((m, c) => {
                    const k = c.model + '\u0000' + (c.detail || 'error');
                    m.set(k, (m.get(k) || 0) + 1);
                    return m;
                }, new Map<string, number>())
                .entries(),
        )
            .map(([k, count]) => ({ model: k.split('\u0000')[0], detail: k.split('\u0000')[1], count }))
            .sort((a, b) => b.count - a.count),
    };
}

/** "6 min 12 s", "38 s" */
export function duration(ms: number): string {
    const s = Math.round(ms / 1000);
    if (s < 60) return s + ' s';
    return Math.floor(s / 60) + ' min ' + (s % 60) + ' s';
}
