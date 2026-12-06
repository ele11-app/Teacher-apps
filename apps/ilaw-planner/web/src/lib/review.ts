// The final check of one finished session, like a master teacher reviewing a colleague's work before class.
// The app lists every text of the session (lesson flow, materials, slides, support and extension sheets) with an id,
// the AI checks them against each other and the picture, and returns corrected texts for the ids that are wrong.
// The app only replaces texts that exist (or fills answers that are missing), so the AI can never break the structure.

import type { DiffSheets, SessionMaterials, SessionPlan } from '../types';
import type { SlideDeck } from './slides';
import { visualAidPictureText } from './normalize';

export interface ReviewParts {
    sp: SessionPlan;
    mats: SessionMaterials | null;
    deck: SlideDeck | null;
    diff: DiffSheets | null;
}

/** One text the AI may correct. */
interface Field {
    id: string;
    text: string;
    /** Short label shown to the AI next to the text (e.g. "answer to task 2"). */
    note?: string;
    /** Where it is, for the teacher (e.g. "Lesson flow, phase 2: teacher"); the note when not given. */
    where?: string;
    /** An empty text removes this line (only for lines that can go without breaking anything). */
    removable?: boolean;
    set: (draft: ReviewParts, value: string) => void;
}

interface Group {
    title: string;
    /** Facts the AI must respect but cannot change (e.g. what the picture shows). */
    info: string[];
    fields: Field[];
}

export interface ReviewSource {
    session: number;
    objectives: string[];
    focus: string;
    /** Problems the app itself found (no AI), for the AI to fix. */
    appFindings: string[];
    groups: { title: string; info: string[]; fields: { id: string; text: string; note?: string; removable?: boolean }[] }[];
}

export interface ReviewFix {
    id: string;
    problem: string;
    text: string;
}

export interface ReviewResult {
    parts: ReviewParts;
    applied: { id: string; where: string; problem: string }[];
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Puts list texts into fields with ids like F2.t1 (phase 2, teacher line 1). */
function listFields(
    list: string[],
    id: (j: number) => string,
    set: (d: ReviewParts, j: number, v: string) => void,
    opts: { note?: (j: number) => string; where?: (j: number) => string; removable?: boolean } = {},
): Field[] {
    return list.map((text, j) => ({
        id: id(j + 1),
        text,
        note: opts.note ? opts.note(j + 1) : undefined,
        where: opts.where ? opts.where(j + 1) : undefined,
        removable: opts.removable,
        set: (d, v) => set(d, j, v),
    }));
}

function collect(parts: ReviewParts, pictureText: string): { groups: Group[]; findings: string[] } {
    const { sp, mats, deck, diff } = parts;
    const groups: Group[] = [];
    const findings: string[] = [];

    // ---- Lesson flow (the teacher's plan), one group per phase ----
    sp.flow.forEach((ph, p) => {
        const P = p + 1;
        const at = 'Lesson flow, phase ' + P;
        groups.push({
            title: 'LESSON FLOW, PHASE ' + P + ': ' + ph.phase + ' (' + ph.minutes + ' min)',
            info: [],
            fields: [
                ...listFields(ph.teacher, (j) => 'F' + P + '.t' + j, (d, j, v) => (d.sp.flow[p].teacher[j] = v), { note: () => 'teacher', where: () => at + ' (teacher)', removable: true }),
                ...listFields(ph.students, (j) => 'F' + P + '.s' + j, (d, j, v) => (d.sp.flow[p].students[j] = v), { note: () => 'learners / expected response', where: () => at + ' (learners)', removable: true }),
                ...listFields(ph.questions, (j) => 'F' + P + '.q' + j, (d, j, v) => (d.sp.flow[p].questions[j] = v), { note: () => 'guiding question', where: () => at + ' (question)', removable: true }),
            ],
        });
    });
    const flow: Field[] = [];
    flow.push(...listFields(sp.mainActivity.procedure, (j) => 'MA.p' + j, (d, j, v) => (d.sp.mainActivity.procedure[j] = v), { note: (j) => 'step ' + j, where: (j) => 'Main activity, step ' + j }));
    if (sp.mainActivity.expectedOutput) flow.push({ id: 'MA.out', text: sp.mainActivity.expectedOutput, note: 'expected output', where: 'Main activity, expected output', set: (d, v) => (d.sp.mainActivity.expectedOutput = v) });
    flow.push(...listFields(sp.examples, (j) => 'EX' + j, (d, j, v) => (d.sp.examples[j] = v), { note: () => 'contextualized example', where: (j) => 'Example ' + j }));
    groups.push({ title: 'MAIN ACTIVITY: ' + sp.mainActivity.title, info: [], fields: flow });

    const supportAll: Field[] = [
        { id: 'DI.sup', text: sp.differentiation.support, note: 'differentiation: needs support', set: (d, v) => (d.sp.differentiation.support = v) },
        { id: 'DI.on', text: sp.differentiation.onLevel, note: 'differentiation: on level', set: (d, v) => (d.sp.differentiation.onLevel = v) },
        { id: 'DI.adv', text: sp.differentiation.advanced, note: 'differentiation: advanced', set: (d, v) => (d.sp.differentiation.advanced = v) },
        { id: 'SY.close', text: sp.synthesis.closing, note: 'synthesis question', set: (d, v) => (d.sp.synthesis.closing = v) },
        { id: 'SY.exit', text: sp.synthesis.exitTicket, note: 'exit ticket (with its expected answer)', set: (d, v) => (d.sp.synthesis.exitTicket = v) },
        { id: 'SY.real', text: sp.synthesis.realLife, note: 'real-life connection', set: (d, v) => (d.sp.synthesis.realLife = v) },
        ...listFields(sp.formative.tasks, (j) => 'QC' + j, (d, j, v) => (d.sp.formative.tasks[j] = v), { note: () => 'quick check task (with its answer)', where: (j) => 'Quick check, task ' + j }),
        { id: 'WF.hw', text: sp.waysForward.homework, note: 'homework', set: (d, v) => (d.sp.waysForward.homework = v) },
    ];
    const support = supportAll.filter((f) => f.text);
    groups.push({ title: 'DIFFERENTIATION, SYNTHESIS, QUICK CHECK, HOMEWORK', info: [], fields: support });

    // ---- Learning materials (IMs) ----
    if (mats) {
        const tn = mats.teacherNotes;
        groups.push({
            title: "TEACHER'S NOTES (A)",
            info: [],
            fields: [
                ...listFields(tn.keyConcepts, (j) => 'TN.k' + j, (d, j, v) => d.mats && (d.mats.teacherNotes.keyConcepts[j] = v), { note: () => 'key concept', where: (j) => "Teacher's Notes, key concept " + j }),
                ...listFields(tn.workedExamples, (j) => 'TN.w' + j, (d, j, v) => d.mats && (d.mats.teacherNotes.workedExamples[j] = v), { note: () => 'worked example', where: (j) => "Teacher's Notes, worked example " + j }),
                ...listFields(tn.misconceptions, (j) => 'TN.m' + j, (d, j, v) => d.mats && (d.mats.teacherNotes.misconceptions[j] = v), { note: () => 'misconception and how to correct it', where: (j) => "Teacher's Notes, misconception " + j }),
            ],
        });
        const rd = mats.reading;
        groups.push({
            title: "LEARNER'S READING (B): " + rd.title,
            info: [],
            fields: [
                { id: 'RD.text', text: rd.text, note: 'the reading text', where: "Learner's Reading, text", set: (d, v) => d.mats && (d.mats.reading.text = v) },
                ...rd.keyTerms.map((t, j) => ({ id: 'RD.term' + (j + 1), text: t.meaning, note: 'meaning of "' + t.term + '"', set: (d: ReviewParts, v: string) => d.mats && (d.mats.reading.keyTerms[j].meaning = v) })),
                ...listFields(rd.checkQuestions, (j) => 'RD.q' + j, (d, j, v) => d.mats && (d.mats.reading.checkQuestions[j] = v), { note: () => 'check question' }),
            ],
        });
        const as = mats.activitySheet;
        // Every task needs its answer: missing answers are offered as empty texts to fill.
        const keyLen = Math.max(as.answerKey.length, as.tasks.length);
        const keys = Array.from({ length: keyLen }, (_, j) => as.answerKey[j] || '');
        if (as.answerKey.length < as.tasks.length) findings.push('Activity Sheet: ' + as.tasks.length + ' tasks but only ' + as.answerKey.length + ' answers (fill the empty AS.key texts).');
        const cells: Field[] = [];
        as.tableRows.forEach((r, ri) =>
            r.cells.forEach((c, ci) => {
                if (c) cells.push({ id: 'AS.c' + (ri + 1) + '.' + (ci + 1), text: c, note: 'table row ' + (ri + 1) + ', column "' + (as.tableHeaders[ci] || ci + 1) + '"', set: (d, v) => d.mats && (d.mats.activitySheet.tableRows[ri].cells[ci] = v) });
            }),
        );
        groups.push({
            title: 'ACTIVITY SHEET (C): ' + as.title + (as.grouping ? ' (' + as.grouping + ')' : ''),
            info: as.tableHeaders.length ? ['Table columns: ' + as.tableHeaders.join(' | ')] : [],
            fields: [
                ...listFields(as.instructions, (j) => 'AS.i' + j, (d, j, v) => d.mats && (d.mats.activitySheet.instructions[j] = v), { note: () => 'instruction', where: (j) => 'Activity Sheet, instruction ' + j }),
                ...cells,
                ...listFields(as.tasks, (j) => 'AS.t' + j, (d, j, v) => d.mats && (d.mats.activitySheet.tasks[j] = v), { note: (j) => 'task ' + j, where: (j) => 'Activity Sheet, task ' + j }),
                ...listFields(keys, (j) => 'AS.key' + j, (d, j, v) => {
                    if (!d.mats) return;
                    const k = d.mats.activitySheet.answerKey;
                    while (k.length < j) k.push('');
                    k[j] = v;
                }, { note: (j) => 'answer to task ' + j, where: (j) => 'Activity Sheet, answer to task ' + j }),
            ],
        });
        const va = mats.visualAid;
        groups.push({
            title: 'VISUAL AID (D): ' + va.title,
            info: [pictureText ? 'THE PICTURE SHOWN WITH THIS VISUAL AID (Figure D), cannot be changed: ' + pictureText : 'No picture is shown with this visual aid.'],
            fields: listFields(va.layout, (j) => 'VA.l' + j, (d, j, v) => d.mats && (d.mats.visualAid.layout[j] = v), { note: () => 'board / manila paper part', where: (j) => 'Visual Aid, part ' + j }),
        });
    }

    // ---- PowerPoint ----
    if (deck) {
        const sl: Field[] = [];
        const info: string[] = [];
        let picSlides = 0;
        deck.slides.forEach((s, j) => {
            const S = j + 1;
            const pic = s.useVisualAid ? ' | SHOWS THE VISUAL AID PICTURE' : s.picture ? ' | shows a photo of: ' + s.picture.subject : '';
            if (s.useVisualAid) picSlides += 1;
            info.push('Slide ' + S + ': layout "' + s.layout + '", lesson flow phase ' + (s.phase + 1) + pic);
            sl.push({ id: 'SL' + S + '.title', text: s.title, note: 'slide ' + S + ' title', where: 'PowerPoint slide ' + S + ', title', set: (d, v) => d.deck && (d.deck.slides[j].title = v) });
            sl.push(...listFields(s.bullets, (m) => 'SL' + S + '.b' + m, (d, m, v) => d.deck && (d.deck.slides[j].bullets[m] = v), { note: () => 'slide ' + S + ' line', where: () => 'PowerPoint slide ' + S, removable: true }));
            if (s.question) sl.push({ id: 'SL' + S + '.q', text: s.question, note: 'slide ' + S + ' question', where: 'PowerPoint slide ' + S + ', question', set: (d, v) => d.deck && (d.deck.slides[j].question = v) });
            if (s.answer) sl.push({ id: 'SL' + S + '.a', text: s.answer, note: 'slide ' + S + ' answer (shown on the next slide)', where: 'PowerPoint slide ' + S + ', answer', set: (d, v) => d.deck && (d.deck.slides[j].answer = v) });
            if (s.notes) sl.push({ id: 'SL' + S + '.n', text: s.notes, note: 'slide ' + S + ' teacher notes', where: 'PowerPoint slide ' + S + ', notes', set: (d, v) => d.deck && (d.deck.slides[j].notes = v) });
        });
        if (picSlides && !pictureText) findings.push('A slide is marked to show the Visual Aid picture, but the visual aid has no picture: make its text stand on its own.');
        sl.push(...listFields(deck.iCan, (j) => 'IC' + j, (d, j, v) => d.deck && (d.deck.iCan[j] = v), { note: () => '"I can" statement' }));
        const qc = sp.formative.tasks.length;
        const ans = deck.checkAnswers || [];
        if (qc && ans.length && ans.length < qc) findings.push('PowerPoint: ' + qc + ' quick check tasks but only ' + ans.length + ' answers (fill the empty CK texts).');
        if (ans.length) {
            const full = Array.from({ length: Math.max(ans.length, qc) }, (_, j) => ans[j] || '');
            sl.push(...listFields(full, (j) => 'CK' + j, (d, j, v) => {
                if (!d.deck) return;
                const list = d.deck.checkAnswers || (d.deck.checkAnswers = []);
                while (list.length < j) list.push('');
                list[j] = v;
            }, { note: (j) => 'answer to quick check task ' + j, where: (j) => 'PowerPoint, quick check answer ' + j }));
        }
        if (deck.exitAnswer) sl.push({ id: 'EXA', text: deck.exitAnswer, note: 'model answer to the exit ticket', set: (d, v) => d.deck && (d.deck.exitAnswer = v) });
        groups.push({ title: 'POWERPOINT SLIDES', info, fields: sl });
    }

    // ---- Support sheet and extension task ----
    if (diff) {
        const su = diff.support;
        const cells: Field[] = [];
        su.organizerRows.forEach((r, ri) =>
            r.cells.forEach((c, ci) => {
                if (c) cells.push({ id: 'SU.c' + (ri + 1) + '.' + (ci + 1), text: c, note: 'organizer row ' + (ri + 1) + ', column "' + (su.organizerHeaders[ci] || ci + 1) + '" (filled to model the answer)', set: (d, v) => d.diff && (d.diff.support.organizerRows[ri].cells[ci] = v) });
            }),
        );
        groups.push({
            title: 'SUPPORT SHEET (E) AND EXTENSION TASK (F)',
            info: su.wordBank.length ? ['Support sheet word bank: ' + su.wordBank.join(', ')] : [],
            fields: [
                ...listFields(su.instructions, (j) => 'SU.i' + j, (d, j, v) => d.diff && (d.diff.support.instructions[j] = v), { note: () => 'support sheet instruction' }),
                ...cells,
                ...listFields(su.tasks, (j) => 'SU.t' + j, (d, j, v) => d.diff && (d.diff.support.tasks[j] = v), { note: (j) => 'support sheet task ' + j, where: (j) => 'Support sheet, task ' + j }),
                ...(diff.extension.task ? [{ id: 'EXT.task', text: diff.extension.task, note: 'extension task', set: (d: ReviewParts, v: string) => d.diff && (d.diff.extension.task = v) }] : []),
                ...listFields(diff.extension.steps, (j) => 'EXT.s' + j, (d, j, v) => d.diff && (d.diff.extension.steps[j] = v), { note: () => 'extension step' }),
                ...listFields(diff.extension.questions, (j) => 'EXT.q' + j, (d, j, v) => d.diff && (d.diff.extension.questions[j] = v), { note: () => 'extension question' }),
                ...listFields(diff.answerGuide, (j) => 'AG' + j, (d, j, v) => d.diff && (d.diff.answerGuide[j] = v), { note: () => 'teacher answer guide', where: () => 'Support sheet, answer guide' }),
            ],
        });
    }
    return { groups: groups.filter((g) => g.fields.length), findings };
}

/** What is sent to the AI for the final check of a session. */
export function reviewSource(parts: ReviewParts, focus: string, objectives: string[]): ReviewSource {
    const pictureText = parts.mats ? visualAidPictureText(parts.mats) : '';
    const { groups, findings } = collect(parts, pictureText);
    return {
        session: parts.sp.session,
        focus,
        objectives,
        appFindings: findings,
        groups: groups.map((g) => ({
            title: g.title,
            info: g.info,
            fields: g.fields.map((f) => ({ id: f.id, text: f.text, note: f.note, removable: f.removable || undefined })),
        })),
    };
}

/** Longest a corrected text may be, so a fix never turns a line into an essay. */
const limitFor = (id: string, old: string) => (id === 'RD.text' ? Math.max(old.length * 1.6, 1800) : Math.max(old.length * 2.5, old.length + 300, 200));

/** Applies the AI's fixes to a copy of the session's parts. Unknown ids, empty and overlong texts are skipped. */
export function applyReview(parts: ReviewParts, fixes: ReviewFix[]): ReviewResult {
    const pictureText = parts.mats ? visualAidPictureText(parts.mats) : '';
    const { groups } = collect(parts, pictureText);
    const byId = new Map<string, Field>();
    groups.forEach((g) => g.fields.forEach((f) => byId.set(f.id, f)));
    const draft = clone(parts);
    const applied: ReviewResult['applied'] = [];
    const removed: { list: string; index: number }[] = [];
    for (const fx of fixes) {
        const f = byId.get(fx.id);
        if (!f) continue;
        const text = (fx.text || '').trim();
        if (text === f.text.trim()) continue;
        if (!text && !f.removable) continue;
        if (text.length > limitFor(f.id, f.text)) continue;
        f.set(draft, text);
        if (!text) removed.push({ list: f.id.replace(/\d+$/, ''), index: 0 });
        applied.push({ id: f.id, where: f.where || f.note || f.id, problem: (fx.problem || '').trim().slice(0, 200) });
        byId.delete(f.id);
    }
    // Lines emptied by the check are removed.
    if (removed.length) {
        draft.sp.flow.forEach((ph) => {
            ph.teacher = ph.teacher.filter(Boolean);
            ph.students = ph.students.filter(Boolean);
            ph.questions = ph.questions.filter(Boolean);
        });
        if (draft.deck) draft.deck.slides.forEach((s) => (s.bullets = s.bullets.filter(Boolean)));
    }
    return { parts: draft, applied };
}
