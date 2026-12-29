// Formulas the way they are written on the board: "KE = 1/2 mv^2" becomes "KE = ½ mv²". The AI (and older saved plans)
// may type exponents with ^, subscripts with _, or LaTeX: they become the real characters (² ⁻³ ₀ √ × ≤), which every
// phone can show. Fractions and roots are drawn by mathRender.ts.

const from = (a: string, b: string) => {
    const x = Array.from(a);
    const y = Array.from(b);
    return Object.fromEntries(x.map((c, i) => [c, y[i]])) as Record<string, string>;
};
const SUP = from('0123456789+-−–=()abcdefghijklmnoprstuvwxyz.', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ·');
const SUB = from('0123456789+-−–=()aehijklmnoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊₋₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ');

function raise(t: string, map: Record<string, string>): string | null {
    const c = Array.from(t.replace(/\s+/g, ''));
    return c.length && c.every((x) => map[x]) ? c.map((x) => map[x]).join('') : null;
}

const LATEX: [RegExp, string][] = [
    [/\\(?:times|ast)(?![a-zA-Z])/g, '×'],
    [/\\cdot(?![a-zA-Z])/g, '·'],
    [/\\div(?![a-zA-Z])/g, '÷'],
    [/\\pm(?![a-zA-Z])/g, '±'],
    [/\\(?:leq?)(?![a-zA-Z])/g, '≤'],
    [/\\(?:geq?)(?![a-zA-Z])/g, '≥'],
    [/\\neq?(?![a-zA-Z])/g, '≠'],
    [/\\approx(?![a-zA-Z])/g, '≈'],
    [/\\(?:rightarrow|to)(?![a-zA-Z])/g, '→'],
    [/\\(?:degree|circ)(?![a-zA-Z])/g, '°'],
    [/\\pi(?![a-zA-Z])/g, 'π'],
    [/\\theta(?![a-zA-Z])/g, 'θ'],
    [/\\Delta(?![a-zA-Z])/g, 'Δ'],
    [/\\lambda(?![a-zA-Z])/g, 'λ'],
    [/\\rho(?![a-zA-Z])/g, 'ρ'],
    [/\\mu(?![a-zA-Z])/g, 'μ'],
    [/\\Omega(?![a-zA-Z])/g, 'Ω'],
    [/\\(?:left|right|,|;|!)(?![a-zA-Z])/g, ''],
    [/\\(?:text|mathrm|mathbf)\{([^{}]*)\}/g, '$1'],
];
/** A fraction as ILAW keeps it: {top}/{bottom}. Slides, Word files and the plan show it stacked (mathRender.ts). */
const FRAC = /\{((?:[^{}]|\{[^{}]*\})*)\}\s*\/\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
const inner = (x: string) => x.trim();
const plainPart = (x: string) => (/^[\w.²³°π]+$/.test(x.trim()) ? x.trim() : '(' + x.trim() + ')');

/** Fractions on one line, for places that show plain text only: {a + b}/{c} is (a + b)/c. */
export function mathLinear(t: string): string {
    if (!t.includes('{')) return t;
    for (let i = 0; i < 4 && FRAC.test(t); i++) {
        FRAC.lastIndex = 0;
        t = t.replace(FRAC, (_m, a: string, b: string) => plainPart(a) + '/' + plainPart(b));
    }
    FRAC.lastIndex = 0;
    return t.replace(/\^\{([^{}]*)\}/g, '^($1)');
}

/** One text with its formulas written properly; fractions as {top}/{bottom}. Text without a formula comes back unchanged. */
export function mathText(input: string): string {
    let t = input;
    if (!/[\^_\\*]|sqrt|<=|>=|\d\/\d|\)\s?\/\s?\(|=\s*[A-Za-z]{1,2}\/[A-Za-z]|\t(?:imes|heta|ext\{)|\f(?:rac)/.test(t)) return t;
    // "\times" and "\frac" whose backslash was read as a tab or form feed
    t = t.replace(/\t(?=imes|heta|ext\{)/g, '\\t').replace(/\f(?=rac)/g, '\\f');
    if (t.includes('\\')) {
        t = t.replace(/\$\$?([^$]*\\[^$]*)\$\$?/g, '$1').replace(/\\[()[\]]/g, '');
        for (const [a, b] of LATEX) t = t.replace(a, b);
        for (let i = 0; i < 3; i++)
            t = t
                .replace(/\\[dt]?frac\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_m, a: string, b: string) => '{' + inner(a) + '}/{' + inner(b) + '}')
                .replace(/\\sqrt\[(\w)\]\{([^{}]*)\}/g, (_m, n: string, a: string) => (SUP[n] || '') + '√(' + inner(a) + ')')
                .replace(/\\sqrt\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_m, a: string) => '√' + plainPart(a));
    }
    t = t.replace(/\$([^$\n]*[\^_][^$\n]*)\$/g, '$1');
    t = t.replace(/\bsqrt\s*\(([^()]*)\)/gi, (_m, a: string) => '√' + plainPart(a));
    // x^(1/2) is a square root
    t = t.replace(/([A-Za-z0-9]|\([^()]*\))\s?\^\s?[({]\s*1\s*\/\s*2\s*[)}]/g, '√$1');
    t = t.replace(/\^\s?\{?°\}?/g, '°');
    // exponents: ^2, ^-3, ^{n+1}, ^(2x), ^n
    t = t.replace(/(?<=[\p{L}\p{N})\]°%′'])\s?\^\s?(?:\{([^{}]+)\}|\(([^()]+)\)|([+\-−–]?\d+(?:\.\d+)?|[+\-−–]?[a-z](?![a-z])))/gu, (_m, a?: string, b?: string, c?: string) => raise((a ?? b ?? c)!, SUP) ?? '^{' + (a ?? b ?? c)! + '}');
    // scientific notation: 3 x 10⁸
    t = t.replace(/(\d) ?x ?(?=10[⁰¹²³⁴⁵⁶⁷⁸⁹⁻])/g, '$1 × ');
    // subscripts: v_0, v_{avg}, H_2O (never a blank to fill in, or a word_with_underscores)
    for (let i = 0; i < 3; i++)
        t = t.replace(/(?<![\p{L}\p{N}_])(\d*(?:[A-Z][a-z]?|\p{L}|(?:[A-Z][a-z]?[₀-₉]*){1,3}))_(?:\{([^{}]+)\}|(\d+|[a-z](?![\p{L}\p{N}_])))/gu, (m, w: string, a?: string, b?: string) => {
            const s = raise((a ?? b)!, SUB);
            return s ? w + s : a ? w + '(' + a + ')' : m;
        });
    // the half in front of a formula: KE = 1/2 mv²
    t = t.replace(/((?:^|[=(+×·\-−])\s*)1\/2(?=\s*[×·]?\s*(?:\(|[A-Za-z]))/g, '$1½');
    // fractions to stack: (a + b)/(2c), = d/t, and numbers in a computation (1/2 + 1/4 = 3/4), never units, dates or "and/or"
    t = t.replace(/(?<![\p{L}\p{N}{)])\(([^()/]{1,60})\)\s?\/\s?\(([^()/]{1,60})\)/gu, '{$1}/{$2}');
    t = t.replace(/(=\s*)([A-Za-z]{1,2})\/([A-Za-z])(?![\p{L}\p{N}/])/gu, '$1{$2}/{$3}');
    if (/(?:\d|½|\))\s*[=+×÷−<>]\s*[\d(½]|[=+×÷−<>]\s*\d+\/\d|\d\/\d+\s*(?:-|of|x)\s*\d/.test(t)) t = t.replace(/(?<![\p{N}/.,{])(\d{1,4})\/(\d{1,4})(?![\p{N}/}]|[.,]\d)/gu, '{$1}/{$2}');
    t = t.replace(/(?<=[\d)²³])(\s?)\*\1(?=[\p{L}\p{N}(])|(?<=\p{L})(\s?)\*\2(?=[\d(])|(?<=[=(+\s]\p{L}) \* (?=\p{L}(?!\p{L}))/gu, ' × ');
    return t.replace(/<=/g, '≤').replace(/>=/g, '≥');
}

/** Never changed: ids, links, search words, and the formulas the slider activities calculate with. */
const KEEP = /^(id|item|.*Ids?|link|url|html|source|dataUrl|formula|expr|symbol|search|.*Search(es)?|kind|type|layout|format|code|competencyCode|rawText|chunks)$/;

/** All texts of an answer or a saved plan (a copy; the same object when nothing changed). */
export function mathDeep<T>(v: T, stack = true, key = ''): T {
    if (typeof v === 'string') return (KEEP.test(key) || v.length > 60000 ? v : stack ? mathText(v) : mathLinear(mathText(v))) as unknown as T;
    if (Array.isArray(v)) {
        const out = v.map((x) => mathDeep(x, stack, key));
        return out.some((x, i) => x !== v[i]) ? (out as unknown as T) : v;
    }
    if (v && typeof v === 'object') {
        let changed = false;
        const out: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(v)) {
            out[k] = mathDeep(x, stack, k);
            if (out[k] !== x) changed = true;
        }
        return changed ? (out as T) : v;
    }
    return v;
}
