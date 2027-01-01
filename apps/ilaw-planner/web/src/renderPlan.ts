import SEAL from './assets/deped-seal.png?inline';
import { pickedOf } from './lib/picked';
import type { Assessment, DiffSheets, Experiment, GroupActivity, PlanData, PictureRef, SessionMaterials, SessionPlan, Station, StrategyId, TaskStatus, TestItem, TestSection } from './types';
import { mathDeep } from './lib/mathText';
import { mathHtml } from './lib/mathDraw';
import { flowSlideLabels } from './lib/slides';
import { AK } from './lib/activityKit';
import { resultsLine } from './lib/game';
import { tidyPlan } from './lib/questions';
import { STRATEGY_NAME, STRATEGY_NAME_FIL } from './server/strategies';

export const DOC_CSS = `
.ilaw-doc { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; color: #111111; line-height: 1.35; }
.ilaw-doc .lh { text-align: center; font-size: 11pt; margin: 0; }
.ilaw-doc figure.seal { margin: 0 0 4pt 0; text-align: center; }
.ilaw-doc figure.seal img { width: 1.05in; height: auto; border: 0; display: inline-block; }
.ilaw-doc .kicker { text-align: center; font-size: 9pt; color: #444444; margin: 0; }
.ilaw-doc .school { text-align: center; font-size: 11pt; font-weight: bold; margin: 2pt 0 0 0; }
.ilaw-doc h1 { font-size: 15pt; text-align: center; margin: 6pt 0 2pt 0; letter-spacing: 1px; }
.ilaw-doc .subtitle { text-align: center; font-size: 10pt; color: #333333; margin: 0 0 8pt 0; }
.ilaw-doc h2 { font-size: 12pt; margin: 16pt 0 6pt 0; padding: 4pt 8pt; background: #1d3557; color: #ffffff; }
.ilaw-doc h2 .ltr { display: inline-block; background: #f4a259; color: #1d3557; padding: 0 6pt; margin-right: 6pt; }
.ilaw-doc h3 { font-size: 11pt; margin: 12pt 0 4pt 0; color: #1d3557; border-bottom: 1px solid #b8c4d6; padding-bottom: 2pt; }
.ilaw-doc h4 { font-size: 10.5pt; margin: 10pt 0 4pt 0; color: #111111; }
.ilaw-doc .session > h4 { font-size: 11.5pt; color: #1d3557; background: #dde5f0; border-left: 4pt solid #f4a259; padding: 4pt 8pt; margin-top: 14pt; }
.ilaw-doc h1, .ilaw-doc h2, .ilaw-doc h3, .ilaw-doc h4 { font-weight: bold; }
.ilaw-doc p { margin: 3pt 0; }
.ilaw-doc table { width: 100%; border-collapse: collapse; margin: 4pt 0 8pt 0; }
.ilaw-doc th, .ilaw-doc td { border: 1px solid #7d8a9c; padding: 4pt 5pt; vertical-align: top; text-align: left; overflow-wrap: anywhere; }
.ilaw-doc th { background: #eef2f7; font-weight: bold; }
.ilaw-doc th.rowh { width: 22%; }
.ilaw-doc thead th { background: #dde5f0; }
.ilaw-doc ul, .ilaw-doc ol { margin: 2pt 0 2pt 16pt; padding: 0; }
.ilaw-doc ul { list-style: disc outside; }
.ilaw-doc ol { list-style: decimal outside; }
.ilaw-doc li { margin: 1pt 0; }
.ilaw-doc .mx { white-space: nowrap; }
.ilaw-doc .mx svg { display: inline; max-width: none; overflow: visible; margin: 0; }
.ilaw-doc .muted { color: #666666; font-style: italic; }
.ilaw-doc .lbl { font-weight: bold; }
.ilaw-doc .pending { color: #7a5b00; background: #fff6dc; padding: 6pt 8pt; border: 1px dashed #d9a400; margin: 6pt 0; }
.ilaw-doc .failed { color: #8a1c1c; background: #fdecec; padding: 6pt 8pt; border: 1px dashed #c84b4b; margin: 6pt 0; }
.ilaw-doc .session { margin: 8pt 0 12pt 0; }
.ilaw-doc .activity { border: 1px solid #7d8a9c; background: #fbf7ee; padding: 5pt 8pt; margin: 4pt 0 6pt 0; }
.ilaw-doc .gq { margin-top: 3pt; color: #1d3557; }
.ilaw-doc .slide-ref { margin: 3pt 0 0; color: #b45309; }
.ilaw-doc .item { margin: 5pt 0 7pt 0; page-break-inside: avoid; }
.ilaw-doc .choice { margin-left: 18pt; }
.ilaw-doc .stimulus { border: 1px solid #7d8a9c; background: #f7f7f7; padding: 6pt 8pt; margin: 4pt 0 6pt 0; }
.ilaw-doc .page-break { page-break-before: always; }
.ilaw-doc .line { border-bottom: 1px solid #999999; height: 16pt; }
.ilaw-doc .organizer td.blank { height: 30pt; }
.ilaw-doc .word-bank { border: 1px dashed #b45309; border-radius: 4pt; padding: 4pt 8pt; }
.ilaw-doc .learner-head td { border: none; padding: 2pt 0; }
.ilaw-doc .sig td { border: none; padding: 18pt 6pt 0 0; width: 50%; }
.ilaw-doc .note { font-size: 9pt; color: #555555; }
.ilaw-doc .mat-ref { background: #f3f7fb; border-left: 3px solid #1d3557; padding: 3pt 6pt; }
.ilaw-doc .reading p { margin: 4pt 0; text-align: justify; }
.ilaw-doc .verify { background: #fff8e6; border: 1px solid #e0b400; padding: 4pt 8pt; margin: 4pt 0 8pt 0; }
.ilaw-doc figure.pic { margin: 6pt 0 8pt 0; text-align: center; page-break-inside: avoid; break-inside: avoid; }
.ilaw-doc figure.pic img { max-width: 100%; max-height: 9cm; border: 1px solid #c9cfd8; }
.ilaw-doc figure.answer-grid img { max-height: 21cm; border: 0; }
.ilaw-doc figure.pic figcaption { font-size: 9pt; color: #333333; margin-top: 3pt; text-align: center; }
.ilaw-doc figure.pic .credit { font-size: 8pt; color: #666666; word-break: break-all; }
`;

type Labels = Record<string, string>;

const EN: Labels = {
    kicker: 'Department of Education',
    docTitle: 'ILAW LESSON PLAN',
    lessonTitle: 'Lesson Title',
    learningArea: 'Learning Area',
    grade: 'Grade Level & Section',
    teacher: 'Name of Teacher',
    sessions: 'No. of Sessions',
    of: 'of',
    termWeek: 'Term/Quarter & Week',
    dates: 'Date(s)',
    references: 'References',
    aiUse: 'Declaration of AI Use',
    partI: 'Intentions',
    partL: 'Learning Experience',
    partA: 'Assessing Learning',
    partW: 'Ways Forward',
    intention: 'Intention',
    contentStd: 'Content Standard',
    perfStd: 'Performance Standard',
    competency: 'Learning Competency',
    scope: 'Scope (per Budget of Work)',
    inScope: 'Covered in this plan',
    outScope: 'Not yet (later competencies)',
    objectives: 'Learning Objectives',
    objShort: 'Objectives',
    bowPacing: 'BoW pacing',
    dayOf: 'Day {a} of {n}',
    bowActivity: 'BoW suggested activity',
    strategies: 'Teaching strategies',
    phaseWord: 'phase',
    phasesWord: 'phases',
    localMaterials: 'Local materials',
    localFrom: 'from',
    experiment: 'Experiment',
    expQuestion: 'Question',
    expPrediction: 'My prediction',
    expMaterials: 'Materials (per group)',
    expSafety: 'Safety reminders',
    expProcedure: 'Procedure',
    expObserve: 'Observe and record',
    expGuide: 'Guide questions',
    expConclusion: 'Experiment: expected results and conclusion',
    stationsTitle: 'Learning Stations',
    rotation: 'How the groups rotate',
    stationCol: 'Station',
    stationTask: 'Task and instructions',
    stationOutput: 'Output',
    generalization: 'Expected generalization (learners state it before the teacher confirms it)',
    ruleFirst: 'Rule the teacher states first',
    ptTitle: 'Performance Task (beyond the sessions)',
    ptNote: 'Done outside class time, at home or in free time. It does not use any of the sessions above.',
    ptCompetency: 'Competency',
    ptTask: 'Task',
    ptOutput: 'Output',
    ptGrouping: 'Grouping',
    ptMaterials: 'Materials',
    ptSteps: 'Steps for learners',
    ptGiven: 'Given',
    ptDue: 'Due',
    ptGivenAt: 'End of Session {n} (2-3 minutes to explain the task and the rubric)',
    ptGivenEarlier: 'In the earlier part of this competency',
    ptDueAfter: 'After Session {n}',
    ptDueNext: 'After the next part of this competency',
    ptRubric: 'Scoring rubric',
    ptCriterion: 'Criterion',
    pt4: '4 – Excellent',
    pt3: '3 – Good',
    pt2: '2 – Fair',
    pt1: '1 – Needs improvement',
    ptFromBow: 'As written in the BoW',
    ptPending: 'Writing the performance task...',
    ptFailed: 'The performance task could not be written. Use "Retry failed parts" above.',
    objK: 'Knowledge',
    objS: 'Skills',
    objA: 'Affective',
    learnerContext: 'Learner Context',
    strengths: 'Strengths and Prior Knowledge',
    interests: 'Interests and Engagement Hooks',
    barriers: 'Possible Barriers to Learning',
    accommodations: 'Accommodations and Support',
    preLesson: 'A. Pre-Lesson',
    flow: 'B. Lesson Flow',
    session: 'Session',
    minutes: 'minutes',
    materials: 'Materials',
    mainActivity: 'Main Activity',
    grouping: 'Grouping',
    expectedOutput: 'Expected output',
    activityAnswers: 'Answers (for the teacher)',
    phase: 'Phase & Time',
    teacherInstr: 'Teacher Instructions',
    studentActions: 'Student Actions & Expected Responses',
    guidingQ: 'Guiding questions',
    examples: 'Contextualized Examples',
    differentiation: 'Differentiated Instruction',
    support: 'Needs support',
    onLevel: 'On level',
    advanced: 'Advanced',
    synthesis: 'Synthesis and Reflection',
    closing: 'Closing discussion',
    exitTicket: 'Exit ticket',
    realLife: 'Real-life connection',
    resources: 'C. Learning Resources',
    primary: 'Primary Materials',
    emergency: 'Emergency Alternatives',
    integration: 'D. Opportunities for Integration and Contextualization',
    otherAreas: 'Other Learning Areas',
    special: 'Special Topics / Career Awareness',
    values: 'Values Integration',
    tech: 'Technology (Future Integration)',
    formative: 'Formative Assessment',
    description: 'Description',
    tasks: 'Sample Tasks / Questions',
    administration: 'Administration',
    useResults: 'How Results Are Used',
    scoring: 'Rubric / Scoring Guide',
    accom: 'Accommodation for Diverse Learners',
    endTest: 'End-of-Lesson Assessment',
    regular: 'Regular Test',
    pisa: 'PISA-Style Test',
    tos: 'Table of Specifications',
    objective: 'Objective',
    itemNos: 'Item No.',
    noItems: 'No. of Items',
    level: 'Level / Process',
    total: 'Total',
    answerKey: 'Answer Key and Scoring Guide',
    name: 'Name',
    gradeSection: 'Grade & Section',
    date: 'Date',
    score: 'Score',
    time: 'Time',
    columnA: 'Column A',
    columnB: 'Column B',
    statement: 'Statement',
    extended: 'Extended Learning Opportunities',
    homework: 'Homework / Take-home Task',
    enrichment: 'Enrichment',
    remediation: 'Remediation',
    family: 'Family Engagement',
    reflections: 'Reflections (accomplish after each session)',
    after: 'After Session',
    game: 'Group activity on phones (Classroom Quiz)',
    gameMain: 'main activity',
    gameCheck: 'formative check',
    gameTasks: 'tasks',
    gameGroups: '4-6 groups, one phone each',
    gameAnswer: 'Answer',
    gameReport: 'Report-out',
    gameNote: 'Send it to Classroom Quiz and print its paper version and role cards from the Group activity panel.',
    gameResults: 'Group activity results',
    reflectPrompt: 'Learners who reached the objectives: ____ / ____. What worked? What will I adjust? Who needs remediation?',
    notes: 'Notes to Share with Co-teachers, Parents, or School Leaders',
    coach: 'Instructional Coach Support Request',
    preparedBy: 'Prepared by',
    checkedBy: 'Checked / Reviewed by',
    teacherRole: 'Teacher',
    headRole: 'School Head / Master Teacher',
    headName: 'School Head',
    generating: 'Generating',
    failed: 'could not be generated. Use "Retry failed parts" above.',
    week: 'Week',
    answer: 'Answer',
    testNote: "The learner's copy and the answer key follow on separate pages.",
    appendix: 'Appendix: Learning and Instructional Materials',
    appendixNote: 'Made for this plan, so no textbook or other source is needed. The reading and activity sheet pages can be printed with "Print learner materials" or written on the board.',
    material: 'Material',
    matRef: 'Learning materials',
    seeAppendix: 'see Appendix',
    matTeacher: "Teacher's Content Notes",
    keyConcepts: 'Key concepts',
    workedExamples: 'Worked examples',
    misconceptions: 'Common misconceptions',
    matReading: "Learner's Reading",
    keyTerms: 'Key terms',
    checkQ: 'Check your understanding',
    matActivity: 'Activity Sheet',
    instructions: 'Instructions',
    tasksL: 'Answer these',
    answerKeyAct: 'Answer Key',
    expectedAnswer: 'Expected answer',
    matVisual: 'Board / Manila Paper Visual',
    matSupport: 'Support Sheet',
    matExtension: 'Extension Task',
    wordBank: 'Word bank',
    starters: 'Sentence starters',
    steps: 'Steps',
    guideQ: 'Think about',
    output: 'What to hand in',
    criteria: 'Success criteria',
    answerGuide: 'Answer guide',
    figure: 'Figure',
    picPending: 'Finding a picture of',
    picNone: 'No free photo was found online. Draw it from the description below, or add your own picture with the Pictures button above the plan:',
    picTeacher: 'Picture added by the teacher.',
    picPhoto: 'Photo',
    viaCommons: 'via Wikimedia Commons',
    viaOpenverse: 'via Openverse',
    viaPixabay: 'via Pixabay',
    viaPexels: 'via Pexels',
    picDiagram: 'Diagram drawn by the app from the plan\'s data. Check the values before using it.',
    picAi: 'AI-generated illustration, not a photograph. Check that it is accurate before using it.',
    wordCards: 'Word cards',
    factCheck: 'Verify before class',
    groupLbl: 'Group',
};

const FIL: Labels = {
    ...EN,
    kicker: 'Kagawaran ng Edukasyon',
    docTitle: 'BANGHAY-ARALIN (ILAW)',
    lessonTitle: 'Pamagat ng Aralin',
    learningArea: 'Asignatura',
    grade: 'Baitang at Seksiyon',
    teacher: 'Pangalan ng Guro',
    sessions: 'Bilang ng Sesyon',
    of: 'sa',
    termWeek: 'Termino/Markahan at Linggo',
    dates: 'Petsa',
    references: 'Sanggunian',
    aiUse: 'Deklarasyon ng Paggamit ng AI',
    partI: 'Intentions (Mga Layunin)',
    partL: 'Learning Experience (Karanasan sa Pagkatuto)',
    partA: 'Assessing Learning (Pagtataya ng Pagkatuto)',
    partW: 'Ways Forward (Mga Susunod na Hakbang)',
    intention: 'Intensiyon ng Aralin',
    contentStd: 'Pamantayang Pangnilalaman',
    perfStd: 'Pamantayan sa Pagganap',
    competency: 'Kasanayang Pampagkatuto',
    scope: 'Saklaw (batay sa Budget of Work)',
    inScope: 'Saklaw ng planong ito',
    outScope: 'Hindi pa sakop (susunod na kasanayan)',
    objectives: 'Mga Layunin sa Pagkatuto',
    bowPacing: 'Pacing ayon sa BoW',
    dayOf: 'Araw {a} sa {n}',
    bowActivity: 'Mungkahing gawain mula sa BoW',
    strategies: 'Mga estratehiya sa pagtuturo',
    phaseWord: 'bahagi',
    phasesWord: 'bahagi',
    localMaterials: 'Mga lokal na kagamitan',
    localFrom: 'mula sa',
    experiment: 'Eksperimento',
    expQuestion: 'Tanong',
    expPrediction: 'Aking hula',
    expMaterials: 'Kagamitan (bawat pangkat)',
    expSafety: 'Paalala sa kaligtasan',
    expProcedure: 'Pamamaraan',
    expObserve: 'Obserbahan at itala',
    expGuide: 'Gabay na tanong',
    expConclusion: 'Eksperimento: inaasahang resulta at konklusyon',
    stationsTitle: 'Learning Stations',
    rotation: 'Paano lilipat ang mga pangkat',
    stationCol: 'Istasyon',
    stationTask: 'Gawain at panuto',
    stationOutput: 'Awtput',
    generalization: 'Inaasahang paglalahat (mga mag-aaral ang bubuo bago ito kumpirmahin ng guro)',
    ruleFirst: 'Tuntuning unang ilalahad ng guro',
    ptTitle: 'Gawaing Pagganap (labas sa mga sesyon)',
    ptNote: 'Gagawin sa labas ng oras ng klase, sa bahay o sa bakanteng oras. Hindi nito ginagamit ang alinmang sesyon sa itaas.',
    ptCompetency: 'Kasanayang Pampagkatuto',
    ptTask: 'Gawain',
    ptOutput: 'Awtput',
    ptGrouping: 'Pangkatan',
    ptMaterials: 'Kagamitan',
    ptSteps: 'Mga hakbang para sa mag-aaral',
    ptGiven: 'Ibibigay',
    ptDue: 'Ipapasa',
    ptGivenAt: 'Sa dulo ng Sesyon {n} (2-3 minuto para ipaliwanag ang gawain at rubrik)',
    ptGivenEarlier: 'Sa naunang bahagi ng kasanayang ito',
    ptDueAfter: 'Pagkatapos ng Sesyon {n}',
    ptDueNext: 'Pagkatapos ng susunod na bahagi ng kasanayang ito',
    ptRubric: 'Rubrik sa pagmamarka',
    ptCriterion: 'Pamantayan',
    pt4: '4 – Napakahusay',
    pt3: '3 – Mahusay',
    pt2: '2 – Katamtaman',
    pt1: '1 – Kailangan pang paunlarin',
    ptFromBow: 'Ayon sa BoW',
    ptPending: 'Isinusulat ang gawaing pagganap...',
    ptFailed: 'Hindi naisulat ang gawaing pagganap. Pindutin ang "Retry failed parts" sa itaas.',
    objK: 'Kaalaman',
    objS: 'Kasanayan',
    objA: 'Pagpapahalaga',
    objShort: 'Mga Layunin',
    learnerContext: 'Konteksto ng mga Mag-aaral',
    strengths: 'Kalakasan at Dating Kaalaman',
    interests: 'Interes at Panghikayat',
    barriers: 'Posibleng Hadlang sa Pagkatuto',
    accommodations: 'Akomodasyon at Suporta',
    preLesson: 'A. Paghahanda Bago ang Aralin',
    flow: 'B. Daloy ng Aralin',
    session: 'Sesyon',
    minutes: 'minuto',
    materials: 'Kagamitan',
    mainActivity: 'Pangunahing Gawain',
    grouping: 'Pagpapangkat',
    expectedOutput: 'Inaasahang awtput',
    activityAnswers: 'Mga sagot (para sa guro)',
    phase: 'Bahagi at Oras',
    teacherInstr: 'Gawain ng Guro',
    studentActions: 'Gawain ng Mag-aaral at Inaasahang Sagot',
    guidingQ: 'Gabay na tanong',
    examples: 'Kontekstuwalisadong Halimbawa',
    differentiation: 'Pinag-ibang Pagtuturo',
    support: 'Nangangailangan ng suporta',
    onLevel: 'Nasa antas',
    advanced: 'Abante',
    synthesis: 'Paglalagom at Pagninilay',
    closing: 'Pangwakas na talakayan',
    realLife: 'Ugnayan sa tunay na buhay',
    resources: 'C. Kagamitang Panturo',
    primary: 'Pangunahing Kagamitan',
    emergency: 'Alternatibo sa Emerhensiya',
    integration: 'D. Mga Pagkakataon sa Integrasyon at Kontekstuwalisasyon',
    otherAreas: 'Ibang Asignatura',
    special: 'Espesyal na Paksa / Kamalayan sa Karera',
    values: 'Integrasyon ng Pagpapahalaga',
    tech: 'Teknolohiya (Integrasyon sa Hinaharap)',
    formative: 'Formatibong Pagtataya',
    description: 'Paglalarawan',
    tasks: 'Halimbawang Gawain / Tanong',
    administration: 'Pangangasiwa',
    useResults: 'Paggamit ng Resulta',
    scoring: 'Rubrik / Gabay sa Pagmamarka',
    accom: 'Akomodasyon para sa Iba-ibang Mag-aaral',
    endTest: 'Pangwakas na Pagtataya',
    regular: 'Karaniwang Pagsusulit',
    pisa: 'Pagsusulit na Istilong PISA',
    tos: 'Talahanayan ng Ispesipikasyon',
    objective: 'Layunin',
    itemNos: 'Bilang ng Aytem',
    noItems: 'Dami ng Aytem',
    level: 'Antas / Proseso',
    total: 'Kabuuan',
    answerKey: 'Susi sa Pagwawasto at Gabay sa Pagmamarka',
    name: 'Pangalan',
    gradeSection: 'Baitang at Seksiyon',
    date: 'Petsa',
    score: 'Iskor',
    time: 'Oras',
    columnA: 'Hanay A',
    columnB: 'Hanay B',
    statement: 'Pahayag',
    extended: 'Pinalawak na Pagkatuto',
    homework: 'Takdang-Aralin / Gawaing Pantahanan',
    enrichment: 'Pagpapayaman',
    remediation: 'Remediation',
    family: 'Pakikilahok ng Pamilya',
    reflections: 'Pagninilay ng Guro (sagutan pagkatapos ng bawat sesyon)',
    after: 'Pagkatapos ng Sesyon',
    game: 'Pangkatang gawain sa telepono (Classroom Quiz)',
    gameMain: 'pangunahing gawain',
    gameCheck: 'formative na pagtataya',
    gameTasks: 'gawain',
    gameGroups: '4-6 na pangkat, isang telepono bawat pangkat',
    gameAnswer: 'Sagot',
    gameReport: 'Pag-uulat',
    gameNote: 'Ipadala ito sa Classroom Quiz at i-print ang papel na bersiyon at role cards mula sa Group activity panel.',
    gameResults: 'Resulta ng pangkatang gawain',
    reflectPrompt: 'Bilang ng nakaabot sa layunin: ____ / ____. Ano ang naging epektibo? Ano ang aayusin ko? Sino ang kailangan ng remediation?',
    notes: 'Tala para sa Kapwa Guro, Magulang, o Pinuno ng Paaralan',
    coach: 'Kahilingan ng Suporta mula sa Instructional Coach',
    preparedBy: 'Inihanda ni',
    checkedBy: 'Sinuri ni',
    teacherRole: 'Guro',
    headRole: 'Punong-guro / Master Teacher',
    headName: 'Punong-guro',
    generating: 'Ginagawa ang',
    failed: 'ay hindi nagawa. Pindutin ang "Retry failed parts" sa itaas.',
    week: 'Linggo',
    answer: 'Sagot',
    testNote: 'Ang kopya ng mag-aaral at ang susi sa pagwawasto ay nasa magkahiwalay na pahina.',
    appendix: 'Apendiks: Mga Kagamitan sa Pagkatuto at Pagtuturo',
    appendixNote: 'Ginawa para sa planong ito kaya hindi na kailangan ng aklat o ibang sanggunian. Maaaring i-print ang babasahin at activity sheet gamit ang "Print learner materials" o isulat sa pisara.',
    material: 'Kagamitan',
    matRef: 'Kagamitan sa pagkatuto',
    seeAppendix: 'tingnan ang Apendiks',
    matTeacher: 'Tala ng Guro sa Nilalaman',
    keyConcepts: 'Mahahalagang konsepto',
    workedExamples: 'Halimbawang solusyon o sagot',
    misconceptions: 'Karaniwang maling akala',
    matReading: 'Babasahin ng Mag-aaral',
    keyTerms: 'Mahahalagang salita',
    checkQ: 'Suriin ang iyong pag-unawa',
    matActivity: 'Gawain (Activity Sheet)',
    instructions: 'Panuto',
    tasksL: 'Sagutin',
    answerKeyAct: 'Susi sa Pagwawasto',
    expectedAnswer: 'Inaasahang sagot',
    matVisual: 'Biswal sa Pisara / Manila Paper',
    matSupport: 'Gabay na Gawain (Support Sheet)',
    matExtension: 'Karagdagang Hamon (Extension Task)',
    wordBank: 'Mga salitang magagamit',
    starters: 'Simula ng pangungusap',
    steps: 'Mga hakbang',
    guideQ: 'Pag-isipan',
    output: 'Ipapasa',
    criteria: 'Pamantayan',
    answerGuide: 'Gabay sa pagwawasto',
    figure: 'Larawan',
    picPending: 'Naghahanap ng larawan ng',
    picNone: 'Walang nakitang libreng larawan online. Iguhit ito batay sa paglalarawan sa ibaba, o magdagdag ng sariling larawan gamit ang Pictures button sa itaas ng plano:',
    picTeacher: 'Larawang idinagdag ng guro.',
    picPhoto: 'Larawan',
    viaCommons: 'mula sa Wikimedia Commons',
    viaOpenverse: 'mula sa Openverse',
    viaPixabay: 'mula sa Pixabay',
    viaPexels: 'mula sa Pexels',
    picDiagram: 'Diagram na iginuhit ng app mula sa datos ng plano. Suriin muna ang mga halaga bago gamitin.',
    picAi: 'Ilustrasyong gawa ng AI, hindi tunay na litrato. Suriin muna kung tama bago gamitin.',
    wordCards: 'Word cards',
    factCheck: 'Suriin bago magklase',
    groupLbl: 'Pangkat',
};

// ---------- tiny HTML helpers ----------

export const esc = (v: unknown): string =>
    String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const txt = (v: unknown): string => esc(v).replace(/\n/g, '<br>');

const dash = '<span class="muted">&mdash;</span>';

function list(items: string[] | undefined, ordered = false): string {
    const arr = (items || []).filter((x) => String(x || '').trim());
    if (!arr.length) return dash;
    const tag = ordered ? 'ol' : 'ul';
    return '<' + tag + '>' + arr.map((i) => '<li>' + txt(i) + '</li>').join('') + '</' + tag + '>';
}

/** An exit ticket as a numbered list ("Tasks: 1. ... 2. ... 3. ..." comes as one run of text). */
export function exitItems(v: string): string[] {
    const t = v.replace(/^\s*(?:exit ticket|tasks?|questions?|items?)\b[^:\n]{0,20}:\s*/i, '').replace(/^\s*(?:tasks?|questions?)\s*:\s*/i, '').trim();
    const out: string[] = [];
    let rest = t;
    for (let n = 1; n <= 8; n++) {
        const at = rest.search(new RegExp((n === 1 ? '^' : '(?:^|\\s)') + n + '[.)]\\s'));
        if (at < 0) break;
        if (n > 1) out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).replace(/^\s*\d[.)]\s+/, '');
    }
    if (out.length) out.push(rest.trim());
    return out.every(Boolean) ? out : [];
}
function exitTicket(v: string): string {
    const items = exitItems(v || '');
    return items.length > 1 ? list(items, true) : '';
}

const val = (v: string | undefined): string => (v && v.trim() ? txt(v) : dash);

/** Objectives with their domain (Knowledge / Skills / Affective) in bold; older plans show a plain list. */
function objList(s: { objectives: string[]; domains?: string[] }, L: Labels): string {
    const doms = s.domains;
    if (!doms || !doms.length) return list(s.objectives);
    const name: Record<string, string> = { K: L.objK, S: L.objS, A: L.objA };
    const items = s.objectives
        .map((o, i) => ({ text: String(o || '').trim(), label: name[doms[i]] || '' }))
        .filter((x) => x.text);
    if (!items.length) return dash;
    return '<ul>' + items.map((x) => '<li>' + (x.label ? '<b>' + esc(x.label) + ':</b> ' : '') + txt(x.text) + '</li>').join('') + '</ul>';
}

function row(label: string, content: string, colspan = 1): string {
    return '<tr><th class="rowh">' + esc(label) + '</th><td' + (colspan > 1 ? ' colspan="' + colspan + '"' : '') + '>' + content + '</td></tr>';
}

const LETTERS = 'ABCDEFGHIJKLMNOP';

// ---------- sections ----------

function headerTable(d: PlanData, L: Labels, total: number): string {
    const f = d.form;
    const ks = d.frame.sessions.map((x) => x.session);
    const n = total > ks.length ? ks.length + ' ' + L.of + ' ' + total + ': ' + L.session + ' ' + ks.join(', ') : String(total);
    const termWeek = [f.term, f.week ? L.week + ' ' + f.week : ''].filter(Boolean).join(', ');
    const gradeSec = [f.gradeLevel, f.section].filter(Boolean).join(' - ');
    const refs = d.frame.references.length ? d.frame.references : f.references ? [f.references] : [];
    return (
        '<table>' +
        row(L.lessonTitle, '<b>' + esc(d.frame.lessonTitle) + '</b>', 3) +
        '<tr><th class="rowh">' + L.learningArea + '</th><td>' + val(f.learningArea) + '</td><th class="rowh">' + L.grade + '</th><td>' + val(gradeSec) + '</td></tr>' +
        '<tr><th class="rowh">' + L.teacher + '</th><td>' + val(f.teacher) + '</td><th class="rowh">' + L.sessions + '</th><td>' + n + ' (' + f.minutes + ' ' + L.minutes + ' each)</td></tr>' +
        '<tr><th class="rowh">' + L.termWeek + '</th><td>' + val(termWeek) + '</td><th class="rowh">' + L.dates + '</th><td>' + val(f.dates) + '</td></tr>' +
        row(L.references, list(refs), 3) +
        row(L.aiUse, val(f.aiDeclaration), 3) +
        '</table>'
    );
}

function intentions(d: PlanData, L: Labels): string {
    const fr = d.frame;
    const n = fr.sessions.length;
    const cols = n <= 3 ? n : 1;
    const comp = esc(fr.learningCompetency) + (fr.competencyCode ? ' <b>(' + esc(fr.competencyCode) + ')</b>' : '');
    let objectives: string;
    if (cols > 1) {
        objectives =
            '<tr><th class="rowh">' + L.objectives + '</th>' +
            fr.sessions
                .map((s) => '<td><b>' + L.session + ' ' + s.session + ':</b> ' + esc(s.focus) + objList(s, L) + '</td>')
                .join('') +
            '</tr>';
    } else {
        objectives = row(
            L.objectives,
            fr.sessions
                .map((s) => '<p><b>' + L.session + ' ' + s.session + ':</b> ' + esc(s.focus) + '</p>' + objList(s, L))
                .join(''),
        );
    }
    const scope =
        fr.scopeIn.length || fr.scopeOut.length
            ? row(
                L.scope,
                '<p class="lbl">' + L.inScope + ':</p>' + list(fr.scopeIn) + '<p class="lbl">' + L.outScope + ':</p>' + list(fr.scopeOut),
                cols,
            )
            : '';
    const lc = fr.learnerContext;
    const learner =
        '<p><span class="lbl">' + L.strengths + ':</span> ' + val(lc.strengths) + '</p>' +
        '<p><span class="lbl">' + L.interests + ':</span> ' + val(lc.interests) + '</p>' +
        '<p><span class="lbl">' + L.barriers + ':</span> ' + val(lc.barriers) + '</p>' +
        '<p><span class="lbl">' + L.accommodations + ':</span> ' + val(lc.accommodations) + '</p>';
    return (
        '<h2><span class="ltr">I</span>' + L.partI + '</h2>' +
        '<table>' +
        row(L.intention, val(fr.intention), cols) +
        row(L.contentStd, val(fr.contentStandard), cols) +
        row(L.perfStd, val(fr.performanceStandard), cols) +
        row(L.competency, comp, cols) +
        scope +
        objectives +
        row(L.learnerContext, learner, cols) +
        '</table>'
    );
}

/** "BoW pacing: M8ES-IIg-3 - Day 6 of 7" when the plan teaches several competencies or part of one. */
function pacingLine(d: PlanData, k: number, L: Labels): string {
    const sc = d.bow && d.bow.schedule ? d.bow.schedule : null;
    if (!sc || !sc.length) return '';
    const partial = sc.some((x) => x.fromDay > 1 || x.toDay < x.totalDays);
    if (sc.length < 2 && !partial) return '';
    const seg = sc.find((x) => k >= x.fromSession && k <= x.toSession);
    if (!seg) return '';
    const day = seg.fromDay + (k - seg.fromSession);
    const name = seg.code || (seg.competency.length > 90 ? seg.competency.slice(0, 87) + '...' : seg.competency);
    return (
        '<p class="muted"><span class="lbl">' + L.bowPacing + ':</span> ' + esc(name) + ' &mdash; ' +
        esc(L.dayOf.replace('{a}', String(day)).replace('{n}', String(seg.totalDays))) + '</p>'
    );
}

function sessionBlock(d: PlanData, k: number, L: Labels, status: TaskStatus | undefined): string {
    const fs = d.frame.sessions.find((x) => x.session === k);
    const head =
        '<h4>' + L.session + ' ' + k + ': ' + esc(fs ? fs.focus : '') + ' <span class="muted">(' + d.form.minutes + ' ' + L.minutes + ')</span></h4>';
    const pacing =
        pacingLine(d, k, L) +
        (fs && fs.bowActivity ? '<p class="muted"><span class="lbl">' + L.bowActivity + ':</span> ' + esc(fs.bowActivity) + '</p>' : '');
    const sp: SessionPlan | null = d.sessions[k - 1] || null;
    if (!sp) {
        const cls = status === 'error' ? 'failed' : 'pending';
        const msg = status === 'error' ? L.session + ' ' + k + ' ' + L.failed : L.generating + ' ' + L.session + ' ' + k + '...';
        return '<div class="session">' + head + pacing + '<div class="' + cls + '">' + esc(msg) + '</div></div>';
    }
    const objectives = fs && fs.objectives.some((o) => o && o.trim()) ? '<p><span class="lbl">' + L.objShort + ':</span></p>' + objList(fs, L) : '';
    const strategies = strategiesBlock(d, fs ? fs.strategies || [] : [], sp, L);
    const ma = sp.mainActivity;
    const activity = ma.title || ma.procedure.length
        ? '<div class="activity"><p><span class="lbl">' + L.mainActivity + ': ' + esc(ma.title) + '</span>' +
        (ma.grouping ? ' <span class="muted">(' + L.grouping + ': ' + esc(ma.grouping) + ')</span>' : '') + '</p>' +
        list(ma.procedure, true) +
        (ma.resource && (ma.resource.rows.length || ma.resource.texts.length)
            ? '<p><b>' + txt(ma.resource.title || ma.title) + '</b></p>' +
              (ma.resource.rows.length ? '<table><tr>' + ma.resource.headers.map((h) => '<th>' + txt(h) + '</th>').join('') + '</tr>' + ma.resource.rows.map((r) => '<tr>' + r.map((c) => '<td>' + txt(c) + '</td>').join('') + '</tr>').join('') + '</table>' : '') +
              (ma.resource.texts.length ? list_(ma.resource.texts, !ma.resource.texts.some((t) => /^(?:card|text|passage|problem|kard|teksto)\s*[A-Z0-9]+\b/i.test(t))) : '')
            : '') +
        (ma.resource && ma.resource.answers.length ? '<p><span class="lbl">' + L.activityAnswers + ':</span></p>' + list_(ma.resource.answers, false) : '') +
        (ma.expectedOutput ? '<p><span class="lbl">' + L.expectedOutput + ':</span> ' + txt(ma.expectedOutput) + '</p>' : '') +
        '</div>'
        : '';
    // "(Slide n)": the slides of this phase in the session's PowerPoint.
    const slideRefs = flowSlideLabels(d, k);
    const flowRows = sp.flow
        .map((p, i) => {
            const q = p.questions.length ? '<div class="gq"><span class="lbl">' + L.guidingQ + ':</span>' + list(p.questions) + '</div>' : '';
            const ref = slideRefs[i] ? '<p class="slide-ref"><b>' + esc(slideRefs[i]) + '</b></p>' : '';
            return '<tr><td><b>' + esc(p.phase) + '</b><br>' + p.minutes + ' min</td><td>' + list(p.teacher) + q + ref + '</td><td>' + list(p.students) + '</td></tr>';
        })
        .join('');
    const total = sp.flow.reduce((a, p) => a + p.minutes, 0);
    const flowTable =
        '<table><thead><tr><th style="width:17%">' + L.phase + '</th><th style="width:45%">' + L.teacherInstr + '</th><th>' + L.studentActions + '</th></tr></thead><tbody>' +
        flowRows +
        '<tr><td colspan="3" class="note">' + L.total + ': ' + total + ' ' + L.minutes + '</td></tr>' +
        '</tbody></table>';
    const df = sp.differentiation;
    const sy = sp.synthesis;
    const mats = d.materials ? d.materials[k - 1] : null;
    // The support and extension sheets (kE, kF) are no longer part of the IMs, even in plans saved with them.
    const dfs = null as DiffSheets | null;
    const extra =
        '<table>' +
        row(L.examples, list(sp.examples)) +
        row(
            L.differentiation,
            '<p><span class="lbl">' + L.support + ':</span> ' + val(df.support) + (dfs ? ' <i>(' + L.material + ' ' + k + 'E: ' + L.matSupport + ')</i>' : '') + '</p>' +
            '<p><span class="lbl">' + L.onLevel + ':</span> ' + val(df.onLevel) + (dfs && mats ? ' <i>(' + L.material + ' ' + k + 'C: ' + L.matActivity + ')</i>' : '') + '</p>' +
            '<p><span class="lbl">' + L.advanced + ':</span> ' + val(df.advanced) + (dfs ? ' <i>(' + L.material + ' ' + k + 'F: ' + L.matExtension + ')</i>' : '') + '</p>',
        ) +
        row(
            L.synthesis,
            '<p><span class="lbl">' + L.closing + ':</span> ' + val(sy.closing) + '</p>' +
            (exitTicket(sy.exitTicket) ? '<p><span class="lbl">' + L.exitTicket + ':</span></p>' + exitTicket(sy.exitTicket) : '<p><span class="lbl">' + L.exitTicket + ':</span> ' + val(sy.exitTicket) + '</p>') +
            '<p><span class="lbl">' + L.realLife + ':</span> ' + val(sy.realLife) + '</p>',
        ) +
        '</table>';
    const matRef = mats
        ? '<p class="mat-ref"><span class="lbl">' + L.matRef + ' (' + L.seeAppendix + '):</span> ' +
        esc(
            k + 'A ' + L.matTeacher + '; ' + k + 'B ' + L.matReading + ' "' + mats.reading.title + '"; ' + k + 'C ' + L.matActivity + ' "' + (mainGameOf(d, k) ? mainGameOf(d, k)!.title : mats.activitySheet.title) + '"; ' + k + 'D ' + L.matVisual + ' "' + mats.visualAid.title + '"' +
            (dfs ? '; ' + k + 'E ' + L.matSupport + ' "' + dfs.support.title + '"; ' + k + 'F ' + L.matExtension + ' "' + dfs.extension.title + '"' : ''),
        ) +
        '</p>'
        : '';
    const g = d.games ? d.games[k - 1] : null;
    const game = g
        ? '<div class="activity"><p><span class="lbl">👥 ' + L.game + ': ' + esc(g.title) + '</span> <span class="muted">(' +
        (g.use === 'main' ? L.gameMain : L.gameCheck) + ' · ' + g.items.length + ' ' + L.gameTasks + ' · ' + g.minutes + ' ' + L.minutes + ' · ' + L.gameGroups + ')</span></p>' +
        (g.goal ? '<p>' + esc(g.goal) + '</p>' : '') +
        '<ol>' + g.items.map((it) => '<li>[' + esc((AK.TYPES[it.type] || { name: it.type }).name) + (it.media ? (it.media.kind === 'video' ? ' 🎬' : ' 📷') : '') + (it.scene && (it.scene as { image?: string }).image ? ' 🖼' : '') + '] ' + esc(it.text) + '<br><span class="muted">' + L.gameAnswer + ': ' + esc(AK.answerText(it)) + '</span></li>').join('') + '</ol>' +
        (g.reportOut.length ? '<p><span class="lbl">' + L.gameReport + ':</span></p>' + reportList(g, L) : '') +
        '<p class="note">' + L.gameNote + '</p></div>'
        : '';
    return (
        '<div class="session">' + head + pacing + objectives + strategies + matRef +
        '<p><span class="lbl">' + L.materials + ':</span> ' + (sp.materials.length ? esc(sp.materials.join('; ')) : dash) + '</p>' +
        localMaterialsLine(mats, L) +
        activity + game + flowTable + extra +
        '</div>'
    );
}

/** The teacher's strategies in this session and how each is used (with its phases). */
function strategiesBlock(d: PlanData, ids: StrategyId[], sp: SessionPlan, L: Labels): string {
    if (!ids.length) return '';
    const names = d.form.language === 'Filipino' ? STRATEGY_NAME_FIL : STRATEGY_NAME;
    const use = sp.strategyUse || [];
    const how = ids
        .map((id) => {
            const u = use.find((x) => x.strategy === id);
            if (!u || !u.how) return '';
            const where = u.phases.length ? ' <span class="muted">(' + (u.phases.length > 1 ? L.phasesWord : L.phaseWord) + ' ' + u.phases.join(', ') + ')</span>' : '';
            return '<li><b>' + esc(names[id]) + ':</b> ' + txt(u.how) + where + '</li>';
        })
        .filter(Boolean);
    return (
        '<p><span class="lbl">' + L.strategies + ':</span> ' + esc(ids.map((id) => names[id]).join('; ')) + '</p>' +
        (how.length ? '<ul>' + how.join('') + '</ul>' : '')
    );
}

function localMaterialsLine(m: SessionMaterials | null | undefined, L: Labels): string {
    const lm = m && m.localMaterials ? m.localMaterials : [];
    if (!lm.length) return '';
    return (
        '<p><span class="lbl">' + L.localMaterials + ':</span></p><ul>' +
        lm.map((x) => '<li><b>' + esc(x.material) + '</b>' + (x.source ? ' (' + L.localFrom + ' ' + esc(x.source) + ')' : '') + (x.use ? ': ' + txt(x.use) : '') + '</li>').join('') +
        '</ul>'
    );
}

function learningExperience(d: PlanData, L: Labels, status: Record<string, TaskStatus>): string {
    const fr = d.frame;
    const ig = fr.integration;
    return (
        '<h2><span class="ltr">L</span>' + L.partL + '</h2>' +
        '<h3>' + L.preLesson + '</h3>' + list(fr.preLesson) +
        '<h3>' + L.flow + '</h3>' +
        fr.sessions.map((s) => sessionBlock(d, s.session, L, status['s' + s.session])).join('') +
        '<h3>' + L.resources + '</h3>' +
        '<table>' + row(L.primary, list(fr.primaryMaterials)) + row(L.emergency, list(fr.emergencyAlternatives)) + '</table>' +
        '<h3>' + L.integration + '</h3>' +
        '<table>' + row(L.otherAreas, val(ig.otherAreas)) + row(L.special, val(ig.specialTopics)) + row(L.values, val(ig.values)) + row(L.tech, val(ig.technology)) + '</table>'
    );
}

/** The BoW performance task(s): done outside the sessions, with when it is given and due, and a rubric. */
function performanceTasks(d: PlanData, L: Labels, status: TaskStatus | undefined): string {
    const list_ = d.ptasks || [];
    if (!list_.length && !status) return '';
    let body = '';
    if (!list_.length) {
        const failed = status === 'error';
        body = '<div class="' + (failed ? 'failed' : 'pending') + '">' + esc(failed ? L.ptFailed : L.ptPending) + '</div>';
    } else {
        body = list_
            .map((pt) => {
                const given = pt.givenSession ? L.ptGivenAt.replace('{n}', String(pt.givenSession)) : L.ptGivenEarlier;
                const due = pt.dueSession ? L.ptDueAfter.replace('{n}', String(pt.dueSession)) : L.ptDueNext;
                const rubric = pt.rubric.length
                    ? '<p class="lbl">' + L.ptRubric + '</p>' +
                      '<table><thead><tr><th style="width:20%">' + L.ptCriterion + '</th><th>' + L.pt4 + '</th><th>' + L.pt3 + '</th><th>' + L.pt2 + '</th><th>' + L.pt1 + '</th></tr></thead><tbody>' +
                      pt.rubric
                          .map((r) => '<tr><td><b>' + esc(r.criterion) + '</b></td><td>' + txt(r.excellent) + '</td><td>' + txt(r.good) + '</td><td>' + txt(r.fair) + '</td><td>' + txt(r.poor) + '</td></tr>')
                          .join('') +
                      '</tbody></table>'
                    : '';
                return (
                    '<table>' +
                    row(L.ptCompetency, esc(pt.competency) + (pt.code ? ' <b>(' + esc(pt.code) + ')</b>' : '')) +
                    row(L.ptTask, '<b>' + esc(pt.title) + '</b><br>' + txt(pt.task)) +
                    row(L.ptOutput, val(pt.output)) +
                    row(L.ptGrouping, val(pt.grouping)) +
                    row(L.ptMaterials, list(pt.materials)) +
                    row(L.ptSteps, list(pt.steps, true)) +
                    row(L.ptGiven, esc(given)) +
                    row(L.ptDue, esc(due)) +
                    '</table>' +
                    rubric +
                    (pt.fromBow ? '<p class="muted"><span class="lbl">' + L.ptFromBow + ':</span> ' + txt(pt.fromBow) + '</p>' : '')
                );
            })
            .join('');
    }
    return '<h3>' + L.ptTitle + '</h3><p class="muted">' + esc(L.ptNote) + '</p>' + body;
}

function formativeTable(d: PlanData, L: Labels): string {
    const rows = d.frame.sessions
        .map((s) => {
            const sp = d.sessions[s.session - 1];
            if (!sp) return '<tr><td><b>' + L.session + ' ' + s.session + '</b></td><td colspan="3">' + dash + '</td></tr>';
            const f = sp.formative;
            // When the formative check is the group activity on phones, its tasks are the phone's tasks, all of them,
            // word for word with their answers (not the AI's summary of some of them).
            const g = d.games ? d.games[s.session - 1] : null;
            const phone = g && g.use === 'assessment' && g.items.length ? g : null;
            const tasks = phone
                ? phone.items.map((it) => it.text + ' (' + (d.form.language === 'Filipino' ? 'Sagot' : 'Answer') + ': ' + AK.answerText(it) + ')')
                : f.tasks;
            return (
                '<tr><td><b>' + L.session + ' ' + s.session + '</b></td>' +
                '<td><p>' + (phone ? '<b>' + esc(phone.title) + '</b> (Classroom Quiz). ' : '') + val(f.description) + '</p><p class="lbl">' + L.tasks + ':</p>' + list(tasks, true) + '</td>' +
                '<td><p><span class="lbl">' + L.administration + ':</span> ' + val(f.administration) + '</p><p><span class="lbl">' + L.useResults + ':</span> ' + val(f.useOfResults) + '</p></td>' +
                '<td><p><span class="lbl">' + L.scoring + ':</span> ' + val(f.scoring) + '</p><p><span class="lbl">' + L.accom + ':</span> ' + val(f.accommodations) + '</p></td></tr>'
            );
        })
        .join('');
    return (
        '<h3>' + L.formative + '</h3>' +
        '<table><thead><tr><th style="width:11%">' + L.session + '</th><th style="width:37%">' + L.description + ' / ' + L.tasks + '</th><th style="width:26%">' + L.administration + ' / ' + L.useResults + '</th><th>' + L.scoring + ' / ' + L.accom + '</th></tr></thead><tbody>' +
        rows +
        '</tbody></table>'
    );
}

function isTrueFalse(item: TestItem): boolean {
    return /true|false|tama|mali/i.test(item.format) && !item.statements.length && !item.choices.length;
}

function isOpen(item: TestItem): boolean {
    return /open|constructed|short answer|essay|performance|explain/i.test(item.format) && !item.choices.length && !item.statements.length;
}

function renderItem(item: TestItem, L: Labels): string {
    if (isTrueFalse(item)) {
        return '<div class="item">______ ' + item.number + '. ' + txt(item.question) + '</div>';
    }
    let body = '<p>' + item.number + '. ' + txt(item.question) + '</p>';
    if (item.choices.length) {
        body += item.choices.map((c, i) => '<div class="choice">' + LETTERS[i] + '. ' + txt(c) + '</div>').join('');
    } else if (item.statements.length) {
        const yn = /true|false|tama|mali/i.test(item.answer) ? ['True', 'False'] : ['Yes', 'No'];
        body +=
            '<table><thead><tr><th>' + L.statement + '</th><th style="width:12%">' + yn[0] + '</th><th style="width:12%">' + yn[1] + '</th></tr></thead><tbody>' +
            item.statements.map((st) => '<tr><td>' + txt(st) + '</td><td></td><td></td></tr>').join('') +
            '</tbody></table>';
    } else if (isOpen(item)) {
        // One line for a short answer ("Typhoon"), three for an explanation.
        body += '<div class="line"></div>'.repeat(item.answer.trim() && item.answer.replace(/\(.*?\)/g, '').trim().split(/\s+/).length <= 4 ? 1 : 3);
    } else {
        body += '<div class="line" style="width:60%"></div>';
    }
    return '<div class="item">' + body + '</div>';
}

function renderSection(sec: TestSection, L: Labels): string {
    let html = '<h4>' + esc(sec.title) + (sec.context ? ' <span class="muted">(' + esc(sec.context) + ')</span>' : '') + '</h4>';
    if (sec.directions) html += '<p><i>' + txt(sec.directions) + '</i></p>';
    if (sec.stimulus || sec.tableRows.length) {
        html += '<div class="stimulus">' + (sec.stimulus ? '<p>' + txt(sec.stimulus) + '</p>' : '');
        if (sec.tableRows.length) {
            html +=
                '<table>' +
                (sec.tableHeaders.length ? '<thead><tr>' + sec.tableHeaders.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>' : '') +
                '<tbody>' + sec.tableRows.map((r) => '<tr>' + r.cells.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
        }
        html += '</div>';
    }
    if (sec.matchingOptions.length) {
        const max = Math.max(sec.items.length, sec.matchingOptions.length);
        let rows = '';
        for (let i = 0; i < max; i++) {
            const it = sec.items[i];
            const opt = sec.matchingOptions[i];
            rows +=
                '<tr><td>' + (it ? '______ ' + it.number + '. ' + txt(it.question) : '') + '</td><td>' +
                (opt ? LETTERS[i] + '. ' + txt(opt) : '') + '</td></tr>';
        }
        html += '<table><thead><tr><th>' + L.columnA + '</th><th>' + L.columnB + '</th></tr></thead><tbody>' + rows + '</tbody></table>';
        return html;
    }
    return html + sec.items.map((it) => renderItem(it, L)).join('');
}

function endTest(d: PlanData, L: Labels, status: TaskStatus | undefined): string {
    const style = d.form.testStyle === 'pisa' ? L.pisa : L.regular;
    const head = '<h3>' + L.endTest + ' (' + style + ')</h3>';
    const a: Assessment | null = d.assessment;
    if (!a) {
        const cls = status === 'error' ? 'failed' : 'pending';
        const msg = status === 'error' ? L.endTest + ' ' + L.failed : L.generating + ' ' + L.endTest + '...';
        return head + '<div class="' + cls + '">' + esc(msg) + '</div>';
    }
    const totalItems = a.sections.reduce((n, s) => n + s.items.length, 0);
    const tos = a.tos.length
        ? '<p class="lbl">' + L.tos + '</p><table><thead><tr><th>' + L.objective + '</th><th style="width:14%">' + L.itemNos + '</th><th style="width:12%">' + L.noItems + '</th><th style="width:24%">' + L.level + '</th></tr></thead><tbody>' +
        a.tos.map((t) => '<tr><td>' + txt(t.objective) + '</td><td>' + esc(t.itemNumbers) + '</td><td>' + t.count + '</td><td>' + esc(t.levels) + '</td></tr>').join('') +
        '<tr><td><b>' + L.total + '</b></td><td></td><td><b>' + totalItems + '</b></td><td></td></tr></tbody></table>'
        : '';
    return head + tos + '<p class="note">' + L.testNote + '</p>';
}

function testSheet(d: PlanData, L: Labels): string {
    const a = d.assessment;
    if (!a || !a.sections.length) return '';
    const f = d.form;
    return (
        '<div class="test-sheet page-break">' +
        (f.school ? '<p class="school">' + esc(f.school) + '</p>' : '') +
        '<h1>' + esc(a.title || L.endTest) + '</h1>' +
        '<p class="subtitle">' + esc([f.learningArea, f.gradeLevel].filter(Boolean).join(' - ')) + ' &middot; ' + esc(d.frame.lessonTitle) + '</p>' +
        '<table class="learner-head"><tr><td>' + L.name + ': ______________________________</td><td>' + L.score + ': ______ / ' +
        a.sections.reduce((n, s) => n + s.items.length, 0) + '</td></tr><tr><td>' + L.gradeSection + ': ________________________</td><td>' +
        L.date + ': ______________ &nbsp; ' + L.time + ': ' + (a.timeMinutes || '') + ' min</td></tr></table>' +
        (a.generalDirections ? '<p><b>' + txt(a.generalDirections) + '</b></p>' : '') +
        a.sections.map((s) => renderSection(s, L)).join('') +
        '</div>'
    );
}

function answerKey(d: PlanData, L: Labels): string {
    const a = d.assessment;
    if (!a || !a.sections.length) return '';
    const rows = a.sections
        .flatMap((s) => s.items)
        .map((it) =>
            '<tr><td>' + it.number + '</td><td><b>' + txt(it.answer) + '</b></td><td>' + val(it.scoring) + '</td><td>' + esc(it.level) + '</td><td>' + esc(it.objective) + '</td></tr>',
        )
        .join('');
    return (
        '<div class="answer-key page-break"><h3>' + L.answerKey + '</h3>' +
        '<table><thead><tr><th style="width:6%">#</th><th style="width:29%">' + L.answer + '</th><th>' + L.scoring + '</th><th style="width:15%">' + L.level + '</th><th style="width:12%">' + L.objective + '</th></tr></thead><tbody>' +
        rows +
        '</tbody></table></div>'
    );
}

function waysForward(d: PlanData, L: Labels): string {
    const rows = d.frame.sessions
        .map((s) => {
            const sp = d.sessions[s.session - 1];
            const w = sp ? sp.waysForward : null;
            return (
                '<tr><td><b>' + L.session + ' ' + s.session + '</b></td><td>' + val(w ? w.homework : '') + '</td><td>' + val(w ? w.enrichment : '') +
                '</td><td>' + val(w ? w.remediation : '') + '</td><td>' + val(w ? w.family : '') + '</td></tr>'
            );
        })
        .join('');
    const reflections = d.frame.sessions
        .map((s) => {
            const g = d.games ? d.games[s.session - 1] : null;
            const r = g && d.gameResults ? d.gameResults[g.id] : null;
            const res = r ? '<p><span class="lbl">' + L.gameResults + ' (' + esc(g ? g.title : '') + '):</span> ' + esc(resultsLine(r)) + '</p>' : '';
            return '<tr><th class="rowh">' + L.after + ' ' + s.session + '</th><td>' + res + '<p class="note">' + L.reflectPrompt + '</p><div class="line"></div><div class="line"></div></td></tr>';
        })
        .join('');
    return (
        '<h2><span class="ltr">W</span>' + L.partW + '</h2>' +
        '<h3>' + L.extended + '</h3>' +
        '<table><thead><tr><th style="width:11%">' + L.session + '</th><th>' + L.homework + '</th><th>' + L.enrichment + '</th><th>' + L.remediation + '</th><th>' + L.family + '</th></tr></thead><tbody>' +
        rows +
        '</tbody></table>' +
        '<h3>' + L.reflections + '</h3>' +
        '<table>' + reflections +
        '<tr><th class="rowh">' + L.notes + '</th><td><div class="line"></div><div class="line"></div></td></tr>' +
        '<tr><th class="rowh">' + L.coach + '</th><td><div class="line"></div><div class="line"></div></td></tr>' +
        '</table>'
    );
}

const list_ = (items: string[] | undefined, ordered = false): string => list(items, ordered);

function paragraphs(text: string): string {
    const parts = text.split(/\n\s*\n|\n/).map((x) => x.trim()).filter(Boolean);
    return parts.length ? parts.map((x) => '<p>' + esc(x) + '</p>').join('') : dash;
}

function dataTable(headers: string[], rows: { cells: string[] }[]): string {
    if (!rows.length && !headers.length) return '';
    return (
        '<table>' +
        (headers.length ? '<thead><tr>' + headers.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>' : '') +
        '<tbody>' + rows.map((r) => '<tr>' + r.cells.map((c) => '<td>' + txt(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>'
    );
}

function learnerHead(d: PlanData, L: Labels): string {
    return (
        '<table class="learner-head"><tr><td>' + L.name + ': ______________________________</td><td>' + L.date + ': ______________</td></tr>' +
        '<tr><td>' + L.gradeSection + ': ' + esc([d.form.gradeLevel, d.form.section].filter(Boolean).join(' - ')) + '</td><td>' + L.groupLbl + ': ________</td></tr></table>'
    );
}

/** The picture of a visual aid with its caption and credit (or a note while it is found, or when none could be added). */
function pictureBlock(m: SessionMaterials, k: number, L: Labels, pics: Record<string, string>, running: boolean): string {
    const req = m.visualAid.picture;
    const pic: PictureRef | null | undefined = m.picture;
    // A picture the teacher added is shown even when none was asked for.
    if (pic) return figureHtml(pic, k, L, pics[pic.id] || '');
    if (!req || !req.subject) return '';
    if (pic === undefined) return running ? '<div class="pending">' + esc(L.picPending + ' ' + req.subject + '...') + '</div>' : '';
    return '<p class="muted pic-none" data-k="' + k + '">' + esc(L.picNone + ' ' + req.subject) + '</p>';
}

/** The empty grid or map on Activity Sheet C where learners plot their points (full width, large enough to write on). */
function gridHtml(m: SessionMaterials, pics: Record<string, string>, key = false): string {
    const g = key ? m.activitySheet.answerGridKeyPicture : m.activitySheet.answerGridPicture;
    if (!g) return '';
    const src = pics[g.id] || '';
    return (
        '<figure class="pic answer-grid"><img data-pic-id="' + esc(g.id) + '"' + (src ? ' src="' + esc(src) + '"' : '') + ' alt="' + esc(g.caption) + '" data-w="' + g.width + '" data-h="' + g.height + '" style="width:100%;max-width:100%"></figure>'
    );
}

/** Figure kD: the picture with its caption and credit. */
function figureHtml(pic: PictureRef, k: number, L: Labels, src: string): string {
    const via =
        pic.source === 'wikimedia' ? L.viaCommons : pic.source === 'pixabay' ? L.viaPixabay : pic.source === 'pexels' ? L.viaPexels : L.viaOpenverse;
    const credit =
        pic.source === 'ai'
            ? esc(L.picAi)
            : pic.source === 'diagram'
              ? esc(L.picDiagram)
              : pic.source === 'teacher'
                ? esc(L.picTeacher)
                : esc(L.picPhoto + ': ' + pic.creator + ', ' + pic.license + ', ' + via) + (pic.link ? ' &ndash; ' + esc(pic.link) : '');
    return (
        '<figure class="pic" data-k="' + k + '"><img data-pic-id="' + esc(pic.id) + '"' + (src ? ' src="' + esc(src) + '"' : '') + ' alt="' + esc(pic.subject || pic.caption) + '" data-w="' + pic.width + '" data-h="' + pic.height + '">' +
        '<figcaption><b>' + L.figure + ' ' + k + 'D.</b> ' + esc(pic.caption || pic.subject) + '<br><span class="credit">' + credit + '</span></figcaption></figure>'
    );
}

/** Figure kD for a picture added after the plan was made (same look as the plan's own pictures). */
export function pictureFigure(pic: PictureRef, k: number, language: string, src: string): string {
    return figureHtml(pic, k, language === 'Filipino' ? FIL : EN, src);
}

function materialsAppendix(d: PlanData, L: Labels, status: Record<string, TaskStatus>, pics: Record<string, string>): string {
    if (d.form.includeMaterials === false) return '';
    const list = d.materials || [];
    let html = '<h2 class="page-break"><span class="ltr">+</span>' + L.appendix + '</h2><p class="note">' + L.appendixNote + '</p>';
    d.frame.sessions.forEach((fs) => {
        const k = fs.session;
        const m: SessionMaterials | null = list[k - 1] || null;
        if (!m) {
            const st = status['s' + k];
            const cls = st === 'error' ? 'failed' : 'pending';
            const msg = st === 'error' ? L.session + ' ' + k + ' ' + L.failed : L.generating + ' ' + L.session + ' ' + k + ' ' + L.material.toLowerCase() + '...';
            html += '<div class="' + cls + '">' + esc(msg) + '</div>';
            return;
        }
        const tn = m.teacherNotes;
        html +=
            '<div class="mat-teacher"><h3>' + L.session + ' ' + k + ' &middot; ' + L.material + ' ' + k + 'A: ' + L.matTeacher + '</h3>' +
            '<p class="lbl">' + L.keyConcepts + '</p>' + list_(tn.keyConcepts, true) +
            (tn.workedExamples.length ? '<p class="lbl">' + L.workedExamples + '</p>' + list_(tn.workedExamples) : '') +
            (tn.misconceptions.length ? '<p class="lbl">' + L.misconceptions + '</p>' + list_(tn.misconceptions) : '') +
            '</div>';
        const rd = m.reading;
        html +=
            '<div class="materials-sheet page-break">' + learnerHead(d, L) +
            '<h3>' + L.material + ' ' + k + 'B: ' + L.matReading + '</h3>' +
            '<h4>' + esc(rd.title) + '</h4><div class="reading">' + paragraphs(rd.text) + '</div>' +
            (rd.keyTerms.length
                ? '<p class="lbl">' + L.keyTerms + '</p><table><tbody>' + rd.keyTerms.map((t) => '<tr><td style="width:28%"><b>' + esc(t.term) + '</b></td><td>' + txt(t.meaning) + '</td></tr>').join('') + '</tbody></table>'
                : '') +
            (rd.checkQuestions.length ? '<p class="lbl">' + L.checkQ + '</p>' + list_(rd.checkQuestions, true) : '') +
            '</div>';
        const as = m.activitySheet;
        // When the main activity is the group activity on phones, Activity Sheet C is its paper answer sheet: the same
        // title, the same tasks in the same order, the same answers. One activity, not two.
        const mg = mainGameOf(d, k);
        if (mg) {
            html += gameSheet(d, L, k, mg, pics, gridHtml(m, pics));
        } else html +=
            '<div class="materials-sheet page-break">' + learnerHead(d, L) +
            '<h3>' + L.material + ' ' + k + 'C: ' + L.matActivity + ' &ndash; ' + esc(as.title) + '</h3>' +
            (as.grouping ? '<p><span class="lbl">' + L.grouping + ':</span> ' + esc(as.grouping) + '</p>' : '') +
            (as.materialsNeeded.length ? '<p><span class="lbl">' + L.materials + ':</span> ' + esc(as.materialsNeeded.join('; ')) + '</p>' : '') +
            experimentSheet(as.experiment, L) +
            '<p class="lbl">' + L.instructions + '</p>' + list_(as.instructions, true) +
            stationsSheet(as.stations, as.rotation, L) +
            dataTable(as.tableHeaders, as.tableRows) +
            gridHtml(m, pics) +
            (as.tasks.length
                ? '<p class="lbl">' + L.tasksL + '</p>' + as.tasks.map((t, i) => '<div class="item"><p>' + (i + 1) + '. ' + txt(t) + '</p><div class="line"></div></div>').join('')
                : '') +
            '</div>';
        // The formative check on phones, printed: the groups' answer sheet with the same tasks (and maps) as the phones.
        const fg = d.games ? d.games[k - 1] : null;
        if (fg && fg.use === 'assessment' && fg.items.length) html += gameSheet(d, L, k, fg, pics, '', 'E');
        const va = m.visualAid;
        html +=
            '<div class="mat-teacher">' +
            ((rd.checkAnswers || []).some(Boolean) ? '<h3>' + L.answerKeyAct + ' &ndash; ' + L.material + ' ' + k + 'B</h3>' + list_((rd.checkAnswers || []).map((x) => x || '\u2014'), true) : '') +
            '<h3>' + L.answerKeyAct + ' &ndash; ' + L.material + ' ' + k + 'C</h3>' +
            (mg ? '<ol>' + mg.items.map((it) => '<li><b>' + esc(it.text) + '</b><br>' + esc(AK.answerText(it)) + (it.explain ? '<br><i>' + esc(it.explain) + '</i>' : '') + '</li>').join('') + '</ol>' : list_(as.answerKey, true)) +
            (mg && mg.reportOut.length ? '<p class="lbl">' + L.gameReport + '</p>' + reportList(mg, L) : '') +
            gridHtml(m, pics, true) +
            (as.rule ? '<p><span class="lbl">' + L.ruleFirst + ':</span> ' + txt(as.rule) + '</p>' : '') +
            (as.generalization ? '<p><span class="lbl">' + L.generalization + ':</span> ' + txt(as.generalization) + '</p>' : '') +
            (as.experiment && as.experiment.conclusion ? '<p><span class="lbl">' + L.expConclusion + ':</span> ' + txt(as.experiment.conclusion) + '</p>' : '') +
            '<h3 data-vis="' + k + '">' + L.material + ' ' + k + 'D: ' + L.matVisual + ' &ndash; ' + esc(va.title) + '</h3>' +
            pictureBlock(m, k, L, pics, status['s' + k] === 'running') +
            list_(va.layout) +
            (va.wordCards.length ? '<p><span class="lbl">' + L.wordCards + ':</span> ' + esc(va.wordCards.join(' | ')) + '</p>' : '') +
            (m.factCheck.length ? '<div class="verify"><p class="lbl">' + L.factCheck + '</p>' + list_(m.factCheck) + '</div>' : '') +
            '</div>';
        // The support and extension sheets (kE, kF) are no longer part of the IMs, even in plans saved with them.
    const dfs = null as DiffSheets | null;
        if (dfs) html += diffSheets(d, L, k, dfs);
        else if (status['d' + k] === 'running' || status['d' + k] === 'pending') html += '<div class="pending">' + esc(L.generating + ' ' + L.material + ' ' + k + 'E / ' + k + 'F...') + '</div>';
    });
    return html;
}

/** The report-out questions, each with its expected answer when the plan has it (for the teacher). */
function reportList(g: GroupActivity, L: Labels): string {
    const ans = g.reportAnswers || [];
    return '<ol>' + g.reportOut.map((q, i) => '<li>' + esc(q) + (ans[i] ? '<br><span class="muted">' + L.expectedAnswer + ': ' + esc(ans[i]) + '</span>' : '') + '</li>').join('') + '</ol>';
}

/** The session's group activity on phones when it is the main activity (null otherwise). */
function mainGameOf(d: PlanData, k: number): GroupActivity | null {
    const g = d.games ? d.games[k - 1] : null;
    return g && g.use === 'main' && g.items.length ? g : null;
}

/** Activity Sheet C as the group's paper answer sheet of the activity on phones: the phone's tasks, numbered alike. */
function gameSheet(d: PlanData, L: Labels, k: number, g: GroupActivity, pics: Record<string, string>, grid = '', letter = 'C'): string {
    // The printed tasks need the activity kit's styles; pictures saved in the app are filled in.
    try {
        AK.injectCss();
    } catch {
        // no styles (tests)
    }
    const fillPics = (h: string) => h.replace(/idb:([\w-]+)/g, (_m, id: string) => pics[id] || '');
    const fil = d.form.language === 'Filipino';
    const steps = fil
        ? ['Pumunta sa inyong grupo at hatiin ang mga tungkulin: phone handler, reader, checker, recorder, reporter.', 'I-scan ng phone handler ang QR code ng grupo sa TV.', 'Babasahin nang malakas ng reader ang bawat gawain; pag-usapan ng grupo ang sagot.', 'Isusulat ng recorder dito ang sagot ng grupo sa bawat gawain (pareho ang bilang sa telepono).', 'Sasagutin ng reporter ang mga tanong sa pag-uulat pagkatapos.']
        : ['Go to your group and share the roles: phone handler, reader, checker, recorder, reporter.', "The phone handler scans your group's QR code on the TV.", 'The reader reads each task aloud; the group agrees on the answer.', "The recorder writes the group's answer to each task here (the numbers match the phone).", 'The reporter answers the report-out questions afterward.'];
    return (
        '<div class="materials-sheet page-break">' + learnerHead(d, L) +
        '<h3>' + L.material + ' ' + k + letter + ': ' + (letter === 'C' ? L.matActivity : d.form.language === 'Filipino' ? 'Sagutang Papel ng Grupo (Classroom Quiz)' : 'Group Answer Sheet (Classroom Quiz)') + ' &ndash; ' + esc(g.title) + '</h3>' +
        '<p><span class="lbl">' + L.grouping + ':</span> ' + esc(fil ? 'Pangkat na may isang telepono bawat grupo (Classroom Quiz)' : 'Groups with one phone each (Classroom Quiz)') + ' &middot; ' + g.items.length + (fil ? ' gawain' : ' tasks') + ' &middot; ' + g.minutes + ' ' + L.minutes + '</p>' +
        (g.intro ? '<p>' + esc(g.intro) + '</p>' : '') +
        '<p class="lbl">' + L.instructions + '</p>' + list_(steps, true) +
        '<p class="lbl">' + L.tasksL + '</p>' +
        g.items.map((it, i) => '<div class="item gp-task">' + fillPics(AK.printHtml(it, { number: i + 1 })) + '</div>').join('') +
        grid +
        (g.reportOut.length ? '<p class="lbl">' + (fil ? 'Pag-uulat' : 'Report-out') + '</p>' + g.reportOut.map((q, i) => '<div class="item"><p>' + (i + 1) + '. ' + txt(q) + '</p><div class="line"></div></div>').join('') : '') +
        '</div>'
    );
}

/** The experiment on a learner's activity sheet (the expected conclusion is in the teacher's part). */
function experimentSheet(e: Experiment | null | undefined, L: Labels): string {
    if (!e || !e.question) return '';
    const lines = (items: string[]) => items.map((t, i) => '<div class="item"><p>' + (i + 1) + '. ' + txt(t) + '</p><div class="line"></div></div>').join('');
    return (
        '<h4>' + L.experiment + '</h4>' +
        '<p><span class="lbl">' + L.expQuestion + ':</span> ' + txt(e.question) + '</p>' +
        (e.prediction ? '<div class="item"><p><span class="lbl">' + L.expPrediction + ':</span> ' + txt(e.prediction) + '</p><div class="line"></div></div>' : '') +
        (e.materials.length ? '<p><span class="lbl">' + L.expMaterials + ':</span> ' + esc(e.materials.join('; ')) + '</p>' : '') +
        (e.safety.length ? '<p class="lbl">' + L.expSafety + '</p>' + list_(e.safety) : '') +
        (e.procedure.length ? '<p class="lbl">' + L.expProcedure + '</p>' + list_(e.procedure, true) : '') +
        (e.observe ? '<p><span class="lbl">' + L.expObserve + ':</span> ' + txt(e.observe) + '</p>' : '') +
        (e.guideQuestions.length ? '<p class="lbl">' + L.expGuide + '</p>' + lines(e.guideQuestions) : '')
    );
}

/** The station cards of a learning-stations activity, and how the groups rotate. */
function stationsSheet(st: Station[] | undefined, rotation: string | undefined, L: Labels): string {
    if (!st || !st.length) return '';
    return (
        '<h4>' + L.stationsTitle + '</h4>' +
        (rotation ? '<p><span class="lbl">' + L.rotation + ':</span> ' + txt(rotation) + '</p>' : '') +
        '<table><thead><tr><th style="width:24%">' + L.stationCol + '</th><th>' + L.stationTask + '</th><th style="width:20%">' + L.materials + '</th><th style="width:18%">' + L.stationOutput + '</th></tr></thead><tbody>' +
        st
            .map(
                (x) =>
                    '<tr><td><b>' + esc(x.name) + '</b>' + (x.minutes ? '<br>' + x.minutes + ' ' + L.minutes : '') + '</td>' +
                    '<td>' + (x.task ? '<p>' + txt(x.task) + '</p>' : '') + list_(x.instructions, true) + '</td>' +
                    '<td>' + (x.materials.length ? list_(x.materials) : '') + '</td>' +
                    '<td>' + txt(x.output) + '</td></tr>',
            )
            .join('') +
        '</tbody></table>'
    );
}

/** The organizer of a support sheet: model cells as written, blank cells with room to write. */
function organizer(headers: string[], rows: { cells: string[] }[]): string {
    if (!rows.length && !headers.length) return '';
    return (
        '<table class="organizer">' +
        (headers.length ? '<thead><tr>' + headers.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>' : '') +
        '<tbody>' +
        rows.map((r) => '<tr>' + r.cells.map((c) => (c.trim() ? '<td>' + txt(c) + '</td>' : '<td class="blank">&nbsp;<br>&nbsp;</td>')).join('') + '</tr>').join('') +
        '</tbody></table>'
    );
}

/** Session k's support sheet (kE) and extension task (kF) for learners, and the teacher's answer guide. */
function diffSheets(d: PlanData, L: Labels, k: number, x: DiffSheets): string {
    const su = x.support;
    const ex = x.extension;
    const lines = (items: string[]) => items.map((t, i) => '<div class="item"><p>' + (i + 1) + '. ' + txt(t) + '</p><div class="line"></div></div>').join('');
    return (
        '<div class="materials-sheet page-break">' + learnerHead(d, L) +
        '<h3>' + L.material + ' ' + k + 'E: ' + L.matSupport + ' &ndash; ' + esc(su.title) + '</h3>' +
        (su.instructions.length ? '<p class="lbl">' + L.instructions + '</p>' + list_(su.instructions, true) : '') +
        organizer(su.organizerHeaders, su.organizerRows) +
        (su.wordBank.length ? '<p class="lbl">' + L.wordBank + '</p><p class="word-bank">' + su.wordBank.map(esc).join(' &nbsp;&bull;&nbsp; ') + '</p>' : '') +
        (su.sentenceStarters.length ? '<p class="lbl">' + L.starters + '</p>' + list_(su.sentenceStarters) : '') +
        (su.tasks.length ? '<p class="lbl">' + L.tasksL + '</p>' + lines(su.tasks) : '') +
        '</div>' +
        '<div class="materials-sheet page-break">' + learnerHead(d, L) +
        '<h3>' + L.material + ' ' + k + 'F: ' + L.matExtension + ' &ndash; ' + esc(ex.title) + '</h3>' +
        (ex.task ? '<p>' + txt(ex.task) + '</p>' : '') +
        (ex.steps.length ? '<p class="lbl">' + L.steps + '</p>' + list_(ex.steps, true) : '') +
        (ex.questions.length ? '<p class="lbl">' + L.guideQ + '</p>' + lines(ex.questions) : '') +
        (ex.output ? '<p><span class="lbl">' + L.output + ':</span> ' + txt(ex.output) + '</p>' : '') +
        (ex.criteria.length ? '<p class="lbl">' + L.criteria + '</p>' + list_(ex.criteria) : '') +
        '</div>' +
        (x.answerGuide.length
            ? '<div class="mat-teacher"><h3>' + L.answerGuide + ' &ndash; ' + L.material + ' ' + k + 'E / ' + k + 'F</h3>' + list_(x.answerGuide) + '</div>'
            : '')
    );
}

function signatures(d: PlanData, L: Labels): string {
    // Older saved plans have no school head fields.
    const head = (d.form.schoolHead || '').trim();
    const headPos = (d.form.schoolHeadPosition || '').trim();
    const headRole = headPos ? esc(headPos) : head ? L.headName : L.headRole;
    return (
        '<table class="sig"><tr><td>' + L.preparedBy + ':<br><br><b>' + (d.form.teacher ? esc(d.form.teacher.toUpperCase()) : '______________________') +
        '</b><br>' + L.teacherRole + '</td><td>' + L.checkedBy + ':<br><br><b>' + (head ? esc(head.toUpperCase()) : '______________________') +
        '</b><br>' + headRole + '</td></tr></table>'
    );
}

/** Only the learning materials of a plan (those made from an uploaded lesson plan). */
export function renderMaterials(d: PlanData, pics: Record<string, string> = {}): string {
    const L = d.form.language === 'Filipino' ? FIL : EN;
    const f = d.form;
    const sub = [f.learningArea, f.gradeLevel, f.term, f.week ? (/\D/.test(f.week) ? f.week : L.week + ' ' + f.week) : ''].filter(Boolean).join(' · ');
    return mathHtml('<h1>' + esc(f.lessonTitle || L.appendix) + '</h1><p class="subtitle">' + esc(sub) + '</p>' + materialsAppendix(mathDeep(d), L, {}, pics).replace(/^<h2 class="page-break">.*?<\/p>/, ''));
}

/** The official top of a DepEd plan: seal, republic, department, region, division (each line only when known). */
function letterhead(f: Pick<PlanData['form'], 'region' | 'division' | 'hideSeal'>, L: Labels): string {
    const m = (f.region || '').trim().match(/^(.*?)\s*\((.+)\)$/);
    const region = (m ? m[1] + ' - ' + m[2] : (f.region || '').trim()).toUpperCase();
    const dv = (f.division || '').trim();
    const division = (dv && !/division|sangay|\bSDO\b/i.test(dv) ? 'Schools Division of ' + dv : dv).toUpperCase();
    return (
        (f.hideSeal ? '' : '<figure class="seal"><img src="' + SEAL + '" alt="DepEd seal" data-w="101" data-h="93"></figure>') +
        [L === FIL ? 'Republika ng Pilipinas' : 'Republic of the Philippines', L.kicker, region, division].filter(Boolean).map((t) => '<p class="lh">' + esc(t) + '</p>').join('')
    );
}

/** A plan saved before the seal was added gets the official top when it is opened again. */
export function withLetterhead(html: string, f: Pick<PlanData['form'], 'region' | 'division' | 'hideSeal'>): string {
    return html.replace(/^(\s*)<p class="kicker"[^>]*>([^<]*)<\/p>/, (_all, sp: string, dept: string) => sp + letterhead(f, /Kagawaran/i.test(dept) ? FIL : EN));
}

export function renderPlan(d: PlanData, status: Record<string, TaskStatus>, pics: Record<string, string> = {}): string {
    // Few questions, none asked twice (plans made before this rule too).
    d = mathDeep(tidyPlan(d));
    // A plan made in parts shows only its own sessions; the test comes with the last one.
    const total = d.frame.sessions.length;
    const made = pickedOf(d, total);
    if (made.length < total) d = { ...d, form: { ...d.form, includeTest: d.form.includeTest && made.includes(total) }, frame: { ...d.frame, sessions: d.frame.sessions.filter((x) => made.includes(x.session)) } };
    const L = d.form.language === 'Filipino' ? FIL : EN;
    const f = d.form;
    const sub = [f.learningArea, f.gradeLevel, f.term, f.week ? L.week + ' ' + f.week : ''].filter(Boolean).join(' · ');
    return mathHtml(
        letterhead(f, L) +
        (f.school ? '<p class="school">' + esc(f.school) + '</p>' : '') +
        '<h1>' + L.docTitle + '</h1>' +
        '<p class="subtitle">' + esc(sub) + '</p>' +
        headerTable(d, L, total) +
        intentions(d, L) +
        learningExperience(d, L, status) +
        '<h2><span class="ltr">A</span>' + L.partA + '</h2>' +
        formativeTable(d, L) +
        performanceTasks(d, L, status.pt) +
        (f.includeTest ? endTest(d, L, status.test) : '') +
        waysForward(d, L) +
        signatures(d, L) +
        materialsAppendix(d, L, status, pics) +
        (f.includeTest ? testSheet(d, L) + answerKey(d, L) : '')
    );
}
