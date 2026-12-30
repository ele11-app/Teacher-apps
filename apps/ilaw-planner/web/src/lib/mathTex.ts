// Finds the formulas that must be drawn in a text and writes them as LaTeX for the drawing engine (mathEngine.ts).
import { SUB, SUP } from './mathText';

const NEEDS = /⟦|\}\s*\/\s*\{|√[(\p{L}\p{N}]|\^\{|\\[a-zA-Z]{2,}/u;
/** True when the text has a formula that plain characters cannot show. */
export const hasDrawnMath = (s: string) => NEEDS.test(s);

const down = (map: Record<string, string>) => Object.fromEntries(Object.entries(map).filter(([k]) => !/[−–]/.test(k)).map(([k, v]) => [v, k])) as Record<string, string>;
const FROM_SUP = down(SUP);
const FROM_SUB = down(SUB);
const UNITS = new Set('kg g mg km m cm mm nm s ms min h hr N J kJ W kW V A Hz Pa kPa atm L mL mol K C F Ω eV cal kcal lb ft in mi mph kph rad ha dB T'.split(' '));
const FUNCS = new Set('sin cos tan cot sec csc log ln lim max min exp'.split(' '));

/** A word that belongs to the formula beside it (x, 2a, =, (3), mv²), not to the sentence. */
const mathy = (w: string) =>
    /^[\p{N}\p{L}.()=+\-−×÷·±<>≤≥≠≈√½πθΔλρμ°/,|!%]+$/u.test(w) && !/[A-Za-z]{3,}/.test(w.replace(/^(?:sin|cos|tan|log|lim)(?=$|[^a-z])/, '')) && !/^(?:a|A|I|is|to|of|in|on|at|by|if|or|so|as|an|it|be|we|do|no|ng|sa|na|ay|at|si|ni|ka|mo|ko|kg|cm|mm|km|o|e|i)$/.test(w) && !/[.,!]$/.test(w);

/** The text cut into sentence parts and whole formulas around each fraction, root or LaTeX. */
export function mathPieces(s: string): { math: boolean; v: string }[] {
    if (!hasDrawnMath(s)) return [{ math: false, v: s }];
    // words, with a formula that has spaces inside its brackets kept as one word
    const words: string[] = [];
    let cur = '';
    let depth = 0;
    for (const c of s) {
        if (c === '{' || c === '(' || c === '⟦') depth++;
        if ((c === '}' || c === ')' || c === '⟧') && depth) depth--;
        if (/\s/.test(c) && !depth) {
            words.push(cur, c);
            cur = '';
        } else cur += c;
    }
    words.push(cur);
    // A bracketed remark around a formula "(use v = {d}/{t})" is a sentence in brackets: its brackets stay text.
    const isMath = words.map((w) => hasDrawnMath(w));
    if (words.some((w, i) => isMath[i] && /^\([^⟦]*[A-Za-z]{3,}[^⟦]*\s/.test(w) && w.endsWith(')'))) {
        return words.flatMap((w, i) => (isMath[i] && /^\(.*\)$/s.test(w) ? [{ math: false, v: '(' }, ...mathPieces(w.slice(1, -1)), { math: false, v: ')' }] : isMath[i] ? mathPieces(w) : [{ math: false, v: w }]));
    }
    const spread = (from: number, by: number) => {
        for (let j = from + by, last = from; j >= 0 && j < words.length; j += by) {
            if (/^\s*$/.test(words[j])) continue;
            // "a = ..." is the acceleration, "a car" is not
            const symbol = /^[aAIeio]$/.test(words[j]) && /^[=<>≤≥≈+×−]/.test(words[j + 2] || '');
            if (isMath[j] || !(symbol || mathy(words[j]))) break;
            for (let k = last; k !== j + by; k += by) isMath[k] = true;
            last = j;
        }
    };
    const drawn = isMath.slice();
    words.forEach((_w, i) => {
        if (drawn[i]) {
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
    // "1. {3}/{4}": the item number, and a full stop or comma after the formula, belong to the sentence
    return out.flatMap((p) => {
        if (!p.math) return [p];
        const parts: { math: boolean; v: string }[] = [];
        let v = p.v;
        const tail = v.match(/^([\s\S]*?[^.,;:?!])([.,;:?!]+)$/);
        if (tail) v = tail[1];
        parts.push({ math: true, v });
        if (tail) parts.push({ math: false, v: tail[2] });
        return parts;
    });
}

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

/** Plain characters as LaTeX: raised and lowered digits, units upright, words as words. */
function chars(s: string, before = ''): string {
    let out = '';
    for (let i = 0; i < s.length; ) {
        const c = s[i];
        for (const [map, k] of [[FROM_SUP, '^'], [FROM_SUB, '_']] as const) {
            if (map[c]) {
                let run = '';
                while (i < s.length && map[s[i]]) run += map[s[i++]];
                out += k + '{' + run + '}';
            }
        }
        if (i >= s.length) break;
        const d = s[i];
        if (d !== c) continue;
        if (d === '\\') {
            const m = s.slice(i).match(/^\\(?:[a-zA-Z]+|.)/)!;
            out += m[0] + (/[a-zA-Z]$/.test(m[0]) ? ' ' : '');
            i += m[0].length;
            continue;
        }
        // a phrase ("mass of the object") is written as words, spaces and all
        const phrase = s.slice(i).match(/^\p{L}+(?:[ -]\p{L}+)+/u);
        if (phrase && phrase[0].split(/[ -]/).some((x) => x.length >= 3 && !FUNCS.has(x) && !UNITS.has(x)) && !/[⁰-₟²³¹]/.test(phrase[0])) {
            out += (/\s$/.test(s.slice(0, i)) && out ? '\\ ' : '') + '\\text{' + phrase[0] + '}';
            i += phrase[0].length;
            if (/^\s/.test(s.slice(i))) out += '\\ ';
            continue;
        }
        const w = s.slice(i).match(/^\p{L}+/u);
        if (w && !FROM_SUP[w[0][0]] && !FROM_SUB[w[0][0]]) {
            let word = w[0];
            const cut = Array.from(word).findIndex((x) => FROM_SUP[x] || FROM_SUB[x]);
            if (cut > 0) word = Array.from(word).slice(0, cut).join('');
            const prev = (before + s.slice(0, i)).replace(/\s+$/, '');
            const spaced = /\s$/.test(before + s.slice(0, i));
            const afterNumber = /\d$/.test(prev) || (word.length > 1 && /[½¼¾}]$/.test(prev));
            const afterUnit = /[\p{L}²³]\s*[/·]\s*$/u.test(prev) && /\d\s*\p{L}+[²³]?\s*[/·]\s*$/u.test(prev);
            if (/^[α-ωΑ-Ω]/.test(word)) out += word;
            else if (FUNCS.has(word)) out += '\\' + word + ' ';
            else if (UNITS.has(word) && ((afterNumber && spaced) || afterUnit)) out += (spaced ? '\\ ' : '') + '\\mathrm{' + word + '}';
            else if (word.length >= 3) out += (spaced && out ? '\\ ' : '') + '\\text{' + word + '}' + (/^\s/.test(s.slice(i + word.length)) ? '\\ ' : '');
            else if (word.length === 2 && word === word.toUpperCase()) out += '\\mathrm{' + word + '}';
            else out += word;
            i += word.length;
            continue;
        }
        if (d === '½') out += '\\frac{1}{2}';
        else if (d === '¼') out += '\\frac{1}{4}';
        else if (d === '¾') out += '\\frac{3}{4}';
        else if (d === '−' || d === '–') out += '-';
        else if (d === '°') out += '^{\\circ}';
        else if (d === ',' && /\d$/.test(s.slice(0, i)) && /^\d{3}(?!\d)/.test(s.slice(i + 1))) out += '{,}';
        else if (/[%#&$_]/.test(d)) out += '\\' + d;
        else if (d === '₱') out += '\\text{₱}';
        else if (d === '{' || d === '}') out += '\\' + d;
        else out += d;
        i++;
    }
    return out;
}

/** One formula of mathPieces as LaTeX. */
export function toTex(s: string): string {
    let out = '';
    let text = '';
    const flush = () => {
        out += chars(text, out ? '}' : '');
        text = '';
    };
    for (let i = 0; i < s.length; ) {
        if (s[i] === '⟦') {
            const e = s.indexOf('⟧', i);
            flush();
            out += ' ' + s.slice(i + 1, e < 0 ? s.length : e) + ' ';
            i = e < 0 ? s.length : e + 1;
            continue;
        }
        if (s[i] === '{') {
            const e = closing(s, i);
            const m = e > 0 ? s.slice(e + 1).match(/^\s*\/\s*\{/) : null;
            const b = m ? e + m[0].length : -1;
            const f = m ? closing(s, b) : -1;
            if (f > 0) {
                flush();
                out += '\\frac{' + toTex(s.slice(i + 1, e).trim()) + '}{' + toTex(s.slice(b + 1, f).trim()) + '}';
                i = f + 1;
                continue;
            }
        }
        if (s[i] === '^' && s[i + 1] === '{') {
            const e = closing(s, i + 1);
            if (e > 0) {
                flush();
                out += '^{' + toTex(s.slice(i + 2, e)) + '}';
                i = e + 1;
                continue;
            }
        }
        if (s[i] === '√') {
            const paren = s[i + 1] === '(' ? closing(s, i + 1) : -1;
            const word = s.slice(i + 1).match(/^(?:\d+(?:\.\d+)?|\p{L})[²³]?/u);
            if (paren > 0 || word) {
                // a small raised number before the sign is the root's index: ³√8
                const n = text.match(/(?<![\p{L}\p{N})])[²³⁴⁵⁶ⁿ]$/u);
                if (n) text = text.slice(0, -1);
                flush();
                out += '\\sqrt' + (n ? '[' + FROM_SUP[n[0]] + ']' : '') + '{' + toTex(paren > 0 ? s.slice(i + 2, paren) : word![0]) + '}';
                i = paren > 0 ? paren + 1 : i + 1 + word![0].length;
                continue;
            }
        }
        text += s[i++];
    }
    flush();
    return out.trim();
}
