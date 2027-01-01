// The DepEd Budgets of Work that are already in ILAW (src/data/bow): read once, checked, and the same for every teacher.
// One opens by itself when its grade level and learning area are chosen: nothing to upload, and no AI reads it.
// A new one: add its file and its line in index.json (a higher version replaces the copy on the teachers' devices).
import index from '../data/bow/index.json';
import type { BlockPacing, BowEntry, BowState } from '../types';
import { blocksOf, termBlocks } from './bowPacing';
import { BOW_READER } from './bowParse';
import { entryWhens } from './bowWeek';

export interface DepedBow {
    id: string;
    version: number;
    grade: string;
    /** The learning areas it opens for (MAPEH has two: Music and Arts, Physical Education and Health). */
    areas: string[];
    title: string;
    /** "Last updated" on the DepEd file. */
    updated: string;
    /** What teachers should know, e.g. that DepEd gives no weeks. */
    note?: string;
    /** The language it is taught in, when not English. */
    language?: 'Filipino';
}

interface Data {
    rows: Row[];
    /** School days a week for it (MAPEH: two for each part). */
    daysPerWeek?: number;
    /** School weeks of a term, when DepEd gives no weeks. */
    termWeeks?: number;
    /** Taken in one term that the school chooses (TLE 9-10, the electives of Grade 12): its rows have no term. */
    oneTerm?: boolean;
}

interface Row {
    id: string;
    period: string;
    topic: string;
    competency: string;
    code?: string;
    /** School days, estimated from the scope of the competency: the DepEd BoW gives only the weeks. */
    estimate?: number;
    why?: string;
    /** School days given by DepEd. */
    days?: number;
    contentStandard: string;
    performanceStandard: string;
    activities?: string;
    performanceTask?: string;
}

const PREFIX = 'deped-';
const files = import.meta.glob<{ default: Data }>('../data/bow/g*.json');
const plain = (t: string) => t.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\bedukasyon sa pagpapakatao\b/, 'values education').replace(/[^a-z0-9ñ]+/g, ' ').trim();

export const isDeped = (id: string | undefined): boolean => !!id && id.startsWith(PREFIX);
export const sameClass = (a: { grade: string; area: string } | undefined, grade: string, area: string): boolean => !!a && plain(a.grade) === plain(grade) && plain(a.area) === plain(area);
/** The DepEd BoWs in ILAW for this class (more than one when DepEd has several, as for TLE). */
export const depedFor = (grade: string, area: string): DepedBow[] => (grade && area.trim() ? (index as DepedBow[]).filter((b) => b.areas.some((a) => sameClass({ grade: b.grade, area: a }, grade, area))) : []);
/** The subjects of a grade that have a DepEd BoW, for the list of learning areas of Grades 11 and 12. */
export const depedAreas = (grade: string): string[] => (index as DepedBow[]).filter((b) => b.grade === grade).map((b) => b.areas[0]);
export const depedById = (id: string | undefined): DepedBow | undefined => (index as DepedBow[]).find((b) => PREFIX + b.id === id);

/**
 * The BoW ready to use; area = the learning area as the teacher chose it; old = the copy on
 * this device, whose own days per competency and settings stay.
 */
export async function openDeped(b: DepedBow, area: string, old?: BowState | null): Promise<BowState> {
    const load = files['../data/bow/' + b.id + '.json'];
    if (!load) throw new Error('This Budget of Work is not in the app.');
    const data = (await load()).default;
    // A one-term subject is listed under every term, so the teacher only picks the term when the class takes it.
    const rows = data.oneTerm ? [1, 2, 3].flatMap((t) => data.rows.map((r) => ({ ...r, id: r.id + '-t' + t, period: ['Term ' + t, r.period].filter(Boolean).join(', ') }))) : data.rows;
    const entries: BowEntry[] = rows.map((r) => ({
        id: r.id,
        period: r.period,
        topic: r.topic,
        competency: r.competency,
        code: r.code || '',
        days: r.days || 0,
        contentStandard: '',
        performanceStandard: '',
        details: { contentStandard: r.contentStandard, performanceStandard: r.performanceStandard, activities: r.activities || '', resources: '', assessment: '', performanceTask: r.performanceTask || '', v: 5 },
    }));
    const pacing: Record<string, BlockPacing> = {};
    const whens = entryWhens(entries);
    const perWeek = data.daysPerWeek || 5;
    const termWeeks = data.termWeeks ? Object.fromEntries(Array.from(new Set(whens.map((w) => String(w.term || '')))).map((t) => [t, data.termWeeks as number])) : undefined;
    blocksOf(entries, whens).concat(termBlocks(entries, whens, termWeeks)).forEach((k) => {
        if (k.idx.length < 2 || k.idx.some((i) => !rows[i].estimate)) return;
        pacing[k.key] = { days: k.idx.map((i) => rows[i].estimate || 1), reasons: k.idx.map((i) => rows[i].why || ''), source: 'ai', total: k.weeks.length * perWeek };
    });
    const ids = new Set(entries.map((e) => e.id));
    return {
        daysPerWeek: (old && old.daysPerWeek) || data.daysPerWeek,
        termWeeks: (old && old.termWeeks) || termWeeks,
        reserve: old ? old.reserve : undefined,
        id: PREFIX + b.id,
        deped: b.version,
        entries,
        selectedIds: old ? old.selectedIds.filter((x) => ids.has(x)) : [],
        rawText: '',
        chunks: [],
        fileName: 'DepEd Budget of Work: ' + b.title,
        method: 'in ILAW',
        useRaw: false,
        truncated: false,
        readFor: { grade: b.grade, area: area || b.areas[0] },
        pacing: { ...pacing, ...(old ? old.pacing : {}) },
        reader: BOW_READER,
    };
}
