export type Language = 'English' | 'Filipino';
export type PaperSize = 'a4' | 'letter' | 'legal';
export type Orientation = 'landscape' | 'portrait';

export interface Criterion {
  name: string;
  maxPoints: number;
  /** Optional exact point range per level (index 0 = highest), e.g. from an uploaded rubric. */
  ranges?: Array<[number, number]>;
  descriptors: string[];
}

export interface Rubric {
  title: string;
  taskDescription: string;
  learningCompetency: string;
  subject: string;
  gradeLevel: string;
  levelLabels: string[];
  criteria: Criterion[];
  language?: Language;
  performanceStandard?: string;
  source?: 'generated' | 'uploaded';
  sourceFile?: string;
}

export interface BowCompetency {
  id: string;
  quarter: string;
  week: string;
  code: string;
  competency: string;
}

export interface BowStandard {
  quarter: string;
  contentStandard: string;
  performanceStandard: string;
}

export interface Bow {
  fileName: string;
  subject: string;
  gradeLevel: string;
  competencies: BowCompetency[];
  standards: BowStandard[];
}

export interface CriterionGrade {
  score: number;
  levelIndex: number;
  justification: string;
}

export interface GradeResult {
  grades: CriterionGrade[];
  overallFeedback: string;
  strengths: string[];
  improvements: string[];
  note: string;
  issues?: string[];
  pleaseCheck?: string[];
  verifiedOnline?: string[];
  adjustment?: string;
}

export interface PdfGrade {
  learnerName: string;
  isGroup?: boolean;
  members?: string[];
  outputImages?: Array<{ data: string; mimeType: string; width: number; height: number }>;
  outputText?: string;
  section: string;
  grades: CriterionGrade[];
  feedback: string;
  strengths: string[];
  improvements: string[];
}

export interface DocInfo {
  region: string;
  division: string;
  school: string;
  schoolYear: string;
  quarter: string;
  teacherName: string;
  teacherPosition: string;
  checkedBy: string;
  checkedByPosition: string;
  notedBy: string;
  notedByPosition: string;
}
