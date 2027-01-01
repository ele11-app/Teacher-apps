// The saved lesson plans sorted for the Lesson Plans app: by subject, then by term.
import type { SavedPlan } from '../types';
import { pickedOf } from './picked';
import { entryWhens, termOf, weekLabel, weeksOf } from './bowWeek';
import { loadBowById, loadBowLibrary } from './storage';

export interface LibPlan {
    id: string;
    title: string;
    subjectKey: string;
    subject: string;
    /** "1", "2", "3" ... or "none" when the plan has no term. */
    termKey: string;
    grade: string;
    sessions: number;
    competency: string;
    /** All the plan's competencies (a week's plan can have several), and their codes. */
    competencies: string[];
    code: string;
    /** The Week typed or picked in step 1. */
    week: string;
    savedAt: number;
}

/** Subjects known by their DepEd names, so "Math" and "Mathematics" (or "Agham" and "Science") are one subject. */
const KNOWN: { key: string; name: string; test: RegExp }[] = [
    { key: 'science', name: 'Science', test: /scien|agham/ },
    { key: 'math', name: 'Mathematics', test: /math|matematika/ },
    { key: 'english', name: 'English', test: /english|ingles|language arts/ },
    { key: 'filipino', name: 'Filipino', test: /filipino|wika|panitikan/ },
    { key: 'ap', name: 'Araling Panlipunan', test: /araling|panlipunan|^ap\b|social stud|kasaysayan|history/ },
    { key: 'mapeh', name: 'MAPEH', test: /mapeh|music|arts?\b|physical ed|health|^pe\b|sining|musika/ },
    { key: 'values', name: 'Values Education', test: /values|\besp\b|pagpapakatao|gmrc|good manners/ },
    { key: 'tle', name: 'TLE', test: /\btle\b|\bepp\b|technology and livelihood|home economics|\bict\b|industrial arts|agri/ },
    { key: 'reading', name: 'Reading and Literacy', test: /reading|literacy|pagbasa/ },
    { key: 'makabansa', name: 'Makabansa', test: /makabansa/ },
];

export function subjectOf(text: string): { key: string; name: string } {
    const t = (text || '').trim().replace(/\s+/g, ' ');
    const low = t.toLowerCase();
    if (!low) return { key: 'other', name: 'Other subjects' };
    const k = KNOWN.find((s) => s.test.test(low));
    if (k) return { key: k.key, name: k.name };
    return { key: low.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'other', name: t.charAt(0).toUpperCase() + t.slice(1) };
}

export function libraryOf(plans: SavedPlan[]): LibPlan[] {
    return plans
        .map((p) => {
            const f = p.data ? p.data.form : null;
            const sub = subjectOf(f ? f.learningArea : (p.subtitle || '').split(' · ')[0]);
            const n = f ? termOf(f.term) || (/^\s*(\d)\s*$/.test(f.term) ? Number(f.term.trim()) : null) : null;
            return {
                id: p.id,
                title: p.title || 'Lesson plan',
                subjectKey: sub.key,
                subject: sub.name,
                termKey: n ? String(n) : 'none',
                grade: f ? f.gradeLevel : '',
                sessions: p.data ? pickedOf(p.data, p.data.frame.sessions.length).length : 0,
                competency: f ? f.competency.split('\n')[0].trim() : '',
                competencies: f ? f.competency.split('\n').map((x) => x.trim()).filter(Boolean) : [],
                code: f ? f.competencyCode || '' : '',
                week: f ? f.week || '' : '',
                savedAt: p.savedAt || 0,
            };
        })
        .sort((a, b) => b.savedAt - a.savedAt);
}

export interface SubjectGroup {
    key: string;
    name: string;
    plans: LibPlan[];
    grades: string[];
}

export function subjectsOf(list: LibPlan[]): SubjectGroup[] {
    const map = new Map<string, SubjectGroup>();
    list.forEach((p) => {
        const g = map.get(p.subjectKey) || { key: p.subjectKey, name: p.subject, plans: [], grades: [] };
        g.plans.push(p);
        if (p.grade && !g.grades.includes(p.grade)) g.grades.push(p.grade);
        map.set(p.subjectKey, g);
    });
    // The subject worked on most recently first.
    return Array.from(map.values()).sort((a, b) => b.plans[0].savedAt - a.plans[0].savedAt);
}

/** Term 1 to 3 always (the school year has three terms), then any other term the plans have, then "no term". */
export function termsOf(plans: LibPlan[]): { key: string; plans: LibPlan[] }[] {
    const keys = ['1', '2', '3'];
    plans.forEach((p) => {
        if (!keys.includes(p.termKey) && p.termKey !== 'none') keys.push(p.termKey);
    });
    keys.sort((a, b) => Number(a) - Number(b));
    if (plans.some((p) => p.termKey === 'none')) keys.push('none');
    return keys.map((key) => ({ key, plans: plans.filter((p) => p.termKey === key) }));
}

export function gradeText(grades: string[]): string {
    const nums = grades.map((g) => g.replace(/^grade\s*/i, '')).filter(Boolean);
    if (!nums.length) return '';
    return (grades.length > 1 ? 'Grades ' : 'Grade ') + nums.sort((a, b) => (Number(a) || 0) - (Number(b) || 0)).join(', ');
}

export function savedDate(ms: number): string {
    if (!ms) return '';
    try {
        return new Date(ms).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
        return new Date(ms).toDateString();
    }
}

// ---------- Order of the Budget of Work ----------

const flat = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const gradeNum = (g: string) => Number(((g || '').match(/\d+/) || ['99'])[0]);

interface BowIndex {
    subjectKey: string;
    grade: number;
    rows: { key: string; code: string; weeks: number[] }[];
}

/** The competencies of the BoWs saved on this device, in their order. */
function bowIndex(): BowIndex[] {
    try {
        return loadBowLibrary()
            .items.map((m) => loadBowById(m.id))
            .filter((b): b is NonNullable<typeof b> => !!b && b.entries.length > 0)
            .map((b) => {
                const whens = entryWhens(b.entries);
                return {
                    subjectKey: b.readFor ? subjectOf(b.readFor.area).key : '',
                    grade: b.readFor ? gradeNum(b.readFor.grade) : 99,
                    rows: b.entries.map((e, i) => ({ key: flat(e.competency), code: flat(e.code), weeks: whens[i] ? whens[i].weeks : [] })),
                };
            });
    } catch {
        return [];
    }
}

/**
 * Where a plan's competency is in a BoW: the same text (or the same code), or one text the start of the other when it
 * was shortened. Two competencies that only start with the same words are not taken for each other.
 */
function placeIn(bow: BowIndex, p: LibPlan): { order: number; weeks: number[] } | null {
    const codes = p.code.split(/[;,]/).map(flat).filter(Boolean);
    let best: { order: number; weeks: number[] } | null = null;
    p.competencies.map(flat).forEach((line) => {
        if (line.length < 8) return;
        const i = bow.rows.findIndex(
            (r) => r.key === line || (r.key.length >= 25 && line.length >= 25 && (r.key.startsWith(line) || line.startsWith(r.key))),
        );
        if (i >= 0 && (!best || i < best.order)) best = { order: i, weeks: bow.rows[i].weeks };
    });
    if (!best && codes.length) {
        const i = bow.rows.findIndex((r) => r.code && codes.includes(r.code));
        if (i >= 0) best = { order: i, weeks: bow.rows[i].weeks };
    }
    return best;
}

export interface Sequenced {
    plan: LibPlan;
    /** "Weeks 1–2": from the BoW, or the Week of step 1. */
    when: string;
    /** True when the plan's competency was found in a BoW on this device. */
    inBow: boolean;
}

/**
 * A term's plans in the order of the Budget of Work: by grade, then the place of their competency in the BoW (a newer
 * plan of the same competency first). A plan whose competency is not in a saved BoW goes in by its week (after the
 * plans of the same or an earlier week), or at the end when it has no week.
 */
export function sequence(plans: LibPlan[]): Sequenced[] {
    const index = bowIndex();
    const keyed = plans.map((p) => {
        const g = gradeNum(p.grade);
        // The BoW of the same subject and grade first, then any BoW of the subject, then the others.
        const ranked = index
            .map((b, n) => ({ b, n, rank: (b.subjectKey === p.subjectKey ? 0 : 2) + (b.grade === g ? 0 : 1) }))
            .sort((x, y) => x.rank - y.rank || x.n - y.n);
        let found: { bow: number; order: number; weeks: number[] } | null = null;
        for (const r of ranked) {
            const at = placeIn(r.b, p);
            if (at) {
                found = { bow: r.n, ...at };
                break;
            }
        }
        const typed = weeksOf(p.week);
        return {
            plan: p,
            g,
            found,
            week: found && found.weeks.length ? found.weeks[0] : typed.length ? typed[0] : 999,
            when: weekLabel(found && found.weeks.length ? found.weeks : typed),
        };
    });
    // By grade; in each grade the plans found in the BoW in its order, and the others put in by their week.
    const out: typeof keyed = [];
    Array.from(new Set(keyed.map((k) => k.g)))
        .sort((x, y) => x - y)
        .forEach((g) => {
            const mine = keyed.filter((k) => k.g === g);
            const placed = mine
                .filter((k) => k.found)
                .sort((a, b) => a.found!.bow - b.found!.bow || a.found!.order - b.found!.order || b.plan.savedAt - a.plan.savedAt);
            mine.filter((k) => !k.found)
                .sort((a, b) => a.week - b.week || a.plan.savedAt - b.plan.savedAt)
                .forEach((k) => {
                    let at = placed.length;
                    if (k.week < 999) {
                        at = 0;
                        placed.forEach((x, i) => {
                            if (x.week <= k.week) at = i + 1;
                        });
                    }
                    placed.splice(at, 0, k);
                });
            out.push(...placed);
        });
    return out.map((k) => ({ plan: k.plan, when: k.when, inBow: !!k.found }));
}
