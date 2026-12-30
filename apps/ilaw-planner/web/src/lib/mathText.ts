// Formulas the way a textbook prints them. The AI (and older saved plans) may type exponents with ^, subscripts with _,
// fractions with /, or LaTeX. Simple formulas become real characters (KE = ½ mv², 10⁻³, H₂O), which stay editable text on
// every phone. A formula that must be drawn (a fraction, a root, a sum, a matrix...) is kept as {top}/{bottom}, √( ) or
// ⟦LaTeX⟧, and mathDraw.ts draws it on the page, in Word and in PowerPoint.

const from = (a: string, b: string) => {
    const x = Array.from(a);
    const y = Array.from(b);
    return Object.fromEntries(x.map((c, i) => [c, y[i]])) as Record<string, string>;
};
export const SUP = from('0123456789+-−–=()abcdefghijklmnoprstuvwxyz', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ');
export const SUB = from('0123456789+-−–=()aehijklmnoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊₋₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ');

function raise(t: string, map: Record<string, string>): string | null {
    const c = Array.from(t.replace(/\s+/g, ''));
    return c.length && c.every((x) => map[x]) ? c.map((x) => map[x]).join('') : null;
}

/** LaTeX commands that are one character. */
const CHAR: Record<string, string> = {
    times: '×', ast: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', cong: '≅', sim: '∼', propto: '∝',
    rightarrow: '→', to: '→', longrightarrow: '→', leftarrow: '←', leftrightarrow: '↔', rightleftharpoons: '⇌', Rightarrow: '⇒', implies: '⇒', iff: '⇔', uparrow: '↑', downarrow: '↓',
    degree: '°', circ: '°', infty: '∞', angle: '∠', triangle: '△', parallel: '∥', perp: '⊥', therefore: '∴', because: '∵', in: '∈', notin: '∉', cup: '∪', cap: '∩', subset: '⊂', subseteq: '⊆', emptyset: '∅', forall: '∀', exists: '∃',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', eta: 'η',
    Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Pi: 'Π', Phi: 'Φ', Theta: 'Θ', Lambda: 'Λ', partial: '∂', nabla: '∇', ldots: '…', dots: '…', cdots: '⋯', quad: ' ', qquad: ' ', lbrace: '{', rbrace: '}',
    sum: '∑', int: '∫', prod: '∏', lim: 'lim', sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', log: 'log', ln: 'ln', max: 'max', min: 'min', exp: 'exp', arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan',
};
/** LaTeX that has to be drawn. */
const DRAWN = /\\(?:[dtc]?frac|sqrt|sum|int|prod|lim|[dt]?binom|begin|over\w+|under\w+|vec|bar|hat|widehat|dot|ddot|ce|cancel|stackrel|xrightarrow|left|right|big\w*|Big\w*)(?![a-zA-Z])|\{\}\s*[\^_]|(?:^|[+=(→\s])\^/;

const FRAC = /\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}\s*\/\s*\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/;
const GROUP = '\\{((?:[^{}]|\\{(?:[^{}]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*\\})*)\\}';
const plainPart = (x: string) => (/^(?:[\p{N}.,]+|\p{L}[\p{L}₀-₉]*[²³]?)$/u.test(x.trim()) ? x.trim() : '(' + x.trim() + ')');
/** A fraction on one line, clear about what is under it: ½ mv², (3/4)x, 2 1/3. */
function lineFrac(a: string, b: string, all: string, at: number, len: number): string {
    const f = plainPart(a) + '/' + plainPart(b);
    const next = all.slice(at + len).match(/^\s?[\p{L}\d(√]/u);
    const mixed = /\d$/.test(all.slice(0, at)) ? ' ' : '';
    if (next && next[0].length === 1) return f === '1/2' && !mixed ? '½ ' : mixed + '(' + f + ')';
    return mixed + f;
}

/** A backslash the AI forgot to double is read as a tab, form feed, backspace or return: "\times", "\frac", "\beta", "\rho". */
function mendEscapes(t: string): string {
    return t
        .replace(/\t(?=imes|heta|ext|frac|an(?![a-z])|au(?![a-z])|o(?![a-z])|riangle|herefore|binom)/g, '\\t')
        .replace(/\f(?=rac|orall)/g, '\\f')
        .replace(/[\b](?=ar|eta|egin|inom|ecause|oldsymbol|ig)/g, '\\b')
        .replace(/\r(?=ight|ho(?![a-z])|angle)/g, '\\r');
}

/** Tidy LaTeX: no spacing commands, no $ or \( inside. */
function cleanTex(t: string): string {
    return t
        // rows of a system or matrix whose "\\" lost one backslash
        .replace(/\\begin\{(\w+\*?)\}[\s\S]*?\\end\{\1\}/g, (x) => x.replace(/(?<!\\)\\(?=\s)/g, '\\\\'))
        .replace(/(?<!\\)\\(?:(?:displaystyle|textstyle|limits|nolimits)(?![a-zA-Z])|[,;!: ])/g, ' ')
        .replace(/~/g, ' ')
        .replace(/(?<!\\)\\[()[\]]|(?<!\\)\$/g, '')
        // names of quantities stand upright: KE, PE, v with "avg" below
        .replace(/_\{([a-zA-Z]{3,})\}/g, '_{\\text{$1}}')
        .replace(/(^|[^\\a-zA-Z{])([A-Z]{2,})(?![a-zA-Z}])/g, '$1\\mathrm{$2}')
        .replace(/\s+/g, ' ')
        .trim();
}

/** LaTeX or marked text as one line of plain characters. */
function flat(t: string): string {
    const fr = new RegExp('\\\\[dtc]?frac\\s*(?:' + GROUP + '|(\\w))\\s*(?:' + GROUP + '|(\\w))');
    const bin = new RegExp('\\\\[dt]?binom\\s*' + GROUP + '\\s*' + GROUP);
    const root = new RegExp('\\\\sqrt\\s*(?:\\[(\\w+)\\])?\\s*(?:' + GROUP + '|(\\w))');
    const text = new RegExp('\\\\(?:text|mathrm|mathbf|mathit|operatorname|boldsymbol|textbf|textit|mbox)\\s*' + GROUP);
    const chem = new RegExp('\\\\ce\\s*' + GROUP);
    const over = new RegExp('\\\\(overline|bar|vec|overrightarrow|hat|widehat|cancel|underline|overset|underset)\\s*(?:' + GROUP + '|(\\w))');
    const marks: Record<string, string> = { overline: '\u0305', bar: '\u0304', vec: '\u20d7', overrightarrow: '\u20d7', hat: '\u0302', widehat: '\u0302' };
    for (let i = 0; i < 12; i++) {
        const was = t;
        t = t
            .replace(chem, (_m, a: string) => a.replace(/(?<=[A-Za-z)])\d+/g, (n) => raise(n, SUB) || n).replace(/\^\{?(\d*[+-])\}?/g, (_x, n: string) => raise(n, SUP) || n).replace(/<=>/g, '⇌').replace(/->/g, '→'))
            .replace(text, (_m, a: string) => a)
            .replace(fr, (m: string, a: string | undefined, a1: string | undefined, b: string | undefined, b1: string | undefined, at: number, all: string) => lineFrac(flat(a ?? a1 ?? ''), flat(b ?? b1 ?? ''), all, at, m.length))
            .replace(bin, (_m, a: string, b: string) => 'C(' + flat(a) + ', ' + flat(b) + ')')
            .replace(root, (_m, n?: string, a?: string, a1?: string) => (n ? raise(n, SUP) || '' : '') + '√' + plainPart(flat(a ?? a1 ?? '')))
            .replace(over, (_m, k: string, a?: string, a1?: string) => Array.from(flat(a ?? a1 ?? '')).map((c) => c + (marks[k] || '')).join(''))
            .replace(FRAC, (m: string, a: string, b: string, at: number, all: string) => lineFrac(flat(a), flat(b), all, at, m.length));
        if (t === was) break;
    }
    t = t
        .replace(/\{\}/g, '')
        .replace(/\\begin\{(\w+)\*?\}(?:\{[^{}]*\})?([\s\S]*?)\\end\{\1\*?\}/g, (_m, k: string, b: string) => {
            const rows = b.split(/\\\\/).map((r) => r.split('&').map((c) => c.trim()).filter(Boolean).join(/matrix/.test(k) ? ', ' : ' ')).filter(Boolean);
            return /matrix/.test(k) ? '[' + rows.join('; ') + ']' : rows.join('; ');
        })
        .replace(/\\(?:left|right|[bB]igg?[lr]?)\s*\.?(?![a-zA-Z])/g, '')
        .replace(/\\([a-zA-Z]+)/g, (_m, c: string) => CHAR[c] ?? c)
        .replace(/\\([{}%#&_$])/g, '$1')
        .replace(/\\\\/g, '; ')
        .replace(/\^\s*\{?\s*°\s*\}?/g, '°')
        .replace(new RegExp('([\\^_])' + GROUP, 'g'), (_m, k: string, a: string) => raise(a, k === '^' ? SUP : SUB) ?? (k === '^' ? '^(' + flat(a) + ')' : '(' + flat(a) + ')'))
        .replace(/\^([+\-−]?\w)/g, (m, a: string) => raise(a, SUP) ?? m)
        .replace(/(?<=[\p{L}∑∫∏)])_(\w)/gu, (m, a: string) => raise(a, SUB) ?? m);
    return t.replace(/(?<!\p{L}{2})-(?=[\s\d\p{L}(√])/gu, '−').replace(/[ \t]+/g, ' ').trim();
}

/** Formulas on one line, for places that show plain text only: {a + b}/{c} is (a + b)/c. */
export function mathLinear(t: string): string {
    if (!/[{⟦⟧]/.test(t)) return t;
    t = t.replace(/⟦([^⟦⟧]*)⟧/g, (_m, x: string) => flat(x)).replace(/[⟦⟧]/g, '');
    for (let i = 0; i < 8 && FRAC.test(t); i++) t = t.replace(FRAC, (m: string, a: string, b: string, at: number, all: string) => lineFrac(a, b, all, at, m.length));
    return t.replace(/\^\{([^{}]*)\}/g, '^($1)');
}

/** The ordinary part of a text (outside LaTeX brackets). */
function mathWords(t: string): string {
    if (t.includes('\\')) {
        const grp = new RegExp('\\\\[dtc]?frac\\s*' + GROUP + '\\s*' + GROUP);
        for (let i = 0; i < 8 && grp.test(t); i++) t = t.replace(grp, (_m, a: string, b: string) => '{' + a.trim() + '}/{' + b.trim() + '}');
        t = t.replace(/\\frac\s*(\d)\s*(\d)/g, '{$1}/{$2}');
        const root = new RegExp('\\\\sqrt\\s*(?:\\[(\\w)\\])?\\s*' + GROUP);
        for (let i = 0; i < 8 && root.test(t); i++) t = t.replace(root, (_m, n: string | undefined, a: string) => (n ? SUP[n] || '' : '') + '√(' + a.trim() + ')');
        t = t.replace(/\\(?:text|mathrm|mathbf|mathit)\{([^{}]*)\}/g, '$1').replace(/\\(?:left|right|,|;|!)(?![a-zA-Z])/g, '');
        t = t.replace(/\\([a-zA-Z]+)(?![a-zA-Z]) ?/g, (m, c: string) => (CHAR[c] ? CHAR[c] + (/[A-Za-z]$/.test(CHAR[c]) || / $/.test(m) ? ' ' : '') : m));
    }
    t = t.replace(/\bsqrt\s*\(([^()]*)\)/gi, (_m, a: string) => '√(' + a.trim() + ')');
    t = t.replace(/\^\s?\{?°\}?/g, '°');
    // exponents: ^2, ^-3, ^{n+1}, ^(2x), ^n
    t = t.replace(/(?<=[\p{L}\p{N})\]°%′'₀-₉])\s?\^\s?(?:\{([^{}]+)\}|\(([^()]+)\)|([+\-−–]?\d+(?:\.\d+)?|\d*[+\-−–]|[+\-−–]?[a-z](?![a-z])))/gu, (_m, a?: string, b?: string, c?: string) => raise((a ?? b ?? c)!, SUP) ?? '^{' + (a ?? b ?? c)!.trim() + '}');
    // scientific notation: 3 x 10⁸
    t = t.replace(/(\d) ?[xX*] ?(?=10[⁰¹²³⁴⁵⁶⁷⁸⁹⁻])/g, '$1 × ');
    // subscripts: v_0, H_2O (never a blank to fill in, or a word_with_underscores)
    for (let i = 0; i < 3; i++)
        t = t.replace(/(?<![\p{L}\p{N}_])(\d*(?:[A-Z][a-z]?|\p{L}|(?:[A-Z][a-z]?[₀-₉]*){1,3}))_(?:\{([^{}]+)\}|(\d+|[a-z](?![\p{L}\p{N}_])))/gu, (m, w: string, a?: string, b?: string) => {
            const s = raise((a ?? b)!, SUB);
            return s ? w + s : a ? '⟦' + w + '_{\\text{' + a + '}}⟧' : m;
        });
    // the half in front of a formula: KE = 1/2 mv²
    t = t.replace(/((?:^|[=(+×·\-−])\s*)1\/2(?=\s*[×·]?\s*(?:\(|[A-Za-z]))/g, '$1½');
    // an atom with its mass and atomic number: ¹⁴₆C
    t = t.replace(/\{\}\s*\^\{?(\d+)\}?_\{?(\d+)\}?\s*([A-Z][a-z]?)/g, '⟦{}^{$1}_{$2}\\mathrm{$3}⟧');
    t = t.replace(/(?<![\p{L}\p{N})])([⁰¹²³⁴-⁹]+)([₀-₉]+)([A-Z][a-z]?)(?![a-z])/gu, (_m, a: string, b: string, c: string) => '⟦{}^{' + a.normalize('NFKC') + '}_{' + b.normalize('NFKC') + '}\\mathrm{' + c + '}⟧');
    // fractions to stack: (a + b)/(2c), = d/t, and numbers in a computation (1/2 + 1/4 = 3/4), never units, dates or "and/or"
    t = t.replace(/(?<![\p{L}\p{N}{)])\(([^()/]{1,60})\)\s?\/\s?\(([^()/]{1,60})\)/gu, '{$1}/{$2}');
    t = t.replace(/(?<![\p{L}\p{N}{)])\(([^()/]*[^()/\s][^()/]*\s?[+−-]\s?[^()/]+)\)\s?\/\s?(\d+|[a-z])(?![\p{L}\p{N}/])/gu, '{$1}/{$2}');
    t = t.replace(/(?<![\p{L}\p{N}{)/.,])(\d+|[a-z])\s?\/\s?\(([^()/]+\s?[+−-]\s?[^()/]+)\)/gu, '{$1}/{$2}');
    t = t.replace(/(=\s*)([A-Za-z]{1,2})\/([A-Za-z])(?![\p{L}\p{N}/])/gu, '$1{$2}/{$3}');
    if (/(?:\d|½|\))\s*[=+×÷−<>]\s*[\d(½]|[=+×÷−<>]\s*\d+\/\d|\d\/\d+\s*(?:-|of|x)\s*\d/.test(t)) t = t.replace(/(?<![\p{N}/.,{])(\d{1,4})\/(\d{1,4})(?![\p{N}/}]|[.,]\d)/gu, '{$1}/{$2}');
    t = t.replace(/(?<=[\d)²³])(\s?)\*\1(?=[\p{L}\p{N}(])|(?<=\p{L})(\s?)\*\2(?=[\d(])|(?<=[=(+\s]\p{L}) \* (?=\p{L}(?!\p{L}))/gu, ' × ');
    return t.replace(/<=/g, '≤').replace(/>=/g, '≥');
}

/** One text with its formulas written properly. Text without a formula comes back unchanged. */
export function mathText(input: string): string {
    let t = input;
    if (!/[\^_\\*$]|sqrt|<=|>=|\d\/\d|\)\s?\/|\/\s?\(|[₀-₉][A-Z]|=\s*[A-Za-z]{1,2}\/[A-Za-z]|\t(?:imes|heta|ext\{)|\f(?:rac)/.test(t)) return t;
    if (/⟦/.test(t) && !/⟧/.test(t)) t = t.replace(/⟦/g, '');
    t = mendEscapes(t);
    const out: string[] = [];
    // \( \), \[ \], $$ $$ and $ $ (only when it holds a formula: "$5 to $10" is money); ⟦ ⟧ is already done
    const re = /⟦[^⟦⟧]*⟧|\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([^$]+)\$\$|\$([^$\n]*[\\^_{][^$\n]*)\$/g;
    let at = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
        out.push(mathWords(t.slice(at, m.index)));
        at = m.index + m[0].length;
        if (m[0][0] === '⟦') {
            out.push(m[0]);
            continue;
        }
        const tex = cleanTex(m[1] ?? m[2] ?? m[3] ?? m[4] ?? '');
        const plain = DRAWN.test(tex) ? '' : flat(tex);
        out.push(plain && !/[\\{}^_]/.test(plain) ? plain : tex ? '⟦' + tex + '⟧' : '');
    }
    out.push(mathWords(t.slice(at).replace(/\\[()[\]]/g, '')));
    return out.join('');
}

/** Never changed: ids, links, search words, and the formulas the slider activities calculate with. */
const KEEP = /^(id|item|.*Ids?|link|url|html|source|dataUrl|formula|expr|symbol|search|.*Search(es)?|kind|type|layout|format|code|competencyCode|rawText|chunks)$/;
/** Shown as plain text: a formula in a title stays on one line. */
const ONE_LINE = /^(title|lessonTitle|subtitle|tag|name|label|heading)$/;

/** All texts of an answer or a saved plan (a copy; the same object when nothing changed). stack false: on one line. */
export function mathDeep<T>(v: T, stack = true, key = ''): T {
    if (typeof v === 'string') {
        if (KEEP.test(key) || v.length > 60000) return v;
        const t = mathText(v);
        return (stack && !ONE_LINE.test(key) ? t : mathLinear(t)) as unknown as T;
    }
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
