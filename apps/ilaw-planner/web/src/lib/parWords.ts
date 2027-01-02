// Coordinates in a text, and what can be worked out about the Philippine Area of Responsibility (PAR): whether a place is
// inside it, and why. The AI answers this as if the PAR were a rectangle; the app works it out from the real boundary.
const r1 = (n: number) => Math.round(n * 10) / 10;
export const latText = (v: number) => Math.abs(r1(v)) + (v < 0 ? '°S' : '°N');
export const lonText = (v: number) => Math.abs(r1(v)) + (v < 0 ? '°W' : '°E');
export const coordText = (p: { lat: number; lon: number }) => latText(p.lat) + ', ' + lonText(p.lon);

const COORD = /(\d{1,2}(?:\.\d+)?)\s*°\s*([NS])\b(?:\s*(?:latitude|lat\.?))?\s*(?:,|;|and|at|&|\/|x|×)?\s*(?:long(?:itude|\.)?:?\s*)?(\d{1,3}(?:\.\d+)?)\s*°\s*([EW])\b/gi;

/** Every pair of coordinates in a text, in order. */
export function coordsIn(text: string): { lat: number; lon: number; at: number; end: number }[] {
    const out: { lat: number; lon: number; at: number; end: number }[] = [];
    for (const m of text.matchAll(COORD)) {
        const lat = Number(m[1]) * (/s/i.test(m[2]) ? -1 : 1);
        const lon = Number(m[3]) * (/w/i.test(m[4]) ? -1 : 1);
        if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) out.push({ lat, lon, at: m.index || 0, end: (m.index || 0) + m[0].length });
    }
    return out;
}
export const keyOf = (p: { lat: number; lon: number }) => r1(p.lat) + ',' + r1(p.lon);
export const distinct = <T extends { lat: number; lon: number }>(l: T[]): T[] => l.filter((p, i) => l.findIndex((q) => keyOf(q) === keyOf(p)) === i);

/** The official six points of the Philippine Area of Responsibility (PAGASA), in order. */
export const PAR: { label: string; lat: number; lon: number }[] = [
    { label: 'A', lat: 5, lon: 115 },
    { label: 'B', lat: 15, lon: 115 },
    { label: 'C', lat: 21, lon: 120 },
    { label: 'D', lat: 25, lon: 120 },
    { label: 'E', lat: 25, lon: 135 },
    { label: 'F', lat: 5, lon: 135 },
];
export const isCorner = (p: { lat: number; lon: number }) => PAR.some((c) => keyOf(c) === keyOf(p));
const PAR_WORDS = /\bPAR\b|Philippine Area of Responsibility/;
export const aboutPar = (text: string) => PAR_WORDS.test(text);

/** Inside or outside the PAR, and why, from the official boundary (its western side is slanted from 15°N to 21°N). */
export function parVerdict(lat: number, lon: number, fil = false): { inside: boolean; verdict: string; why: string } {
    const west = lat <= 15 ? 115 : lat >= 21 ? 120 : 115 + ((lat - 15) * 5) / 6;
    const no = (en: string, tl: string) => ({ inside: false, verdict: fil ? 'Nasa labas' : 'Outside', why: fil ? tl : en });
    if (lat > 25) return no('It is north of 25°N.', 'Nasa hilaga ito ng 25°N.');
    if (lat < 5) return no('It is south of 5°N.', 'Nasa timog ito ng 5°N.');
    if (lon > 135) return no('It is east of 135°E.', 'Nasa silangan ito ng 135°E.');
    if (lon < west - 0.001) return lat > 15 && lat < 21 ? no('It is west of the slanted side.', 'Nasa kanluran ito ng pahilis na gilid.') : no('It is west of ' + west + '°E.', 'Nasa kanluran ito ng ' + west + '°E.');
    const edge = lat === 25 || lat === 5 || lon === 135 || Math.abs(lon - west) < 0.01;
    if (edge) return { inside: true, verdict: fil ? 'Nasa mismong hangganan' : 'On the border', why: '' };
    return {
        inside: true,
        verdict: fil ? 'Nasa loob' : 'Inside',
        why: lon >= 129 ? (fil ? 'Nasa kanluran ito ng 135°E.' : 'It is west of 135°E.') : lat > 15 && lat < 21 && lon < 122 ? (fil ? 'Nasa silangan ito ng pahilis na gilid.' : 'It is east of the slanted side.') : fil ? 'Napapaligiran ito ng hangganan.' : 'The border goes all around it.',
    };
}

/**
 * Right answers about the PAR in a question and its answer: inside or outside is worked out from the question's own
 * coordinates, never taken from the AI (the PAR is not a rectangle).
 */
export function fixParAnswer(q: string, a: string, fil = false): string {
    const c = distinct(coordsIn(q));
    if (c.length !== 1 || !/\binside|outside|\bwithin\b|\benter|nasa loob|nasa labas|pumasok/i.test(q)) return a;
    if (!/\binside|outside|within|yes|no\b|loob|labas|oo\b|hindi/i.test(a)) return a;
    const v = parVerdict(c[0].lat, c[0].lon, fil);
    if (!v.why) return a;
    const asksWhy = /\bwhy\b|explain|how do you know|bakit|ipaliwanag/i.test(q);
    // The AI's own reason stays when it is right and says more than one word.
    const saysIn = /inside|within|nasa loob/i.test(a);
    const saysOut = /outside|nasa labas/i.test(a);
    // (Not when its reason is the rectangle "115°E to 135°E": the PAR is not one.)
    const rectangle = /115\s?°/.test(a) && /135\s?°/.test(a);
    if (!rectangle && saysIn !== saysOut && saysIn === v.inside && (asksWhy || a.length > 30)) return a;
    if (asksWhy && v.inside) {
        return fil
            ? 'Nasa loob: nasa pagitan ito ng 5°N at 25°N, nasa kanluran ng 135°E, at nasa silangan ng kanlurang gilid ng PAR.'
            : 'Inside: it is between 5°N and 25°N, west of 135°E, and east of the western side of the PAR.';
    }
    return v.verdict + (fil ? ' ng PAR. ' : ' the PAR. ') + v.why;
}

/** The PAR is where PAGASA watches for storms, not Philippine territory. */
export const parWords = (t: string) =>
    t
        .replace(/\b(enter(?:s|ed|ing)?|reach(?:es|ed)?|cross(?:es|ed)?|leaves?|exit(?:s|ed)?|approach(?:es|ed)?|inside|within|into) (?:our|the (?:country|nation)['’]s|the national|the Philippine|Philippine) (?:national )?(?:territory|monitoring (?:domain|zone|boundar(?:y|ies)))\b/gi, '$1 the PAR')
        .replace(/\b(PAR|Philippine Area of Responsibility(?: \(PAR\))?) domain\b/gi, '$1');

/** "between 5°N and 25°N and 115°E and 135°E": not the PAR, whose western side is slanted. */
const RECTANGLE = /(?:(?:bounded|enclosed) by |between )?(?:latitudes? )?5\s?°\s?N? ?(?:to|and|–|-) ?25\s?°\s?N,?(?: (?:latitude))?,? and (?:between |longitudes? )*115\s?°\s?E? ?(?:to|and|–|-) ?135\s?°\s?E(?: longitude)?/gi;
const INOUT = /\b(inside|outside)\b/i;
const SAID = new RegExp('(' + COORD.source + '\\)?[^.;?\\n]{0,34}?\\b)(?<!not )(inside|outside)\\b(?! (?:or|and) (?:inside|outside))((?: of)?(?: the PAR)?)(\\s*\\([^)]*\\)|,? (?:because|since) [^.;\\n]*)?', 'gi');

/**
 * A text of the lesson plan that speaks of the PAR, made right: a wrong inside or outside after a pair of coordinates,
 * the answer after a question, the PAR as a rectangle, and the PAR as "our territory".
 */
export function parText(t: string): string {
    if (!aboutPar(t) && !(/our territory/i.test(t) && /storm|cyclone|typhoon|bagyo/i.test(t))) return t;
    let x = parWords(t).replace(RECTANGLE, 'between 5°N and 25°N, west of 135°E, and east of the slanted western side of the PAR');
    if (!/inside|outside/i.test(x)) return x;
    x = x.replace(SAID, (all, before: string, a: string, ns: string, b: string, ew: string, said: string, tail: string, why: string | undefined, at: number, whole: string) => {
        // "is it inside or outside": a question, not an answer. "1 (8°N, 138°E) is outside while 2 is inside": only the nearer one.
        if (coordsIn(before).length !== 1 || /\bwhether\b|\bis it\b|\bif\b|\b(?:inside|outside)\b/i.test(before)) return all;
        if (/^[^.;\n?]*\?/.test(whole.slice(at + all.length))) return all;
        const v = parVerdict(Number(a) * (/s/i.test(ns) ? -1 : 1), Number(b) * (/w/i.test(ew) ? -1 : 1));
        if (!v.why || (said.toLowerCase() === 'inside') === v.inside) return all;
        const word = v.inside ? 'inside' : 'outside';
        return before + (/^[A-Z]/.test(said) ? word[0].toUpperCase() + word.slice(1) : word) + tail + (!why ? '' : /^\s*\(/.test(why) ? ' (' + v.why.replace(/^It is /, '').replace(/\.$/, '') + ')' : ' because ' + v.why.replace(/^It/, 'it').replace(/^The/, 'the').replace(/\.$/, ''));
    });
    // A question with its answer in the same line: "... is it inside or outside the PAR? (Inside)" or "Answer: Inside".
    return x
        .split('\n')
        .map((l) => {
            const m = /^(.*\?)(\s*(?:\(|(?:Answer|Sagot)\s*:\s*))([^()]*(?:\([^()]*\)[^()]*)*?)(\)?\.?\s*)$/i.exec(l);
            return m ? m[1] + m[2] + rightAnswer(m[1], m[3]) + m[4] : l;
        })
        .join('\n');
}

/** The answer as it is when it is right, the worked-out answer when it says the opposite. */
export function rightAnswer(q: string, a: string): string {
    const c = distinct(coordsIn(q));
    const said = INOUT.exec(a) || /^\s*(yes|no)\b/i.exec(a);
    if (c.length !== 1 || !said || !aboutPar(q + ' ' + a)) return a;
    const v = parVerdict(c[0].lat, c[0].lon);
    const w = said[1].toLowerCase();
    const asksIn = /inside|within|enter/i.test(q) && !/outside/i.test(q);
    const asksOut = /outside/i.test(q) && !/inside/i.test(q);
    if (w === 'yes' || w === 'no') {
        if (!asksIn && !asksOut) return a;
        const right = asksIn === v.inside ? 'yes' : 'no';
        return !v.why || w === right ? a : (right === 'yes' ? 'Yes. ' : 'No. ') + v.why;
    }
    return !v.why || (w === 'inside') === v.inside ? a : v.verdict + ' the PAR. ' + v.why;
}

/** An answer about the PAR that does not name it ("it is between 5°N and 25°N and 115°E and 135°E"): its question does. */
export const parReason = (q: string, a: string): string => (aboutPar(q) ? a.replace(RECTANGLE, 'between 5°N and 25°N, west of 135°E, and east of the slanted western side of the PAR') : a);
