import type { SlideDeck } from './lib/slides';
import type { DiagramSpec } from './lib/diagram';

import type { ActivityItem } from './lib/activityKit';
import type { StrategyId } from './server/strategies';

export type { StrategyId };

export type Lang = 'English' | 'Filipino';
export type PlanMode = 'daily' | 'weekly' | 'custom';
export type ActivityMode = 'auto' | 'manual';
export type TestStyle = 'regular' | 'pisa';

export interface FormState {
    /** The PowerPoint design (lib/designs.ts); empty = Editorial. */
    design?: string;
    school: string;
    teacher: string;
    schoolHead: string;
    schoolHeadPosition: string;
    /** The top of the plan: region, schools division, and the DepEd seal (absent in older plans). */
    region?: string;
    division?: string;
    hideSeal?: boolean;
    gradeLevel: string;
    section: string;
    learningArea: string;
    term: string;
    week: string;
    dates: string;
    language: Lang;
    lessonTitle: string;
    topic: string;
    competency: string;
    competencyCode: string;
    contentStandard: string;
    performanceStandard: string;
    planMode: PlanMode;
    weeklySessions: number;
    customSessions: number;
    minutes: number;
    classSize: number;
    learnerProfile: string[];
    classNotes: string;
    materials: string[];
    otherMaterials: string;
    approach: string;
    /** Strategies the plan must use: experiment, localized materials, deductive or inductive approach, learning stations (absent = none). */
    strategies?: StrategyId[];
    /** The learners' community, for localized materials (e.g., "coastal barangay; families fish and farm sugarcane"). */
    localContext?: string;
    activityMode: ActivityMode;
    activityStyles: string[];
    manualGeneral: string;
    manualPerSession: string[];
    includeTest: boolean;
    testStyle: TestStyle;
    itemTypes: string[];
    itemCount: number;
    pisaUnits: number;
    references: string;
    /** Do not use the free references that are built in (absent = use them). */
    noLibrary?: boolean;
    includeMaterials: boolean;
    /** Add a picture to each visual aid (absent = on). */
    includePictures?: boolean;
    /** Make a PowerPoint for each session (absent = on). */
    includeSlides?: boolean;
    /** Right after the plan, also make its PowerPoints (PanindutAi) and learning materials (Materials) (absent = off). */
    withSlides?: boolean;
    withIms?: boolean;
    slidesDesign?: string;
    /** Plan interactive group activities on phones for Classroom Quiz (absent = on). */
    includeGames?: boolean;
    aiDeclaration: string;
    reviewFirst: boolean;
    /** competency = pick a term, then one competency (its days set the sessions); week = type the term and week. */
    planBy: 'competency' | 'week';
    /** For a competency longer than one plan (10 sessions): which part to plan. */
    competencyPart: number;
}

export interface BowEntry {
    id: string;
    period: string;
    topic: string;
    competency: string;
    code: string;
    days: number;
    contentStandard: string;
    performanceStandard: string;
    /** Index of the BoW text part this row was read from (used to look up its standards). */
    chunk?: number;
    /** Standards and the BoW's suggested activities, resources and assessment for this row (looked up when first selected). */
    details?: BowDetails;
}

export interface BowDetails {
    contentStandard: string;
    performanceStandard: string;
    activities: string;
    resources: string;
    /** A suggested assessment such as a quiz or check (not the performance task). */
    assessment: string;
    /** The suggested performance task: done outside the sessions. */
    performanceTask: string;
    /** 3 = read with the performance task kept apart and the text after the competency included; older details are looked up again. */
    v?: number;
}

/** The BoW performance task made ready to give: done outside class time, with a rubric. */
export interface PerformanceTask {
    competency: string;
    code: string;
    /** The task as written in the BoW. */
    fromBow: string;
    title: string;
    task: string;
    output: string;
    grouping: string;
    materials: string[];
    steps: string[];
    rubric: { criterion: string; excellent: string; good: string; fair: string; poor: string }[];
    /** Session of this plan whose end introduces the task; null when it was given in an earlier part. */
    givenSession: number | null;
    /** Session of this plan after which it is due; null when it is due after a later part. */
    dueSession: number | null;
}

/** Days per competency for a block of BoW rows that share weeks (e.g. five competencies in Weeks 7-11). */
export interface BlockPacing {
    days: number[];
    /** ai = estimated by the app, teacher = changed by the teacher, equal = split evenly (estimate failed). */
    source: 'ai' | 'teacher' | 'equal';
    reasons?: string[];
    /** School days of the block when these days were set (weeks x days per week). */
    total: number;
}

/** The part of a competency taught in a run of sessions of this plan. */
export interface BowSegment {
    id: string;
    competency: string;
    code: string;
    fromDay: number;
    toDay: number;
    totalDays: number;
    fromSession: number;
    toSession: number;
}

export interface BowState {
    /** A DepEd BoW that comes with ILAW: its version (see lib/depedBow.ts). */
    deped?: number;
    /** Saved BoWs (one per subject or class) are kept under their id. */
    id?: string;
    entries: BowEntry[];
    selectedIds: string[];
    rawText: string;
    chunks: string[];
    fileName: string;
    method: string;
    useRaw: boolean;
    truncated: boolean;
    /** Grade and learning area the file was read for, to warn when the form changes to another class. */
    readFor?: { grade: string; area: string };
    /** Pacing of blocks of competencies that share weeks, by block key. */
    pacing?: Record<string, BlockPacing>;
    /** School days per week used for pacing (default 5). */
    daysPerWeek?: number;
    /** School weeks of a term, entered by the teacher when the BoW gives no weeks (by term key). */
    termWeeks?: Record<string, number>;
    /** Days kept free for review and the term test at the end of a term (by term key). */
    reserve?: Record<string, number>;
    /** Version of the reader that found the competencies (older BoWs may be read again; see BOW_READER). */
    reader?: number;
}

/** The part of a multi-week competency that one week's plan covers. */
export interface BowPortion {
    /** e.g. "Week 7 of Weeks 7–8" */
    label: string;
    /** This competency's BoW days for the planned week(s) only. */
    partDays: number;
    /** This competency's BoW days for all its weeks. */
    totalDays: number;
    /** Days for the whole plan: this week's share plus any other selected competencies. */
    planDays: number;
    /** Position of the first planned week among the competency's weeks (1 = its first week). */
    index: number;
    /** How many of the competency's weeks this plan covers. */
    span: number;
    /** How many weeks the competency runs. */
    count: number;
}

export interface BowContext {
    selected: BowEntry[];
    previous: BowEntry[];
    next: BowEntry[];
    rawExcerpt: string;
    /** Days for this plan: the whole selection, or this week's share when a competency runs over several weeks. */
    allottedDays: number;
    portion?: BowPortion | null;
    /** Which competency (and which of its days) each run of sessions teaches. */
    schedule?: BowSegment[] | null;
}

/** Learning domain of an objective: K = knowledge (cognitive), S = skills (psychomotor), A = affective. */
export type ObjDomain = 'K' | 'S' | 'A';

export interface FrameSession {
    session: number;
    focus: string;
    /** With domains: exactly three, in the order knowledge, skills, affective (an empty string if not filled in). */
    objectives: string[];
    /** Missing in plans made before objectives were split by domain. */
    domains?: ObjDomain[];
    /** The BoW suggested activity this session's main activity is built on. */
    bowActivity?: string;
    /** An interactive group activity on phones (Classroom Quiz): as the main activity, as the assessment, or none. */
    groupGame?: GameUse;
    /** The teacher's strategies this session uses (absent in plans made before strategies could be chosen). */
    strategies?: StrategyId[];
}

export type GameUse = '' | 'main' | 'assessment';

/** An interactive group activity for 4-6 groups that share one phone each, played on Classroom Quiz. */
export interface GroupActivity {
    /** Unique; Classroom Quiz's results name it, so they come back to this plan. */
    id: string;
    session: number;
    title: string;
    use: Exclude<GameUse, ''>;
    minutes: number;
    /** What learners do and why, in one or two sentences (for the teacher). */
    goal: string;
    /** What the teacher says to start it (the mission). */
    intro: string;
    items: ActivityItem[];
    /** Questions for the reporters after the activity. */
    reportOut: string[];
    /** The expected answer to each report-out question (same order), for the teacher and the answer slide. */
    reportAnswers?: string[];
    made: number;
    /** Real photos and video clips the AI asked for; the app finds, checks and attaches them. */
    wants?: MediaWant[];
}

/** A photo or clip a task should have (kept so it can be looked for again). */
export interface MediaWant {
    item: string;
    /** picture: shown above the task; photo: the task's picture to label or tap; video: a short clip above the task. */
    kind: 'picture' | 'photo' | 'video';
    subject: string;
    search: string;
    /** photo: the parts to find on it (box names, or the parts to tap). */
    parts?: string[];
}

/** Scores that came back from Classroom Quiz for one group activity. */
export interface GameResults {
    at: number;
    className: string;
    groups: { name: string; members: string[]; score: number; max: number }[];
    items: { id: string; text: string; type: string; points: number; percentCorrect: number | null; average: number | null }[];
    students: number;
}

export interface Frame {
    lessonTitle: string;
    intention: string;
    learningCompetency: string;
    competencyCode: string;
    contentStandard: string;
    performanceStandard: string;
    scopeIn: string[];
    scopeOut: string[];
    /** The lesson's checked facts, used by every part (absent in older plans). */
    factSheet?: string[];
    sessions: FrameSession[];
    learnerContext: { strengths: string; interests: string; barriers: string; accommodations: string };
    preLesson: string[];
    primaryMaterials: string[];
    emergencyAlternatives: string[];
    /** The same three lists as first written for all sessions, kept while only some sessions are made. */
    prepAll?: { preLesson: string[]; primaryMaterials: string[]; emergencyAlternatives: string[] };
    integration: { otherAreas: string; specialTopics: string; values: string; technology: string };
    references: string[];
}

export interface FlowPhase {
    phase: string;
    minutes: number;
    teacher: string[];
    students: string[];
    questions: string[];
}

export interface SessionPlan {
    session: number;
    materials: string[];
    mainActivity: {
        title: string;
        grouping: string;
        procedure: string[];
        expectedOutput: string;
        /** What the groups read or use, ready to copy on the board or manila paper, and its answers for the teacher. */
        resource?: { title: string; headers: string[]; rows: string[][]; texts: string[]; answers: string[] };
    };
    flow: FlowPhase[];
    examples: string[];
    differentiation: { support: string; onLevel: string; advanced: string };
    synthesis: { closing: string; exitTicket: string; realLife: string };
    formative: {
        description: string;
        tasks: string[];
        administration: string;
        useOfResults: string;
        scoring: string;
        accommodations: string;
    };
    waysForward: { homework: string; enrichment: string; remediation: string; family: string };
    /** How each of the teacher's strategies is used in this session. */
    strategyUse?: { strategy: StrategyId; phases: number[]; how: string }[];
    /** Inductive or deductive: the phase where examples are first used and the phase where the rule is first stated. */
    conceptOrder?: { examplesPhase: number; rulePhase: number } | null;
    /** A chosen strategy still missing after asking the AI again (shown to the teacher). */
    strategyGaps?: string[];
    /** Smaller details of the strategies, left to the final check (not shown to the teacher). */
    strategyNotes?: string[];
    /** The final check of the finished session (lesson flow, materials, slides, sheets), when it ran. */
    review?: SessionReview;
}

/** One learning station of an activity sheet. */
export interface Station {
    name: string;
    task: string;
    materials: string[];
    instructions: string[];
    output: string;
    minutes: number;
}

/** The experiment learners do, on the activity sheet. */
export interface Experiment {
    question: string;
    prediction: string;
    materials: string[];
    safety: string[];
    procedure: string[];
    observe: string;
    guideQuestions: string[];
    conclusion: string;
}

export interface SessionReview {
    at: number;
    summary: string;
    fixes: { where: string; problem: string }[];
}

export interface SessionMaterials {
    session: number;
    teacherNotes: { keyConcepts: string[]; workedExamples: string[]; misconceptions: string[] };
    reading: {
        title: string;
        text: string;
        keyTerms: { term: string; meaning: string }[];
        checkQuestions: string[];
        /** For the teacher, in the order of the questions. */
        checkAnswers?: string[];
    };
    activitySheet: {
        title: string;
        grouping: string;
        materialsNeeded: string[];
        instructions: string[];
        tableHeaders: string[];
        tableRows: { cells: string[] }[];
        tasks: string[];
        answerKey: string[];
        /** Inductive approach: what learners should conclude (for the teacher). */
        generalization?: string;
        /** Deductive approach: the rule the teacher states first. */
        rule?: string;
        experiment?: Experiment | null;
        stations?: Station[];
        rotation?: string;
        /** The empty grid or graph learners plot on (a map grid shows the Philippine islands under latitude/longitude). */
        answerGrid?: DiagramSpec | null;
        /** The grid drawn as a picture for the sheet. */
        answerGridPicture?: PictureRef | null;
        /** The same grid with the correct points plotted, for the answer key. */
        answerGridKey?: DiagramSpec | null;
        answerGridKeyPicture?: PictureRef | null;
    };
    /** Localized materials: what, from where, and how this session uses it. */
    localMaterials?: { material: string; source: string; use: string }[];
    visualAid: {
        title: string;
        layout: string[];
        wordCards: string[];
        /** The one picture asked for (empty subject = none). */
        picture?: { subject: string; search: string; caption: string };
        /** A diagram the app draws itself from exact data (instead of a photo). */
        diagram?: DiagramSpec | null;
    };
    factCheck: string[];
    /** The picture added for the visual aid: undefined while it is being found, null when none could be added. */
    picture?: PictureRef | null;
}

/** A picture in a visual aid: the top free-to-use photo found online, or an AI illustration. The image is kept on the device. */
export interface PictureRef {
    /** Key of the image in the device's picture store (IndexedDB). */
    id: string;
    subject: string;
    caption: string;
    /** teacher = a picture the teacher added (e.g., made in Canva or the Gemini app). */
    source: 'wikimedia' | 'openverse' | 'pixabay' | 'pexels' | 'diagram' | 'ai' | 'teacher';
    /** Who made it (found photos). */
    creator: string;
    license: string;
    /** The photo's page online (found photos). */
    link: string;
    width: number;
    height: number;
    /** A found drawing with labels: shown whole and large, never cropped like a photo. */
    diagram?: boolean;
}

export interface TestItem {
    number: number;
    format: string;
    question: string;
    choices: string[];
    statements: string[];
    answer: string;
    scoring: string;
    objective: string;
    level: string;
}

export interface TestSection {
    title: string;
    directions: string;
    context: string;
    stimulus: string;
    tableHeaders: string[];
    tableRows: { cells: string[] }[];
    matchingOptions: string[];
    items: TestItem[];
}

export interface Assessment {
    title: string;
    generalDirections: string;
    timeMinutes: number;
    sections: TestSection[];
    tos: { objective: string; itemNumbers: string; count: number; levels: string }[];
}

/** A reference the teacher uploaded (photos, PDF, Word), read into text. Kept on the device until removed. */
export interface RefDoc {
    id: string;
    /** Shown in the plan's References; the teacher can edit it (e.g., "Science 8 Learner's Material"). */
    title: string;
    fileName: string;
    /** How it was read, e.g. "PDF text", "scanned PDF (OCR)", "photos (OCR)", "Word document". */
    method: string;
    /** Pages or photos read (0 when not counted, e.g. Word). */
    pages: number;
    /** The text, with lines like "[PDF page 12]" or "[Photo 2]" before each page. */
    text: string;
    /** Used in new plans. */
    use: boolean;
    /** Grade and learning area in step 1 when it was uploaded. */
    readFor: { grade: string; area: string };
    addedAt: number;
}

export interface Snapshot {
    /** The sessions this plan has, when not all of its sessions were made (lib/picked.ts). */
    picked?: number[];
    form: FormState;
    bow: BowContext;
    /** The uploaded references used for this plan (ids and titles only; the text stays in the reference store). */
    refIds?: string[];
    refTitles?: string[];
    /** The purchase this plan belongs to, when credits are on (see lib/credits.ts). */
    lesson?: string;
}

/** The differentiated instruction's learner sheets of one session: support (kE) and extension (kF), and the teacher's answer guide. */
export interface DiffSheets {
    session: number;
    support: {
        title: string;
        instructions: string[];
        organizerHeaders: string[];
        /** Cells the learners fill in are empty strings. */
        organizerRows: { cells: string[] }[];
        wordBank: string[];
        sentenceStarters: string[];
        tasks: string[];
    };
    extension: { title: string; task: string; steps: string[]; questions: string[]; output: string; criteria: string[] };
    answerGuide: string[];
}

/** What was made together with a plan: "ppt1" → its id in My PowerPoints; imSet → the materials' id. */
export interface PlanExtras {
    slides: boolean;
    ims: boolean;
    design: string;
    made: Record<string, string>;
    imSet: string;
}

export interface PlanData extends Snapshot {
    extras?: PlanExtras | null;
    /** Parts that could not be written, by task key, with the reason (shown again when the plan is opened later). */
    failed?: Record<string, string>;
    frame: Frame;
    ptasks?: PerformanceTask[] | null;
    materials?: (SessionMaterials | null)[];
    sessions: (SessionPlan | null)[];
    assessment: Assessment | null;
    /** The AI-written slides of each session's PowerPoint (null = could not be made; missing = not made). */
    decks?: (SlideDeck | null)[];
    /** Each session's support sheet and extension task (null = could not be made; missing = not made). */
    diffs?: (DiffSheets | null)[];
    /** Each session's interactive group activity (null = none or could not be made). */
    games?: (GroupActivity | null)[];
    /** Classroom Quiz results of the group activities, by activity id. */
    gameResults?: Record<string, GameResults>;
}

export interface SavedPlan {
    id: string;
    title: string;
    subtitle: string;
    savedAt: number;
    html: string;
    data: PlanData | null;
}

export type TaskStatus = 'pending' | 'running' | 'done' | 'error';

export type StdStatus = '' | 'loading' | 'found' | 'none' | 'error';

export interface BuildTask {
    key: string;
    label: string;
    status: TaskStatus;
    error?: string;
    /** What a running part is doing now (e.g. "writing the lesson flow"). */
    note?: string;
}
