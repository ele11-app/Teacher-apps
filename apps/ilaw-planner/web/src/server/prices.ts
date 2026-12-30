// What the AI companies charge, for the speed report and for the cost count on ILAW's server.
import type { AiCall } from './llm';

/** Prices in US dollars per million tokens (input, output), from the companies' price pages in December 2026. */
export function priceOf(model: string, at: number): { inp: number; out: number } | null {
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

/** One drawn picture (about 1K), in US dollars. Google charges 0.04 to 0.07 by model: the higher one is counted. */
const IMAGE_USD = 0.067;

/** What these requests cost, in US dollars. A model without a known price is counted at the price of the main model. */
export function costOf(list: AiCall[]): { usd: number; inTok: number; outTok: number } {
    let usd = 0;
    let inTok = 0;
    let outTok = 0;
    list.forEach((c) => {
        if (c.ok && /image|banana/i.test(c.model)) {
            usd += IMAGE_USD;
            return;
        }
        const p = priceOf(c.model, c.at) || { inp: 1.5, out: 7.5 };
        inTok += c.inTok || 0;
        outTok += c.outTok || 0;
        usd += ((c.inTok || 0) * p.inp + (c.outTok || 0) * p.out) / 1e6;
    });
    return { usd: Math.round(usd * 1e6) / 1e6, inTok, outTok };
}
