// The DepEd Budgets of Work that are already in ILAW (src/data/bow): read once, checked, and the same for every teacher.
// One opens by itself when its grade level and learning area are chosen: nothing to upload, and no AI reads it.
// A new one: add its file and its line in index.json (a higher version replaces the copy on the teachers' devices).
import index from '../data/bow/index.json';
import type { BlockPacing, BowEntry, BowState } from '../types';
import { blocksOf } from './bowPacing';
import { BOW_READER } from './bowParse';
import { entryWhens } from './bowWeek';

export interface DepedBow {
    id: string;
    version: number;
    grade: string;
    area: string;
    title: string;
    /** "Last updated" on the DepEd file. */
    updated: string;
}

interface Row {
    id: string;
    period: string;
    topic: string;
    competency: string;
    code?: string;
    /** School days, estimated from the scope of the competency: the DepEd BoW gives only the weeks. */
    estimate: number;
    why: string;
    contentStandard: string;
    performanceStandard: string;
    activities?: string;
    performanceTask?: string;
}

const PREFIX = 'deped-';
const files = import.meta.glob<{ default: { rows: Row[] } }>('../data/bow/g*.json');
const plain = (t: string) => t.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9ñ]+/g, ' ').trim();

export const isDeped = (id: string | undefined): boolean => !!id && id.startsWith(PREFIX);
export const sameClass = (a: { grade: string; area: string } | undefined, grade: string, area: string): boolean => !!a && plain(a.grade) === plain(grade) && plain(a.area) === plain(area);
/** The DepEd BoWs in ILAW for this class (more than one when DepEd has several, as for TLE). */
export const depedFor = (grade: string, area: string): DepedBow[] => (grade && area.trim() ? (index as DepedBow[]).filter((b) => sameClass(b, grade, area)) : []);
export const depedById = (id: string | undefined): DepedBow | undefined => (index as DepedBow[]).find((b) => PREFIX + b.id === id);

/** The BoW ready to use; old = the copy on this device, whose own days per competency and settings stay. */
export async function openDeped(b: DepedBow, old?: BowState | null): Promise<BowState> {
    const load = files['../data/bow/' + b.id + '.json'];
    if (!load) throw new Error('This Budget of Work is not in the app.');
    const rows = (await load()).default.rows;
    const entries: BowEntry[] = rows.map((r) => ({
        id: r.id,
        period: r.period,
        topic: r.topic,
        competency: r.competency,
        code: r.code || '',
        days: 0,
        contentStandard: '',
        performanceStandard: '',
        details: { contentStandard: r.contentStandard, performanceStandard: r.performanceStandard, activities: r.activities || '', resources: '', assessment: '', performanceTask: r.performanceTask || '', v: 5 },
    }));
    const pacing: Record<string, BlockPacing> = {};
    blocksOf(entries, entryWhens(entries)).forEach((k) => {
        if (k.idx.length < 2) return;
        pacing[k.key] = { days: k.idx.map((i) => rows[i].estimate), reasons: k.idx.map((i) => rows[i].why), source: 'ai', total: k.weeks.length * 5 };
    });
    const ids = new Set(entries.map((e) => e.id));
    return {
        daysPerWeek: old ? old.daysPerWeek : undefined,
        termWeeks: old ? old.termWeeks : undefined,
        reserve: old ? old.reserve : undefined,
        id: PREFIX + b.id,
        deped: b.version,
        entries,
        selectedIds: old ? old.selectedIds.filter((x) => ids.has(x)) : [],
        rawText: '',
        chunks: [],
        fileName: 'DepEd Budget of Work',
        method: 'in ILAW',
        useRaw: false,
        truncated: false,
        readFor: { grade: b.grade, area: b.area },
        pacing: { ...pacing, ...(old ? old.pacing : {}) },
        reader: BOW_READER,
    };
}
