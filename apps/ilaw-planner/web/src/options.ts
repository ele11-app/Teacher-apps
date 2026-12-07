import type { FormState, StrategyId } from './types';

export const GRADE_LEVELS = [
  'Kindergarten',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
];

export const LEARNING_AREAS = [
  'Language',
  'Reading and Literacy',
  'English',
  'Filipino',
  'Mathematics',
  'Science',
  'Makabansa',
  'Araling Panlipunan',
  'Good Manners and Right Conduct (GMRC)',
  'Values Education',
  'MAPEH',
  'Music and Arts',
  'Physical Education and Health',
  'Edukasyong Pantahanan at Pangkabuhayan (EPP)',
  'Technology and Livelihood Education (TLE)',
  'Kindergarten Learning Domains',
];

export const TERMS = [
  'Term 1',
  'Term 2',
  'Term 3',
  'Quarter 1',
  'Quarter 2',
  'Quarter 3',
  'Quarter 4',
];

export const LEARNER_PROFILES = [
  'Mixed ability levels',
  'Many struggling readers',
  'Some non-readers',
  'Multigrade class',
  'Learners with disabilities (with IEP)',
  'Indigenous Peoples (IP) learners',
  'Several advanced learners',
  'Mother tongue differs from the language of instruction',
];

export const MATERIALS = [
  'Chalkboard / whiteboard',
  "Textbook or Learner's Material",
  'Manila paper / cartolina and markers',
  'Bond paper / scratch paper',
  'Real objects and local materials',
  'Printed activity sheets (limited copies)',
  'Photocopier / printer',
  'Manipulatives (counters, blocks, cards)',
  'Art materials (crayons, scissors, glue)',
  'Science apparatus / lab kit',
  'Sports / PE equipment',
  'TV or projector',
  "Teacher's laptop",
  "Learners' phones / tablets",
  'Internet connection',
  'Speaker / audio player',
  'Reliable electricity',
];

// A textbook is not assumed: the generator writes the learning materials itself.
export const DEFAULT_MATERIALS = [
  'Chalkboard / whiteboard',
  'Manila paper / cartolina and markers',
  'Bond paper / scratch paper',
  'Real objects and local materials',
];

export const ACTIVITY_STYLES = [
  'Games and friendly competition',
  'Hands-on / manipulatives',
  'Cooperative group work',
  'Think-Pair-Share',
  'Role play / dramatization',
  'Outdoor / schoolyard activity',
  'Real-life problem solving',
  'Storytelling',
  'Songs, chants, and movement',
];

/** Strategies the plan must use (step 5). Old activity-style names that became strategies, for saved forms. */
export const STRATEGY_FROM_STYLE: Record<string, StrategyId> = {
  'Learning stations': 'stations',
  'Simple experiment / inquiry': 'experiment',
};

export const STRATEGIES: { id: StrategyId; label: string; hint: string }[] = [
  { id: 'experiment', label: 'Experiment', hint: 'Learners do a simple, safe experiment themselves: question, prediction, procedure, observations, conclusion.' },
  { id: 'localized', label: 'Use of localized materials', hint: 'Materials and examples from your learners\' own community: things they can bring from home, the farm, the sea or the market.' },
  { id: 'deductive', label: 'Deductive approach', hint: 'You state and explain the rule first, then examples, then learners apply it.' },
  { id: 'inductive', label: 'Inductive approach', hint: 'Learners work with examples first and state the rule themselves before you confirm it.' },
  { id: 'stations', label: 'Group activity in learning stations', hint: 'Groups rotate through 3-5 stations, each with a different task, until every group has done every station.' },
];

export const APPROACHES = [
  'Let the generator decide',
  'Explicit Instruction (I do - We do - You do)',
  'Inquiry-based (5Es)',
  'Experiential (4As: Activity - Analysis - Abstraction - Application)',
  'Collaborative / cooperative learning',
  'Problem-based learning',
  'Differentiated instruction (tiered tasks)',
];

export const ITEM_TYPES = [
  'Multiple choice',
  'True or False',
  'Matching type',
  'Identification / Fill in the blank',
  'Short answer / Constructed response',
  'Performance task (with rubric)',
];

export const ITEM_COUNTS = [5, 10, 15, 20, 25, 30];

export const DEFAULT_AI_DECLARATION =
  "AI (ILAW Lesson Plan Generator) was used to draft the lesson structure, activities, learning materials, and assessment items from the teacher's inputs and the Budget of Work. The teacher reviewed, validated, contextualized, and edited all content and remains accountable for the lesson design and the accuracy of the materials (DO 003, s. 2026; DO 016, s. 2026).";

export const DEFAULT_FORM: FormState = {
  school: '',
  teacher: '',
  schoolHead: '',
  schoolHeadPosition: '',
  gradeLevel: '',
  section: '',
  learningArea: '',
  term: 'Term 1',
  week: '',
  dates: '',
  language: 'English',
  lessonTitle: '',
  topic: '',
  competency: '',
  competencyCode: '',
  contentStandard: '',
  performanceStandard: '',
  planMode: 'daily',
  weeklySessions: 5,
  customSessions: 3,
  minutes: 45,
  classSize: 40,
  learnerProfile: ['Mixed ability levels'],
  classNotes: '',
  materials: DEFAULT_MATERIALS,
  otherMaterials: '',
  approach: 'Let the generator decide',
  strategies: [],
  localContext: '',
  activityMode: 'auto',
  activityStyles: [],
  manualGeneral: '',
  manualPerSession: [],
  includeTest: true,
  testStyle: 'regular',
  itemTypes: ['Multiple choice'],
  itemCount: 5,
  pisaUnits: 1,
  references: '',
  includeMaterials: true,
  aiDeclaration: DEFAULT_AI_DECLARATION,
  reviewFirst: true,
  planBy: 'competency',
  competencyPart: 1,
};

export function sessionCountOf(form: FormState): number {
  if (form.planMode === 'daily') return 1;
  if (form.planMode === 'weekly')
    return Math.min(5, Math.max(3, form.weeklySessions || 5));
  return Math.min(10, Math.max(1, Math.round(form.customSessions || 1)));
}

export function testMinutesOf(form: FormState): number {
  if (!form.includeTest) return 0;
  let m: number;
  if (form.testStyle === 'pisa') {
    m = form.pisaUnits * 12 + 3;
  } else {
    m = Math.ceil(form.itemCount * 1.2) + 2;
    if (form.itemTypes.some(t => /constructed|performance/i.test(t))) m += 6;
  }
  const cap = Math.round((form.minutes || 45) * 0.7);
  return Math.max(5, Math.min(m, cap));
}
