// Pacing of BoW competencies that share weeks: e.g. five competencies for "Term 2, Weeks 7-11" are taught one
// after another, each for its own number of days, and each week's plan gets the days that fall in that week.
import type { BlockPacing, BowEntry, BowSegment } from '../types';
import type { EntryWhen } from './bowWeek';
import { weekLabel, weeksOf } from './bowWeek';

export interface Block {
    key: string;
    term: number | null;
    weeks: number[];
    /** Indexes of its rows in the BoW, in document order. */
    idx: number[];
}

/** Consecutive rows of the same term whose weeks overlap form one block. */
export function blocksOf(entries: BowEntry[], whens: EntryWhen[]): Block[] {
    const blocks: Block[] = [];
    let cur: Block | null = null;
    entries.forEach((_, i) => {
        const w = whens[i];
        if (!w || !w.weeks.length) {
            cur = null;
            return;
        }
        const open: Block | null = cur;
        if (open && open.term === w.term && w.weeks.some((x) => open.weeks.includes(x))) {
            open.idx.push(i);
            open.weeks = Array.from(new Set(open.weeks.concat(w.weeks))).sort((a, b) => a - b);
        } else {
            cur = { key: '', term: w.term, weeks: w.weeks.slice(), idx: [i] };
            blocks.push(cur);
        }
    });
    blocks.forEach((b) => {
        b.key = (b.term === null ? '' : b.term) + '|' + b.weeks.join(',') + '|' + b.idx.map((i) => entries[i].id).join(',');
    });
    return blocks;
}

/** Term key used for settings: the term number, or '' for a BoW that does not show terms. */
export const termKey = (term: number | null): string => (term === null ? '' : String(term));

/** Terms whose rows have no week numbers at all in the BoW. */
export function termsWithoutWeeks(entries: BowEntry[], whens: EntryWhen[]): string[] {
    const rows = new Set<string>();
    const withWeeks = new Set<string>();
    entries.forEach((_, i) => {
        const w = whens[i];
        if (!w) return;
        const t = termKey(w.term);
        rows.add(t);
        if (w.weeks.length) withWeeks.add(t);
    });
    return Array.from(rows).filter((t) => !withWeeks.has(t));
}

/** For a term with no week numbers in the BoW: all its rows over the term's school weeks (entered by the teacher). */
export function termBlocks(entries: BowEntry[], whens: EntryWhen[], termWeeks: Record<string, number> | undefined): Block[] {
    const missing = termsWithoutWeeks(entries, whens);
    return missing
        .map((t) => {
            const weeks = termWeeks ? termWeeks[t] || 0 : 0;
            const idx = entries.map((_, i) => i).filter((i) => whens[i] && termKey(whens[i].term) === t);
            if (weeks < 1 || !idx.length) return null;
            return {
                key: 'term|' + t + '|' + idx.map((i) => entries[i].id).join(','),
                term: t === '' ? null : Number(t),
                weeks: Array.from({ length: weeks }, (_, k) => k + 1),
                idx,
            };
        })
        .filter((b): b is Block => b !== null);
}

/** The last block of each term (by BoW order), where its review and term-test days are kept free. */
export function lastBlockOfTerm(blocks: Block[]): Map<string, string> {
    const last = new Map<string, { key: string; at: number }>();
    blocks.forEach((b) => {
        const t = termKey(b.term);
        const at = Math.max(...b.idx);
        const cur = last.get(t);
        if (!cur || at > cur.at) last.set(t, { key: b.key, at });
    });
    return new Map(Array.from(last.entries()).map(([t, v]) => [t, v.key]));
}

/** Split a competency's days into plans of at most max sessions, as evenly as possible. */
export function partsOf(total: number, max = 10): { n: number; from: number; to: number }[] {
    const count = Math.max(1, Math.ceil(total / max));
    const base = Math.floor(total / count);
    const extra = total % count;
    let from = 1;
    return Array.from({ length: count }, (_, i) => {
        const len = base + (i < extra ? 1 : 0);
        const part = { n: i + 1, from, to: from + len - 1 };
        from += len;
        return part;
    });
}

/** "7", "7-8" for the Week field. */
export function weekText(weeks: number[]): string {
    if (!weeks.length) return '';
    const contiguous = weeks.every((w, i) => i === 0 || w === weeks[i - 1] + 1);
    return contiguous ? (weeks.length === 1 ? String(weeks[0]) : weeks[0] + '-' + weeks[weeks.length - 1]) : weeks.join(', ');
}

/** Whole days that add up to total; fixed (BoW) values are kept and every other row gets at least 1 day. */
export function fitDays(raw: number[], fixed: number[], total: number): number[] {
    const days = raw.map((d, i) => (fixed[i] > 0 ? fixed[i] : Math.max(1, Math.round(d) || 1)));
    const free = days.map((_, i) => i).filter((i) => !(fixed[i] > 0));
    if (!free.length) return days;
    let diff = total - days.reduce((a, b) => a + b, 0);
    let guard = 400;
    while (diff !== 0 && guard-- > 0) {
        if (diff > 0) {
            const i = free.reduce((m, j) => (days[j] < days[m] ? j : m), free[0]);
            days[i] += 1;
            diff -= 1;
        } else {
            const cands = free.filter((j) => days[j] > 1);
            if (!cands.length) break;
            const i = cands.reduce((m, j) => (days[j] > days[m] ? j : m), cands[0]);
            days[i] -= 1;
            diff += 1;
        }
    }
    return days;
}

/** Scale estimated days to a new total (e.g. after changing the school days per week). */
function scaleDays(days: number[], fixed: number[], total: number): number[] {
    const fixedSum = fixed.reduce((a, d) => a + (d > 0 ? d : 0), 0);
    const freeSum = days.reduce((a, d, i) => a + (fixed[i] > 0 ? 0 : d), 0) || 1;
    const factor = Math.max(0, total - fixedSum) / freeSum;
    return fitDays(
        days.map((d, i) => (fixed[i] > 0 ? fixed[i] : d * factor)),
        fixed,
        total,
    );
}

export type PacingSource = 'bow' | 'ai' | 'teacher' | 'equal' | 'weeks';

export interface BlockPlan {
    block: Block;
    /** School days in the block's weeks. */
    total: number;
    /** Days per row, in block order. */
    days: number[];
    source: PacingSource;
    reasons: string[];
    /** Some rows have no days in the BoW and the app has not estimated them yet. */
    needsEstimate: boolean;
    /** First day (0-based, within the block) of each row. */
    start: number[];
}

export function planBlock(b: Block, entries: BowEntry[], stored: BlockPacing | undefined, perWeek: number, reserve = 0): BlockPlan {
    // Days kept free for review and the term test come off the last block of the term.
    const total = Math.max(b.idx.length, b.weeks.length * perWeek - Math.max(0, reserve));
    const given = b.idx.map((i) => entries[i].days || 0);
    let days: number[];
    let source: PacingSource;
    let reasons: string[] = [];
    let needsEstimate = false;
    if (stored && stored.days.length === b.idx.length) {
        // After a change of school days per week, scale the days to the new total (the teacher's own days too).
        const keep = stored.source === 'teacher' ? given.map(() => 0) : given;
        days = stored.total === total ? stored.days.slice() : scaleDays(stored.days, keep, total);
        source = stored.source;
        reasons = stored.reasons || [];
    } else if (given.every((d) => d > 0)) {
        days = given;
        source = 'bow';
    } else if (b.idx.length === 1) {
        // One competency with no days given: it takes all the school days of its weeks.
        days = [total];
        source = 'weeks';
    } else {
        days = fitDays(given.map((d) => (d > 0 ? d : 1)), given, total);
        source = 'equal';
        needsEstimate = true;
    }
    const start: number[] = [];
    let acc = 0;
    days.forEach((d) => {
        start.push(acc);
        acc += d;
    });
    return { block: b, total, days, source, reasons, needsEstimate, start };
}

/**
 * Change one competency's days. When the block's days would no longer fit its school days, the difference is
 * taken from (or given to) the competencies after it, then before it, so the later weeks keep their schedule.
 */
export function changeDays(days: number[], k: number, value: number, total: number): number[] {
    const next = days.slice();
    const before = days.reduce((a, d) => a + d, 0);
    next[k] = Math.max(1, Math.min(30, value));
    const after = next.reduce((a, d) => a + d, 0);
    const order = [...next.keys()].filter((j) => j > k).concat([...next.keys()].filter((j) => j < k).reverse());
    if (after > total && after > before) {
        let over = after - Math.max(total, before);
        for (const j of order) {
            if (over <= 0) break;
            const take = Math.min(next[j] - 1, over);
            next[j] -= take;
            over -= take;
        }
    } else if (after < before && before >= total && order.length) {
        next[order[0]] += Math.min(before, total) - after > 0 ? Math.min(before, total) - after : 0;
    }
    return next;
}

export function weekOfDay(b: Block, perWeek: number, day: number): { week: number; day: number } {
    const wi = Math.floor(day / perWeek);
    const last = b.weeks[b.weeks.length - 1];
    return { week: wi < b.weeks.length ? b.weeks[wi] : last + (wi - b.weeks.length + 1), day: (day % perWeek) + 1 };
}

function rowPlan(plans: BlockPlan[]): Map<number, { plan: BlockPlan; k: number }> {
    const where = new Map<number, { plan: BlockPlan; k: number }>();
    plans.forEach((plan) => plan.block.idx.forEach((i, k) => where.set(i, { plan, k })));
    return where;
}

/** Of the candidate rows, those whose paced days fall in the typed week(s). */
export function scheduledIn(entries: BowEntry[], plans: BlockPlan[], candidateIds: string[], weekText: string, perWeek: number): string[] {
    const q = weeksOf(weekText);
    const where = rowPlan(plans);
    return entries
        .filter((e, i) => {
            if (!candidateIds.includes(e.id)) return false;
            const w = where.get(i);
            if (!w || !q.length) return true;
            for (let j = 0; j < w.plan.days[w.k]; j++) {
                if (q.includes(weekOfDay(w.plan.block, perWeek, w.plan.start[w.k] + j).week)) return true;
            }
            return false;
        })
        .map((e) => e.id);
}

/**
 * Which competency (and which of its days) each run of sessions teaches: the selected rows in BoW order, each limited
 * to the days that fall in the typed week(s). Null when a selected row has no known number of days.
 */
export function segmentsFor(entries: BowEntry[], plans: BlockPlan[], ids: string[], weekText: string, perWeek: number): BowSegment[] | null {
    const q = weeksOf(weekText);
    const where = rowPlan(plans);
    const segs: Omit<BowSegment, 'fromSession' | 'toSession'>[] = [];
    entries.forEach((e, i) => {
        if (!ids.includes(e.id)) return;
        const w = where.get(i);
        const totalDays = w ? w.plan.days[w.k] : e.days || 0;
        let fromDay = 1;
        let toDay = totalDays;
        if (w && q.length) {
            const inWeek: number[] = [];
            for (let j = 0; j < totalDays; j++) {
                if (q.includes(weekOfDay(w.plan.block, perWeek, w.plan.start[w.k] + j).week)) inWeek.push(j + 1);
            }
            if (inWeek.length) {
                fromDay = inWeek[0];
                toDay = inWeek[inWeek.length - 1];
            }
        }
        segs.push({ id: e.id, competency: e.competency, code: e.code, fromDay, toDay, totalDays });
    });
    if (!segs.length || segs.some((x) => x.totalDays <= 0)) return null;
    let n = 0;
    return segs.map((x) => {
        const len = x.toDay - x.fromDay + 1;
        const out = { ...x, fromSession: n + 1, toSession: n + len };
        n += len;
        return out;
    });
}

export const segmentDays = (segs: BowSegment[] | null): number => (segs ? segs.reduce((a, x) => a + (x.toDay - x.fromDay + 1), 0) : 0);

function whenOf(plan: BlockPlan, k: number, perWeek: number, from = 1, to = plan.days[k]): string {
    const first = weekOfDay(plan.block, perWeek, plan.start[k] + from - 1);
    const last = weekOfDay(plan.block, perWeek, plan.start[k] + to - 1);
    return first.week === last.week
        ? 'Week ' + first.week + ', ' + (first.day === last.day ? 'Day ' + first.day : 'Days ' + first.day + '–' + last.day)
        : 'Week ' + first.week + ' Day ' + first.day + ' – Week ' + last.week + ' Day ' + last.day;
}

/** The weeks that days from..to (1-based) of row k fall in. */
function weeksOfDays(plan: BlockPlan, k: number, perWeek: number, from: number, to: number): number[] {
    const out = new Set<number>();
    for (let j = from; j <= to; j++) out.add(weekOfDay(plan.block, perWeek, plan.start[k] + j - 1).week);
    return Array.from(out).sort((a, b) => a - b);
}

export interface RowInfo {
    days: number;
    when: string;
    source: PacingSource;
    /** Weeks of days from..to of this competency. */
    weeksFor: (from: number, to: number) => number[];
    whenFor: (from: number, to: number) => string;
}

/** Days and place in the term of every row that belongs to a block. */
export function rowsInfo(plans: BlockPlan[], entries: BowEntry[], perWeek: number): Record<string, RowInfo> {
    const out: Record<string, RowInfo> = {};
    plans.forEach((plan) =>
        plan.block.idx.forEach((i, k) => {
            out[entries[i].id] = {
                days: plan.days[k],
                when: whenOf(plan, k, perWeek),
                source: plan.source,
                weeksFor: (from, to) => weeksOfDays(plan, k, perWeek, from, to),
                whenFor: (from, to) => whenOf(plan, k, perWeek, from, to),
            };
        }),
    );
    return out;
}

export interface PacingRow {
    id: string;
    competency: string;
    code: string;
    days: number;
    reason: string;
    when: string;
    /** Some of its days fall in the typed week(s). */
    inWeek: boolean;
}

export interface PacingView {
    key: string;
    label: string;
    total: number;
    perWeek: number;
    sum: number;
    source: PacingSource;
    rows: PacingRow[];
    loading: boolean;
}

export function pacingView(plan: BlockPlan, entries: BowEntry[], perWeek: number, termWord: string, weekText: string, loading: boolean): PacingView {
    const q = weeksOf(weekText);
    const b = plan.block;
    const rows = b.idx.map((i, k) => {
        let inWeek = false;
        for (let j = 0; j < plan.days[k]; j++) {
            if (q.includes(weekOfDay(b, perWeek, plan.start[k] + j).week)) inWeek = true;
        }
        const when = whenOf(plan, k, perWeek);
        return {
            id: entries[i].id,
            competency: entries[i].competency,
            code: entries[i].code,
            days: plan.days[k],
            reason: plan.reasons[k] || '',
            when,
            inWeek,
        };
    });
    return {
        key: b.key,
        label: (b.term !== null ? termWord + ' ' + b.term + ', ' : '') + weekLabel(b.weeks),
        total: plan.total,
        perWeek,
        sum: plan.days.reduce((a, d) => a + d, 0),
        source: plan.source,
        rows,
        loading,
    };
}
