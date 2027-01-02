// The free references that are built in (src/data/refs): the parts of open books and government pages that teach each
// competency of a DepEd Budget of Work. A plan takes its facts from them and prints their credits. How they were chosen,
// and which licenses allow them in a paid app: tools/refs/README.md.
import type { BowContext, FormState, RefDoc } from '../types';
import { depedFor } from './depedBow';
import { pickExcerpt } from './references';

interface Source {
    /** Short name, as it is cited inside the plan. */
    title: string;
    cite: string;
    by: string;
    url: string;
}
interface Part {
    src: string;
    at: string;
    /** The page itself, when it is not the link of the source. */
    url?: string;
    /** Ids of the competencies it teaches. */
    for: string[];
    text: string;
}
export interface RefLibrary {
    sources: Record<string, Source>;
    parts: Part[];
    /** DepEd's own lesson exemplars: links only. */
    exemplars: { at: string; url: string; for: string[] }[];
    /** English search words of a competency that is written in Filipino: the books are in English. */
    words?: Record<string, string>;
}
type Class = Pick<FormState, 'gradeLevel' | 'learningArea' | 'noLibrary'>;

/** By Budget of Work. TLE and its ICT part share one file, as they share one learning area. */
const LIBRARIES: Record<string, () => Promise<{ default: unknown }>> = {
    'g8-science': () => import('../data/refs/g8-science.json'),
    'g7-science': () => import('../data/refs/g7-science.json'),
    'g7-math': () => import('../data/refs/g7-math.json'),
    'g7-english': () => import('../data/refs/g7-english.json'),
    'g7-filipino': () => import('../data/refs/g7-filipino.json'),
    'g7-ap': () => import('../data/refs/g7-ap.json'),
    'g7-values': () => import('../data/refs/g7-values.json'),
    'g7-music-arts': () => import('../data/refs/g7-music-arts.json'),
    'g7-pe-health': () => import('../data/refs/g7-pe-health.json'),
    'g7-tle': () => import('../data/refs/g7-tle.json'),
};
const READ = 'Retrieved January 2, 2027, from ';
const loaded = new Map<string, RefLibrary>();
/** The files of this class: more than one where two Budgets of Work have the same name (MAPEH: Music and Arts, PE and Health). */
const filesOf = (f: Class) => depedFor(f.gradeLevel, f.learningArea).map((b) => b.id).filter((id) => id in LIBRARIES);
const find = (f: Class): RefLibrary | undefined => loaded.get(filesOf(f).join('+'));

/** Loads the references of this class, if there are any. Never stops a plan: without them it is made as before. */
export async function loadRefLibrary(f: Class): Promise<RefLibrary | null> {
    const files = filesOf(f);
    if (!files.length) return null;
    const key = files.join('+');
    if (!loaded.has(key)) {
        try {
            const all = (await Promise.all(files.map((id) => LIBRARIES[id]()))).map((m) => m.default as RefLibrary);
            loaded.set(key, {
                sources: Object.assign({}, ...all.map((l) => l.sources)),
                parts: all.flatMap((l) => l.parts),
                exemplars: all.flatMap((l) => l.exemplars),
                words: Object.assign({}, ...all.map((l) => l.words || {})),
            });
        } catch {
            return null;
        }
    }
    return loaded.get(key) || null;
}

const forThese = <T extends { for: string[] }>(list: T[], ids: string[]): T[] => list.filter((p) => p.for.some((id) => ids.includes(id)));

/** What is built in for the chosen competencies, by source, and DepEd's exemplars for them. */
export function builtInFor(lib: RefLibrary | null, ids: string[]) {
    const parts = lib ? forThese(lib.parts, ids) : [];
    const names = Array.from(new Set(parts.map((p) => p.src)));
    return {
        sources: lib ? names.map((n) => ({ ...lib.sources[n], url: (parts.find((p) => p.src === n) as Part).url || lib.sources[n].url, at: parts.filter((p) => p.src === n).map((p) => p.at) })) : [],
        exemplars: lib ? forThese(lib.exemplars, ids) : [],
    };
}

const NOTE =
    'NOTE ON THE NEXT SOURCES: these are free books and government pages that ILAW gives the TEACHER. Learners do not have them: never tell learners to open, read, or look for them, and do not list them as reading for learners. ' +
    'The books are written for older students: use their facts, but stay within the competency and explain in words for this grade. Cite them exactly as named in the SOURCE line. Use Philippine examples in place of foreign ones. When the plan is in Filipino, put the facts into natural Filipino.';

/** The built-in parts that match this request, after the teacher's own references. Empty when there are none or they are off. */
export function builtInExcerpt(f: Class, bow: BowContext, main: string, budget: number, context = ''): string {
    const lib = f.noLibrary ? undefined : find(f);
    if (!lib) return '';
    const ids = bow.selected.map((e) => e.id);
    const ask = [main, ...ids.map((id) => (lib.words || {})[id] || '')].filter(Boolean).join(' ');
    const mine = forThese(lib.parts, ids);
    // A competency of this very BoW that no reference teaches gets none, rather than a page on something else.
    if (!mine.length && ids.length && ids.every((id) => filesOf(f).some((b) => id.startsWith(b)))) return '';
    // A competency from another BoW, or one that was typed: the best matches in the whole subject.
    const parts = mine.length ? mine : lib.parts;
    // The short fact notes from government pages for exactly this competency are always there; the books fill the rest.
    let notes = '';
    for (const p of mine.filter((x) => !lib.sources[x.src].by)) {
        const block = 'SOURCE: ' + lib.sources[p.src].title + ' — ' + p.at + '\n' + p.text;
        if (notes.length + block.length < budget * 0.9) notes += (notes ? '\n\n' : '') + block;
    }
    const books = mine.length ? parts.filter((p) => lib.sources[p.src].by) : parts;
    const docs: RefDoc[] = Array.from(new Set(books.map((p) => p.src))).map((src) => ({
        id: 'lib:' + src + ':' + (mine.length ? ids.join(',') : 'all'),
        title: lib.sources[src].title,
        fileName: '',
        method: '',
        pages: 0,
        text: books.filter((p) => p.src === src).map((p) => '[§ ' + p.at + ']\n' + p.text).join('\n\n'),
        use: true,
        readFor: { grade: f.gradeLevel, area: f.learningArea },
        addedAt: 0,
    }));
    const found = [notes, pickExcerpt(docs, ask, budget - notes.length, context)].filter(Boolean).join('\n\n');
    return found ? NOTE + '\n\n' + found : '';
}

/** Is this SOURCE line ("title — part") one of the built-in references? */
const builtIn = (lib: RefLibrary, place: string) => lib.parts.find((p) => place === lib.sources[p.src].title + ' — ' + p.at);

/** The places learners may be sent to: only the teacher's own references. */
export function ownPlaces(f: Class, places: string[]): string[] {
    const lib = find(f);
    return lib ? places.filter((p) => !builtIn(lib, p)) : places;
}

/**
 * The references of a plan with the full credits of the built-in parts that its text was written from (authors, title, part,
 * publisher, license, link), in place of what the AI wrote for them.
 */
export function withCredits(f: Class, references: string[], places: string[]): string[] {
    const lib = f.noLibrary ? undefined : find(f);
    if (!lib) return references;
    const used = Array.from(new Set(places)).map((p) => builtIn(lib, p)).filter((p): p is Part => !!p);
    if (!used.length) return references;
    const names = Array.from(new Set(used.map((p) => p.src)));
    const credits = names.flatMap((n) => {
        const s = lib.sources[n];
        const parts = used.filter((p) => p.src === n);
        if (!s.by) return parts.map((p) => s.cite + '. ' + p.at + (/[.?!]$/.test(p.at) ? ' ' : '. ') + READ + (p.url || s.url));
        return [s.cite + ', ' + parts.map((p) => p.at).join('; ') + '. ' + s.by + ' Access for free at ' + s.url];
    });
    const heads = names.flatMap((n) => [lib.sources[n].title, lib.sources[n].url]).concat(used.map((p) => p.at));
    return references.filter((r) => !heads.some((h) => r.includes(h))).concat(credits);
}

/** "Sources of the facts: ..." for a PowerPoint or learning materials made from a plan that credits built-in references ('' when it has none). */
export function creditLine(planText: string): string {
    const lines = planText.split('\n').map((l) => l.replace(/^[\s\-•*\d.]+(?=[A-Z])/, '').trim()).filter((l) => l.includes('CC BY 4.0, adapted.') || l.includes(READ));
    return lines.length ? 'Sources of the facts (from the lesson plan): ' + Array.from(new Set(lines)).join(' | ') : '';
}
