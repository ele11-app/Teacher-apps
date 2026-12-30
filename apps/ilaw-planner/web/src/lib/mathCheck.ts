// Checks what the AI wrote: every calculation with numbers ("½ (2 kg) (8 m/s)² = 64 J") is computed again, and the atoms
// and charges of every chemical equation are counted. What does not come out right goes back to the AI to be solved again.
import { SUB, SUP, mathLinear, mathText } from './mathText';

const low = (map: Record<string, string>) => Object.fromEntries(Object.entries(map).filter(([k]) => !/[−–]/.test(k)).map(([k, v]) => [v, k])) as Record<string, string>;
const UP = low(SUP);
const DOWN = low(SUB);
const UNIT = /^(?:kg|g|mg|km|m|cm|mm|s|ms|min|h|hr|hrs|N|J|kJ|W|kW|V|A|Hz|Pa|kPa|atm|L|mL|mol|K|C|F|Ω|units?|meters?|metres?|seconds?|hours?|minutes?|newtons?|joules?|watts?|pesos?|Php|PHP|pcs|cal|kcal|sq)$/;
/** Units of different size on the two sides (25 cm = 0.25 m) are a conversion, not a calculation to compare. */
const SIZE: Record<string, number> = { mg: -6, g: -3, kg: 0, km: 3, cm: -2, mm: -3, ms: -3, min: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, minute: 60, minutes: 60, kJ: 3, kW: 3, kPa: 3, mL: -3, kcal: 3, atm: 5 };

/** The value of an expression with numbers and units only, or null. ops = how many calculations it has. */
export function valueOf(src: string): { v: number; ops: number; units: string[] } | null {
    let s = src.trim().replace(/[−–]/g, '-').replace(/½/g, '(1/2)').replace(/¼/g, '(1/4)').replace(/¾/g, '(3/4)').replace(/[₱$]/g, '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/·/g, '×');
    // a range (1-5) or a score is not a calculation
    if (/\d-\d/.test(s) && !/\d\s-\s\d/.test(s)) return null;
    s = s.replace(/(\d)\s+(\d+\/\d+)(?!\d)/g, '($1+$2)');
    const units: string[] = [];
    const tok: (number | string)[] = [];
    let ops = 0;
    for (let i = 0; i < s.length; ) {
        const c = s[i];
        if (/\s/.test(c)) {
            i++;
            continue;
        }
        const n = s.slice(i).match(/^(?:\d+\.?\d*|\.\d+)/);
        if (n) {
            if (typeof tok[tok.length - 1] === 'number') return null;
            tok.push(Number(n[0]));
            i += n[0].length;
            continue;
        }
        if (UP[c]) {
            let e = '';
            while (i < s.length && UP[s[i]]) e += UP[s[i++]];
            if (/√/.test(s[i] || '')) {
                tok.push('root' + e);
                i++;
                continue;
            }
            if (!/^-?\d+$/.test(e)) return null;
            tok.push('^', Number(e));
            ops++;
            continue;
        }
        const w = s.slice(i).match(/^\p{L}+/u);
        if (w) {
            if (!UNIT.test(w[0]) || !tok.length) return null;
            units.push(w[0]);
            i += w[0].length;
            // m/s², m²: the unit's own powers and slashes
            const more = s.slice(i).match(/^[⁰¹²³⁴-⁹⁻]*(?:\s?[/×]\s?\p{L}+[⁰¹²³⁴-⁹⁻]*)*/u);
            if (more && more[0]) {
                const rest = more[0].match(/\p{L}+/gu) || [];
                if (rest.some((x) => !UNIT.test(x))) return null;
                units.push(...rest);
                i += more[0].length;
            }
            continue;
        }
        if (c === '^') {
            tok.push('^');
            ops++;
        } else if (c === '√') tok.push('root2');
        else if ('+-×÷/()%'.includes(c)) {
            if ('+×÷/'.includes(c) || (c === '-' && tok.length)) ops++;
            tok.push(c === '÷' ? '/' : c === '×' ? '*' : c);
        } else return null;
        i++;
    }
    let p = 0;
    const peek = () => tok[p];
    const atom = (): number => {
        const t = tok[p++];
        if (typeof t === 'number') return t;
        if (t === '(') {
            const v = sum();
            if (tok[p++] !== ')') throw 0;
            return v;
        }
        if (typeof t === 'string' && t.startsWith('root')) {
            ops++;
            return Math.pow(power(), 1 / Number(t.slice(4)));
        }
        if (t === '-') return -power();
        throw 0;
    };
    const power = (): number => {
        let v = atom();
        while (peek() === '^') {
            p++;
            v = Math.pow(v, atom());
        }
        if (peek() === '%') {
            p++;
            v /= 100;
        }
        return v;
    };
    const product = (): number => {
        let v = power();
        for (;;) {
            const t = peek();
            if (t === '*' || t === '/') {
                p++;
                const b = power();
                v = t === '*' ? v * b : v / b;
            } else if (t === '(' || typeof t === 'number' || (typeof t === 'string' && t.startsWith('root'))) {
                ops++;
                v *= power();
            } else return v;
        }
    };
    const sum = (): number => {
        let v = product();
        while (peek() === '+' || peek() === '-') v = tok[p++] === '+' ? v + product() : v - product();
        return v;
    };
    try {
        const v = sum();
        return p === tok.length && Number.isFinite(v) ? { v, ops, units } : null;
    } catch {
        return null;
    }
}

/** Half a unit in the last digit shown: 3.33 may stand for 3.3333. */
const roundOff = (s: string) => {
    const m = s.replace(/,/g, '').match(/\d+(?:\.(\d+))?/);
    return m && m[1] ? 0.5 * Math.pow(10, -m[1].length) : 0;
};

/** The calculations of a text that do not come out right, e.g. "½ (2)(64) = 128". */
export function wrongSums(text: string): string[] {
    const t = mathLinear(mathText(text));
    if (!/[=≈]/.test(t) || !/\d/.test(t)) return [];
    const bad: string[] = [];
    // one calculation at a time: cut at sentence ends, commas between statements, arrows and words
    for (const part of t.split(/[;:→⇒\n]|,(?!\d{3})|\.(?=\s|$)|\b(?:and|so|then|or|if|at|kaya|kung|therefore|thus|hence)\b/i)) {
        const sides = part.split(/(=|≈)/);
        for (let i = 0; i + 2 < sides.length; i += 2) {
            // the words before a formula ("Total: 3 + 4 = 7", "is 3 + 4 = 7") are not part of it
            const a = valueOf(sides[i]) || (i === 0 ? valueOf(sides[i].replace(/^.*\p{L}{3,}\s+/u, '')) : null);
            const b = valueOf(sides[i + 2]);
            if (!a || !b || !(a.ops || b.ops)) continue;
            const scale = (u: string[]) => u.map((x) => SIZE[x] || 0).filter(Boolean).sort().join();
            if (scale(a.units) !== scale(b.units)) continue;
            const slack = sides[i + 1] === '≈' ? Math.max(Math.abs(a.v), Math.abs(b.v)) * 0.03 + 0.05 : Math.max(Math.abs(a.v), Math.abs(b.v)) * 0.002;
            if (Math.abs(a.v - b.v) > Math.max(slack, b.ops ? 0 : roundOff(sides[i + 2]) * 1.01, a.ops ? 0 : roundOff(sides[i]) * 1.01, 1e-9)) bad.push((sides[i].trim() + ' ' + sides[i + 1] + ' ' + sides[i + 2].trim()).slice(0, 140));
        }
    }
    return bad;
}

/** The atoms and charge of one side of a chemical equation, or null when it is not one. */
function atomsOf(side: string): Record<string, number> | null {
    const total: Record<string, number> = { charge: 0 };
    for (const raw of side.split(/\s\+\s/)) {
        const m = raw.trim().replace(/\s*\((?:s|l|g|aq)\)\s*$/, '').match(/^(\d*)\s*((?:[A-Z][a-z]?[₀-₉]*|\((?:[A-Z][a-z]?[₀-₉]*)+\)[₀-₉]*)+)([⁰¹²³⁴-⁹]*[⁺⁻])?$/);
        if (!m) return null;
        const n = m[1] ? Number(m[1]) : 1;
        const digits = (x: string) => (x ? Number(Array.from(x).map((c) => DOWN[c]).join('')) : 1);
        const add = (f: string, by: number) => {
            for (const x of f.matchAll(/([A-Z][a-z]?)([₀-₉]*)/g)) total[x[1]] = (total[x[1]] || 0) + by * digits(x[2]);
        };
        const groups = m[2].replace(/\(([^()]+)\)([₀-₉]*)/g, (_x, f: string, k: string) => {
            add(f, n * digits(k));
            return '';
        });
        add(groups, n);
        if (m[3]) {
            const c = Array.from(m[3]).map((x) => UP[x]).join('');
            total.charge += n * (Number(c.slice(0, -1) || 1) * (c.endsWith('-') ? -1 : 1));
        }
    }
    return total;
}

/** Chemical equations of a text that are not balanced. */
export function unbalanced(text: string): string[] {
    if (!/→|⇌|\\ce|->/.test(text)) return [];
    const t = mathLinear(mathText(text));
    const bad: string[] = [];
    const re = /((?:[\dA-Z(][^\s→⇌]*(?:\s\([a-z]+\))?\s?(?:\+\s)?)+)\s?(?:→|⇌)\s?((?:[\dA-Z(][^\s→⇌,;]*(?:\s\([a-z]+\))?(?:\s\+\s)?)+)/g;
    for (const m of t.matchAll(re)) {
        const a = atomsOf(m[1]);
        const b = atomsOf(m[2].replace(/[.,;)]+$/, (x) => (x.includes(')') && m[2].includes('(') ? ')' : '')));
        if (!a || !b) continue;
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        if (Array.from(keys).some((k) => (a[k] || 0) !== (b[k] || 0))) bad.push(m[0].trim().slice(0, 140));
    }
    return bad;
}

/** Texts that may be wrong on purpose: answer choices, statements to judge, misconceptions. */
const ON_PURPOSE = /choice|option|statement|misconception|distract|question|prompt|fix|problem$/i;

/** Every calculation and chemical equation of an answer that is not right (at most 12). */
export function wrongMath(v: unknown, key = '', out: string[] = []): string[] {
    if (out.length >= 12) return out;
    if (typeof v === 'string') {
        if (!ON_PURPOSE.test(key)) [...wrongSums(v), ...unbalanced(v)].forEach((x) => out.length < 12 && !out.includes(x) && out.push(x));
    } else if (Array.isArray(v)) v.forEach((x) => wrongMath(x, key, out));
    else if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if (o.layout === 'truefalse') return out;
        Object.entries(o).forEach(([k, x]) => wrongMath(x, ON_PURPOSE.test(key) ? key : k, out));
    }
    return out;
}
