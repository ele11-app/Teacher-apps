// Checks that a session's materials and lesson flow really carry out the teacher's chosen strategies (step 5).
// A strategy that is missing (major) goes back to the AI once ("fix these"); smaller gaps (a note, a name, the
// rotation line) go only to the final check, so the plan is not slowed down by asking again for them.
import type { Frame, FormState, SessionMaterials, SessionPlan, StrategyId } from '../types';
import { STRATEGY_NAME, readStrategies, strategiesOfSession } from '../server/strategies';

/** The strategies session k must use. */
export function strategiesFor(fr: Frame, form: FormState, k: number): StrategyId[] {
    return strategiesOfSession(fr.sessions, readStrategies(form.strategies), k);
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** major: the strategy itself is missing or done the wrong way round; minor: a detail the final check can fix in the text. */
export interface Gap {
    text: string;
    major: boolean;
}

/** What the materials still lack (empty = every chosen strategy is there). */
export function materialsGaps(m: SessionMaterials | null | undefined, ids: StrategyId[]): Gap[] {
    if (!m || !ids.length) return [];
    const g: Gap[] = [];
    const major = (text: string) => g.push({ text, major: true });
    const minor = (text: string) => g.push({ text, major: false });
    const as = m.activitySheet;
    if (ids.includes('experiment')) {
        const e = as.experiment;
        if (!e || !e.question) major('Experiment: activitySheet.experiment needs the testable question and every part of the experiment.');
        else {
            if (e.procedure.length < 3) major('Experiment: give 4-8 procedure steps that learners follow.');
            if (e.materials.length < 2) minor('Experiment: list the materials each group needs.');
            if (!e.safety.length) minor('Experiment: add the safety reminders.');
            if (!e.prediction) minor('Experiment: add the prediction learners write before testing.');
            if (e.guideQuestions.length < 2) minor('Experiment: add 2-4 guide questions that lead to the conclusion.');
            if (!e.conclusion) minor('Experiment: give the expected results and conclusion.');
        }
    }
    if (ids.includes('stations')) {
        const st = as.stations || [];
        if (st.length < 3) major('Learning stations: activitySheet.stations needs 3-5 stations, each with a different task (it has ' + st.length + ').');
        else {
            const bad = st.filter((x) => !x.task || !x.output || !x.instructions.length).map((x) => x.name || 'a station');
            if (bad.length) minor('Learning stations: give every station its task, its instructions and its output (missing in ' + bad.join(', ') + ').');
            const tasks = st.map((x) => x.task.toLowerCase().replace(/\s+/g, ' ').trim());
            if (new Set(tasks).size < tasks.length) minor('Learning stations: every station needs a different task.');
            if (!as.rotation) minor('Learning stations: explain the rotation (activitySheet.rotation) so that every group does every station.');
        }
    }
    if (ids.includes('localized') && (m.localMaterials || []).length < 2) major('Localized materials: list 2-6 specific local materials in localMaterials and use them in the activity sheet.');
    if (ids.includes('inductive') && !as.generalization) major('Inductive approach: give the generalization learners should arrive at (activitySheet.generalization) and end the activity sheet with a task asking learners to state it.');
    if (ids.includes('deductive') && !as.rule) major('Deductive approach: give the rule the teacher states first (activitySheet.rule) and make the tasks apply it.');
    return g;
}

/** Significant words of a local material (e.g. "dried coconut husks" -> coconut, husks). */
function keyWords(t: string): string[] {
    return t
        .toLowerCase()
        .replace(/\(.*?\)/g, ' ')
        .split(/[^a-zà-ÿñ]+/)
        .filter((w) => w.length > 3 && !['from', 'with', 'used', 'empty', 'small', 'large', 'dried', 'fresh', 'piece', 'pieces'].includes(w));
}

/** What the lesson flow still lacks (empty = every chosen strategy is carried out). */
export function flowGaps(sp: SessionPlan, ids: StrategyId[], mats?: SessionMaterials | null): Gap[] {
    if (!ids.length) return [];
    const g: Gap[] = [];
    const major = (text: string) => g.push({ text, major: true });
    const minor = (text: string) => g.push({ text, major: false });
    const n = sp.flow.length;
    const use = sp.strategyUse || [];
    ids.forEach((id) => {
        const u = use.find((x) => x.strategy === id);
        if (!u || !u.phases.length || words(u.how) < 6) minor(STRATEGY_NAME[id] + ': say in strategyUse in which phases and how it is used, and carry it out in those phases.');
    });
    const phaseText = sp.flow.map((p) => [p.phase, ...p.teacher, ...p.students, ...p.questions].join(' ')).join(' ');
    const activity = [sp.mainActivity.title, sp.mainActivity.grouping, ...sp.mainActivity.procedure].join(' ');
    const all = (activity + ' ' + phaseText + ' ' + sp.materials.join(' ')).toLowerCase();
    if (ids.includes('stations')) {
        const a = activity.toLowerCase();
        if (!/station/.test(a)) major('Learning stations: the main activity must be the learning stations rotation: a title with "Learning Stations" and a procedure that names each station.');
        else if (!/rotat|move to the next|next station|lipat|iikot|umikot/.test(a + ' ' + phaseText.toLowerCase())) minor('Learning stations: say how the groups rotate until every group has done every station.');
        const st = mats ? mats.activitySheet.stations || [] : [];
        const per = st.length ? Math.max(...st.map((x) => x.minutes)) : 0;
        const u = use.find((x) => x.strategy === 'stations');
        const room = u ? u.phases.reduce((sum, k) => sum + (sp.flow[k - 1] ? sp.flow[k - 1].minutes : 0), 0) : 0;
        if (st.length >= 3 && per > 0 && room > 0 && room < st.length * per) {
            minor('Learning stations: ' + st.length + ' stations of ' + per + ' minutes need ' + st.length * per + ' minutes plus moving time, but the stations phase has ' + room + ' minutes. Give it enough time.');
        }
    }
    if (ids.includes('experiment') && !/experiment|eksperimento|prediction|hypothes|hula|observ/.test(all)) {
        major('Experiment: learners must do the experiment in the lesson flow (prediction, procedure, observations, conclusion).');
    }
    if (ids.includes('inductive') || ids.includes('deductive')) {
        const co = sp.conceptOrder;
        const valid = !!co && co.examplesPhase >= 1 && co.examplesPhase <= n && co.rulePhase >= 1 && co.rulePhase <= n;
        const which = ids.includes('inductive') ? 'Inductive' : 'Deductive';
        if (!valid) minor(which + ' approach: give conceptOrder (the phase where learners first work with the examples and the phase where the rule is first stated) and follow it.');
        else if (ids.includes('inductive') && !(co!.examplesPhase < co!.rulePhase)) {
            // The final check rewrites the lines that are in the wrong order: faster than writing the whole flow again.
            minor('Inductive approach: learners must work with the examples (now phase ' + co!.examplesPhase + ') BEFORE the rule is first stated (now phase ' + co!.rulePhase + '). State the generalization in a later phase, from the learners.');
        } else if (ids.includes('deductive') && !(co!.rulePhase <= co!.examplesPhase)) {
            minor('Deductive approach: the teacher states the rule (now phase ' + co!.rulePhase + ') before the examples (now phase ' + co!.examplesPhase + ').');
        }
    }
    if (ids.includes('localized')) {
        const local = mats && mats.localMaterials ? mats.localMaterials : [];
        const named = local.some((x) => keyWords(x.material).some((w) => all.includes(w)));
        if (local.length && !named) minor('Localized materials: name the local materials (' + local.slice(0, 4).map((x) => x.material).join(', ') + ') where the lesson flow uses them, and list them in materials.');
    }
    return g;
}

/** About the order the draft itself reported: after the final check rewrote its lines this says nothing any more. */
export const isOrderNote = (g: Gap): boolean => /\(now phase \d+\)/.test(g.text);

/** Gaps that need the AI to write the part again. */
export const majorOf = (gaps: Gap[]): string[] => gaps.filter((x) => x.major).map((x) => x.text);

/** Details the final check can fix in the text. */
export const minorOf = (gaps: Gap[]): string[] => gaps.filter((x) => !x.major).map((x) => x.text);

/** The names of the strategies a list of gaps is about (for the teacher). */
export function gapNames(gaps: string[]): string[] {
    return Array.from(new Set(gaps.map((x) => x.split(':')[0].trim()).filter(Boolean)));
}
