// Teaching strategies the teacher can require in step 5: an experiment, localized materials, the deductive or
// inductive approach, and a group activity in learning stations. The prompts below say exactly what each one needs,
// the schemas make the AI fill in a part for each, and src/lib/strategies.ts checks that every part is there.

export type StrategyId = 'experiment' | 'localized' | 'deductive' | 'inductive' | 'stations';

/** In the order the form shows them. */
export const STRATEGY_IDS: StrategyId[] = ['experiment', 'localized', 'deductive', 'inductive', 'stations'];

/** An approach or a kind of material: used in every session. */
export const EVERY_SESSION: StrategyId[] = ['localized', 'deductive', 'inductive'];

/** An activity: placed in the session(s) where it teaches best (at least one). */
export const PLACED: StrategyId[] = ['experiment', 'stations'];

export const STRATEGY_NAME: Record<StrategyId, string> = {
    experiment: 'Experiment',
    localized: 'Use of localized materials',
    deductive: 'Deductive approach',
    inductive: 'Inductive approach',
    stations: 'Group activity in learning stations',
};

export const STRATEGY_NAME_FIL: Record<StrategyId, string> = {
    experiment: 'Eksperimento',
    localized: 'Paggamit ng lokal na kagamitan',
    deductive: 'Deduktibong pamamaraan',
    inductive: 'Induktibong pamamaraan',
    stations: 'Pangkatang gawain sa learning stations',
};

/** The teacher's strategies, known ids only, in form order; the inductive and deductive approaches exclude each other. */
export function readStrategies(v: unknown): StrategyId[] {
    const raw = Array.isArray(v) ? v.filter((x): x is StrategyId => typeof x === 'string' && (STRATEGY_IDS as string[]).includes(x)) : [];
    const both = raw.includes('inductive') && raw.includes('deductive');
    // Both can only come from an old or edited form: keep the one picked first.
    const drop: StrategyId | '' = both ? (raw.indexOf('inductive') < raw.indexOf('deductive') ? 'deductive' : 'inductive') : '';
    return STRATEGY_IDS.filter((id) => raw.includes(id) && id !== drop);
}

/**
 * The teacher's strategies that session k uses: the approaches and local materials in every session; the experiment
 * and the stations in the sessions the frame placed them in (the middle session for frames made before placing).
 */
export function strategiesOfSession(sessions: { strategies?: StrategyId[] }[], chosen: StrategyId[], k: number): StrategyId[] {
    if (!chosen.length) return [];
    const placedAny = sessions.some((x) => Array.isArray(x.strategies));
    const fs = sessions[k - 1];
    const mid = Math.ceil(Math.max(sessions.length, 1) / 2);
    return chosen.filter(
        (id) => EVERY_SESSION.includes(id) || (PLACED.includes(id) && (placedAny ? !!(fs && fs.strategies && fs.strategies.includes(id)) : k === mid)),
    );
}

/** Where the learners live, for localized materials and examples. */
export interface PlaceInfo {
    school: string;
    localContext: string;
    classNotes: string;
}

function placeText(pl: PlaceInfo): string {
    const parts = [pl.localContext, pl.school ? 'the community of ' + pl.school : '', pl.classNotes].filter(Boolean);
    return parts.length ? parts.join('; ') : 'the learners\' own barangay and town';
}

/** The required-strategy rules for one session's learning materials. */
export function materialsStrategyRules(ids: StrategyId[], minutes: number, classSize: number, pl: PlaceInfo): string {
    if (!ids.length) return '';
    const L: string[] = ['TEACHER\'S REQUIRED STRATEGIES FOR THIS SESSION (the teacher chose these; follow every one exactly):'];
    const stations = ids.includes('stations');
    if (ids.includes('experiment')) {
        L.push(
            '- EXPERIMENT: activitySheet.experiment is a simple, safe experiment that the LEARNERS do themselves in groups (not a teacher demonstration) and that develops this session\'s objectives: ' +
                'a testable question; a prediction prompt (learners write their hypothesis before testing; do not give the answer there); materials (available or free local materials only, enough for every group); safety reminders; ' +
                '4-8 numbered procedure steps; what to observe or measure (the activity sheet\'s table is the observation table, with empty cells for learners to fill); ' +
                '2-4 guide questions that lead to the conclusion; and the expected results and conclusion (for the teacher; also put them in answerKey). It must work with real materials' +
                (stations ? ' within one station\'s time: it is Station 1 of the learning stations.' : ' in about 10-25 minutes.'),
        );
    }
    if (stations) {
        const size = classSize > 0 ? classSize : 40;
        L.push(
            '- LEARNING STATIONS: activitySheet.stations has 3-5 stations, one per group (' + size + ' learners in groups of about ' + Math.max(4, Math.round(size / 5)) + '). ' +
                'Each station has a DIFFERENT task that develops this session\'s objectives in its own way (e.g., do an experiment or observe, read and analyze, solve problems, create or illustrate, play a quick game); no two stations do the same thing. ' +
                'For each station: name ("Station 1: ..."), its task in one sentence, the materials placed there (available or free local), 2-5 numbered instructions for the station card, the output the group records or leaves, and minutes (the same for every station). ' +
                'activitySheet.rotation: each group starts at a different station and moves to the next station on the teacher\'s signal until every group has done EVERY station. ' +
                'Number of stations x minutes per station + about 5 minutes for setting up and moving must fit in this ' + minutes + '-minute session with time left for the opening, processing and closing. ' +
                'The activity sheet instructions explain the rotation; tasks are what each group answers at each station, each starting with its station (e.g., "Station 2: ..."); answerKey gives their answers in the same order.',
        );
    }
    if (ids.includes('localized')) {
        L.push(
            '- LOCALIZED MATERIALS: use materials from the learners\' own community (' + placeText(pl) + '): things learners or the teacher can bring free or at very low cost from home, the barangay, the farm, the sea, the market or the schoolyard. ' +
                'localMaterials: 2-6 specific items (e.g., "dried coconut husks", "empty sardines cans", "kalamansi"), where each comes from locally, and how this session uses it. ' +
                'Use them in the activity sheet (materials needed and instructions), and use local places, livelihoods, products and events in the examples, reading and tasks.',
        );
    }
    if (ids.includes('inductive')) {
        L.push(
            '- INDUCTIVE APPROACH: the materials lead learners from specific examples to the general rule. The activity sheet starts with examples, cases, observations or data and ENDS with a task that asks learners to state the pattern, rule or definition in their own words. ' +
                'activitySheet.generalization: the generalization learners should arrive at (for the teacher). The teacher\'s notes and the learner reading confirm and complete that rule AFTER the activity; worked examples are for practice after the generalization.',
        );
    }
    if (ids.includes('deductive')) {
        L.push(
            '- DEDUCTIVE APPROACH: the materials go from the general rule to specific cases. activitySheet.rule: the rule, principle, definition or concept the teacher states and explains FIRST. ' +
                'The teacher\'s notes put it first, then worked examples that apply it step by step; the activity sheet asks learners to apply the rule to new examples or problems and say which part of the rule each answer uses.',
        );
    }
    L.push('- These choices come before any general rule about teaching order. Do not leave any of them out or replace them with another strategy.');
    return L.join('\n');
}

/** The required-strategy rules for one session's lesson flow. */
export function flowStrategyRules(ids: StrategyId[], k: number, hasMaterials: boolean, pl: PlaceInfo): string {
    if (!ids.length) return '';
    const sheet = hasMaterials ? 'Activity Sheet ' + k + 'C' : 'the main activity';
    const L: string[] = ['TEACHER\'S REQUIRED STRATEGIES FOR THIS SESSION (the teacher chose these; the lesson flow must carry out every one):'];
    if (ids.includes('inductive')) {
        L.push(
            '- INDUCTIVE APPROACH (this replaces the usual explain-first order): phases in this order: review -> motivation -> exploration: learners work with the examples, observations or data (' + sheet + ') -> ' +
                'learners state the pattern or rule in their own words, led by guiding questions (the learners\' generalization) -> the teacher confirms and completes it' + (hasMaterials ? ' with Teacher\'s Notes ' + k + 'A' : '') + ' and models a worked example -> practice and application -> synthesis. ' +
                'Do NOT state, write or show the rule, definition or answer before learners have worked with the examples. This includes the visual aid' + (hasMaterials ? ' (Visual Aid ' + k + 'D)' : '') + ': when it shows the rule, a labeled process or diagram, or a summary, post it only when the teacher confirms the generalization; when it shows examples or data to observe, use it in the exploration. conceptOrder.examplesPhase = the phase where learners first work with the examples; conceptOrder.rulePhase = the LATER phase where the generalization is first stated.',
        );
    }
    if (ids.includes('deductive')) {
        L.push(
            '- DEDUCTIVE APPROACH: phases in this order: review -> motivation -> the teacher states and explains the rule, principle or definition FIRST (and writes it on the board) -> worked examples that apply it step by step -> guided practice -> learners apply it on their own (' + sheet + ') -> synthesis. ' +
                'conceptOrder.rulePhase = the phase where the rule is first stated; conceptOrder.examplesPhase = the phase where examples apply it (the same phase or a later one).',
        );
    }
    if (ids.includes('experiment')) {
        L.push(
            '- EXPERIMENT: learners do the experiment' + (hasMaterials ? ' of ' + sheet : '') + ' themselves in groups: the teacher poses the question and gives the safety reminders, learners write their prediction, follow the procedure, record observations in the table, and answer the guide questions; then groups report and the class forms the conclusion from the data. ' +
                'Name the experiment in the teacher instructions and give its expected results in the student actions.',
        );
    }
    if (ids.includes('stations')) {
        L.push(
            '- LEARNING STATIONS: the main activity is a station rotation. mainActivity.title contains "Learning Stations"; mainActivity.grouping gives the number of groups (one group per station); mainActivity.procedure says how the teacher sets up the stations before class, gives each group its starting station, signals the rotation every few minutes, what each station does (Station 1 ... Station N, by name)' + (ids.includes('experiment') ? ', with the experiment as Station 1' : '') + ', and how the outputs are collected and processed. ' +
                'Give the stations phase enough minutes for EVERY group to visit EVERY station (stations x minutes per station + about 5 minutes for moving), followed by a short report-out and processing.',
        );
    }
    if (ids.includes('localized')) {
        L.push(
            '- LOCALIZED MATERIALS: name the local materials' + (hasMaterials ? ' of this session' : '') + ' in the teacher instructions and student actions where they are used, list them in materials, and use examples from the learners\' own community (' + placeText(pl) + ').',
        );
    }
    L.push('- strategyUse: one entry for EACH strategy above (and no others): the strategy, the numbers of the phases where it is used (1 = first phase), and how it is used in one or two sentences a school head can check.');
    return L.join('\n');
}

/** A short line for the support step (differentiation, checks) so it fits the strategies. */
export function supportStrategyLine(ids: StrategyId[]): string {
    if (!ids.length) return '';
    const names = ids.map((id) => STRATEGY_NAME[id]).join(', ');
    const extra: string[] = [];
    if (ids.includes('stations')) extra.push('give the support and advanced tasks a place at the stations (e.g., a helper card at a station, an extra challenge for groups that finish early)');
    if (ids.includes('experiment')) extra.push('let the formative check include the experiment\'s conclusion or its data');
    if (ids.includes('inductive')) extra.push('ask learners to apply the generalization they formed, not just to repeat it');
    if (ids.includes('deductive')) extra.push('ask learners to apply the rule to a new case');
    if (ids.includes('localized')) extra.push('use local examples in the tasks and homework');
    return '- This session uses the teacher\'s chosen strategies: ' + names + '. Make the differentiation, checks and ways forward fit them' + (extra.length ? ': ' + extra.join('; ') : '') + '.';
}

/** The frame's rule for placing the experiment and the stations in sessions, and the approaches used in every session. */
export function frameStrategyRule(ids: StrategyId[], sessions: number): string {
    const placed = ids.filter((id) => PLACED.includes(id));
    const every = ids.filter((id) => EVERY_SESSION.includes(id));
    const L: string[] = [];
    if (placed.length) {
        L.push(
            '- placedStrategies: the teacher REQUIRES ' + placed.map((id) => STRATEGY_NAME[id]).join(' and ') + ' in this plan. For each session, list which of them it uses (or an empty list). ' +
                (sessions === 1
                    ? 'This plan has one session, so it uses all of them.'
                    : 'Each must be used in at least one session: an experiment where learners can discover or test the idea; learning stations where varied exploration or practice fits (often a practice or application session).') +
                ' A session with an experiment or learning stations does not use the group activity on phones as its main activity (use "assessment" or "none" for it there).',
        );
    }
    if (every.length) L.push('- Every session also uses: ' + every.map((id) => STRATEGY_NAME[id]).join(' and ') + '. Plan the session focuses so these fit.');
    return L.join('\n');
}
