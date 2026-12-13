// The questions of a session, kept few and never repeated.
//
// A 45-minute class cannot carry twenty questions. Each phase keeps ONE key guiding question (plus the Fact or
// Misconception check where the plan has it); the phase of the group activity on phones keeps none of its own, because
// the activity's report-out questions are its processing questions; the report-out has at most two questions; and a
// question already asked elsewhere (a phone task, the report-out, an earlier phase) is not asked again. Applied when the
// plan, its printed materials and its PowerPoint are made, so all of them ask the same questions - for plans made
// before this rule too.
import type { GroupActivity, PlanData, SessionPlan } from '../types';

/** At most this many report-out questions after the group activity. */
export const MAX_REPORT_OUT = 2;

/** The lesson flow phase where the group activity is played (named there, else the main activity's or the check's phase). */
export function findGamePhase(sp: SessionPlan, g: GroupActivity): number {
    const words = (ph: SessionPlan['flow'][number]) => (ph.phase + ' ' + ph.teacher.join(' ') + ' ' + ph.students.join(' ')).toLowerCase();
    const title = g.title.toLowerCase();
    let i = sp.flow.findIndex((ph) => words(ph).includes(title) || /classroom quiz/.test(words(ph)));
    if (i >= 0) return i;
    if (g.use === 'main') {
        const ma = sp.mainActivity.title.toLowerCase();
        i = ma ? sp.flow.findIndex((ph) => words(ph).includes(ma)) : -1;
        if (i >= 0) return i;
        return Math.min(sp.flow.length - 1, 2);
    }
    return Math.max(0, sp.flow.length - 2);
}

const STOP = new Set(
    'what which when where while whom whose this that these those there their they them then than with from into onto upon about after before does doing done have having been being were your yours ours very also just only even still such each every some many much more most other another same here will would could should shall must make made like into over under why how who are and the for you not but our its'.split(' '),
);

/** The content words of a text (simple stems, so "points" and "point" match). */
function words(t: string): string[] {
    return t
        .toLowerCase()
        .replace(/[^a-zñ\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !STOP.has(w))
        .map((w) => w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, ''));
}

/** True when question q asks what `other` already asks: nearly all of q's content words are in it. */
export function repeats(q: string, other: string): boolean {
    const qw = Array.from(new Set(words(q)));
    if (qw.length < 2) return false;
    const ow = new Set(words(other));
    return qw.filter((w) => ow.has(w)).length / qw.length >= 0.75;
}

const MISCONCEPTION = /fact or misconception|katotohanan o maling akala|maling akala|misconception/i;

export interface TidyResult {
    sp: SessionPlan;
    game: GroupActivity | null;
    /** Guiding questions taken out (their slides are left out of the PowerPoint too). */
    dropped: string[];
}

/** One session's questions, tidied (see the top of this file). Pure; the same input always gives the same result. */
export function tidySession(sp: SessionPlan, game: GroupActivity | null): TidyResult {
    const dropped: string[] = [];
    let g = game;
    if (g && g.reportOut.length > MAX_REPORT_OUT) {
        // Report-out questions that only repeat a phone task go first; then the first ones are kept.
        const fresh = g.reportOut.filter((q) => !g!.items.some((it) => repeats(q, it.text)));
        // The first question, and a "why" or "how" question that makes learners reason about why it matters.
        const pool = fresh.length >= MAX_REPORT_OUT ? fresh : g.reportOut;
        const why = pool.slice(1).find((q) => /^\s*(why|how|bakit|paano)\b/i.test(q));
        const keep = why ? [pool[0], why] : pool.slice(0, MAX_REPORT_OUT);
        const ans = g.reportAnswers || [];
        g = { ...g, reportOut: keep, reportAnswers: ans.length ? keep.map((q) => ans[g!.reportOut.indexOf(q)] || '') : g.reportAnswers };
    }
    const owners = g ? [...g.items.map((it) => it.text), ...g.reportOut] : [];
    const gamePhase = g && g.use === 'main' && g.reportOut.length ? findGamePhase(sp, g) : -1;
    const asked: string[] = [];
    const flow = sp.flow.map((ph, p) => {
        const out: string[] = [];
        let key = 0;
        for (const q of ph.questions) {
            const t = q.trim();
            if (!t) continue;
            const again = owners.some((o) => repeats(t, o)) || asked.some((a) => repeats(t, a) || repeats(a, t));
            const misc = MISCONCEPTION.test(t);
            // The activity's phase asks its report-out questions; other phases one key question each.
            const room = misc || (p !== gamePhase && key < 1);
            if (again || !room) {
                dropped.push(t);
                continue;
            }
            if (!misc) key++;
            out.push(t);
            asked.push(t);
        }
        return out.length === ph.questions.length ? ph : { ...ph, questions: out };
    });
    const changed = flow.some((ph, i) => ph !== sp.flow[i]);
    return { sp: changed ? { ...sp, flow } : sp, game: g, dropped };
}

/** The whole plan with every session's questions tidied. */
export function tidyPlan(d: PlanData): PlanData {
    const games = d.games || [];
    let any = false;
    const sessions = d.sessions.map((sp, i) => {
        if (!sp) return sp;
        const r = tidySession(sp, games[i] || null);
        if (r.sp !== sp || r.game !== (games[i] || null)) any = true;
        return r.sp;
    });
    if (!any) return d;
    const newGames = games.map((g, i) => (g && d.sessions[i] ? tidySession(d.sessions[i]!, g).game : g));
    return { ...d, sessions, games: newGames };
}
