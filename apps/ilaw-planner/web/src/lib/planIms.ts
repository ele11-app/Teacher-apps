// Learning materials (IMs) for chosen sessions of a lesson plan that is already written: uploaded in any format, or
// made in ILAW. They follow the plan: its activity, terms and examples.
import { creditLine } from './builtInRefs';
import type { FormState, PictureRef, PlanData, SessionMaterials } from '../types';
import { DEFAULT_FORM } from '../options';
import { post, withRetry } from './api';
import { choosePictures } from './choosePictures';
import type { FoundPicture } from './pictures';
import { cardsFromLayout, diagramPng } from './diagram';
import type { DiagramSpec } from './diagram';
import { checkIms } from './checkWork';
import { normalizeMaterials } from './normalize';
import { savePicture } from './pictures';
import { PLAN_MAX_CHARS } from './planScan';
import type { PlanScan } from './planScan';
import { newId } from './storage';

export interface ImSet {
    id: string;
    madeAt: number;
    scan: PlanScan;
    /** Session number and its materials. */
    made: { session: number; materials: SessionMaterials }[];
}

const KEY = 'ilaw.ims.v1';
const MAX_SETS = 30;
export const IMS_EVENT = 'ilaw-ims-changed';

export function loadImSets(): ImSet[] {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) || '[]') as ImSet[];
        return Array.isArray(v) ? v.filter((x) => x && x.id && x.scan && Array.isArray(x.made)) : [];
    } catch {
        return [];
    }
}

/** False when the device's storage is full (the older sets are never dropped to make room). */
function store(list: ImSet[]): boolean {
    try {
        localStorage.setItem(KEY, JSON.stringify(list));
        window.dispatchEvent(new Event(IMS_EVENT));
        return true;
    } catch {
        return false;
    }
}
export const saveImSet = (x: ImSet) => store([x, ...loadImSets().filter((y) => y.id !== x.id)].slice(0, MAX_SETS));
export const deleteImSet = (id: string) => store(loadImSets().filter((x) => x.id !== id));

/** The pictures of a set, kept in the device's picture store. */
export function imPictureIds(x: ImSet): string[] {
    return x.made
        .flatMap(({ materials: m }) => [m.picture, m.activitySheet.answerGridPicture, m.activitySheet.answerGridKeyPicture])
        .filter((p): p is PictureRef => !!p)
        .map((p) => p.id);
}

/** What the plan's page renderer needs, from what was read of the plan. */
export function planDataOf(x: ImSet): PlanData {
    const c = x.scan;
    const form: FormState = {
        ...DEFAULT_FORM,
        gradeLevel: c.gradeLevel,
        learningArea: c.subject,
        term: c.term,
        week: c.week,
        language: c.language,
        lessonTitle: c.title,
        competency: c.competency,
        section: '',
        includeMaterials: true,
        includeTest: false,
    };
    const materials: (SessionMaterials | null)[] = c.sessions.map(() => null);
    x.made.forEach((m) => (materials[m.session - 1] = m.materials));
    return {
        form,
        frame: { ...frameOf(c), sessions: frameOf(c).sessions.filter((y) => !!materials[y.session - 1]) },
        materials,
        sessions: [],
        assessment: null,
    } as unknown as PlanData;
}

function frameOf(c: PlanScan) {
    return {
        lessonTitle: c.title,
        intention: '',
        learningCompetency: c.competency,
        competencyCode: c.code,
        contentStandard: '',
        performanceStandard: '',
        scopeIn: [],
        scopeOut: [],
        sessions: c.sessions.map((x, i) => ({ session: i + 1, focus: x.title || x.label, objectives: x.objectives })),
    };
}

/** A diagram or grid the app draws itself, kept as a picture. */
async function drawn(spec: DiagramSpec, subject: string): Promise<PictureRef | null> {
    try {
        const img = await diagramPng(spec);
        const id = newId();
        await savePicture(id, img.dataUrl);
        return { id, subject, caption: subject, source: 'diagram', creator: '', license: '', link: '', width: img.width, height: img.height };
    } catch {
        return null;
    }
}

/** The plotting grid of the activity sheet and the visual aid's picture. Never fails: a sheet can do without them. */
async function addPictures(m: SessionMaterials, c: PlanScan, used: Set<string>): Promise<SessionMaterials> {
    const sheet = { ...m.activitySheet };
    if (sheet.answerGrid) sheet.answerGridPicture = await drawn(sheet.answerGrid, sheet.answerGrid.title || sheet.title);
    if (sheet.answerGridKey) sheet.answerGridKeyPicture = await drawn(sheet.answerGridKey, sheet.answerGridKey.title || sheet.title);
    const va = m.visualAid;
    let picture: PictureRef | null = va.diagram ? await drawn(va.diagram, va.diagram.title || va.title) : null;
    const want = va.picture;
    if (!picture && want && want.subject) {
        try {
            const found = await Promise.race([
                choosePictures([{ id: 'va', subject: want.subject, search: want.search, context: 'visual aid "' + va.title + '"' }], { gradeLevel: c.gradeLevel, learningArea: c.subject, topic: c.title }, used),
                new Promise<Record<string, FoundPicture>>((res) => window.setTimeout(() => res({}), 35000)),
            ]);
            const f = found.va;
            if (f) {
                const id = newId();
                await savePicture(id, f.dataUrl);
                picture = { id, subject: want.subject, caption: want.caption, source: f.source, creator: f.creator, license: f.license, link: f.link, width: f.width, height: f.height };
            }
        } catch {
            picture = null;
        }
    }
    // No photo: the board parts themselves become a poster, so the visual aid is always ready to print or show.
    const poster = picture ? null : cardsFromLayout(va.title, va.layout);
    if (poster) picture = await drawn(poster, poster.title || va.title);
    return { ...m, activitySheet: sheet, picture, ...(poster && picture ? { visualAid: { ...va, diagram: poster } } : {}) };
}

/** The learning materials of session k, written from the plan's own text. */
export async function makeSessionIms(text: string, c: PlanScan, k: number, request: string, used: Set<string>, lesson = ''): Promise<SessionMaterials> {
    const x = c.sessions[k - 1];
    const input = {
        gradeLevel: c.gradeLevel,
        learningArea: c.subject,
        term: c.term,
        week: c.week,
        language: c.language,
        lessonTitle: c.title,
        topic: x.title || c.title,
        competency: c.competency || c.title || x.title,
        competencyCode: c.code,
        sessions: c.sessions.length,
        minutes: x.minutes || 45,
        materialsAvailable: ['Printed copies (photocopies)', 'Chalkboard and chalk', 'Manila paper and markers', "The materials named in the teacher's lesson plan"],
        activityMode: x.activity ? 'manual' : 'auto',
        manualPerSession: c.sessions.map((y) => y.activity),
        includeMaterials: true,
        includePictures: true,
        includeGames: false,
    };
    const r = await withRetry(() =>
        post<{ materials: unknown }>('/api/plan/materials', { lesson, input, frame: frameOf(c), session: k, planText: text.slice(0, PLAN_MAX_CHARS), planLabel: x.label, planRequest: request }),
    );
    const m = normalizeMaterials(r.materials, k);
    if (!m.activitySheet.tasks.length && !m.activitySheet.instructions.length && !m.reading.text) throw new Error('The materials came back empty. Please try again.');
    const done = await addPictures(m, c, used);
    const checked = await checkIms(done, { lesson, input, reference: text, session: k, focus: x.title || c.title, objectives: x.objectives || [] });
    const from = creditLine(text);
    return from ? { ...checked, teacherNotes: { ...checked.teacherNotes, keyConcepts: [...checked.teacherNotes.keyConcepts, from] } } : checked;
}
