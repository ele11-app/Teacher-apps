// The final check of one finished session, like a master teacher reviewing a colleague's work before class.
// The app lists every text of the session (lesson flow, materials, slides, support and extension sheets) with an id,
// the AI checks them against each other and the picture, and returns corrected texts for the ids that are wrong.
// The app only replaces texts that exist (or fills answers that are missing), so the AI can never break the structure.

import type { StrategyId } from '../types';
import type { DiffSheets, GroupActivity, SessionMaterials, SessionPlan } from '../types';
import { AK } from './activityKit';
import type { ActivityItem } from './activityKit';
import type { SlideDeck } from './slides';
import { blankCell, plainLine, sameRoles, visualAidPictureText } from './normalize';

export interface ReviewParts {
    sp: SessionPlan;
    mats: SessionMaterials | null;
    deck: SlideDeck | null;
    diff: DiffSheets | null;
    /** The interactive group activity on phones (Classroom Quiz), when the session has one. */
    game?: GroupActivity | null;
}

/** One text the AI may correct. */
export interface Field {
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

export interface Group {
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
    /** The teacher's strategies this session must carry out. */
    strategies?: StrategyId[];
    groups: { title: string; info: string[]; fields: { id: string; text: string; note?: string; removable?: boolean }[] }[];
}

/** What a check is about; the reference is what the texts must agree with. */
export interface CheckExtra {
    what?: 'session' | 'whole' | 'slides' | 'ims' | 'activity';
    reference?: string;
    changed?: string[];
    /** A quick look (little thinking), for texts that need no solving step by step. */
    quick?: boolean;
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

/** A table as text, one row per line with " | " between the cells, so the check can also add a missing column. */
export const tableText = (headers: string[], rows: string[][]): string => [headers, ...rows].map((r) => r.map((c) => c.replace(/\s*[|\n]\s*/g, ' ')).join(' | ')).join('\n');
/** Reads such a text back; null when it is not a proper table (then the old table stays). */
export function readTable(text: string): { headers: string[]; rows: string[][] } | null {
    const lines = text
        .split('\n')
        .map((l) => l.trim().replace(/^\|\s*/, '').replace(/\s*\|$/, ''))
        .filter((l) => l && !/^[\s|:-]+$/.test(l))
        .map((l) => l.split('|').map((c) => c.trim()));
    const n = lines.length ? lines[0].length : 0;
    if (lines.length < 2 || lines.length > 15 || n < 2 || n > 6 || lines.some((l) => l.length !== n) || lines[0].some((c) => !c)) return null;
    return { headers: lines[0], rows: lines.slice(1).map((l) => l.map(blankCell)) };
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
    const rs = sp.mainActivity.resource;
    if (rs) {
        // The AI sees the table too, so the answers and the exit ticket agree with it.
        if (rs.rows.length) flow.push({ id: 'MA.table', text: tableText(rs.headers, rs.rows), note: 'TABLE the groups use', where: 'Main activity, data table', set: (d, v) => { const t = readTable(v); if (t) { d.sp.mainActivity.resource!.headers = t.headers; d.sp.mainActivity.resource!.rows = t.rows; } } });
        flow.push(...listFields(rs.texts, (j) => 'MA.t' + j, (d, j, v) => (d.sp.mainActivity.resource!.texts[j] = v), { note: () => 'text the groups read', where: (j) => 'Main activity, text ' + j }));
        flow.push(...listFields(rs.answers, (j) => 'MA.a' + j, (d, j, v) => (d.sp.mainActivity.resource!.answers[j] = v), { note: () => 'answer of the activity (for the teacher)', where: (j) => 'Main activity, answer ' + j }));
    }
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
        { id: 'FM.desc', text: sp.formative.description, note: 'formative check: what it is', set: (d, v) => (d.sp.formative.description = v) },
        { id: 'FM.adm', text: sp.formative.administration, note: 'formative check: how it is given', set: (d, v) => (d.sp.formative.administration = v) },
        { id: 'FM.use', text: sp.formative.useOfResults, note: 'formative check: how results are used', set: (d, v) => (d.sp.formative.useOfResults = v) },
        { id: 'FM.score', text: sp.formative.scoring, note: 'formative check: scoring', set: (d, v) => (d.sp.formative.scoring = v) },
        { id: 'WF.hw', text: sp.waysForward.homework, note: 'homework', set: (d, v) => (d.sp.waysForward.homework = v) },
        { id: 'WF.enr', text: sp.waysForward.enrichment, note: 'enrichment', set: (d, v) => (d.sp.waysForward.enrichment = v) },
        { id: 'WF.rem', text: sp.waysForward.remediation, note: 'remediation', set: (d, v) => (d.sp.waysForward.remediation = v) },
        { id: 'WF.fam', text: sp.waysForward.family, note: 'family engagement', set: (d, v) => (d.sp.waysForward.family = v) },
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
        // Every check question needs its answer: a missing one is offered as an empty text to fill.
        const ra = rd.checkAnswers || [];
        const answers = rd.checkQuestions.map((_, j) => ra[j] || '');
        if (answers.some((x) => !x)) findings.push("Learner's Reading: a check question has no answer for the teacher (fill the empty RD.a texts).");
        groups.push({
            title: "LEARNER'S READING (B): " + rd.title,
            info: [],
            fields: [
                { id: 'RD.text', text: rd.text, note: 'the reading text', where: "Learner's Reading, text", set: (d, v) => d.mats && (d.mats.reading.text = v) },
                ...rd.keyTerms.map((t, j) => ({ id: 'RD.term' + (j + 1), text: t.meaning, note: 'meaning of "' + t.term + '"', set: (d: ReviewParts, v: string) => d.mats && (d.mats.reading.keyTerms[j].meaning = v) })),
                ...listFields(rd.checkQuestions, (j) => 'RD.q' + j, (d, j, v) => d.mats && (d.mats.reading.checkQuestions[j] = v), { note: () => 'check question' }),
                ...listFields(
                    answers,
                    (j) => 'RD.a' + j,
                    (d, j, v) => {
                        if (!d.mats) return;
                        const a = (d.mats.reading.checkAnswers = (d.mats.reading.checkAnswers || []).slice());
                        while (a.length < j) a.push('');
                        a[j] = v;
                    },
                    { note: (j) => 'answer to check question ' + j + ' (for the teacher)', where: (j) => "Learner's Reading, answer " + j },
                ),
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
    if (parts.game) groups.push(gameGroup(parts.game));
    return { groups: groups.filter((g) => g.fields.length), findings };
}

// ---- The group activity on phones ----
type Rec = Record<string, unknown>;
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const named = (list: Rec[], name: string): Rec | undefined => list.find((x) => String(x.name || '').trim().toLowerCase() === name.trim().toLowerCase());

/** Every text of the group activity's tasks, including the answers, written so a corrected text can be read back. */
function gameGroup(g: GroupActivity): Group {
    const fields: Field[] = [];
    const info: string[] = ['Played in 4-6 groups on Classroom Quiz (' + (g.use === 'main' ? 'the main activity' : 'the formative check') + '), ' + g.minutes + ' minutes. Answers marked "=>" give where each card belongs; keep the names of groups, boxes and outputs exactly.'];
    const itemOf = (d: ReviewParts, n: number): ActivityItem | null => (d.game && d.game.items[n] ? d.game.items[n] : null);
    g.items.forEach((it, i) => {
        const n = i + 1;
        const at = 'Group activity, task ' + n;
        const tname = (AK.TYPES[it.type] || { name: it.type }).name;
        const f = (id: string, text: string, note: string, set: (x: ActivityItem, v: string) => void) =>
            fields.push({ id: 'GA' + n + '.' + id, text, note: 'task ' + n + ' (' + tname + '): ' + note, where: at, set: (d, v) => { const x = itemOf(d, i); if (x) set(x, v); } });
        f('q', it.text, 'task given to the groups', (x, v) => (x.text = v));
        if (it.explain) f('ex', it.explain, 'explanation of the answer (feedback)', (x, v) => (x.explain = v));
        if (it.hint) f('h', it.hint, 'hint (must not give the answer away)', (x, v) => (x.hint = v));
        if (it.type === 'mc') {
            const choices = it.choices as string[];
            choices.forEach((c, j) => f('c' + (j + 1), c, 'choice ' + String.fromCharCode(65 + j), (x, v) => ((x.choices as string[])[j] = v)));
            f('a', String(it.answer), 'letter of the correct choice', (x, v) => { const m = v.trim().toUpperCase().match(/^[A-H]/); if (m && m[0].charCodeAt(0) - 65 < (x.choices as string[]).length) x.answer = m[0]; });
            ((it.choiceWhy as string[]) || []).forEach((w, j) => w && f('w' + (j + 1), w, 'why choice ' + String.fromCharCode(65 + j) + ' is right or wrong', (x, v) => ((x.choiceWhy as string[])[j] = v)));
        }
        if (it.type === 'tf') f('a', String(it.answer), 'True or False', (x, v) => { if (/^(true|false)$/i.test(v.trim())) x.answer = /^t/i.test(v.trim()) ? 'True' : 'False'; });
        if (it.type === 'short') f('a', String(it.answer), 'accepted answers separated by |', (x, v) => (x.answer = v));
        if (it.type === 'order') recs(it.items).forEach((st, j) => {
            f('s' + (j + 1), String(st.text), 'step that comes in position ' + (j + 1), (x, v) => (recs(x.items)[j].text = v));
            if (st.why) f('sw' + (j + 1), String(st.why), 'why step ' + (j + 1) + ' comes there', (x, v) => (recs(x.items)[j].why = v));
        });
        if (it.type === 'sort') {
            const groups = recs(it.groups);
            info.push('Task ' + n + ' groups: ' + groups.map((x) => x.name).join(', '));
            recs(it.cards).forEach((c, j) => {
                const gname = String((groups.find((x) => x.id === c.group) || {}).name || '');
                f('k' + (j + 1), c.text + ' => ' + gname, 'card => its correct group', (x, v) => {
                    const m = v.split('=>');
                    const grp = m.length === 2 ? named(recs(x.groups), m[1]) : undefined;
                    if (grp && m[0].trim()) { recs(x.cards)[j].text = m[0].trim(); recs(x.cards)[j].group = grp.id; }
                });
                if (c.why) f('kw' + (j + 1), String(c.why), 'why "' + c.text + '" belongs there', (x, v) => (recs(x.cards)[j].why = v));
            });
        }
        if (it.type === 'match') recs(it.pairs).forEach((pr, j) => {
            f('p' + (j + 1), pr.left + ' = ' + pr.right, 'a matching pair (left = right)', (x, v) => {
                const k = v.indexOf('=');
                if (k > 0 && v.slice(k + 1).trim()) { recs(x.pairs)[j].left = v.slice(0, k).trim(); recs(x.pairs)[j].right = v.slice(k + 1).trim(); }
            });
            if (pr.why) f('pw' + (j + 1), String(pr.why), 'why they match', (x, v) => (recs(x.pairs)[j].why = v));
        });
        if (it.type === 'place') {
            const zones = recs(it.zones);
            info.push('Task ' + n + ' boxes: ' + zones.map((z, j) => 'Box ' + (j + 1) + ' "' + z.name + '"').join(', '));
            recs(it.tokens).forEach((t, j) => {
                const where = ((t.zones as string[]) || []).map((zid) => String((zones.find((z) => z.id === zid) || {}).name || '')).filter(Boolean);
                f('t' + (j + 1), t.text + ' => ' + (where.join(' or ') || '(no box: a wrong extra card)'), 'card => box name(s) where it is correct', (x, v) => {
                    const m = v.split('=>');
                    if (m.length !== 2 || !m[0].trim()) return;
                    const ids = m[1].split(/\s+or\s+|,/).map((nm) => named(recs(x.zones), nm)).filter(Boolean).map((z) => (z as Rec).id as string);
                    recs(x.tokens)[j].text = m[0].trim();
                    if (ids.length || /no box/i.test(m[1])) recs(x.tokens)[j].zones = ids;
                });
                if (t.why) f('tw' + (j + 1), String(t.why), 'why "' + t.text + '" goes there', (x, v) => (recs(x.tokens)[j].why = v));
            });
        }
        if (it.type === 'tap' && it.why) f('why', String(it.why), 'why the tapped spot is correct', (x, v) => (x.why = v));
        if (it.type === 'slider') {
            info.push('Task ' + n + ' sliders: ' + recs(it.vars).map((v) => v.name + ' (' + v.id + ', ' + v.min + '-' + v.max + ' ' + (v.unit || '') + ', step ' + v.step + ')').join('; '));
            recs(it.outputs).forEach((o, j) => f('f' + (j + 1), o.name + ' = ' + o.formula, 'result formula (names in brackets above)', (x, v) => {
                const k = v.indexOf('=');
                const fm = k >= 0 ? v.slice(k + 1).trim() : '';
                try { if (fm) { AK.formula(fm); recs(x.outputs)[j].formula = fm; } } catch { /* keep the old formula */ }
            }));
            const goal = it.goal as Rec | undefined;
            if (goal) {
                f('gt', String(goal.target), 'goal target value', (x, v) => { const t = Number(v.replace(/[^0-9.eE+-]/g, '')); if (Number.isFinite(t) && x.goal) (x.goal as Rec).target = t; });
                f('gx', String(goal.text), 'goal (challenge text)', (x, v) => x.goal && ((x.goal as Rec).text = v));
            }
        }
        if (it.type === 'build') {
            recs(it.parts).forEach((pt, j) => f('b' + (j + 1), pt.name + ': ' + pt.target, 'correct number of this part', (x, v) => {
                const m = v.match(/(\d+)\s*$/);
                if (m) recs(x.parts)[j].target = Number(m[1]);
            }));
            if (it.why) f('why', String(it.why), 'why these counts are correct', (x, v) => (x.why = v));
        }
        if (it.type === 'plot') {
            const ax = it.x as Rec;
            info.push('Task ' + n + ' graph: x ' + ax.min + '-' + ax.max + (it.y ? ', y ' + (it.y as Rec).min + '-' + (it.y as Rec).max : ' (number line)'));
            f('m', recs(it.marks).map((m) => '(' + m.x + (it.y ? ', ' + m.y : '') + ')').join('; '), 'the correct points', (x, v) => {
                const pts = Array.from(v.matchAll(/\(\s*(-?[\d.]+)\s*(?:,\s*(-?[\d.]+))?\s*\)/g)).map((m) => ({ x: Number(m[1]), y: m[2] !== undefined ? Number(m[2]) : 0 }));
                if (pts.length) x.marks = pts;
            });
            if (it.why) f('why', String(it.why), 'why these points are correct', (x, v) => (x.why = v));
        }
    });
    return { title: 'GROUP ACTIVITY ON PHONES "' + g.title + '" (Classroom Quiz)', info, fields };
}

/** What is sent to the AI for the final check of a session. */
export function reviewSource(parts: ReviewParts, focus: string, objectives: string[], strategies: StrategyId[] = []): ReviewSource {
    const pictureText = parts.mats ? visualAidPictureText(parts.mats) : '';
    const { groups, findings } = collect(parts, pictureText);
    // What the app still found missing for the teacher's strategies after asking the AI again.
    const gaps = [...(parts.sp.strategyGaps || []), ...(parts.sp.strategyNotes || [])].slice(0, 5);
    return {
        session: parts.sp.session,
        focus,
        objectives,
        strategies,
        appFindings: [...findings, ...gaps].slice(0, 10),
        groups: groups.map((g) => ({
            title: g.title,
            info: g.info,
            fields: g.fields.map((f) => ({ id: f.id, text: f.text, note: f.note, removable: f.removable || undefined })),
        })),
    };
}

/** Longest a corrected text may be, so a fix never turns a line into an essay. */
export const limitFor = (id: string, old: string) => (id === 'RD.text' ? Math.max(old.length * 1.6, 1800) : Math.max(old.length * 2.5, old.length + 300, 200));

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
        const text = plainLine(fx.text || '', !/^(MA\.p|QC|F\d)/.test(f.id));
        if (text === f.text.trim()) continue;
        if (!text && !f.removable) continue;
        if (text.length > limitFor(f.id, f.text)) continue;
        const before = JSON.stringify(draft);
        f.set(draft, text);
        if (JSON.stringify(draft) === before) continue;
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
    if (draft.game && parts.game) {
        const before = parts.game.items;
        draft.game.items = draft.game.items.map((it, i) => {
            if (JSON.stringify(it) === JSON.stringify(before[i])) return before[i];
            const fixed = AK.normalize(clone(it));
            if (!fixed) return before[i];
            fixed.id = before[i].id;
            return fixed;
        });
    }
    draft.sp = sameRoles(draft.sp);
    return { parts: draft, applied };
}
