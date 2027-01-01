// The final checks, like a master teacher going through the work before class: the AI works everything out again and
// returns corrected texts, the app puts them in place, and what was changed is looked at once more. Used for each
// session, for the whole plan with its test, and for the PowerPoint, IMs and group activity made from a finished plan.
// A check never makes anything fail: when it cannot be done, the work stays as it was written.
import type { Assessment, Frame, GroupActivity, SessionMaterials, SessionPlan, TestItem } from '../types';
import { post, withRetry } from './api';
import type { FreeDeck } from './freeDeck';
import { plainLine } from './normalize';
import { applyReview, limitFor, readTable, reviewSource, tableText } from './review';
import type { CheckExtra, ReviewFix, ReviewParts, ReviewSource } from './review';

export interface Fixed {
    where: string;
    problem: string;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export function readFixes(raw: unknown): { fixes: ReviewFix[]; summary: string } {
    const rv = rec(raw);
    return {
        fixes: (Array.isArray(rv.fixes) ? rv.fixes : [])
            .map(rec)
            .map((x) => ({ id: String(x.id || '').trim(), problem: String(x.problem || ''), text: typeof x.text === 'string' ? x.text : '' }))
            .filter((x) => x.id),
        summary: typeof rv.summary === 'string' ? rv.summary.trim().slice(0, 400) : '',
    };
}

/**
 * Checks, corrects, and checks the corrections. ask = one look of the AI at the current version; apply = the version
 * with its corrections. Only the first look may throw; when the second fails, the first one's corrections stay.
 */
async function twoLooks<T>(start: T, ask: (now: T, changed: string[]) => Promise<unknown>, apply: (now: T, fixes: ReviewFix[]) => { value: T; applied: Fixed[] }): Promise<{ value: T; applied: Fixed[]; summary: string }> {
    const one = readFixes(await ask(start, []));
    const first = apply(start, one.fixes);
    if (!first.applied.length) return { ...first, summary: one.summary };
    try {
        const two = readFixes(await ask(first.value, first.applied.map((a) => a.where + ': ' + a.problem)));
        const second = apply(first.value, two.fixes);
        return { value: second.value, applied: [...first.applied, ...second.applied], summary: one.summary };
    } catch {
        return { ...first, summary: one.summary };
    }
}

const askReview = (lesson: string | undefined, input: unknown, source: ReviewSource & CheckExtra, fresh = false) =>
    withRetry(() => post<{ review: unknown }>('/api/plan/review', { lesson, input, source, fresh })).then((r) => r.review);

/** One session with everything made for it. */
export async function checkSession(parts: ReviewParts, o: { lesson?: string; input: unknown; focus: string; objectives: string[]; strategies?: Parameters<typeof reviewSource>[3]; extra?: CheckExtra; fresh?: boolean; quick?: boolean; findings?: string[] }) {
    const quick = o.quick || (!parts.mats && !parts.deck && !parts.diff && !parts.game);
    const source = (now: ReviewParts, changed: string[]) => {
        const s = reviewSource(now, o.focus, o.objectives, o.strategies || []);
        return { ...s, appFindings: [...(o.findings || []), ...s.appFindings].slice(0, 10), ...(o.extra || {}), changed, quick };
    };
    const apply = (now: ReviewParts, fixes: ReviewFix[]) => {
        const r = applyReview(now, fixes);
        return { value: r.parts, applied: r.applied };
    };
    // A lesson plan's session, and IMs made from a checked plan: one quick look. Deep thinking about every line cost
    // more than writing the work itself.
    if (quick) {
        const one = readFixes(await askReview(o.lesson, o.input, source(parts, []), o.fresh));
        return { ...apply(parts, one.fixes), summary: one.summary };
    }
    return twoLooks(parts, (now, changed) => askReview(o.lesson, o.input, source(now, changed), o.fresh), apply);
}

// ---------- Any other work: a list of texts, each with the way to change it ----------

interface Line {
    id: string;
    text: string;
    note: string;
    where?: string;
    removable?: boolean;
    set: (v: string) => void;
}
interface Block {
    title: string;
    info: string[];
    fields: Line[];
}

const lines = (list: string[], id: (j: number) => string, note: string, where: string, removable = false): Line[] =>
    list.map((text, j) => ({ id: id(j + 1), text, note, where, removable, set: (v) => (list[j] = v) }));
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function applyLines<T>(now: T, blocks: (draft: T) => Block[], fixes: ReviewFix[], tidy: (before: T, draft: T) => void): { value: T; applied: Fixed[] } {
    const draft = copy(now);
    const byId = new Map(blocks(draft).flatMap((b) => b.fields.map((f) => [f.id, f] as const)));
    const applied: Fixed[] = [];
    for (const fx of fixes) {
        const f = byId.get(fx.id);
        if (!f) continue;
        const text = plainLine(fx.text, true);
        if (text === f.text.trim() || (!text && !f.removable) || text.length > limitFor(f.id, f.text)) continue;
        const before = JSON.stringify(draft);
        f.set(text);
        if (JSON.stringify(draft) === before) continue;
        applied.push({ where: f.where || f.note, problem: fx.problem.trim().slice(0, 200) });
        byId.delete(fx.id);
    }
    tidy(now, draft);
    return { value: draft, applied };
}

const sourceOf = (blocks: Block[], x: { session: number; focus: string; objectives: string[]; findings?: string[] } & CheckExtra): ReviewSource & CheckExtra => ({
    session: x.session,
    focus: x.focus,
    objectives: x.objectives,
    appFindings: (x.findings || []).slice(0, 10),
    groups: blocks.filter((b) => b.fields.length).map((b) => ({ title: b.title, info: b.info, fields: b.fields.map(({ id, text, note, removable }) => ({ id, text, note, removable: removable || undefined })) })),
    what: x.what,
    reference: x.reference,
    changed: x.changed,
    quick: x.quick,
});

// ---------- The whole plan: its intentions and its test, against what the sessions teach ----------

const norm = (t: string) => t.toLowerCase().replace(/^\s*[a-h][.)]\s+/, '').replace(/[\s.]+/g, ' ').trim();
/** Which choice the answer is (by its words or its letter); -1 when none. */
export function choiceOf(it: Pick<TestItem, 'choices' | 'answer'>): number {
    const a = norm(it.answer);
    const at = it.choices.findIndex((c) => norm(c) === a);
    if (at >= 0) return at;
    const m = it.answer.trim().match(/^\(?([A-Ha-h])(?:[.):]|$)/);
    const k = m ? m[1].toUpperCase().charCodeAt(0) - 65 : -1;
    return k >= 0 && k < it.choices.length ? k : -1;
}
/** How many Yes/No or True/False answers an item gives. */
const verdicts = (t: string) => (t.match(/\b(?:yes|no|true|false|oo|hindi|tama|mali)\b/gi) || []).length;
/** An item that asks for an explanation or a description, answered with only a word or two ("PAGASA"). */
const tooShort = (it: TestItem) =>
    !it.choices.length &&
    !it.statements.length &&
    /\b(?:describe|explain|why|how do(?:es)?|step[- ]by[- ]step|discuss|justify|compare|ilarawan|ipaliwanag|bakit|paano|talakayin|ihambing)\b/i.test(it.question) &&
    it.answer.trim().split(/\s+/).filter(Boolean).length < 6;
/** An item that can be marked: its answer is one of its choices, has one verdict for each statement, or really answers it. */
const sound = (it: TestItem) => (it.choices.length ? choiceOf(it) >= 0 : it.statements.length ? verdicts(it.answer) === it.statements.length : !!it.answer.trim() && !tooShort(it));

export interface WholePlan {
    frame: Frame;
    assessment: Assessment | null;
    /** The last session: how it gives its exit ticket and the test must fit the test itself. */
    last: SessionPlan | null;
}

function wholeBlocks(p: WholePlan): Block[] {
    const f = p.frame;
    const lc = f.learnerContext;
    const out: Block[] = [
        {
            title: 'INTENTIONS AND PREPARATION',
            info: ['Learning competency (from the Budget of Work): ' + f.learningCompetency, ...f.sessions.map((x) => 'Session ' + x.session + ' objectives: ' + x.objectives.join(' / '))],
            fields: ([
                { id: 'FR.int', text: f.intention, note: 'intention', set: (v: string) => (f.intention = v) },
                ...lines(f.scopeIn, (j) => 'FR.in' + j, 'scope: covered in this plan', 'Scope'),
                ...lines(f.preLesson, (j) => 'FR.pre' + j, 'pre-lesson preparation', 'Pre-lesson preparation', true),
                ...lines(f.primaryMaterials, (j) => 'FR.mat' + j, 'primary material', 'Learning resources', true),
                { id: 'FR.str', text: lc.strengths, note: 'learner context: strengths', set: (v: string) => (lc.strengths = v) },
                { id: 'FR.bar', text: lc.barriers, note: 'learner context: barriers', set: (v: string) => (lc.barriers = v) },
                ...lines(f.emergencyAlternatives, (j) => 'FR.em' + j, 'emergency alternative', 'Learning resources', true),
                { id: 'FR.igo', text: f.integration.otherAreas, note: 'integration: other learning areas', set: (v: string) => (f.integration.otherAreas = v) },
                { id: 'FR.igs', text: f.integration.specialTopics, note: 'integration: special topics', set: (v: string) => (f.integration.specialTopics = v) },
                { id: 'FR.igt', text: f.integration.technology, note: 'integration: technology', set: (v: string) => (f.integration.technology = v) },
                { id: 'FR.acc', text: lc.accommodations, note: 'learner context: accommodations', set: (v: string) => (lc.accommodations = v) },
            ] as Line[]).filter((x) => x.text),
        },
    ];
    if (p.last && p.assessment) {
        const sp = p.last;
        const items = p.assessment.sections.reduce((n, sec) => n + sec.items.length, 0);
        out.push({
            title: 'HOW THE LAST SESSION (Session ' + sp.session + ') GIVES THE EXIT TICKET AND THE TEST',
            info: ['The test below has ' + items + ' items and takes ' + p.assessment.timeMinutes + ' minutes. It is not the exit ticket.'],
            fields: [
                ...sp.flow.slice(-2).flatMap((ph, k) => {
                    const P = sp.flow.length - Math.min(2, sp.flow.length) + k + 1;
                    const w = 'Session ' + sp.session + ', ' + ph.phase;
                    return [...lines(ph.teacher, (j) => 'L' + P + '.t' + j, ph.phase + ' (' + ph.minutes + ' min): teacher', w, true), ...lines(ph.students, (j) => 'L' + P + '.s' + j, ph.phase + ': learners', w, true)];
                }),
                { id: 'L.ex', text: sp.synthesis.exitTicket, note: 'exit ticket', where: 'Session ' + sp.session + ', exit ticket', set: (v: string) => (sp.synthesis.exitTicket = v) },
                { id: 'L.fd', text: sp.formative.description, note: 'formative check: what it is', where: 'Session ' + sp.session + ', formative check', set: (v: string) => (sp.formative.description = v) },
                { id: 'L.fa', text: sp.formative.administration, note: 'formative check: how it is given', where: 'Session ' + sp.session + ', formative check', set: (v: string) => (sp.formative.administration = v) },
            ].filter((x) => x.text),
        });
    }
    (p.assessment ? p.assessment.sections : []).forEach((sec, i) => {
        const T = 'T' + (i + 1);
        const at = 'Test, ' + sec.title;
        const matching = sec.matchingOptions.length > 0;
        const fields: Line[] = [];
        if (sec.directions) fields.push({ id: T + '.dir', text: sec.directions, note: 'directions', where: at, set: (v) => (sec.directions = v) });
        if (sec.stimulus) fields.push({ id: T + '.stim', text: sec.stimulus, note: 'text the learners read', where: at, set: (v) => (sec.stimulus = v) });
        if (sec.tableRows.length && sec.tableHeaders.length > 1)
            fields.push({
                id: T + '.table',
                text: tableText(sec.tableHeaders, sec.tableRows.map((r) => r.cells)),
                note: 'TABLE of this part',
                where: at + ', table',
                set: (v) => {
                    const t = readTable(v);
                    if (!t) return;
                    sec.tableHeaders = t.headers;
                    sec.tableRows = t.rows.map((cells) => ({ cells }));
                },
            });
        sec.items.forEach((it) => {
            const I = T + '.i' + it.number;
            const w = 'Test, item ' + it.number;
            fields.push({ id: I + 'q', text: it.question, note: 'item ' + it.number + ': question', where: w, set: (v) => (it.question = v) });
            it.choices.forEach((c, j) => fields.push({ id: I + 'c' + (j + 1), text: c, note: 'item ' + it.number + ': choice ' + String.fromCharCode(65 + j), where: w, set: (v) => (it.choices[j] = v.replace(/^\s*[A-Ha-h][.)]\s+/, '')) }));
            it.statements.forEach((c, j) => fields.push({ id: I + 's' + (j + 1), text: c, note: 'item ' + it.number + ': statement ' + (j + 1), where: w, set: (v) => (it.statements[j] = v) }));
            if (!matching) fields.push({ id: I + 'a', text: it.answer, note: 'item ' + it.number + ': ANSWER' + (it.choices.length ? ' (the correct choice, word for word)' : it.statements.length ? ' (one for each statement, in order)' : ''), where: w + ', answer', set: (v) => (it.answer = v) });
            if (it.scoring) fields.push({ id: I + 'r', text: it.scoring, note: 'item ' + it.number + ': scoring guide', where: w + ', scoring', set: (v) => (it.scoring = v) });
        });
        out.push({
            title: 'END-OF-LESSON TEST, ' + sec.title,
            info: [...(matching ? ['Column B: ' + sec.matchingOptions.map((x, j) => String.fromCharCode(65 + j) + '. ' + x).join('; '), 'Answers: ' + sec.items.map((it) => it.number + ' = ' + it.answer).join('; ')] : []), ...sec.items.filter((it) => it.objective).map((it) => 'Item ' + it.number + ' tests ' + it.objective)],
            fields,
        });
    });
    return out;
}

/** After the corrections: an answer follows its choice when that was reworded, and an item is never left without a usable answer. */
export function tidyTest(before: WholePlan, draft: WholePlan): void {
    // A list is never left empty: then it stays as it was written.
    const some = (now: string[], was: string[]) => (now.some(Boolean) ? now.filter(Boolean) : was);
    draft.frame.preLesson = some(draft.frame.preLesson, before.frame.preLesson);
    draft.frame.primaryMaterials = some(draft.frame.primaryMaterials, before.frame.primaryMaterials);
    draft.frame.emergencyAlternatives = some(draft.frame.emergencyAlternatives || [], before.frame.emergencyAlternatives || []);
    if (draft.last)
        draft.last.flow.forEach((ph) => {
            ph.teacher = ph.teacher.filter(Boolean);
            ph.students = ph.students.filter(Boolean);
        });
    if (!before.assessment || !draft.assessment) return;
    before.assessment.sections.forEach((sec, i) => {
        sec.items.forEach((old, j) => {
            const it = draft.assessment!.sections[i].items[j];
            const k = old.choices.length ? choiceOf(old) : -1;
            if (k >= 0 && it.answer === old.answer && norm(it.choices[k]) !== norm(old.choices[k])) {
                it.answer = it.choices[k];
                if (old.choices[k] && it.scoring.includes(old.choices[k])) it.scoring = it.scoring.split(old.choices[k]).join(it.choices[k]);
            }
            const twice = new Set(it.choices.map(norm)).size < it.choices.length;
            if (sound(old) && (!sound(it) || twice)) draft.assessment!.sections[i].items[j] = copy(old);
        });
    });
}

/** What the app itself sees wrong in the test, for the AI to repair. */
export function testFindings(a: Assessment | null): string[] {
    return (a ? a.sections : []).flatMap((sec) =>
        sec.matchingOptions.length
            ? []
            : sec.items.flatMap((it) => [
                  ...(it.choices.length && choiceOf(it) < 0 ? ['Test item ' + it.number + ': the answer is not one of the choices.'] : []),
                  ...(!it.choices.length && it.statements.length && verdicts(it.answer) !== it.statements.length ? ['Test item ' + it.number + ': ' + it.statements.length + ' statements need ' + it.statements.length + ' answers.'] : []),
                  ...(tooShort(it) ? ['Test item ' + it.number + ': the question asks for an explanation, but its ANSWER is only "' + it.answer.trim().slice(0, 60) + '". Write the complete model answer, in 1-4 sentences that fit the scoring guide.'] : []),
                  ...(new Set(it.choices.map(norm)).size < it.choices.length ? ['Test item ' + it.number + ': two choices are the same.'] : []),
              ]),
    );
}

/** What each finished session teaches, in short, for the check of the test. */
export function sessionsDigest(frame: Frame, sessions: (SessionPlan | null)[]): string {
    return sessions
        .map((sp, i) => {
            if (!sp) return '';
            const fs = frame.sessions[i];
            const ma = sp.mainActivity;
            const r = ma.resource;
            return [
                'SESSION ' + (i + 1) + ': ' + (fs ? fs.focus : ''),
                'Materials: ' + sp.materials.join('; '),
                ...sp.flow.map((p) => p.phase + ': ' + p.teacher.join(' ') + ' | Expected: ' + p.students.join(' ')),
                'Main activity: ' + ma.title + '. ' + ma.procedure.join(' '),
                r && r.rows.length ? tableText(r.headers, r.rows) : '',
                r ? [...r.texts, ...r.answers].join(' / ') : '',
                'Exit ticket: ' + sp.synthesis.exitTicket,
            ]
                .filter(Boolean)
                .join('\n');
        })
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 44000);
}

type WholeAsk = { lesson?: string; input: unknown; fresh?: boolean };
const wholeSource = (p: WholePlan, blocks: Block[], reference: string, findings: string[], changed: string[]) =>
    sourceOf(blocks, { session: 1, focus: p.frame.lessonTitle, objectives: [], findings, what: 'whole', reference, changed });

/** The test's texts in parts of about five items, so each part is solved carefully and all at the same time. */
function testParts(blocks: Block[], a: Assessment): { blocks: Block[]; has: (item: number) => boolean }[] {
    const nums = a.sections.flatMap((x) => x.items.map((it) => it.number));
    const parts = Math.min(4, Math.max(1, Math.ceil(nums.length / 6)));
    const size = Math.ceil(nums.length / parts);
    return Array.from({ length: parts }, (_, k) => new Set(nums.slice(k * size, (k + 1) * size))).map((mine) => ({
        has: (item: number) => mine.has(item),
        blocks: blocks
            .map((b) => ({
                ...b,
                fields: b.fields.filter((f) => {
                    const m = f.id.match(/^T\d+\.i(\d+)[qcsar]/);
                    return !m || mine.has(Number(m[1]));
                }),
            }))
            .filter((b) => b.fields.some((f) => /^T\d+\.i\d/.test(f.id))),
    }));
}

/**
 * The careful look at every test item, in parts at the same time: the one place where the AI thinks long, because each
 * item must be solved. It runs while the sessions are being checked. finishWhole (intentions, preparation) comes after it.
 */
export async function solveWhole(p: WholePlan, sessions: (SessionPlan | null)[], o: WholeAsk): Promise<{ value: WholePlan; applied: Fixed[] }> {
    if (!p.assessment) return { value: p, applied: [] };
    const reference = sessionsDigest(p.frame, sessions);
    const found = testFindings(p.assessment);
    const parts = testParts(wholeBlocks({ ...p, last: null }).slice(1), p.assessment);
    const answers = await Promise.all(
        parts.map((x) => askReview(o.lesson, o.input, wholeSource(p, x.blocks, reference, found.filter((f) => x.has(Number((f.match(/item (\d+)/) || [])[1]))), []), o.fresh).then(readFixes)),
    );
    return applyLines(p, wholeBlocks, answers.flatMap((x) => x.fixes), tidyTest);
}

/** The preparation, the materials and the backups: what the teacher gets ready for the sessions this plan has. */
const PREPARATION = /^FR\.(?:pre|mat|em)\d/;

/**
 * The short last look: everything together, with the sessions as they are after their own checks. part: only some sessions
 * of the plan are made, so the preparation must be for these, and the intentions (they are for all sessions) stay.
 */
export async function finishWhole(p: WholePlan, sessions: (SessionPlan | null)[], changed: string[], o: WholeAsk, part = false): Promise<{ value: WholePlan; applied: Fixed[] }> {
    const made = sessions.map((x, i) => (x ? i + 1 : 0)).filter(Boolean);
    const use = [
        'The pre-lesson preparation, materials and backups (FR.pre, FR.mat, FR.em) were written before the sessions. Each line must be for something the sessions above really do: rewrite it to fit, or remove it (text "") when no session above uses it (another activity, chart, station, tool or text).',
        ...(part ? ['Only Session ' + made.join(', ') + ' of ' + sessions.length + ' is made now. Prepare nothing for the other sessions. Do not change the intention, the scope or the learner context: they are for all sessions.'] : []),
    ];
    const list = [...changed.slice(0, 24), 'The sessions were checked after the test was written: the intentions, the preparation, the exit ticket and every test item must agree with them as they are now.'];
    const r = readFixes(await askReview(o.lesson, o.input, wholeSource(p, wholeBlocks(p), sessionsDigest(p.frame, sessions), [...use, ...testFindings(p.assessment)], list), o.fresh));
    // Each answer was already solved carefully: this quick look may repair one that cannot be marked, never replace a good one.
    const solved = new Set((p.assessment ? p.assessment.sections : []).flatMap((x, i) => x.items.filter(sound).flatMap((it) => ['a', 'r'].map((k) => 'T' + (i + 1) + '.i' + it.number + k))));
    return applyLines(p, wholeBlocks, r.fixes.filter((f) => !solved.has(f.id) && (!part || !f.id.startsWith('FR.') || PREPARATION.test(f.id))), tidyTest);
}

// ---------- Made from a finished plan: PowerPoint, IMs, group activity ----------

/** The lesson, in the form the server expects, for work that is not made from the planner's own form. */
export const inputFor = (x: { gradeLevel?: string; learningArea?: string; language?: string; title: string; competency?: string; minutes?: number }) => ({
    gradeLevel: x.gradeLevel || 'the audience',
    learningArea: x.learningArea || 'General',
    language: x.language || 'English',
    lessonTitle: x.title,
    topic: x.title,
    competency: x.competency || x.title || 'Presentation',
    minutes: x.minutes || 45,
    sessions: 1,
});

function deckBlocks(d: FreeDeck): Block[] {
    return [
        {
            title: 'SLIDES: ' + d.title,
            info: d.slides.map((x, j) => 'Slide ' + (j + 1) + ': type "' + x.layout + '", part "' + ((d.parts[x.part - 1] || d.parts[0]).name || '') + '"' + (x.pictureSearch ? ', shows a photo of: ' + x.pictureSearch : '')).slice(0, 40),
            fields: d.slides.flatMap((x, j) => {
                const S = 'S' + (j + 1);
                const w = 'Slide ' + (j + 1);
                return [
                    { id: S + '.t', text: x.title, note: w + ' title', where: w, set: (v: string) => (x.title = v.slice(0, 120)) },
                    ...lines(x.bullets, (m) => S + '.b' + m, w + (x.layout === 'example' ? ' solution step' : ' line'), w, true),
                    { id: S + '.q', text: x.question, note: w + (x.layout === 'example' ? ' problem' : ' question'), where: w, set: (v: string) => (x.question = v) },
                    { id: S + '.a', text: x.answer, note: w + ' ANSWER (shown on the next slide)', where: w + ', answer', set: (v: string) => (x.answer = v) },
                    { id: S + '.n', text: x.notes, note: w + ' presenter notes', where: w + ', notes', set: (v: string) => (x.notes = v) },
                ].filter((f) => f.text || (f.id.endsWith('.a') && (x.layout === 'question' || x.layout === 'truefalse')));
            }),
        },
    ];
}

/** A presentation, checked against the lesson plan it was made from (or by itself). Never fails. */
export async function checkDeck(d: FreeDeck, o: { lesson?: string; reference: string; language: string; gradeLevel: string; subject: string; session: number; focus: string; strategies?: ReviewSource['strategies'] }): Promise<{ value: FreeDeck; applied: Fixed[] }> {
    try {
        const input = inputFor({ gradeLevel: o.gradeLevel || d.gradeLevel, learningArea: o.subject || d.subject, language: o.language, title: d.title });
        // One quick look: the slides come from a plan that was already checked. A look with deep thinking cost P5 to P8
        // for each PowerPoint (Jan 2027 prices), more than writing it, and often changed nothing.
        const source = { strategies: o.strategies, ...sourceOf(deckBlocks(d), { session: Math.max(1, o.session), focus: o.focus || d.title, objectives: [], what: 'slides', reference: o.reference.slice(0, 44000), changed: [], quick: true }) };
        const one = readFixes(await askReview(o.lesson, input, source));
        return applyLines(d, deckBlocks, one.fixes, (_b, x) => x.slides.forEach((sl) => (sl.bullets = sl.bullets.filter(Boolean))));
    } catch {
        return { value: d, applied: [] };
    }
}

/** A session with nothing in it, to check only what was made for it. */
const emptySession = (k: number): SessionPlan => ({
    session: k,
    materials: [],
    mainActivity: { title: '', grouping: '', procedure: [], expectedOutput: '' },
    flow: [],
    examples: [],
    differentiation: { support: '', onLevel: '', advanced: '' },
    synthesis: { closing: '', exitTicket: '', realLife: '' },
    formative: { description: '', tasks: [], administration: '', useOfResults: '', scoring: '', accommodations: '' },
    waysForward: { homework: '', enrichment: '', remediation: '', family: '' },
});

type FromPlan = { lesson?: string; input: unknown; reference: string; session: number; focus: string; objectives: string[] };

/** The IMs of a session, checked against its lesson plan. Never fails. */
export async function checkIms(m: SessionMaterials, o: FromPlan): Promise<SessionMaterials> {
    try {
        const r = await checkSession({ sp: emptySession(o.session), mats: m, deck: null, diff: null }, { ...o, quick: true, extra: { what: 'ims', reference: o.reference.slice(0, 44000) } });
        return r.value.mats || m;
    } catch {
        return m;
    }
}

/** The group activity of a session, checked against its lesson plan. Never fails. */
export async function checkActivity(g: GroupActivity, o: FromPlan): Promise<GroupActivity> {
    try {
        const r = await checkSession({ sp: emptySession(o.session), mats: null, deck: null, diff: null, game: g }, { ...o, extra: { what: 'activity', reference: o.reference.slice(0, 44000) } });
        return r.value.game || g;
    } catch {
        return g;
    }
}
