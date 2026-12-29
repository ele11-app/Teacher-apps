// Draws the formulas of mathText.ts: stacked fractions, roots with their bar and any exponent, on the plan's page
// (HTML), as Word equations and as PowerPoint equations a teacher can edit.
import { mathLinear } from './mathText';

export type MathNode = { t: 'text'; v: string } | { t: 'frac'; a: MathNode[]; b: MathNode[] } | { t: 'root'; a: MathNode[]; n: string } | { t: 'sup'; a: MathNode[] };

/** Index of the bracket that closes the one at i, or -1. */
function closing(s: string, i: number): number {
    const open = s[i];
    const close = open === '{' ? '}' : ')';
    let depth = 0;
    for (let j = i; j < s.length; j++) {
        if (s[j] === open) depth++;
        else if (s[j] === close && --depth === 0) return j;
    }
    return -1;
}

export function parseMath(s: string): MathNode[] {
    const out: MathNode[] = [];
    let text = '';
    const flush = () => {
        if (text) out.push({ t: 'text', v: text });
        text = '';
    };
    for (let i = 0; i < s.length; ) {
        if (s[i] === '{') {
            const e = closing(s, i);
            const m = e > 0 ? s.slice(e + 1).match(/^\s*\/\s*\{/) : null;
            if (m) {
                const b = e + m[0].length;
                const f = closing(s, b);
                if (f > 0) {
                    flush();
                    out.push({ t: 'frac', a: parseMath(s.slice(i + 1, e).trim()), b: parseMath(s.slice(b + 1, f).trim()) });
                    i = f + 1;
                    continue;
                }
            }
        }
        if (s[i] === '^' && s[i + 1] === '{') {
            const e = closing(s, i + 1);
            if (e > 0) {
                flush();
                out.push({ t: 'sup', a: parseMath(s.slice(i + 2, e)) });
                i = e + 1;
                continue;
            }
        }
        if (s[i] === '√') {
            const paren = s[i + 1] === '(' ? closing(s, i + 1) : -1;
            const word = s.slice(i + 1).match(/^[\p{L}\p{N}.²³]+/u);
            if (paren > 0 || word) {
                // a small raised number before the sign is the root's index: ³√8
                const n = text.match(/(?<![\p{L}\p{N})])[²³⁴⁵ⁿ]$/u);
                if (n) text = text.slice(0, -1);
                flush();
                out.push({ t: 'root', n: n ? n[0] : '', a: parseMath(paren > 0 ? s.slice(i + 2, paren) : word![0]) });
                i = paren > 0 ? paren + 1 : i + 1 + word![0].length;
                continue;
            }
        }
        text += s[i++];
    }
    flush();
    return out;
}

const NEEDS = /\}\s*\/\s*\{|√[(\p{L}\p{N}]|\^\{/u;
export const hasDrawnMath = (s: string) => NEEDS.test(s);

/** A word that belongs to the formula beside it (x, 2a, =, (3), mv²), not to the sentence. */
const mathy = (w: string) => /^[\p{N}\p{L}.()=+\-−×÷·±<>≤≥≠≈½πθΔλρμ°/,⁺⁻⁽⁾₊₋]+$/u.test(w) && !/[A-Za-z]{3,}/.test(w) && !/^(?:a|A|I|is|to|of|in|on|at|by|if|or|so|as|an|it|be|we|do|ng|sa|na|ay|at|kg|cm|mm|km)$/.test(w) && !/[.,]$/.test(w);

/** The text cut into sentence parts and whole formulas around each fraction or root. */
export function mathPieces(s: string): { math: boolean; v: string }[] {
    if (!hasDrawnMath(s)) return [{ math: false, v: s }];
    // words, with a formula that has spaces inside its brackets kept as one word
    const words: string[] = [];
    let cur = '';
    let depth = 0;
    for (const c of s) {
        if (c === '{' || c === '(') depth++;
        if ((c === '}' || c === ')') && depth) depth--;
        if (/\s/.test(c) && !depth) {
            words.push(cur, c);
            cur = '';
        } else cur += c;
    }
    words.push(cur);
    const isMath = words.map((w) => hasDrawnMath(w));
    const spread = (from: number, by: number) => {
        for (let j = from + by; j >= 0 && j < words.length; j += by) {
            if (/^\s*$/.test(words[j])) continue;
            if (isMath[j] || !mathy(words[j])) break;
            for (let k = from; k !== j + by; k += by) isMath[k] = true;
        }
    };
    words.forEach((w, i) => {
        if (hasDrawnMath(w)) {
            spread(i, 1);
            spread(i, -1);
        }
    });
    const out: { math: boolean; v: string }[] = [];
    words.forEach((w, i) => {
        // the space between two parts of one formula stays in it
        const m = /^\s*$/.test(w) ? !!isMath[i - 1] && !!isMath[i + 1] : isMath[i];
        const last = out[out.length - 1];
        if (last && last.math === m) last.v += w;
        else if (w) out.push({ math: m, v: w });
    });
    // a full stop, comma or bracketed remark around the formula belongs to the sentence
    return out.flatMap((p) => {
        const tail = p.math ? p.v.match(/^([\s\S]*[^.,;:?!])([.,;:?!]+)$/) : null;
        return tail ? [{ math: true, v: tail[1] }, { math: false, v: tail[2] }] : [p];
    });
}

// ---------- the plan's page ----------

const htmlOf = (n: MathNode[]): string =>
    n
        .map((x) =>
            x.t === 'text'
                ? x.v
                : x.t === 'sup'
                  ? '<sup>' + htmlOf(x.a) + '</sup>'
                  : x.t === 'root'
                    ? x.n + '√<span class="mx-r">' + htmlOf(x.a) + '</span>'
                    : '<span class="mx-f"><span class="mx-a">' + htmlOf(x.a) + '</span><span class="mx-b">' + htmlOf(x.b) + '</span></span>',
        )
        .join('');

/** Draws the formulas in the texts of a page (never inside its tags). */
export function mathHtml(html: string): string {
    return html.replace(/<[^>]*>|[^<]+/g, (part) => {
        if (part[0] === '<' || !hasDrawnMath(part)) return part;
        return mathPieces(part)
            .map((p) => (p.math ? '<span class="mx" data-m="' + p.v.replace(/"/g, '&quot;') + '">' + htmlOf(parseMath(p.v)) + '</span>' : p.v))
            .join('');
    });
}

// ---------- PowerPoint ----------

/** v is text of the slide's XML (already escaped). */
function omml(n: MathNode[], rPr: string): string {
    const run = (v: string) => '<m:r><m:rPr><m:sty m:val="p"/></m:rPr>' + rPr + '<m:t>' + v + '</m:t></m:r>';
    const ctrl = '<m:ctrlPr>' + rPr + '</m:ctrlPr>';
    let out = '';
    n.forEach((x) => {
        if (x.t === 'text') out += run(x.v);
        else if (x.t === 'frac') out += '<m:f><m:fPr>' + ctrl + '</m:fPr><m:num>' + omml(x.a, rPr) + '</m:num><m:den>' + omml(x.b, rPr) + '</m:den></m:f>';
        else if (x.t === 'root') out += '<m:rad><m:radPr>' + (x.n ? '' : '<m:degHide m:val="1"/>') + ctrl + '</m:radPr><m:deg>' + (x.n ? run(INDEX[x.n] || x.n) : '') + '</m:deg><m:e>' + omml(x.a, rPr) + '</m:e></m:rad>';
        else {
            // the exponent goes on the last letter, number or bracket before it
            const m = out.match(/(<m:r>(?:(?!<m:r>)[\s\S])*<m:t>)([^<]*?)(\([^()<]*\)|[^\s<])(<\/m:t><\/m:r>)$/);
            const base = m ? m[3] : '';
            if (m) out = out.slice(0, out.length - m[0].length) + (m[2] ? m[1] + m[2] + m[4] : '');
            out += '<m:sSup><m:sSupPr>' + ctrl + '</m:sSupPr><m:e>' + run(base) + '</m:e><m:sup>' + omml(x.a, rPr) + '</m:sup></m:sSup>';
        }
    });
    return out;
}
const INDEX: Record<string, string> = { '²': '2', '³': '3', '⁴': '4', '⁵': '5', ⁿ: 'n' };

const RUN = /<a:r>(<a:rPr\b[^>]*\/>|<a:rPr\b[\s\S]*?<\/a:rPr>)?<a:t>([^<]*)<\/a:t><\/a:r>/g;

/** One line version of a formula, with real raised text for exponents that have no character of their own. */
function linearRuns(text: string, rPr: string): string {
    const run = (v: string, p: string) => (v ? '<a:r>' + p + '<a:t>' + v + '</a:t></a:r>' : '');
    const sup = rPr.replace('<a:rPr', '<a:rPr baseline="30000"');
    return text
        .split(/(\^\{[^{}]*\})/)
        .map((x) => (x.startsWith('^{') ? run(mathLinear(x.slice(2, -1)), sup) : run(mathLinear(x), rPr)))
        .join('');
}

/**
 * A slide's formulas as PowerPoint equations. The way PowerPoint itself saves them: programs that know equations show
 * those, others show the same text box with the formula on one line, so no phone is left without it.
 */
export function mathSlideXml(xml: string): string {
    if (!/<a:t>[^<]*(?:\}\s*\/\s*\{|√|\^\{)/.test(xml)) return xml;
    const linear = (part: string) => part.replace(RUN, (m, p: string | undefined, t: string) => (hasDrawnMath(t) ? linearRuns(t, p || '<a:rPr/>') : m));
    const drawn = xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, (sp) => {
        if (!hasDrawnMath(sp.replace(/<[^>]*>/g, ' '))) return sp;
        const choice = sp.replace(RUN, (m, p: string | undefined, t: string) => {
            if (!hasDrawnMath(t)) return m;
            const rPr = p || '<a:rPr/>';
            const mPr = rPr
                .replace(/<a:(latin|ea|cs|sym)\b[^>]*\/>/g, '')
                .replace(/ (?:i|baseline)="[^"]*"/g, '')
                .replace(/^<a:rPr\b([^>]*)\/>$/, '<a:rPr$1></a:rPr>')
                .replace(/<\/a:rPr>$/, '<a:latin typeface="Cambria Math"/></a:rPr>');
            return mathPieces(t)
                .map((x) => (x.math ? '<a14:m><m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">' + omml(parseMath(x.v), mPr) + '</m:oMath></a14:m>' : '<a:r>' + rPr + '<a:t>' + x.v + '</a:t></a:r>'))
                .join('');
        });
        return (
            '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14">' +
            choice +
            '</mc:Choice><mc:Fallback>' +
            linear(sp) +
            '</mc:Fallback></mc:AlternateContent>'
        );
    });
    // Tables and anything else: on one line.
    return drawn.replace(/<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>/g, linear);
}
