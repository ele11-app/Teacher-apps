// Rules the app itself keeps, whatever the AI writes and whatever the subject: how a range is worded, when the
// performance task is due, when an inductive lesson may tell the rule, and what fits at the foot of a slide.
import type { BowContext, BowEntry, SessionPlan } from '../types';
import { parReason, parText, rightAnswer } from './parWords';

const RANGE = /\b(at least|at most|a minimum of|a maximum of|not less than|not more than|hindi bababa sa|hindi hihigit sa)\s+(\d[\d,]*(?:\.\d+)?)(\s*[^\s\d.,;:()]{0,6})?(\s+(?:to|hanggang)\s+|\s?[–—]\s?|-)(\d[\d,]*(?:\.\d+)?)/gi;
const value = (t: string) => Number(t.replace(/,/g, ''));

/** "at least 118 to 184 km/h" says two things at once: a range is only "118 to 184 km/h". */
export const cleanRange = (t: string): string => t.replace(RANGE, (all, _lead: string, a: string, unit: string | undefined, mid: string, b: string) => (value(b) > value(a) ? a + (unit || '') + mid + b : all));

/** The same for every text of an answer of the AI. */
export function tidyWords<T>(v: T): T {
    if (typeof v === 'string') return parText(cleanRange(v)) as unknown as T;
    if (Array.isArray(v)) return v.map((x) => tidyWords(x)) as unknown as T;
    if (v && typeof v === 'object') {
        const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidyWords(x)])) as Record<string, unknown>;
        // A question and its answer in their own fields (not multiple choice: that answer is one of the choices).
        if (typeof o.question === 'string' && typeof o.answer === 'string' && !(Array.isArray(o.choices) && o.choices.length)) o.answer = rightAnswer(o.question, parReason(o.question, o.answer));
        return o as T;
    }
    return v;
}

/**
 * The line at the foot of each slide: the whole title and its session when they fit, else what fits, never cut in the
 * middle of a word.
 */
export function footerText(title: string, tail = '', max = 66): string {
    const t = title.trim();
    const full = [t, tail.trim()].filter(Boolean).join(' · ');
    if (full.length <= max) return full;
    const short = (tail.trim().match(/^(?:session|sesyon|day|araw|lesson|aralin|week|linggo)\s*\d+/i) || [''])[0];
    const room = max - (short ? short.length + 3 : 0);
    let head = t;
    if (t.length > room) {
        head = '';
        for (const w of t.split(/\s+/)) {
            if ((head + ' ' + w).trim().length > room - 1) break;
            head = (head + ' ' + w).trim();
        }
        head = (head || t.slice(0, room - 1)).replace(/[\s,;:·–—-]+$/, '') + '…';
    }
    return [head, short].filter(Boolean).join(' · ');
}

// ---------- When the performance task is due ----------

/** The session of this plan after which a BoW performance task is due; null when it is due in a later plan. */
export function dueSessionOf(bow: BowContext, e: BowEntry, sessions: number): number | null {
    const seg = bow.schedule ? bow.schedule.find((x) => x.id === e.id) : undefined;
    return seg ? (seg.toDay === seg.totalDays ? seg.toSession : null) : sessions;
}

const TASK = /performance task|project|proyekto|gawaing pagganap|\bmodel\b|\bmodelo\b|\boutput\b|produkto|\bproduct\b/i;
const WHEN = '(?:the\\s+)?(?:(?:term|quarter)\\s*\\d+\\s*,?\\s*)?(?:week\\s*\\d+|next week|(?:this|next)\\s+(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|tues|wednes|thurs|fri|satur|sun)day)';
const DUE_EN = new RegExp('\\b(due|submitted|submit(?:\\s+(?:it|them))?|passed|deadline(?:\\s+is)?:?)(\\s+date)?\\s+(?:in|on|by|at the end of|before|during)?\\s*' + WHEN, 'gi');
const DUE_FIL = /\b(ipapasa|isusumite|ipasa|isumite|takdang petsa:?|deadline:?)\s+(?:ito\s+|ay\s+)?(?:sa|bago(?: ang| mag)?|tuwing)?\s*(?:(?:katapusan ng|pagtatapos ng)\s+)?(?:ika-?\s*\d+\s+(?:na\s+)?linggo|linggo\s*\d+|susunod na linggo|(?:lunes|martes|miyerkules|huwebes|biyernes))/gi;

/** A session never gives the performance task another due date than the plan's own ("due in Week 3" when it is due after Session 2). */
export function sameDueDate(sp: SessionPlan, due: number | null): SessionPlan {
    if (!due) return sp;
    const fix = (t: string) =>
        TASK.test(t)
            ? t.replace(DUE_EN, (_all, word: string, date: string | undefined) => word + (date || '') + ' after Session ' + due).replace(DUE_FIL, (_all, word: string) => word + ' pagkatapos ng Sesyon ' + due)
            : t;
    return { ...sp, flow: sp.flow.map((p) => ({ ...p, teacher: p.teacher.map(fix), students: p.students.map(fix) })), waysForward: { ...sp.waysForward, homework: fix(sp.waysForward.homework) } };
}

/** For the check, when a date is still written another way. */
export function dueFinding(sp: SessionPlan, due: number | null): string[] {
    if (!due) return [];
    const odd = sp.flow.flatMap((p) => [...p.teacher, ...p.students]).some((t) => /performance task|gawaing pagganap/i.test(t) && /\b(?:week\s*\d|next week|linggo|deadline|\w+day\b|date)/i.test(t));
    return odd ? ['The performance task is due after Session ' + due + ' of this plan. Every line that tells when it is due must say exactly that, never a week, a day or another date.'] : [];
}

// ---------- Inductive lessons: learners find the rule first ----------

const MISBELIEF = /fact or misconception|misconception|maling (?:akala|paniniwala)|katotohanan o/i;
const isTogether = (phase: string) => /collab|practice|pagsasanay|sama-?samang|pangkat|explore|group/i.test(phase);
const isEnd = (phase: string) => /synthes|sintesis|paglalahat|pagbubuod/i.test(phase);

/**
 * In an inductive lesson the "Fact or misconception?" check explains the rule, so it comes after the learners' own
 * activity: it moves to the synthesis, with its two minutes.
 */
export function ruleAfterActivity(sp: SessionPlan, inductive: boolean): SessionPlan {
    if (!inductive) return sp;
    const end = sp.flow.findIndex((p) => isEnd(p.phase));
    const act = sp.flow.findIndex((p, i) => i < end && isTogether(p.phase) && !/guided|model/i.test(p.phase));
    const from = sp.flow.findIndex((p, i) => i < act && p.questions.some((q) => MISBELIEF.test(q)));
    if (end < 0 || act < 0 || from < 0) return sp;
    const src = sp.flow[from];
    const hit = (t: string) => MISBELIEF.test(t);
    const keepT = src.teacher.filter((t) => !hit(t));
    const keepS = src.students.filter((t) => !hit(t));
    // A phase is never left without anything to do, and the question never moves without its answer.
    if (!keepT.length || !keepS.length || keepS.length === src.students.length) return sp;
    const mins = src.minutes >= 8 ? 2 : 0;
    const after = (list: string[], add: string[]) => [...list.slice(0, 1), ...add, ...list.slice(1)];
    return {
        ...sp,
        flow: sp.flow.map((p, i) =>
            i === from
                ? { ...p, minutes: p.minutes - mins, teacher: keepT, students: keepS, questions: p.questions.filter((q) => !hit(q)) }
                : i === end
                  ? { ...p, minutes: p.minutes + mins, teacher: after(p.teacher, src.teacher.filter(hit)), students: after(p.students, src.students.filter(hit)), questions: [...src.questions.filter(hit), ...p.questions] }
                  : p,
        ),
    };
}

/** Whether a lesson plan (its text) says its lesson is inductive. */
export const saysInductive = (text: string): boolean => /\binductive(?:ly)?\b|\binduktib\w*|\bpabuod\b/i.test(text) && !/\bdeductive(?:ly)?\b|\bdeduktib\w*|\bpasaklaw\b/i.test(text);
export const INDUCTIVE_DECK =
    "ORDER OF THE SLIDES: this lesson is inductive, so learners must find the rule themselves. Before the slides of the learners' own activity, no slide, answer or note may state or explain the rule, the relationship or the generalization of this session: there, show only the objectives as what they will find out, the review, the key terms, the examples and the questions. The slides that explain the rule come right after the answers of the activity. Where the plan itself explains it earlier, still show that slide after the activity.";
