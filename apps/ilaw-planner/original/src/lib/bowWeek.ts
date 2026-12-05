// Finds the Budget of Work rows for the term and week the teacher typed, e.g. "Term 2" + "7".
import type { BowEntry } from '../types';

const WORD_NUM: Record<string, number> = {
    first: 1, '1st': 1, una: 1, unang: 1,
    second: 2, '2nd': 2, ikalawa: 2, ikalawang: 2,
    third: 3, '3rd': 3, ikatlo: 3, ikatlong: 3,
    fourth: 4, '4th': 4, ikaapat: 4, 'ika-apat': 4,
    i: 1, ii: 2, iii: 3, iv: 4,
};

function toNum(x: string): number | null {
    const k = x.toLowerCase();
    if (/^\d+$/.test(k)) return Number(k) || null;
    return WORD_NUM[k] || null;
}

const TERM_NUM = /\b(?:term|quarter|qtr|trimester|grading(?:\s+period)?|markahan|q|t)\s*[:#.-]?\s*(\d{1,2}|iv|i{1,3})\b/;
const TERM_WORD = /\b(first|second|third|fourth|1st|2nd|3rd|4th|unang|ikalawang|ikatlong|ika-?apat(?:\s+na)?|iv|i{1,3})\s+(?:term|quarter|trimester|grading(?:\s+period)?|markahan)\b/;

/** Term or quarter number written in a period or in the form's Term field ("Term 2", "Q2", "2nd Quarter", "Ikalawang Markahan"). */
export function termOf(text: string): number | null {
    const t = (text || '').toLowerCase();
    let m = t.match(TERM_NUM);
    if (m) return toNum(m[1]);
    m = t.match(TERM_WORD);
    if (m) return toNum(m[1].replace(/\s+na$/, '').replace('ika-apat', 'ikaapat'));
    return null;
}

function addNums(s: string, out: Set<number>) {
    s.split(/\s*(?:,|\band\b|&|\/|;)\s*/).forEach((part) => {
        const r = part.match(/(\d{1,2})\s*(?:-|\bto\b)\s*(?:weeks?|wks?|w)?\s*(\d{1,2})/);
        if (r) {
            const a = Number(r[1]);
            const b = Number(r[2]);
            if (b >= a && b - a <= 12) for (let i = a; i <= b; i++) out.add(i);
            else [a, b].forEach((x) => out.add(x));
            return;
        }
        const n = part.match(/\d{1,2}/);
        if (n) out.add(Number(n[0]));
    });
}

/** Week numbers in a period or in the form's Week field ("Week 7", "Weeks 7-8", "W7 & W8", "7"). */
export function weeksOf(text: string): number[] {
    const t = (text || '').toLowerCase().replace(/[–—]/g, '-');
    const out = new Set<number>();
    const re = /\b(?:weeks?|wks?|w|linggo)\s*[:#.]?\s*(\d{1,2}(?:\s*(?:-|\bto\b|\band\b|&|,|\/)\s*(?:weeks?|wks?|w)?\s*\d{1,2})*)/g;
    let m: RegExpExecArray | null;
    let found = false;
    while ((m = re.exec(t))) {
        found = true;
        addNums(m[1], out);
    }
    if (!found) {
        // Numbers left after the term are its weeks: "7", "Third Term, 1 to 2", "Q3 1-2", "3rd Quarter (1-2)".
        const rest = t
            .replace(new RegExp(TERM_NUM.source, 'g'), ' ')
            .replace(new RegExp(TERM_WORD.source, 'g'), ' ')
            .replace(/[()[\]{}|:;]/g, ' ')
            .replace(/^[\s,.-]+|[\s,.]+$/g, '');
        const ord = t.match(/\d{1,2}(?:st|nd|rd|th)(?:\s*(?:-|\bto\b|\band\b|&|,)\s*\d{1,2}(?:st|nd|rd|th))*\s*weeks?\b/);
        if (/^\d{1,2}(?:\s*(?:-|\bto\b|\band\b|&|,)\s*\d{1,2})*$/.test(rest)) addNums(rest, out);
        // "1st-2nd week", "3rd and 4th weeks"
        else if (ord) addNums(ord[0].replace(/st|nd|rd|th|weeks?/g, ''), out);
    }
    out.delete(0);
    return Array.from(out).sort((a, b) => a - b);
}

export interface EntryWhen {
    /** Term/quarter number, or null when the BoW does not show it. */
    term: number | null;
    weeks: number[];
}

/**
 * Term and weeks of every row, in document order. Rows that show only the week take the term of the rows above;
 * when the week numbers start again from a lower number, the next term has begun.
 */
export function entryWhens(entries: BowEntry[]): EntryWhen[] {
    const raw = entries.map((e) => ({ term: termOf(e.period || ''), weeks: weeksOf(e.period || '') }));
    const anyTerm = raw.some((r) => r.term !== null);
    let cur: number | null = null;
    let seg = 1;
    let prev = 0;
    const out = raw.map((r) => {
        const minW = r.weeks.length ? r.weeks[0] : 0;
        if (r.term !== null) {
            if (r.term !== cur) prev = 0;
            cur = r.term;
        } else if (minW && prev && minW < prev) {
            seg += 1;
            if (cur !== null) cur += 1;
        }
        if (minW) prev = minW;
        return { term: r.term !== null ? r.term : anyTerm ? cur : seg, weeks: r.weeks };
    });
    // A row without weeks (e.g., under a merged Week cell of the BoW table) shares the weeks of the row above in the same
    // term, or of the row below when the term starts with it. A term with no weeks at all stays without.
    const near = (i: number, step: number) => {
        for (let j = i + step; j >= 0 && j < out.length && out[j].term === out[i].term; j += step) if (raw[j].weeks.length) return out[j].weeks;
        return null;
    };
    out.forEach((o, i) => {
        if (!o.weeks.length) o.weeks = (near(i, -1) || near(i, 1) || []).slice();
    });
    // A BoW for a single term with no term written: match on the week only.
    if (!anyTerm && seg === 1) out.forEach((o) => (o.term = null));
    return out;
}

/** pacing = the days of a block of competencies are being estimated; free = no paced competency falls in this week. */
export type WeekMatchStatus = 'found' | 'none' | 'ambiguous' | 'noweeks' | 'pacing' | 'free';

export interface WeekMatch {
    status: WeekMatchStatus;
    ids: string[];
    /** found: terms of the rows; none: the terms where this week does appear; ambiguous: the terms to choose from. */
    terms: number[];
    weeks: number[];
    /** How the BoW names its terms, for messages. */
    termWord: 'Term' | 'Quarter';
}

/** How the BoW names its terms: "Quarter" when it speaks of quarters or grading periods, otherwise "Term". */
export function termWordOf(entries: BowEntry[]): 'Term' | 'Quarter' {
    return entries.some((e) => /quarter|\bq\s?\d|markahan|grading/i.test(e.period || '')) ? 'Quarter' : 'Term';
}

/** The rows for the typed term and week, or null when no week is typed. */
export function findWeek(entries: BowEntry[], whens: EntryWhen[], termText: string, weekText: string): WeekMatch | null {
    const weeks = weeksOf(weekText);
    if (!weeks.length || !entries.length) return null;
    const termWord = termWordOf(entries);
    const base = { weeks, termWord } as const;
    if (!whens.some((w) => w.weeks.length)) return { status: 'noweeks', ids: [], terms: [], ...base };
    const t = termOf(termText);
    const hits = entries.map((_, i) => i).filter((i) => whens[i].weeks.some((w) => weeks.includes(w)));
    const termsOf = (idx: number[]) =>
        Array.from(new Set(idx.map((i) => whens[i].term).filter((x): x is number => x !== null))).sort((a, b) => a - b);
    const inTerm = t ? hits.filter((i) => whens[i].term === null || whens[i].term === t) : hits;
    if (!inTerm.length) return { status: 'none', ids: [], terms: termsOf(hits), ...base };
    if (!t) {
        const terms = termsOf(inTerm);
        if (terms.length > 1) return { status: 'ambiguous', ids: [], terms, ...base };
    }
    return { status: 'found', ids: inTerm.map((i) => entries[i].id), terms: termsOf(inTerm), ...base };
}

export function weekLabel(weeks: number[]): string {
    if (!weeks.length) return '';
    if (weeks.length === 1) return 'Week ' + weeks[0];
    const contiguous = weeks.every((w, i) => i === 0 || w === weeks[i - 1] + 1);
    return 'Weeks ' + (contiguous ? weeks[0] + '–' + weeks[weeks.length - 1] : weeks.join(', '));
}

