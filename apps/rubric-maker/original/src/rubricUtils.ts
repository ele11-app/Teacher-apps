import type { Criterion, Language } from './types';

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

export const SUBJECTS = [
  'English',
  'Filipino',
  'Mathematics',
  'Science',
  'Araling Panlipunan',
  'Edukasyon sa Pagpapakatao (EsP)',
  'Values Education',
  'Good Manners and Right Conduct (GMRC)',
  'MAPEH',
  'Music and Arts',
  'Physical Education and Health',
  'Technology and Livelihood Education (TLE)',
  'Edukasyong Pantahanan at Pangkabuhayan (EPP)',
  'Makabansa',
  'Language',
  'Reading and Literacy',
  'Oral Communication',
  'Reading and Writing',
  'Practical Research',
  'Empowerment Technologies',
  'Earth and Life Science',
  'General Mathematics',
  'Statistics and Probability',
  '21st Century Literature',
  'Contemporary Philippine Arts from the Regions',
  'Personal Development',
  'Understanding Culture, Society and Politics',
  'Entrepreneurship',
];

const LABELS: Record<Language, Record<number, string[]>> = {
  English: {
    3: ['Proficient', 'Developing', 'Beginning'],
    4: ['Excellent', 'Very Satisfactory', 'Satisfactory', 'Needs Improvement'],
    5: [
      'Outstanding',
      'Very Satisfactory',
      'Satisfactory',
      'Fairly Satisfactory',
      'Did Not Meet Expectations',
    ],
  },
  Filipino: {
    3: ['Mahusay', 'Umuunlad', 'Nagsisimula'],
    4: [
      'Napakahusay',
      'Mahusay',
      'Katamtaman',
      'Nangangailangan ng Pagsasanay',
    ],
    5: [
      'Natatangi',
      'Lubhang Kasiya-siya',
      'Kasiya-siya',
      'Bahagyang Kasiya-siya',
      'Hindi Nakaabot sa Inaasahan',
    ],
  },
};

const KINDER_LABELS: Record<Language, string[]> = {
  English: ['Consistent', 'Developing', 'Beginning'],
  Filipino: ['Palagian', 'Umuunlad', 'Nagsisimula'],
};

export function defaultLevelLabels(
  levels: number,
  gradeLevel: string,
  language: Language
): string[] {
  if (gradeLevel === 'Kindergarten' && levels === 3) {
    return [...KINDER_LABELS[language]];
  }
  return [...(LABELS[language][levels] ?? LABELS[language][4])];
}

/** Point ranges per level, index 0 = highest level. */
/** The criterion's own level ranges when valid, otherwise ranges split evenly from its max points. */
export function criterionRanges(c: Criterion, levels: number): Array<[number, number]> {
  const r = c.ranges;
  if (
    Array.isArray(r) &&
    r.length === levels &&
    r.every(x => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1])
  ) {
    return r;
  }
  return pointRanges(c.maxPoints, levels);
}

export function pointRanges(
  max: number,
  levels: number
): Array<[number, number]> {
  const m = Math.max(0, Math.floor(Number.isFinite(max) ? max : 0));
  const res: Array<[number, number]> = [];
  if (m < levels) {
    for (let i = 0; i < levels; i++) {
      const p = Math.round((m * (levels - i)) / levels);
      res.push([p, p]);
    }
    return res;
  }
  const b: number[] = [];
  for (let k = 0; k <= levels; k++) {
    b.push(Math.round((m * k) / levels));
  }
  for (let k = levels; k >= 1; k--) {
    const lo = k === 1 ? 1 : b[k - 1] + 1;
    res.push([lo, b[k]]);
  }
  return res;
}

/** Index (0 = highest) of the level whose point range contains the score. */
export function levelForScore(score: number, ranges: Array<[number, number]>): number {
  for (let i = 0; i < ranges.length; i++) {
    const [lo, hi] = ranges[i];
    if (score >= lo && score <= hi) return i;
  }
  if (ranges.length === 0) return 0;
  return score > ranges[0][1] ? 0 : ranges.length - 1;
}

/** True when the task produces a crafted or visual output (chart, diorama, portfolio, scrapbook, infographic...). */
export function isCraftedTask(task: string): boolean {
  return /\b(charts?|posters?|dioramas?|portfolios?|scrap ?books?|infographics?|info-graphics?|brochures?|collages?|models?|mock-?ups?|slogans?|comics?|booklets?|flip ?books?|journals?|albums?|maps?|timelines?|graphic organizers?|drawings?|draw|painting|paint|artworks?|crafts?|handicrafts?|murals?|banners?|flyers?|pamphlets?|leaflets?|magazines?|newsletters?|3d|exhibits?|displays?|puppets?|masks?|costumes?|cards?|bookmarks?|concept maps?|mind maps?|illustrat\w*|sketch\w*|tarpaulins?|placards?|signages?|decorat\w*|photo essays?|visual aids?|tsart|dyorama|islogan|plakard|larawan|iguhit|guhit|gumuhit|likha|lumikha|kolahe|portpolyo|mapa)\b/i.test(
    task
  );
}

export function formatRange(range: [number, number], dash = '–'): string {
  const [lo, hi] = range;
  const text = lo === hi ? `${hi}` : `${lo}${dash}${hi}`;
  return `${text} ${hi === 1 && lo === 1 ? 'pt' : 'pts'}`;
}
