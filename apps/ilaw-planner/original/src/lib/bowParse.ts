// Reads a Budget of Work in small parts (each AI request must finish within the server's 30-second limit),
// several at a time, then joins the rows back together in document order.
import type { BowDetails, BowEntry } from '../types';
import { post, runPool, withRetry } from './api';
import { newId } from './storage';
import type { EntryWhen } from './bowWeek';
import { termWordOf } from './bowWeek';

const CHUNK_CHARS = 6000;
const OVERLAP_CHARS = 700;
/**
 * Version of the competency reader. 2 (1 Dec 2026): competencies that start with the same words are no longer joined
 * into one. A BoW read by an older reader is read again when it may have been affected (see mayHaveJoinedRows).
 */
export const BOW_READER = 2;
const MAX_CHUNKS = 30;
const PARALLEL = 4;

interface RawEntry {
    period: string;
    topic: string;
    competency: string;
    code: string;
    days: number;
}

export interface BowParseResult {
    entries: BowEntry[];
    chunks: string[];
    failedParts: number;
    truncated: boolean;
}

/** The BoW text with spaces and blank lines tidied (as it is split into parts). */
export function cleanBowText(text: string): string {
    return (text || '')
        .replace(/\r/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Split text on line boundaries into overlapping parts so a row cut at one edge is whole in the next part. */
export function splitBowText(text: string): { chunks: string[]; truncated: boolean } {
    const clean = cleanBowText(text);
    const chunks: string[] = [];
    let cur = '';
    for (const line of clean.split('\n')) {
        if (cur.length + line.length + 1 > CHUNK_CHARS && cur.trim().length > 0) {
            chunks.push(cur);
            const tail = cur.slice(-OVERLAP_CHARS);
            const nl = tail.indexOf('\n');
            cur = nl >= 0 ? tail.slice(nl + 1) : tail;
        }
        cur += line + '\n';
        // Text with very long lines (no line breaks): cut it by length.
        while (cur.length > CHUNK_CHARS * 1.5) {
            chunks.push(cur.slice(0, CHUNK_CHARS));
            cur = cur.slice(CHUNK_CHARS - OVERLAP_CHARS);
        }
    }
    if (cur.trim()) chunks.push(cur);
    return { chunks: chunks.slice(0, MAX_CHUNKS), truncated: chunks.length > MAX_CHUNKS };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function parseBow(
    text: string,
    gradeLevel: string,
    learningArea: string,
    onProgress: (done: number, total: number) => void,
): Promise<BowParseResult> {
    const { chunks, truncated } = splitBowText(text);
    if (!chunks.length) throw new Error('The Budget of Work text is empty.');
    const results: (RawEntry[] | null)[] = chunks.map(() => null);
    let done = 0;
    let failed = 0;
    let lastError = '';
    onProgress(0, chunks.length);
    await runPool(
        chunks.map((chunk, i) => async () => {
            try {
                const r = await withRetry(() =>
                    post<{ entries: RawEntry[] }>('/api/bow/parse', {
                        text: chunk,
                        gradeLevel,
                        learningArea,
                        part: i + 1,
                        parts: chunks.length,
                    }),
                );
                results[i] = Array.isArray(r.entries) ? r.entries : [];
            } catch (e) {
                failed += 1;
                lastError = (e as Error).message;
            }
            done += 1;
            onProgress(done, chunks.length);
        }),
        PARALLEL,
    );
    if (failed === chunks.length) throw new Error(lastError || 'The Budget of Work could not be read. Please try again.');

    // Join parts in order, dropping rows read twice where two parts overlap, and carrying the period and topic down.
    // Different competencies often start with the same words ("Gather information from secondary sources to
    // explain ..."), so a row is only dropped when it is the same row: the same text (or one cut short at the edge of a
    // part) at the end of one part and the start of the next, or repeated with the same week within one part.
    const entries: BowEntry[] = [];
    const meta: number[] = [];
    let period = '';
    let topic = '';
    let topicPeriod = '';
    // The text two neighbouring parts share: the end of one part is the start of the next.
    const edge = OVERLAP_CHARS + 300;
    const heads = chunks.map((c) => norm(c.slice(0, edge)));
    const tails = chunks.map((c) => norm(c.slice(-edge)));
    const findDup = (key: string, chunkIdx: number, rowPeriod: string): number => {
        for (let j = entries.length - 1; j >= 0 && j >= entries.length - 20; j--) {
            const old = norm(entries[j].competency);
            if (meta[j] === chunkIdx) {
                if (old === key && (!rowPeriod || !entries[j].period || norm(entries[j].period) === norm(rowPeriod))) return j;
            } else if (meta[j] === chunkIdx - 1 && heads[chunkIdx].includes(key.slice(0, 40)) && tails[chunkIdx - 1].includes(old.slice(0, 40))) {
                const [a, b] = old.length <= key.length ? [old, key] : [key, old];
                if (a === b || (a.length >= 25 && b.startsWith(a))) return j;
            }
        }
        return -1;
    };
    results.forEach((list, chunkIdx) => {
        (list || []).forEach((e) => {
            const competency = String(e.competency || '').trim();
            if (competency.length < 4) return;
            const key = norm(competency);
            const p = String(e.period || '').trim();
            if (p) period = p;
            const rowPeriod = p || period;
            let t = String(e.topic || '').trim();
            if (t) {
                topic = t;
                topicPeriod = rowPeriod;
            } else if (rowPeriod && rowPeriod === topicPeriod) {
                t = topic;
            }
            const row: BowEntry = {
                id: newId(),
                period: rowPeriod,
                topic: t,
                competency,
                code: String(e.code || '').trim(),
                days: Number(e.days) > 0 ? Math.round(Number(e.days)) : 0,
                contentStandard: '',
                performanceStandard: '',
                chunk: chunkIdx,
            };
            const at = findDup(key, chunkIdx, rowPeriod);
            if (at >= 0) {
                const old = entries[at];
                entries[at] = {
                    ...old,
                    competency: row.competency.length > old.competency.length ? row.competency : old.competency,
                    code: old.code || row.code,
                    days: old.days || row.days,
                    topic: old.topic || row.topic,
                    period: old.period || row.period,
                };
                return;
            }
            meta.push(chunkIdx);
            entries.push(row);
        });
    });
    if (!entries.length) {
        throw new Error('No learning competencies were found. Check that the file is a Budget of Work, or paste the rows for your week.');
    }
    return { entries: entries.slice(0, 250), chunks, failedParts: failed, truncated };
}

/**
 * A BoW read before reader 2 may have joined two competencies that start with the same words: that can only have
 * happened when the first words of one of its competencies appear more than once in the text.
 */
export function mayHaveJoinedRows(rawText: string, entries: BowEntry[]): boolean {
    const flat = norm(rawText);
    return entries.some((e) => {
        const k = norm(e.competency).slice(0, 50);
        if (k.length < 20) return false;
        const first = flat.indexOf(k);
        return first >= 0 && flat.indexOf(k, first + 1) >= 0;
    });
}

/** The rows of a BoW read again, keeping the id and looked-up details of every row that is unchanged. */
export function keepIds(old: BowEntry[], fresh: BowEntry[]): BowEntry[] {
    const used = new Set<string>();
    return fresh.map((e) => {
        const o = old.find((x) => !used.has(x.id) && norm(x.competency) === norm(e.competency) && norm(x.period) === norm(e.period));
        if (!o) return e;
        used.add(o.id);
        return { ...e, id: o.id, details: o.details, days: e.days || o.days };
    });
}

const EXCERPT_MAX = 11000;

/**
 * The BoW text around a competency: what comes before it (standards are often written above)
 * and what comes after it (many BoWs list the suggested activities and the performance task below it).
 */
export function excerptAround(chunks: string[], i: number, competency: string): string {
    const before = (chunks[i - 1] || '').slice(-3500);
    const cur = chunks[i] || '';
    const after = (chunks[i + 1] || '').slice(0, 4000);
    const text = before + '\n' + cur + '\n' + after;
    if (text.length <= EXCERPT_MAX) return text;
    // Centre the window on the competency (its first words), leaning towards what follows it.
    const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ');
    const key = norm(competency).slice(0, 40).trim();
    const flat = norm(text);
    let at = key ? flat.indexOf(key) : -1;
    if (at < 0) at = before.length + Math.floor(cur.length / 2);
    // flat has the same length as text only when no whitespace runs were folded; map back roughly by ratio.
    const pos = Math.round((at / Math.max(flat.length, 1)) * text.length);
    let start = Math.max(0, pos - 5000);
    const end = Math.min(text.length, start + EXCERPT_MAX);
    start = Math.max(0, end - EXCERPT_MAX);
    return text.slice(start, end);
}

/** Where the competency is in the BoW: its term, topic, and the other competencies of its term and of other terms. */
export interface StdContext {
    term: string;
    topic: string;
    sameTerm: string[];
    otherTerms: string[];
}

/** Letters and digits only (lower case), with where each character came from in the original text. */
function flatten(text: string): { flat: string; map: number[] } {
    let flat = '';
    const map: number[] = [];
    let space = true;
    for (let i = 0; i < text.length; i++) {
        const c = text[i].toLowerCase();
        if (/[a-z0-9]/.test(c)) {
            flat += c;
            map.push(i);
            space = false;
        } else if (!space) {
            flat += ' ';
            map.push(i);
            space = true;
        }
    }
    return { flat, map };
}

/** Where a competency starts in the BoW text (-1 when it cannot be found). */
function positionOf(f: { flat: string; map: number[] }, competency: string): number {
    const key = flatten(competency).flat.trim();
    for (const len of [60, 35, 20]) {
        const k = key.slice(0, len).trim();
        if (k.length < 12) continue;
        const at = f.flat.indexOf(k);
        if (at >= 0) return f.map[at];
    }
    return -1;
}

export const COMPETENCY_MARK = '>>> THIS COMPETENCY >>> ';
const STD_EXCERPT_MAX = 14000;

/**
 * The parts of the BoW that hold a competency's standards: the start of its term (standards are often written once
 * above a term's rows) and the text around the competency (merged table cells can come between or after the rows),
 * with the competency marked. Null when the competency is not found in the text.
 */
export function standardsSource(rawText: string, entries: BowEntry[], whens: EntryWhen[], entry: BowEntry): { excerpt: string; context: StdContext } | null {
    const text = cleanBowText(rawText);
    if (!text) return null;
    const f = flatten(text);
    const k = entries.findIndex((e) => e.id === entry.id);
    const p = positionOf(f, entry.competency);
    if (k < 0 || p < 0) return null;
    const term = whens[k] ? whens[k].term : null;
    const same = entries.map((_, i) => i).filter((i) => i !== k && (term === null || (whens[i] && whens[i].term === term)));
    const others = term === null ? [] : entries.map((_, i) => i).filter((i) => whens[i] && whens[i].term !== null && whens[i].term !== term);
    // This term's part of the BoW: from the end of the term before it to the first row of the term after it.
    let termStart = p;
    let termEnd = p + entry.competency.length;
    same.forEach((i) => {
        const at = positionOf(f, entries[i].competency);
        if (at < 0) return;
        termStart = Math.min(termStart, at);
        termEnd = Math.max(termEnd, at + entries[i].competency.length);
    });
    let prevEnd = 0;
    let nextStart = text.length;
    others.forEach((i) => {
        const at = positionOf(f, entries[i].competency);
        if (at < 0) return;
        if (at < termStart) prevEnd = Math.max(prevEnd, at + entries[i].competency.length);
        else if (at >= termEnd) nextStart = Math.min(nextStart, at);
    });
    const regionA = Math.max(prevEnd, termStart - 3500);
    const regionB = nextStart < text.length ? nextStart : Math.min(text.length, termEnd + 6000);
    const marked = (a: number, b: number) => (p >= a && p < b ? text.slice(a, p) + COMPETENCY_MARK + text.slice(p, b) : text.slice(a, b));
    let excerpt: string;
    if (regionB - regionA <= STD_EXCERPT_MAX) {
        // The whole term fits: standards in merged cells can be anywhere in it.
        excerpt = marked(regionA, regionB);
    } else {
        // Otherwise: where the term starts, the text around the competency, and where the term's standards are labelled.
        const spans: [number, number][] = [
            [regionA, Math.min(regionB, regionA + 3500)],
            [Math.max(regionA, p - 3500), Math.min(regionB, p + 4500)],
        ];
        const used = () => spans.reduce((n, [a, b]) => n + b - a, 0);
        const label = /content standards?|performance standards?|pamantayang? (?:pangnilalaman|sa pagganap)/gi;
        label.lastIndex = regionA;
        let m: RegExpExecArray | null;
        while ((m = label.exec(text)) && m.index < regionB && used() < STD_EXCERPT_MAX - 600) {
            const at = m.index;
            if (spans.some(([a, b]) => at >= a && at < b)) continue;
            spans.push([Math.max(regionA, at - 200), Math.min(regionB, at + Math.min(1800, STD_EXCERPT_MAX - used()))]);
        }
        spans.sort((x, y) => x[0] - y[0]);
        const merged: [number, number][] = [];
        spans.forEach(([a, b]) => {
            const last = merged[merged.length - 1];
            if (last && a <= last[1] + 200) last[1] = Math.max(last[1], b);
            else merged.push([a, b]);
        });
        excerpt = merged.map(([a, b]) => marked(a, b)).join('\n[...]\n');
    }
    const label = term === null ? '' : termWordOf(entries) + ' ' + term;
    const short = (s: string) => (s.length > 110 ? s.slice(0, 107) + '...' : s);
    return {
        excerpt: excerpt.slice(0, STD_EXCERPT_MAX + 400),
        context: {
            term: label,
            topic: entry.topic || '',
            sameTerm: same.slice(0, 8).map((i) => short(entries[i].competency)),
            otherTerms: others.filter((i) => i < k).slice(-3).concat(others.filter((i) => i > k).slice(0, 2)).map((i) => short(entries[i].competency)),
        },
    };
}

/**
 * Ask for what the BoW gives for one row, using the text around it: the content and performance standards, and the
 * suggested activities, resources, assessment and performance task when the BoW has them.
 */
export async function lookupStandards(chunks: string[], entry: BowEntry, source?: { excerpt: string; context: StdContext } | null): Promise<BowDetails> {
    const i = typeof entry.chunk === 'number' ? entry.chunk : 0;
    const excerpt = source ? source.excerpt : excerptAround(chunks, i, entry.competency);
    const r = await withRetry(() =>
        post<Partial<BowDetails>>('/api/bow/standards', {
            excerpt,
            competency: entry.competency,
            code: entry.code,
            context: source ? source.context : null,
        }),
    );
    const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    return {
        contentStandard: t(r.contentStandard),
        performanceStandard: t(r.performanceStandard),
        activities: t(r.activities),
        resources: t(r.resources),
        assessment: t(r.assessment),
        performanceTask: t(r.performanceTask),
        v: 4,
    };
}
