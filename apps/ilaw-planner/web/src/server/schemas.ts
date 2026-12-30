// JSON schemas for structured AI output. Each call is kept small so it finishes well within the 30-second limit.

import type { StrategyId } from './strategies';

type Schema = Record<string, unknown>;

function str(description?: string): Schema {
    return description ? { type: 'string', description } : { type: 'string' };
}

function strArr(description?: string): Schema {
    return description
        ? { type: 'array', items: { type: 'string' }, description }
        : { type: 'array', items: { type: 'string' } };
}

function int(description?: string): Schema {
    return description ? { type: 'integer', description } : { type: 'integer' };
}

function num(description?: string): Schema {
    return description ? { type: 'number', description } : { type: 'number' };
}

function obj(properties: Record<string, Schema>, description?: string): Schema {
    const base: Schema = { type: 'object', properties, required: Object.keys(properties) };
    if (description) base.description = description;
    return base;
}

export const FRAME_CORE_SCHEMA: Schema = obj({
    lessonTitle: str('Short, learner-friendly lesson title'),
    intention: str('1-2 sentences: what learners should master by the end of all sessions'),
    learningCompetency: str('The learning competency, copied exactly as given'),
    competencyCode: str('Competency code copied exactly, or an empty string if none was given'),
    contentStandard: str('Content standard'),
    performanceStandard: str('Performance standard'),
    scopeIn: strArr('Specific content covered by this competency in these sessions'),
    scopeOut: strArr('Content from later competencies that must NOT be taught yet'),
    factSheet: strArr('8-14 lines: the correct facts of this lesson that every session, answer and test item must use (see the instructions)'),
    sessions: {
        type: 'array',
        items: obj({
            session: int('Session number starting at 1'),
            focus: str('Focus of the session in a short phrase'),
            objectiveKnowledge: str(
                'Knowledge (cognitive) objective: what learners will know or understand. One sentence starting with an observable action verb, e.g. identify, describe, explain, compare.',
            ),
            objectiveSkills: str(
                'Skills (psychomotor/process) objective: what learners will be able to do or perform. One sentence starting with an action verb, e.g. classify, measure, construct, solve, demonstrate.',
            ),
            objectiveAffective: str(
                'Affective objective: the attitude or value learners will show, tied to the session content. One sentence starting with an affective verb, e.g. appreciate, value, show concern for, practice.',
            ),
            bowActivity: str('The BoW suggested activity (or part of it) this session uses as its main activity, copied briefly; empty if none'),
            groupGame: { type: 'string', enum: ['main', 'assessment', 'none'], description: 'Interactive group activity on phones (Classroom Quiz) in this session: as the main activity, as the formative assessment, or none' },
        }),
    },
});

/** The frame schema; with the teacher's experiment or learning stations, each session also says which of them it uses. */
export function frameCoreSchema(placed: StrategyId[]): Schema {
    if (!placed.length) return FRAME_CORE_SCHEMA;
    const base = JSON.parse(JSON.stringify(FRAME_CORE_SCHEMA)) as { properties: { sessions: { items: Schema & { properties: Record<string, Schema> } } } };
    const item = base.properties.sessions.items;
    item.properties.placedStrategies = {
        type: 'array',
        items: { type: 'string', enum: placed },
        description: "Which of the teacher's required activities this session uses (may be empty)",
    };
    item.required = Object.keys(item.properties);
    return base as unknown as Schema;
}

export const FRAME_EXTRAS_SCHEMA: Schema = obj({
    learnerContext: obj({
        strengths: str('Strengths and prior knowledge'),
        interests: str('Interests and engagement hooks'),
        barriers: str('Possible barriers to learning'),
        accommodations: str('Accommodations and support'),
    }),
    preLesson: strArr('Teacher preparation steps before the lessons'),
    primaryMaterials: strArr('Primary learning resources, only from the available materials'),
    emergencyAlternatives: strArr('Backup resources for class suspension, power outage, or absent learners'),
    integration: obj({
        otherAreas: str('Integration with other learning areas'),
        specialTopics: str('Special topics / career awareness'),
        values: str('Values integration'),
        technology: str('Technology (future integration), only if feasible'),
    }),
    references: strArr('References; never invent titles or page numbers'),
});

/** The lesson flow of one session; with the teacher's strategies, the order of the concept and how each strategy is used. */
export function sessionFlowSchema(ids: StrategyId[] = []): Schema {
    const props: Record<string, Schema> = {
        session: int('Session number'),
        materials: strArr('Materials needed in this session, only from the available list or free local materials'),
        mainActivity: obj({
            title: str('Activity title'),
            grouping: str('Grouping and number of learners per group'),
            procedure: strArr('Numbered steps of the activity'),
            expectedOutput: str('What learners produce'),
            resource: obj(
                {
                    title: str('Title of the data table, text cards or passage; empty when there is none'),
                    headers: strArr('Column headings of the data table (empty when there is no table)'),
                    rows: { type: 'array', items: obj({ cells: strArr('One cell for each heading') }), description: 'The rows of the data table' },
                    texts: strArr('The text cards or short passages, complete, one per item (empty when there are none)'),
                    working: str('Not shown to anyone. Do the activity now as a learner who has ONLY the table and texts above: solve each row, card or problem step by step from its values and give its result. If something needed is missing above, say so and use only what is there'),
                    answers: strArr('For the teacher: the correct answers or the completed output of the activity, one line each, exactly as worked out in working'),
                },
                'The exact content the groups read or use in the activity, ready to copy. All empty only when Learning Materials with an activity sheet are given',
            ),
        }),
    };
    if (ids.includes('inductive') || ids.includes('deductive')) {
        props.conceptOrder = obj(
            {
                examplesPhase: int('Number of the phase (1 = first) where learners first work with the examples, observations or data, or apply the rule'),
                rulePhase: int('Number of the phase (1 = first) where the rule, generalization or definition is first stated'),
            },
            "Decide this before writing the phases, and follow it: the teacher's inductive or deductive approach",
        );
    }
    props.flow = {
        type: 'array',
        description: 'Lesson phases in order; minutes must add up to the session length',
        items: obj({
            phase: str('Phase name'),
            minutes: int('Minutes for this phase'),
            teacher: strArr('Concrete teacher instructions, including what to say or write'),
            students: strArr('Student actions and expected responses, with likely correct answers'),
            questions: strArr('Guiding questions for this phase (may be empty)'),
        }),
    };
    props.examples = strArr('2-4 contextualized examples from local Filipino life');
    if (ids.length) {
        props.strategyUse = {
            type: 'array',
            description: "One entry for each of the teacher's required strategies",
            items: obj({
                strategy: { type: 'string', enum: ids },
                phases: { type: 'array', items: { type: 'integer' }, description: 'Numbers of the phases (1 = first) where it is used' },
                how: str('How it is used, in one or two sentences'),
            }),
        };
    }
    return obj(props);
}

export const SESSION_FLOW_SCHEMA: Schema = sessionFlowSchema();

export const SESSION_SUPPORT_SCHEMA: Schema = obj({
    differentiation: obj({
        support: str('For learners who need more support'),
        onLevel: str('For on-level learners'),
        advanced: str('For advanced learners'),
    }),
    synthesis: obj({
        closing: str('Closing discussion question'),
        exitTicket: str('Exit ticket: 1-3 short questions, each on its own line starting with its number, with its expected answer in parentheses; no heading'),
        realLife: str('Real-life connection'),
    }),
    formative: obj({
        description: str('What the formative check is'),
        tasks: strArr('2-5 sample tasks or questions, each with the answer'),
        administration: str('How and when it is given'),
        useOfResults: str('How results are used, with a decision rule'),
        scoring: str('Simple rubric or scoring guide'),
        accommodations: str('Accommodations for diverse learners'),
    }),
    waysForward: obj({
        homework: str('Homework / take-home task needing no internet or special materials'),
        enrichment: str('Enrichment'),
        remediation: str('Remediation'),
        family: str('Family engagement'),
    }),
});

export const TEST_PART_SCHEMA: Schema = obj({
    sections: {
        type: 'array',
        items: obj({
            title: str('Part or unit title without numbering'),
            directions: str('Directions for this part'),
            context: str('PISA context type (personal, occupational, societal, scientific), or empty'),
            stimulus: str('Stimulus text for PISA-style units, or empty'),
            tableHeaders: strArr('Column headers of a stimulus data table, or empty'),
            tableRows: { type: 'array', items: obj({ cells: strArr() }) },
            matchingOptions: strArr('Column B options for matching type, or empty'),
            items: {
                type: 'array',
                items: obj({
                    number: int('Item number within this part, starting at 1'),
                    format: str('Item format'),
                    question: str('Question or stem'),
                    choices: strArr('Options without letters, for multiple choice; otherwise empty'),
                    statements: strArr('Statements for complex multiple choice (Yes/No or True/False); otherwise empty'),
                    working: str('Not shown to anyone. Solve the item step by step from its own text and table, then say for each choice or statement why it is right or wrong (at most 60 words)'),
                    answer: str('Correct answer, exactly as worked out in working'),
                    scoring: str('Scoring guide: full/partial/no credit, or rubric, or rationale'),
                    objective: str('Label of the objective measured, e.g. S1.2'),
                    level: str('Cognitive level, or PISA process and proficiency level'),
                }),
            },
        }),
    },
});

export const BOW_SCHEMA: Schema = obj({
    entries: {
        type: 'array',
        items: obj({
            period: str('Term/quarter and week as written, or empty if not shown in this part'),
            topic: str('Topic or content, or empty'),
            competency: str('Learning competency text, verbatim'),
            code: str('Competency code verbatim, or empty'),
            days: { type: 'number', description: 'Number of days/sessions allotted, or 0 if not stated' },
        }),
    },
});

export const STANDARDS_SCHEMA: Schema = obj({
    contentStandard: str('Content standard copied verbatim, or empty'),
    performanceStandard: str('Performance standard copied verbatim, or empty'),
    standardsMatch: { type: 'boolean', description: 'true only when the copied standards belong to this competency (same subject matter, same term)' },
    activities: str('Suggested learning activities for this competency as written in the BoW, or empty'),
    resources: str('Learning resources listed for this competency in the BoW, or empty'),
    assessment: str('Suggested assessment (quizzes, checks) for this competency in the BoW, not the performance task, or empty'),
    performanceTask: str('Suggested performance task (product, project, or output) for this competency in the BoW, or empty'),
});

export const PTASK_SCHEMA: Schema = obj({
    title: str('Short title of the performance task'),
    task: str('The task as given to learners, 2-4 sentences: what they will make or do and why'),
    output: str('The product learners submit'),
    grouping: str('Individual, pairs, or small groups (with roles)'),
    materials: strArr('Readily available or free materials needed'),
    steps: strArr('3-6 steps learners follow outside class'),
    rubric: {
        type: 'array',
        items: obj({
            criterion: str('What is assessed'),
            excellent: str('Descriptor for 4 - Excellent'),
            good: str('Descriptor for 3 - Good'),
            fair: str('Descriptor for 2 - Fair'),
            poor: str('Descriptor for 1 - Needs improvement'),
        }),
    },
});

export const PACE_SCHEMA: Schema = obj({
    days: { type: 'array', items: { type: 'integer' }, description: 'Days for each competency, in order' },
    reasons: strArr('One short reason per competency, in order'),
});

/** Activity sheet of one session; the teacher's strategies add the experiment, the stations, and the rule or generalization. */
function activitySheetSchema(ids: StrategyId[]): Schema {
    const props: Record<string, Schema> = {
        title: str('Activity sheet title'),
        grouping: str('Grouping'),
    };
    if (ids.includes('inductive')) props.generalization = str('The generalization (pattern, rule or definition) learners should state at the end, for the teacher');
    if (ids.includes('deductive')) props.rule = str('The rule, principle or definition the teacher states and explains first');
    props.materialsNeeded = strArr('Physical materials needed (available or free local materials only)');
    if (ids.includes('experiment')) {
        props.experiment = obj(
            {
                question: str('The testable question'),
                prediction: str('The prediction prompt learners answer before testing (asks for their prediction; does not give it)'),
                materials: strArr('Materials per group (available or free local materials only)'),
                safety: strArr('Safety reminders'),
                procedure: strArr('4-8 procedure steps learners follow'),
                observe: str('What learners observe or measure and record in the table'),
                guideQuestions: strArr('2-4 guide questions that lead to the conclusion'),
                conclusion: str('Expected results and conclusion, for the teacher'),
            },
            'The experiment learners do themselves',
        );
    }
    if (ids.includes('stations')) {
        props.stations = {
            type: 'array',
            description: '3-5 learning stations, each with a different task',
            items: obj({
                name: str('Station name, e.g. "Station 1: Float or Sink?"'),
                task: str('What the group does here, in one sentence'),
                materials: strArr('Materials placed at this station'),
                instructions: strArr('2-5 instructions on the station card'),
                output: str('What the group records or leaves'),
                minutes: int('Minutes at this station (the same for every station)'),
            }),
        };
        props.rotation = str('How the groups rotate: starting stations, minutes per station, the signal, until every group has done every station');
    }
    props.instructions = strArr('Numbered learner instructions');
    props.tableHeaders = strArr('Column headers of the data or answer table, or empty');
    props.tableRows = { type: 'array', items: obj({ cells: strArr() }) };
    props.tasks = strArr('Questions or tasks learners answer');
    props.answerKey = strArr('Answers to the tasks and expected table entries');
    props.answerGrid = obj({
        kind: { type: 'string', enum: ['none', 'coordinates', 'line'], description: 'The empty grid or graph printed on the sheet for learners to plot on, or none' },
        title: str('Title of the grid, e.g. "Plot the typhoon track"'),
        xLabel: str('x-axis title, e.g. "Longitude"'),
        yLabel: str('y-axis title, e.g. "Latitude"'),
        xMin: num('Lowest x value'),
        xMax: num('Highest x value'),
        xStep: num('Distance between x grid lines'),
        yMin: num('Lowest y value'),
        yMax: num('Highest y value'),
        yStep: num('Distance between y grid lines'),
        xUnit: str('Unit after x values, e.g. "°E", or empty'),
        yUnit: str('Unit after y values, e.g. "°N", or empty'),
        answerPoints: {
            type: 'array',
            description: 'The CORRECT positions learners should plot, for the answer key map (label as in the tasks, e.g. "P1" or "a")',
            items: obj({ label: str('Point label'), x: num('x value (longitude, east positive)'), y: num('y value (latitude, north positive)') }),
        },
        answerJoin: { type: 'string', enum: ['none', 'path', 'closed'], description: 'How the correct points are joined on the key: none, a path in order (e.g. a typhoon track), or a closed shape (e.g. the PAR boundary)' },
        answerJoinLabel: str('Label of the path or shape on the key (e.g. "PAR"), or empty'),
        answerJoinPoints: strArr('Labels of the points that are joined, in order (e.g. a, b, c, d, e, f for the PAR; not the typhoon positions plotted inside it)'),
    });
    return obj(props);
}

/** The learning materials of one session, shaped by the teacher's strategies. */
export function materialsSchema(ids: StrategyId[] = []): Schema {
    const props: Record<string, Schema> = {};
    if (ids.includes('localized')) {
        props.localMaterials = {
            type: 'array',
            description: '2-6 materials from the learners\' own community used in this session',
            items: obj({
                material: str('A specific local material'),
                source: str('Where learners or the teacher get it locally'),
                use: str('How this session uses it'),
            }),
        };
    }
    Object.assign(props, MATERIALS_BASE);
    props.activitySheet = activitySheetSchema(ids);
    Object.assign(props, MATERIALS_TAIL);
    return obj(props);
}

const MATERIALS_BASE: Record<string, Schema> = {
    teacherNotes: obj({
        keyConcepts: strArr('4-8 accurate key points the teacher explains, in teaching order'),
        workedExamples: strArr('1-3 worked examples or model answers, each complete'),
        misconceptions: strArr('1-3 common misconceptions and how to correct them'),
    }),
    reading: obj({
        title: str('Title of the learner reading'),
        text: str('Self-contained learner reading text at the grade reading level; paragraphs separated by blank lines'),
        keyTerms: { type: 'array', items: obj({ term: str('Term'), meaning: str('Simple meaning') }) },
        checkQuestions: strArr('2-4 comprehension questions'),
        checkAnswers: strArr('The complete answer to each check question, in the same order (for the teacher)'),
    }),
};

const MATERIALS_TAIL: Record<string, Schema> = {
    visualAid: obj({
        title: str('Title of the board / manila paper visual'),
        layout: strArr('What to write or draw, part by part'),
        wordCards: strArr('Words or phrases for flashcards or strips, or empty'),
        picture: obj({
            subject: str('What the one picture shows, or empty'),
            search: str('2-5 English words to find a free photo or diagram of it, or empty'),
            caption: str('One sentence telling learners what to notice, or empty'),
        }),
        diagram: obj({
            kind: { type: 'string', enum: ['none', 'coordinates', 'bar', 'line', 'cycle', 'flow', 'timeline', 'cards'], description: 'The kind of diagram the app should draw, or none' },
            title: str('Diagram title'),
            xLabel: str('x-axis title (coordinates, bar, line), or empty'),
            yLabel: str('y-axis title (coordinates, bar, line), or empty'),
            xMin: num('Lowest x value shown (coordinates, line), or 0'),
            xMax: num('Highest x value shown (coordinates, line), or 0'),
            xStep: num('Distance between x grid lines, or 0'),
            yMin: num('Lowest y value shown, or 0'),
            yMax: num('Highest y value shown, or 0'),
            yStep: num('Distance between y grid lines, or 0'),
            xUnit: str('Unit written after x values, e.g. "°E", or empty'),
            yUnit: str('Unit written after y values, e.g. "°N" or " mm", or empty'),
            points: {
                type: 'array',
                items: obj({ label: str('Short label, may include the values'), x: num('x value (for bar: 0)'), y: num('y value') }),
                description: 'coordinates: points to plot; line: data points; bar: one bar each (label and y); otherwise empty',
            },
            shape: strArr('coordinates: labels of the points joined in order by a thick line (e.g. a boundary), or empty'),
            shapeClosed: { type: 'boolean', description: 'true when the shape line returns to the first point' },
            shapeLabel: str('Text written inside the shape, or empty'),
            items: {
                type: 'array',
                items: obj({ label: str('Stage or event'), detail: str('One short phrase') }),
                description: 'cycle, flow, timeline: 3-8 stages or events in order; cards: 2-6 kinds, parts or ideas; otherwise empty',
            },
            note: str('cards: the one line to remember, shown across the bottom, or empty'),
        }),
    }),
    factCheck: strArr('Specific facts (names, dates, numbers) the teacher should verify before class'),
};

export const MATERIALS_SCHEMA: Schema = materialsSchema();

/** Slide themes (same ids as src/lib/slides.ts THEMES). */
export const SLIDE_THEME_IDS = ['earth', 'water', 'nature', 'space', 'health', 'math', 'history', 'language', 'tech', 'arts', 'values', 'classic'];
export const SLIDE_LAYOUT_IDS = ['bullets', 'question', 'steps', 'terms', 'truefalse', 'picture', 'example', 'statement'];

/** One part of a session's PowerPoint (all slides of the part's lesson flow phases). */
export const SLIDES_SCHEMA: Schema = obj({
    theme: { type: 'string', enum: SLIDE_THEME_IDS, description: 'The color theme whose topic fits this lesson best' },
    iCan: strArr('Part 1: exactly 3 learner-friendly "I can ..." statements, one per objective (knowledge, skills, values). Part 2: an empty array.'),
    titlePictureSearch: str('Part 1: 2-5 English words to find a real photo for the title slide that makes learners curious about the lesson; an empty string in other parts or when no photo fits'),
    boardPictureSearches: strArr(
        'Part 1: 3 different searches of 2-5 English words, each for a real wide photo of the lesson topic shown behind the slides (e.g., typhoon: "typhoon satellite view", "storm waves hitting seawall", "flooded street heavy rain"); never a diagram, chart, labels or text. Other parts: an empty array.',
    ),
    slides: {
        type: 'array',
        description: 'The slides of this part, in lesson flow order',
        items: obj({
            phase: int('Number of the LESSON FLOW phase in which this slide is shown'),
            layout: { type: 'string', enum: SLIDE_LAYOUT_IDS, description: 'How the slide is laid out' },
            title: str('Slide title, at most 8 words'),
            bullets: strArr('0-5 short lines shown on the slide, each at most 14 words'),
            question: str('question / truefalse: the question or statement shown big (never its answer); example: the problem; otherwise an empty string'),
            answer: str('question / truefalse: the answer, in 1-3 short lines for learners (shown on the NEXT slide); otherwise an empty string'),
            useVisualAid: { type: 'boolean', description: 'true when this slide shows the picture of the Visual Aid' },
            pictureSearch: str('2-5 English words to find a free real photo for this slide, or an empty string'),
            notes: str('Speaker notes, at most 60 words: what the teacher says and does here, and the expected answers'),
        }),
    },
    checkAnswers: strArr('The correct answer of each Quick Check item, in order (empty array when the Quick Check is not in this part)'),
    exitAnswer: str('A model answer to the exit ticket (empty string when the exit ticket is not in this part)'),
});

/** A presentation written from any lesson plan (uploaded) or from the teacher's own request (PanindutAi). */
/** The sessions found in an uploaded lesson plan. */
export const PLAN_SCAN_SCHEMA: Schema = obj({
    isLessonPlan: { type: 'boolean', description: 'false only when the text is clearly not a lesson plan' },
    title: str('The lesson title or topic of the whole plan'),
    subject: str('The learning area, e.g. "Science"'),
    gradeLevel: str('e.g. "Grade 8"'),
    term: str('The quarter or term as written, e.g. "Quarter 2", or ""'),
    week: str('The week as written, or ""'),
    language: { type: 'string', enum: ['English', 'Filipino'] },
    competency: str('The learning competency or competencies, word for word, or ""'),
    code: str('The competency code(s), or ""'),
    sessions: {
        type: 'array',
        items: obj({
            label: str('What the plan calls this session, e.g. "Day 1", "Monday"'),
            title: str('Its topic'),
            objectives: strArr('Its objectives'),
            activity: str('Its main learner activity in short, or ""'),
            minutes: int('Its minutes, 0 if not stated'),
        }),
    },
});

export const FREE_DECK_SCHEMA: Schema = obj({
    title: str('The presentation title (the lesson title, or a fitting title for the request)'),
    subtitle: str('One short line under the title, e.g. "Session 1: Defining and Plotting the PAR Boundary" or the purpose of the presentation'),
    subject: str('The learning area / subject (e.g. "Science"), or "" when it is not a class lesson'),
    gradeLevel: str('The grade level (e.g. "Grade 8"), or ""'),
    term: str('The quarter or term number as written (e.g. "2" for Quarter 2), or ""'),
    titlePictureSearch: str('2-5 English words to find a real photo for the title slide, or ""'),
    boardPictureSearches: strArr('3 different searches of 2-5 English words, each for a real wide photo of the topic shown behind the slides; never a diagram, chart or text'),
    parts: {
        type: 'array',
        description: 'The parts of the presentation in order (for a lesson plan: its own parts, e.g. Preliminary Activities, Review, Motivation, Discussion, Application, Generalization, Evaluation, Assignment; or Elicit, Engage, Explore...)',
        items: obj({
            name: str('The part name, as the plan writes it (short)'),
            minutes: int('Minutes for this part when the plan says so, else 0'),
        }),
    },
    slides: {
        type: 'array',
        description: 'All the slides in order',
        items: obj({
            part: int('Number of the part (1 = the first part) this slide belongs to'),
            layout: { type: 'string', enum: SLIDE_LAYOUT_IDS, description: 'How the slide is laid out' },
            title: str('Slide title, at most 8 words'),
            bullets: strArr('0-5 short lines shown on the slide, each at most 14 words'),
            question: str('question / truefalse: the question or statement shown big (never its answer); example: the problem; otherwise ""'),
            answer: str('question / truefalse: the answer, in 1-3 short lines (shown on the NEXT slide); otherwise ""'),
            pictureSearch: str('2-5 English words to find a free real photo for this slide, or ""'),
            notes: str('Speaker notes, at most 60 words: what the presenter says and does here, and the expected answers'),
        }),
    },
});

/** The differentiated instruction's two learner sheets for one session (support and extension) and the teacher's answer guide. */
export const DIFF_SCHEMA: Schema = obj({
    support: obj({
        title: str('Short title of the support sheet'),
        instructions: strArr('3-5 short, simple steps for the learners'),
        organizerHeaders: strArr('Column headers of the graphic organizer or table (2-4 columns)'),
        organizerRows: {
            type: 'array',
            description: 'Rows of the organizer (at most 6)',
            items: obj({ cells: strArr('One cell per column: text that models the answer, or an empty string for the learners to fill in') }),
        },
        wordBank: strArr('4-10 words or short phrases the learners may use'),
        sentenceStarters: strArr('2-4 sentence starters'),
        tasks: strArr('2-4 short tasks: the main tasks in smaller, guided steps'),
    }),
    extension: obj({
        title: str('Short title of the extension task'),
        task: str('The challenge, in 2-3 sentences'),
        steps: strArr('2-4 steps'),
        questions: strArr('1-3 guide questions that need deeper thinking'),
        output: str('What the learners hand in or present'),
        criteria: strArr('2-4 success criteria'),
    }),
    answerGuide: strArr('For the teacher only: the answers for the empty cells and the tasks of the support sheet, then what a good extension answer includes (3-8 lines)'),
});

export const REVIEW_SCHEMA: Schema = obj({
    fixes: {
        type: 'array',
        description: 'One item per text that must change (empty when everything is right)',
        items: obj({
            id: str('The id of the text, exactly as written in brackets'),
            problem: str('What was wrong, in one short sentence for the teacher'),
            text: str('The full corrected text that replaces the old one'),
        }),
    },
    summary: str('One sentence for the teacher on what was checked and fixed'),
});

// ---------- Interactive group activity (Classroom Quiz) ----------
// Only "type", "prompt", "points" and "explain" are required: each type fills in its own fields.

function some(properties: Record<string, Schema>, required: string[], description?: string): Schema {
    const base: Schema = { type: 'object', properties, required };
    if (description) base.description = description;
    return base;
}
function arr(items: Schema, description?: string): Schema {
    return description ? { type: 'array', items, description } : { type: 'array', items };
}
function bool(description?: string): Schema {
    return description ? { type: 'boolean', description } : { type: 'boolean' };
}

const AXIS = some({ label: str(), unit: str(), min: num(), max: num(), step: num() }, ['label', 'min', 'max', 'step']);

const GAME_ITEM: Schema = some(
    {
        type: { type: 'string', enum: ['slider', 'build', 'place', 'tap', 'diagram', 'sort', 'order', 'match', 'plot', 'mc', 'tf', 'short'] },
        prompt: str('The task, as a direct instruction to the group (at most 30 words)'),
        points: num('Points: 1 per part (card, step, label, pair, point); 2-4 for a slider goal or a build'),
        hint: str('A clue that helps without giving the answer'),
        explain: str('Why the answer is correct (1-2 sentences), shown as feedback'),
        choices: strArr('mc: 3-4 choices'),
        answer: str('mc: the letter of the correct choice; tf: True or False; short: accepted answers separated by |'),
        choiceWhy: strArr('mc: for each choice, why it is right or wrong (same order as the choices)'),
        steps: arr(some({ text: str(), why: str() }, ['text', 'why']), 'order: 3-7 steps in the CORRECT order (the app shuffles them)'),
        groups: strArr('sort: 2-4 group names'),
        cards: arr(some({ text: str(), group: str('exact group name'), emoji: str(), why: str() }, ['text', 'group', 'why']), 'sort: 4-10 cards'),
        pairs: arr(some({ left: str(), right: str(), why: str() }, ['left', 'right', 'why']), 'match: 3-6 pairs'),
        extras: strArr('match: 0-2 extra wrong right-hand cards'),
        scene: some(
            {
                bg: str('Background color, e.g. #f4f7fb or #0b1d3a for space'),
                objects: arr(
                    some(
                        {
                            kind: { type: 'string', enum: ['emoji', 'text', 'circle', 'ring', 'rect', 'line', 'arrow'] },
                            x: num(), y: num(), size: num('emoji/text size'), r: num('circle/ring radius'), w: num(), h: num(), x2: num(), y2: num(),
                            text: str(), emoji: str(), color: str(), label: str('a caption shown under the shape (never the answer)'),
                        },
                        ['kind', 'x', 'y'],
                    ),
                ),
            },
            ['objects'],
            'place/tap: a square picture drawn on a 100 x 100 grid (x right, y down)',
        ),
        zones: arr(some({ name: str('unique name'), x: num(), y: num(), w: num(), h: num() }, ['name', 'x', 'y']), 'place: 2-8 boxes where the cards go (center x, y; size w, h)'),
        tokens: arr(some({ text: str(), emoji: str(), zones: strArr('names of the boxes where this card is correct (none for an extra wrong card)'), why: str() }, ['text', 'zones', 'why']), 'place: the cards to drag'),
        multi: bool('place: true when a box may hold several cards'),
        targets: arr(some({ x: num(), y: num(), r: num() }, ['x', 'y', 'r']), 'tap: the correct spot(s) and how near counts'),
        why: str('tap/build/plot: why the answer is correct'),
        vars: arr(some({ name: str(), symbol: str('short name used in formulas, e.g. d'), unit: str(), min: num(), max: num(), step: num(), value: num('start value') }, ['name', 'symbol', 'min', 'max', 'step', 'value']), 'slider: 1-3 quantities the group changes'),
        outputs: arr(some({ name: str(), symbol: str(), unit: str(), formula: str('using the symbols, e.g. d / t'), decimals: int() }, ['name', 'symbol', 'formula']), 'slider: 1-3 results the app computes'),
        goal: some({ output: str('name of an output'), target: num(), tolerance: num(), text: str('the challenge, e.g. Make the speed 20 m/s') }, ['output', 'target', 'text'], 'slider: a target the group must reach'),
        view: some({ emoji: str(), output: str('name of an output'), mode: { type: 'string', enum: ['move', 'grow', 'fill'] } }, ['emoji', 'output', 'mode'], 'slider: an emoji that moves faster, grows or fills as the output grows'),
        parts: arr(some({ name: str(), symbol: str(), emoji: str(), color: str(), role: { type: 'string', enum: ['core', 'orbit', 'pile'] }, target: int('correct count') }, ['name', 'symbol', 'role', 'target']), 'build: 1-4 kinds of parts'),
        readouts: arr(some({ name: str(), formula: str('using the part symbols'), labels: arr(some({ value: num(), text: str() }, ['value', 'text']), 'optional names for values, e.g. 6 = Carbon') }, ['name', 'formula']), 'build: live results the app shows'),
        max: int('build: most of one part'),
        xAxis: AXIS,
        yAxis: AXIS,
        numberLine: bool('plot: true for a number line (no y axis)'),
        marks: arr(some({ x: num(), y: num(), label: str() }, ['x', 'y']), 'plot: the correct points'),
        line: bool('plot: join the points with a line'),
        map: { type: 'string', enum: ['none', 'geo'], description: 'plot: "geo" for a map of latitude and longitude (real coastlines, pinch to zoom); xAxis = longitude °E, yAxis = latitude °N' },
        join: { type: 'string', enum: ['none', 'path', 'closed'], description: 'plot on a map: join the points in the order plotted as a path (a typhoon track) or a closed shape (the PAR boundary)' },
        table: some({ headers: strArr(), rows: arr(some({ cells: strArr() }, ['cells'])) }, ['headers', 'rows'], 'a data table shown with the task'),
        picture: some({ subject: str('exactly what the photo must show'), search: str('2-4 English search words') }, ['subject', 'search'], 'a real photo shown above the task (the app finds and checks it)'),
        photo: some({ subject: str('exactly what the photo must show, with all the parts visible'), search: str('2-4 English search words') }, ['subject', 'search'], 'place/tap: use a real photo as the picture (the app finds the parts on it); the drawn scene is the backup'),
        tapParts: strArr('tap with a photo: the name(s) of the part(s) that are correct to tap'),
        video: some({ subject: str('what the short clip must show'), search: str('2-4 English search words') }, ['subject', 'search'], 'a short real video clip shown above the task (at most one task)'),
    },
    ['type', 'prompt', 'points', 'explain'],
);

export const GAME_SCHEMA: Schema = obj({
    title: str('A catchy mission name'),
    goal: str('For the teacher: what the groups learn or show (1-2 sentences)'),
    intro: str('What the teacher says to start the activity (2-3 sentences)'),
    minutes: int('Minutes the groups work on the phone'),
    items: arr(GAME_ITEM, '5-8 tasks'),
    reportOut: strArr('Exactly 2 questions the reporters answer after the activity: they make learners explain the big idea the tasks lead to, and never repeat a task'),
    reportAnswers: strArr('The expected answer to each reportOut question, in the same order (1-2 short sentences each, in the words learners can say)'),
});

export const REPORT_ANSWERS_SCHEMA: Schema = obj({
    answers: strArr('The expected answer to each question, in the same order'),
});

export const LOCATE_SCHEMA: Schema = obj({
    parts: {
        type: 'array',
        items: obj({
            name: str('The part name, copied exactly'),
            found: { type: 'boolean', description: 'true only when the part is clearly visible in the photo' },
            x: num('Center of the part: percent of the photo width from the left (0-100)'),
            y: num('Center of the part: percent of the photo height from the top (0-100)'),
        }),
    },
});
