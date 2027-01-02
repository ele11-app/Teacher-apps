// PowerPoint per session: what the AI writes (SlideDeck), and how the full deck is put together from the plan.
// The deck follows the lesson flow phase by phase; the check, exit ticket, test, performance task and answer key
// slides are taken straight from the plan (no AI), so they always match it. The "(Slide n)" labels in the
// lesson flow come from composeDeck, so they always point to the right slide.
import { modelOf, stepsOf } from './structures';
import type { GroupActivity, PerformanceTask, PictureRef, PlanData, SessionMaterials, SessionPlan, TestItem, TestSection } from '../types';
import { visualAidPictureText } from './normalize';
import { AK } from './activityKit';
import { diagramLabelBoxes, isPhilippineGrid } from './diagram';
import type { DiagramSpec } from './diagram';
import { sheetMapPoints } from './mapPoints';
import { coordsIn, isReserved, latText, lonText, pointName, practicePath, practicePoints, swapPoint } from './practicePoints';
import type { PracticePoint } from './practicePoints';
import { findGamePhase, repeats, tidyPlan, tidySession } from './questions';

export type SlideLayout = 'bullets' | 'question' | 'steps' | 'terms' | 'truefalse' | 'picture' | 'example' | 'statement';
export const SLIDE_LAYOUTS: SlideLayout[] = ['bullets', 'question', 'steps', 'terms', 'truefalse', 'picture', 'example', 'statement'];

/** One slide the AI wrote for a phase of the lesson flow. */
export interface AiSlide {
    /** Lesson flow phase (0-based). */
    phase: number;
    layout: SlideLayout;
    title: string;
    bullets: string[];
    question: string;
    /** Speaker notes: what the teacher says and does, expected answers, minutes. */
    notes: string;
    /** Show the session's Visual Aid picture on this slide. */
    useVisualAid: boolean;
    /** Words to find a free photo for this slide ('' = none). */
    pictureSearch: string;
    /** The photo found for this slide (kept in the device's picture store). */
    picture?: PictureRef | null;
    /** question / truefalse: the answer, shown on its own slide right after the question. */
    answer?: string;
}

/** The AI-written part of one session's PowerPoint. */
export interface SlideDeck {
    theme: string;
    /** "I can..." objectives for learners. */
    iCan: string[];
    slides: AiSlide[];
    /** Answers to the Quick Check items, in order (shown on the slide after the check). */
    checkAnswers?: string[];
    /** A model answer to the exit ticket (shown on the slide after it). */
    exitAnswer?: string;
    /** Search words for the title slide's photo: a real photo that makes learners curious (never the Visual Aid). */
    titlePictureSearch?: string;
    /** The photo found for the title slide. */
    titlePicture?: PictureRef | null;
    /** Search words for the photos shown big behind the slides (the board of the PowerPoint). */
    boardPictureSearches?: string[];
    /** The photos found for the board (each checked to fit the lesson). */
    boardPictures?: PictureRef[];
    madeAt: number;
}

// ---------- Themes ----------

export interface SlideTheme {
    id: string;
    name: string;
    /** Light background of the content slides. */
    bg: string;
    /** Strong color: title slide, title bars, numbers (white text on it). */
    accent: string;
    /** Dark color for titles on the light background. */
    dark: string;
    /** Soft panel color on the light background. */
    soft: string;
    /** Highlight for key words. */
    highlight: string;
    /** Main text color. */
    text: string;
    /** Bright complementary accent shown on the main color (tags, stripes); from the board photo. */
    pop?: string;
    /** A lighter tone of the main color (first line of the title, dots, small labels). */
    mid?: string;
}

/** Fixed themes, checked for contrast (white on accent, dark/text on bg and soft at least 4.5:1). */
export const THEMES: SlideTheme[] = [
    { id: 'earth', name: 'Earth and fire (volcanoes, earthquakes, heat, energy)', bg: 'FFF7ED', accent: 'C2410C', dark: '7C2D12', soft: 'FFEDD5', highlight: 'B45309', text: '292524' },
    { id: 'water', name: 'Water and sky (water, weather, climate, oceans, air)', bg: 'EFF6FF', accent: '1D4ED8', dark: '1E3A8A', soft: 'DBEAFE', highlight: '1D4ED8', text: '1F2937' },
    { id: 'nature', name: 'Nature (plants, animals, ecosystems, environment, farming)', bg: 'F0FDF4', accent: '15803D', dark: '14532D', soft: 'DCFCE7', highlight: '15803D', text: '1F2937' },
    { id: 'space', name: 'Space (astronomy, the solar system, light)', bg: 'EEF2FF', accent: '4338CA', dark: '312E81', soft: 'E0E7FF', highlight: '4338CA', text: '1F2937' },
    { id: 'health', name: 'Health and the body (human body, nutrition, health, PE)', bg: 'FFF1F2', accent: 'BE123C', dark: '881337', soft: 'FFE4E6', highlight: 'BE123C', text: '1F2937' },
    { id: 'math', name: 'Mathematics (numbers, geometry, measurement, data)', bg: 'F0FDFA', accent: '0F766E', dark: '134E4A', soft: 'CCFBF1', highlight: '0F766E', text: '1F2937' },
    { id: 'history', name: 'History and society (Araling Panlipunan, history, culture, economics)', bg: 'FDF8F0', accent: '92400E', dark: '78350F', soft: 'FBEBD3', highlight: '92400E', text: '292524' },
    { id: 'language', name: 'Language and literature (English, Filipino, reading, writing)', bg: 'F5F3FF', accent: '6D28D9', dark: '4C1D95', soft: 'EDE9FE', highlight: '6D28D9', text: '1F2937' },
    { id: 'tech', name: 'Technology and matter (TLE, ICT, chemistry, electricity, machines)', bg: 'ECFEFF', accent: '0E7490', dark: '164E63', soft: 'CFFAFE', highlight: '0E7490', text: '1F2937' },
    { id: 'arts', name: 'Arts and music (MAPEH arts, music, dance)', bg: 'FDF4FF', accent: 'A21CAF', dark: '701A75', soft: 'FAE8FF', highlight: 'A21CAF', text: '1F2937' },
    { id: 'values', name: 'Values (GMRC, Values Education, EsP, citizenship)', bg: 'FEFCE8', accent: 'A16207', dark: '713F12', soft: 'FEF3C7', highlight: 'A16207', text: '292524' },
    { id: 'classic', name: 'Classic (any other topic)', bg: 'F8FAFC', accent: '1D3557', dark: '1D3557', soft: 'E2E8F0', highlight: 'B45309', text: '1F2937' },
];

export function themeById(id: string): SlideTheme {
    return THEMES.find((t) => t.id === id) || THEMES[THEMES.length - 1];
}

/** A theme from the learning area and topic, when the AI did not pick one. */
export function guessTheme(area: string, topic: string): string {
    const t = (area + ' ' + topic).toLowerCase();
    const rules: [RegExp, string][] = [
        [/volcan|earthquake|bulkan|lindol|heat|init|energy|enerhiya|fire|apoy|rock|bato/, 'earth'],
        [/water|tubig|weather|panahon|climate|klima|ocean|karagatan|typhoon|bagyo|cloud|ulap|rain|ulan|air\b|hangin/, 'water'],
        [/plant|halaman|animal|hayop|ecosystem|ecolog|environment|kapaligiran|farm|agri|cell|selula/, 'nature'],
        [/space|planet|solar|star|bituin|moon|buwan|astronom|light|liwanag/, 'space'],
        [/health|kalusugan|body|katawan|nutrition|nutrisyon|physical education|\bpe\b|sakit|disease/, 'health'],
        [/math|matematika|number|bilang|fraction|geometry|algebra|measure|sukat|statistic|probab/, 'math'],
        [/araling panlipunan|\bap\b|history|kasaysayan|culture|kultura|econom|ekonomiya|society|lipunan|government|pamahalaan/, 'history'],
        [/english|filipino|reading|pagbasa|writing|pagsulat|literature|panitikan|grammar|gramatika|language|wika/, 'language'],
        [/tle|ict|technology|teknolohiya|computer|chemistr|matter|materya|electric|kuryente|machine|makina/, 'tech'],
        [/mapeh|music|musika|arts|sining|dance|sayaw/, 'arts'],
        [/gmrc|values|esp|edukasyon sa pagpapakatao|good manners|citizenship|pagpapahalaga/, 'values'],
    ];
    for (const [rx, id] of rules) if (rx.test(t)) return id;
    return 'classic';
}

// ---------- Where the plan's own slides go in the flow ----------

const RX_TEST = /end-of-lesson|pangwakas|summative|\btest\b|pagsusulit/i;
const RX_CHECK = /assess|check|formative|evaluat|pagtataya|pagsusuri|tayahin/i;
const RX_PRACTICE = /independent|application|apply|practice|pagsasanay|paglalapat/i;
const RX_EXIT = /exit|synthes|clos|wrap|reflect|paglalahat|pagbubuod|lagom|pagninilay|repleksiyon/i;

export interface InsertPhases {
    /** Phase (0-based) where the formative check questions go. */
    check: number;
    /** Phase where the exit ticket goes. */
    exit: number;
    /** Phase where the end-of-lesson test goes (-1 = no test in this session). */
    test: number;
    /** Phase where the performance task is introduced (-1 = not in this session). */
    pt: number;
}

/** Where the check, exit ticket, test and performance task slides go, from the phase names (same result every time). */
export function insertPhases(sp: SessionPlan, withTest: boolean, withPt: boolean): InsertPhases {
    const names = sp.flow.map((p) => p.phase || '');
    const n = names.length;
    const lastIdx = (rx: RegExp, skip = -1) => {
        for (let i = n - 1; i >= 0; i--) if (i !== skip && rx.test(names[i])) return i;
        return -1;
    };
    let test = -1;
    if (withTest && n) {
        test = lastIdx(RX_TEST);
        if (test < 0) test = n - 1;
    }
    const lastNonTest = test === n - 1 && n > 1 ? n - 2 : n - 1;
    // The formative check: the phase its "administration" names, else an assessment phase, else practice, else synthesis.
    const admin = (sp.formative.administration + ' ' + sp.formative.description).toLowerCase();
    let check = -1;
    for (let i = 0; i < n; i++) {
        const nm = names[i].toLowerCase().replace(/\(.*?\)/g, '').trim();
        if (i !== test && nm.length > 3 && admin.includes(nm)) check = i;
    }
    if (check < 0) check = lastIdx(RX_CHECK, test);
    if (check < 0) check = lastIdx(RX_PRACTICE, test);
    if (check < 0) check = lastIdx(RX_EXIT, test);
    if (check < 0) check = Math.max(0, lastNonTest);
    let exit = lastIdx(RX_EXIT, test);
    if (exit < 0 || exit < check) exit = Math.max(check, lastNonTest);
    return { check, exit, test, pt: withPt ? Math.max(0, lastNonTest) : -1 };
}

// ---------- Splitting the AI work (each request must finish within 30 seconds) ----------

/** Most AI-written slides per session (title and objectives make 25). */
export const MAX_AI_SLIDES = 23;

export interface DeckPart {
    index: number;
    of: number;
    /** Phases covered (0-based, inclusive). */
    from: number;
    to: number;
    maxSlides: number;
}

/** One request for short sessions; two (first and second half of the flow) for longer ones. */
export function deckParts(sp: SessionPlan, minutes: number): DeckPart[] {
    const n = Math.max(1, sp.flow.length);
    if (n < 4 || minutes < 40) return [{ index: 1, of: 1, from: 0, to: n - 1, maxSlides: Math.min(14, MAX_AI_SLIDES) }];
    const half = Math.ceil(n / 2);
    return [
        { index: 1, of: 2, from: 0, to: half - 1, maxSlides: 12 },
        { index: 2, of: 2, from: half, to: n - 1, maxSlides: 11 },
    ];
}

/** What one slides request needs from the plan (sent to the server). */
export function slideSource(
    d: { form: PlanData['form']; frame: PlanData['frame'] },
    k: number,
    sp: SessionPlan,
    mats: SessionMaterials | null,
    ins: InsertPhases,
    part: DeckPart,
    hasPicture: boolean,
    searchPhotos: boolean,
) {
    const fs = d.frame.sessions[k - 1];
    return {
        session: k,
        sessions: d.frame.sessions.length,
        lessonTitle: d.frame.lessonTitle,
        focus: fs ? fs.focus : '',
        objectives: fs ? fs.objectives.filter((o) => o && o.trim()) : [],
        minutes: d.form.minutes,
        flow: sp.flow.map((p, i) => ({ n: i + 1, phase: p.phase, minutes: p.minutes, teacher: p.teacher, students: p.students, questions: p.questions })),
        mainActivity: sp.mainActivity,
        examples: sp.examples.slice(0, 6),
        closing: sp.synthesis.closing,
        realLife: sp.synthesis.realLife,
        homework: sp.waysForward.homework,
        materials: mats
            ? {
                  keyConcepts: mats.teacherNotes.keyConcepts.slice(0, 8),
                  workedExamples: mats.teacherNotes.workedExamples.slice(0, 4),
                  misconceptions: mats.teacherNotes.misconceptions.slice(0, 4),
                  keyTerms: mats.reading.keyTerms.slice(0, 8),
                  activityTitle: mats.activitySheet.title,
                  grouping: mats.activitySheet.grouping,
                  materialsNeeded: mats.activitySheet.materialsNeeded.slice(0, 8),
                  // The stations and the experiment, so the slides show them too.
                  instructions: [
                      ...(mats.activitySheet.experiment && mats.activitySheet.experiment.question ? ['Experiment: ' + mats.activitySheet.experiment.question] : []),
                      ...mats.activitySheet.instructions.slice(0, (mats.activitySheet.stations || []).length ? 5 : 10),
                      ...(mats.activitySheet.stations || []).map((x) => x.name + (x.task ? ': ' + x.task : '')),
                  ].slice(0, 10),
                  tasks: mats.activitySheet.tasks.slice(0, 8),
                  visualTitle: mats.visualAid.title,
                  wordCards: mats.visualAid.wordCards.slice(0, 10),
                  pictureCaption: hasPicture ? visualAidPictureText(mats) : '',
              }
            : null,
        checkTasks: sp.formative.tasks.slice(0, 8),
        exitTicket: sp.synthesis.exitTicket,
        inserts: { check: ins.check + 1, exit: ins.exit + 1, test: ins.test + 1, pt: ins.pt + 1 },
        part: { index: part.index, of: part.of, from: part.from + 1, to: part.to + 1, maxSlides: part.maxSlides },
        pictures: searchPhotos,
    };
}

// ---------- Checking what the AI wrote (no AI) ----------

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strs = (v: unknown, items: number, max: number): string[] =>
    Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, items) : [];
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** "None", "N/A", "Wala" and the like mean nothing. */
const none = (t: string): string => (/^(none|n\/a|na|wala|-+|null)\.?$/i.test(t) ? '' : t);

/**
 * Puts the parts together and checks them against the lesson flow: slides are in flow order and inside their part's
 * phases, at most MAX_AI_SLIDES, no answer-key text on a slide. (composeDeck gives every phase at least one slide.)
 */
export function normalizeDeck(
    rawParts: unknown[],
    parts: DeckPart[],
    sp: SessionPlan,
    mats: SessionMaterials | null,
    fallbackTheme: string,
    objectives: string[],
    language = 'English',
): SlideDeck {
    const first = obj(rawParts[0]);
    const theme = THEMES.some((t) => t.id === first.theme) ? String(first.theme) : fallbackTheme;
    let iCan = strs(first.iCan, 3, 200);
    if (!iCan.length) iCan = objectives.filter(Boolean).slice(0, 3);
    const n = sp.flow.length;
    let slides: AiSlide[] = [];
    rawParts.forEach((raw, pi) => {
        const part = parts[pi];
        const list = Array.isArray(obj(raw).slides) ? (obj(raw).slides as unknown[]) : [];
        list.forEach((x) => {
            const o = obj(x);
            let phase = Math.round(Number(o.phase)) - 1;
            if (!Number.isFinite(phase)) phase = part ? part.from : 0;
            if (part) phase = Math.min(part.to, Math.max(part.from, phase));
            phase = Math.min(Math.max(0, n - 1), Math.max(0, phase));
            const layout = SLIDE_LAYOUTS.includes(o.layout as SlideLayout) ? (o.layout as SlideLayout) : 'bullets';
            const s: AiSlide = {
                phase,
                layout,
                title: str(o.title, 100),
                bullets: strs(o.bullets, 6, 200).map(none).filter(Boolean),
                question: none(str(o.question, 260)),
                notes: none(str(o.notes, 900)),
                useVisualAid: o.useVisualAid === true,
                pictureSearch: none(str(o.pictureSearch, 60)),
                answer: none(str(o.answer, 400)),
            };
            if (s.title || s.bullets.length || s.question) slides.push(separateAnswer(s, language));
        });
    });
    // Flow order (the AI's order is kept within a phase).
    slides = slides.map((s, i) => ({ s, i })).sort((a, b) => a.s.phase - b.s.phase || a.i - b.i).map((x) => x.s);
    // At most MAX_AI_SLIDES: take from the phase with the most slides (each keeps at least one).
    while (slides.length > MAX_AI_SLIDES) {
        const count = new Map<number, number>();
        slides.forEach((s) => count.set(s.phase, (count.get(s.phase) || 0) + 1));
        let best = -1;
        let most = 1;
        count.forEach((c, p) => {
            if (c > most) {
                most = c;
                best = p;
            }
        });
        if (best < 0) break;
        let idx = -1;
        slides.forEach((s, i) => {
            if (s.phase === best) idx = i;
        });
        slides.splice(idx, 1);
    }
    // No answers on the slides: lines that repeat the activity sheet's answer key are moved to the notes.
    const answers = (mats ? mats.activitySheet.answerKey : []).map((a) => a.toLowerCase().replace(/^\s*\d+[.)]\s*/, '').trim()).filter((a) => a.length > 12);
    const leaks = (t: string) => answers.some((a) => t.toLowerCase().includes(a));
    slides = slides.map((s) => {
        const moved = s.bullets.filter(leaks);
        if (!moved.length) return s;
        return { ...s, bullets: s.bullets.filter((b) => !leaks(b)), notes: (s.notes + ' Answers: ' + moved.join(' / ')).trim() };
    });
    // The Visual Aid only from the phase where the lesson flow uses it ("Post Visual Aid 1D"): never earlier, so the
    // slides follow the plan's order and do not show the lesson's answer before its time. A picture slide made for it
    // moves to that phase; other slides keep their text without the picture.
    const from = visualAidPhase(sp, mats);
    if (from > 0) {
        const early = (s: AiSlide) => s.useVisualAid && s.phase < from;
        const moved = slides.filter((s) => early(s) && s.layout === 'picture').map((s) => ({ ...s, phase: from }));
        slides = slides.filter((s) => !(early(s) && s.layout === 'picture')).map((s) => (early(s) ? { ...s, useVisualAid: false } : s));
        if (moved.length) {
            const at = slides.findIndex((s) => s.phase >= from);
            slides.splice(at < 0 ? slides.length : at, 0, ...moved);
        }
    }
    // The Visual Aid picture on at most 2 slides; photo searches on at most 5.
    let vis = 0;
    let search = 0;
    slides = slides.map((s) => {
        const useVisualAid = s.useVisualAid && vis < 2;
        if (useVisualAid) vis += 1;
        let pictureSearch = useVisualAid ? '' : s.pictureSearch;
        if (pictureSearch && (search >= 5 || s.layout === 'question' || s.layout === 'truefalse')) pictureSearch = '';
        if (pictureSearch) search += 1;
        return { ...s, useVisualAid, pictureSearch };
    });
    const pick = (key: string, items: number) => {
        for (const raw of rawParts) {
            const list = strs(obj(raw)[key], items, 300).map(none);
            if (list.some(Boolean)) return list;
        }
        return [];
    };
    const checkAnswers = pick('checkAnswers', 10);
    let exitAnswer = '';
    rawParts.forEach((raw) => {
        if (!exitAnswer) exitAnswer = none(str(obj(raw).exitAnswer, 500));
    });
    const titlePictureSearch = none(str(first.titlePictureSearch, 60));
    const boardPictureSearches = strs(first.boardPictureSearches, 3, 60).map(none).filter(Boolean);
    return { theme, iCan, slides, checkAnswers, exitAnswer, titlePictureSearch, boardPictureSearches, madeAt: Date.now() };
}

/**
 * The first phase (0-based) whose teacher or learner lines use the Visual Aid (e.g., "Post Visual Aid 1D", or its
 * title), or -1 when the flow never names it.
 */
export function visualAidPhase(sp: SessionPlan, mats: SessionMaterials | null): number {
    const title = mats ? (mats.visualAid.title || '').trim().toLowerCase() : '';
    for (let i = 0; i < sp.flow.length; i++) {
        const ph = sp.flow[i];
        const t = [...(ph.teacher || []), ...(ph.students || []), ...(ph.questions || [])].join(' ').toLowerCase();
        if (/\bvisual aid\b/.test(t) || (title.length >= 8 && t.includes(title))) return i;
    }
    return -1;
}

/** "Expected: ..." or "Answer: ..." in the notes (decks made before answers had their own field). */
function answerFromNotes(notes: string): string {
    const m = notes.match(/(?:expected(?: answers?)?|answers?|sagot|tamang sagot)\s*[:\-–]\s*([^\n]+)/i);
    return m ? m[1].trim() : '';
}

const ANSWER_LINE = /^(answers?|sagot|tamang sagot|expected( answers?)?|possible answers?|halimbawang sagot|key)\s*[:\-–]\s*/i;

/**
 * Where an answer starts inside a question or task: "Answer:", "(Answer: ...)", "Expected answer:", "Sagot:", "Key:" ...
 * after the start of a sentence or a bracket, so "Write your answer: ..." is not taken for one.
 */
const ANSWER_MARK =
    /(^|[.?!;\n—–]\s*|\s*[([]\s*)((?:the\s+)?(?:correct|expected|possible|sample|model|suggested)\s+(?:answers?|responses?)|answers?(?:\s+key)?|ans\.?|(?:tamang|posibleng|inaasahang|halimbawang)\s+sagot|sagot|expected|key)\s*(?::|=|\s[-–]\s)\s*/i;

/**
 * A question or task with its answer written in it (the lesson plan keeps them together for the teacher), split into
 * what learners see and the answer. Learner slides never show the answer next to its question.
 */
export function splitAnswer(text: string): { question: string; answer: string } {
    const t = (text || '').trim();
    const m = ANSWER_MARK.exec(t);
    if (!m) return { question: t, answer: '' };
    const lead = m[1];
    let question = t.slice(0, m.index + (/^[.?!]/.test(lead.trim()) ? 1 : 0)).trim();
    let answer = t.slice(m.index + m[0].length).trim();
    if (/[([]/.test(lead)) {
        // "(Answer: X) then ..." : the answer ends at the closing bracket; the rest stays with the question.
        const close = answer.search(/[)\]]/);
        if (close >= 0) {
            const rest = answer.slice(close + 1).trim();
            answer = answer.slice(0, close).trim();
            if (rest) question = (question + ' ' + rest).trim();
        }
    }
    question = question.replace(/[\s:;,—–-]+$/, '');
    if (question.length < 5 || !answer) return { question: t, answer: '' };
    return { question, answer };
}

/** An answer as the lines of its slide: "1. ... 2. ... 3. ..." written on one line become one line each. */
export function answerLines(text: string): string[] {
    const lines = (text || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
    if (lines.length === 1 && (lines[0].match(/(?:^|\s)\d{1,2}[.)]\s/g) || []).length >= 2) {
        return lines[0].split(/\s(?=\d{1,2}[.)]\s)/).map((x) => x.trim().replace(/[,;]$/, '')).filter(Boolean);
    }
    return lines;
}

/**
 * Questions and answers never share a slide: answer lines on a question slide move to its answer (shown on the next
 * slide), and a "bullets" slide whose title asks a question becomes a question slide with its lines as the answer.
 */
function separateAnswer(s: AiSlide, language: string): AiSlide {
    let { layout, title, bullets, question } = s;
    let answer = s.answer || '';
    // An answer written inside the question ("... ? Answer: ...") moves to the answer slide.
    const inQ = splitAnswer(question);
    if (inQ.answer) {
        question = inQ.question;
        if (layout === 'example') {
            if (!bullets.length) bullets = [inQ.answer];
        } else if (!answer) answer = inQ.answer;
    }
    if (layout === 'bullets' && !question && /\?\s*$/.test(title) && bullets.length) {
        question = title;
        title = language === 'Filipino' ? 'Pag-isipan' : 'Think About It';
        answer = answer || bullets.join('\n');
        bullets = [];
        layout = 'question';
    }
    if (layout === 'question' || layout === 'truefalse') {
        const moved = bullets.filter((b) => ANSWER_LINE.test(b));
        const a = answer.toLowerCase();
        bullets = bullets.filter((b) => !ANSWER_LINE.test(b) && !(a.length > 8 && b.length > 8 && (a.includes(b.toLowerCase()) || b.toLowerCase().includes(a))));
        if (moved.length && !answer) answer = moved.map((b) => b.replace(ANSWER_LINE, '')).join('\n');
        bullets = bullets.map((b) => splitAnswer(b).question).slice(0, 2);
    }
    return { ...s, layout, title, bullets, question, answer };
}

// ---------- The full deck ----------

export type SlideKind = 'title' | 'objectives' | 'lesson' | 'answer' | 'check' | 'exit' | 'testIntro' | 'test' | 'ptask' | 'keyDivider' | 'key' | 'partTitle';

export interface ComposedSlide {
    kind: SlideKind;
    /** The opening routine (attendance, rules) shown with the title, for plans whose flow has no Opening Routine part. */
    routine?: boolean;
    /** Lesson flow phase (0-based); -1 for the answer key. */
    phase: number;
    layout: SlideLayout | 'title' | 'table' | 'divider' | 'matching' | 'answer' | 'problem';
    /** Small label above the title (e.g., the phase name). */
    tag: string;
    title: string;
    bullets: string[];
    question: string;
    notes: string;
    picture?: PictureRef | null;
    /** For tables (rubric, answer key, matching). */
    table?: { headers: string[]; rows: string[][]; widths?: number[] };
    /** Numbered list (steps, test items). */
    numbered?: boolean;
    /** Minutes of the lesson flow part this slide is in (slides of a flow part only). */
    minutes?: number;
    /** Items of a test slide (question + choices). */
    items?: { number: number; question: string; choices: string[]; statements: string[]; blank: boolean }[];
    /** Answer slides: the question being answered (shown small above the answer). */
    prompt?: string;
    /** Answer slides for a list of questions (e.g., the Quick Check). */
    pairs?: { q: string; a: string }[];
    /** The number of the first step, when a long solution continues from the slide before. */
    startAt?: number;
    /** A teacher-led simulation: the slide is shown in several frames (one per click), Morph animating the changes. */
    demo?: Demo;
    /** Question slides: the answer, shown under the question on a click. */
    reveal?: string[];
    /** With clicks: the click from which each bullet shows (0 = from the start). */
    bulletAt?: number[];
    /** A page for the teacher to print; it is skipped in the slide show. */
    hidden?: boolean;
    /** A list to look up, not to read aloud (references): normal text, not the largest that fits. */
    small?: boolean;
}

/** A point on a grid or map (x = longitude, y = latitude on a map). */
export interface DemoPoint {
    label: string;
    x: number;
    y: number;
}

/**
 * The teacher-led simulations, made from the lesson's own data so they work for any topic:
 * - plot: modelling one point (the x line slides up, the y line slides across, the dot drops onto the crossing);
 * - points: the points appear one per click (learners say where each goes first);
 * - track: a marker moves from point to point leaving a trail (e.g. a typhoon's path);
 * - reveal: the stages of a cycle or process appear one per click (boxes as fractions of the picture);
 * - list: the slide's steps appear one per click (worked solutions, modelled procedures).
 */
export type Demo =
    | { kind: 'plot'; spec: DiagramSpec; point: DemoPoint; steps: string[] }
    | { kind: 'points'; spec: DiagramSpec; points: DemoPoint[] }
    | { kind: 'track'; spec: DiagramSpec; points: DemoPoint[] }
    | { kind: 'reveal'; boxes: { x: number; y: number; w: number; h: number; label: string; detail: string }[] }
    | { kind: 'list' }
    /** A map on which learners see what latitude and longitude lines are. */
    | { kind: 'lines'; spec: DiagramSpec }
    /** From a point to its coordinates: the point first, then the lines back to the sides. */
    | { kind: 'read'; spec: DiagramSpec; point: DemoPoint }
    /** A boundary drawn corner by corner. */
    | { kind: 'border'; spec: DiagramSpec; points: DemoPoint[] }
    /** Points judged against a boundary: inside or outside, one answer per click (worked out by the app). */
    | { kind: 'check'; spec: DiagramSpec; border: DemoPoint[]; points: (DemoPoint & { verdict: string; why: string; inside: boolean; tag?: string })[] }
    /** Points simply shown on the map (and a boundary, when there is one). */
    | { kind: 'mark'; spec: DiagramSpec; border?: DemoPoint[]; points: DemoPoint[] }
    /** A model of something with parts (structures.ts): built by clicks, named by the class, shown (one part bright), or blank to label. */
    | { kind: 'model'; id: string; mode: 'build' | 'quiz' | 'show' | 'blank'; part?: number };

/** How many PowerPoint slides (clicks) a slide takes: one, or one per frame of its simulation. */
/**
 * How many clicks (slides) a slide takes. Whatever the class is asked to try comes first and its answer on the NEXT
 * click: a point's coordinates, then the point on the map; the next position on a path, then the path drawn to it;
 * each question of an answer list, then its answer.
 */
export function framesOf(s: ComposedSlide): number {
    const d = s.demo;
    if (!d) return s.pairs && s.pairs.length ? s.pairs.length * 2 : 1;
    if (d.kind === 'plot') return 4;
    if (d.kind === 'points') return Math.max(1, d.points.length * 2);
    if (d.kind === 'track') return Math.max(1, d.points.length * 2 - 1);
    if (d.kind === 'reveal') return d.boxes.length + 1;
    if (d.kind !== 'list') return clicksOf(s);
    return Math.max(1, s.bullets.length);
}

/** How many states a slide has when its clicks happen inside the one slide (PowerPoint animations). */
export function clicksOf(s: ComposedSlide): number {
    const d = s.demo;
    if (s.reveal && s.reveal.length) return 2;
    if (!d) return s.pairs && s.pairs.length ? s.pairs.length + 1 : 1;
    if (d.kind === 'plot' || d.kind === 'lines') return 4;
    if (d.kind === 'read') return 3;
    if (d.kind === 'border') return d.points.length + 2;
    if (d.kind === 'check' || d.kind === 'points') return d.points.length + 1;
    if (d.kind === 'track') return d.points.length;
    if (d.kind === 'reveal') return d.boxes.length + 1;
    if (d.kind === 'mark') return 1;
    if (d.kind === 'model') {
        const m = modelOf(d.id);
        return !m || d.mode === 'show' || d.mode === 'blank' ? 1 : (d.mode === 'quiz' ? m.parts.length : stepsOf(m)) + 1;
    }
    return s.bullets.length + 1;
}

interface SlideLabels {
    iCan: string;
    check: string;
    checkNote: string;
    exit: string;
    homework: string;
    exitNote: string;
    test: string;
    directions: string;
    time: string;
    minutes: string;
    pt: string;
    ptSteps: string;
    ptMaterials: string;
    ptOutput: string;
    ptGrouping: string;
    ptDue: string;
    ptRubric: string;
    criterion: string;
    levels: string[];
    keyTitle: string;
    keyNote: string;
    keyActivity: string;
    keyCheck: string;
    keyTest: string;
    answer: string;
    session: string;
    columnA: string;
    columnB: string;
    statement: string;
    trueFalse: string;
    afterSession: string;
    continued: string;
    answerTitle: string;
    answersTitle: string;
    solution: string;
    example: string;
    checkAnswers: string;
    exitAnswer: string;
}

const LABELS: Record<'English' | 'Filipino', SlideLabels> = {
    English: {
        iCan: 'Today, I can…',
        check: 'Quick Check',
        checkNote: 'Answer on your own paper.',
        exit: 'Exit Ticket',
        homework: 'Homework',
        exitNote: 'Answer on your own paper, on your own.',
        test: 'End-of-Lesson Test',
        directions: 'Directions',
        time: 'Time',
        minutes: 'minutes',
        pt: 'Performance Task',
        ptSteps: 'Steps',
        ptMaterials: 'Materials',
        ptOutput: 'Output',
        ptGrouping: 'Grouping',
        ptDue: 'Due',
        ptRubric: 'Rubric',
        criterion: 'Criterion',
        levels: ['4 – Excellent', '3 – Good', '2 – Fair', '1 – Needs improvement'],
        keyTitle: 'Answer Key',
        keyNote: 'Show only after the learners finish.',
        keyActivity: 'Activity Sheet',
        keyCheck: 'Exit Ticket – scoring guide',
        keyTest: 'End-of-Lesson Test',
        answer: 'Answer',
        session: 'Session',
        columnA: 'Column A',
        columnB: 'Column B',
        statement: 'Statement',
        trueFalse: 'TRUE or FALSE?',
        afterSession: 'After Session',
        continued: '(continued)',
        answerTitle: 'Answer',
        answersTitle: 'Possible Answers',
        solution: 'Solution',
        example: 'Example',
        checkAnswers: 'Quick Check: Answers',
        exitAnswer: 'Exit Ticket: Possible Answer',
    },
    Filipino: {
        iCan: 'Sa araw na ito, kaya kong…',
        check: 'Mabilisang Pagsusuri',
        checkNote: 'Sagutin sa sariling papel.',
        exit: 'Exit Ticket',
        homework: 'Takdang-Aralin',
        exitNote: 'Sagutin nang mag-isa sa sariling papel.',
        test: 'Pangwakas na Pagtataya',
        directions: 'Panuto',
        time: 'Oras',
        minutes: 'minuto',
        pt: 'Gawaing Pagganap',
        ptSteps: 'Mga Hakbang',
        ptMaterials: 'Mga Kagamitan',
        ptOutput: 'Awtput',
        ptGrouping: 'Pangkatan',
        ptDue: 'Ipapasa',
        ptRubric: 'Rubrik',
        criterion: 'Pamantayan',
        levels: ['4 – Napakahusay', '3 – Mahusay', '2 – Katamtaman', '1 – Kailangan pang paunlarin'],
        keyTitle: 'Susi sa Pagwawasto',
        keyNote: 'Ipakita lamang pagkatapos sumagot ng mga mag-aaral.',
        keyActivity: 'Activity Sheet',
        keyCheck: 'Exit Ticket – gabay sa pagmamarka',
        keyTest: 'Pangwakas na Pagtataya',
        answer: 'Sagot',
        session: 'Sesyon',
        columnA: 'Hanay A',
        columnB: 'Hanay B',
        statement: 'Pahayag',
        trueFalse: 'TAMA o MALI?',
        afterSession: 'Pagkatapos ng Sesyon',
        continued: '(karugtong)',
        answerTitle: 'Sagot',
        answersTitle: 'Mga Posibleng Sagot',
        solution: 'Solusyon',
        example: 'Halimbawa',
        checkAnswers: 'Mabilisang Pagsusuri: Mga Sagot',
        exitAnswer: 'Exit Ticket: Posibleng Sagot',
    },
};

export function slideLabels(language: string): SlideLabels {
    return language === 'Filipino' ? LABELS.Filipino : LABELS.English;
}

/** True when the slide text already asks this guiding question (most of its key words, in any wording close to it). */
export function sameQuestion(q: string, text: string): boolean {
    const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
    const qw = Array.from(new Set(words(q)));
    if (!qw.length) return true;
    const tw = new Set(words(text));
    return qw.filter((w) => tw.has(w)).length / qw.length >= 0.75;
}

/** Groups items so each slide stays readable: weights add up to at most 1 per slide. */
export function packItems<T>(items: T[], weight: (x: T) => number): T[][] {
    const out: T[][] = [];
    let cur: T[] = [];
    let w = 0;
    items.forEach((it) => {
        const x = weight(it);
        if (cur.length && w + x > 1.001) {
            out.push(cur);
            cur = [];
            w = 0;
        }
        cur.push(it);
        w += x;
    });
    if (cur.length) out.push(cur);
    return out;
}

const isTF = (it: TestItem) => /true|false|tama|mali/i.test(it.format) && !it.choices.length && !it.statements.length;
const isOpenItem = (it: TestItem) => /open|constructed|short answer|essay|performance|explain/i.test(it.format) && !it.choices.length && !it.statements.length;

function itemWeight(it: TestItem): number {
    if (it.statements.length) return 1;
    if (isTF(it)) return 0.25;
    if (it.choices.length) {
        const len = it.question.length + it.choices.join(' ').length;
        return len > 260 ? 1 : 0.5;
    }
    if (isOpenItem(it)) return 0.5;
    return 1 / 3;
}

function testSlides(sections: TestSection[], L: SlideLabels, phase: number, title: string, directions: string, minutes: number): ComposedSlide[] {
    const out: ComposedSlide[] = [];
    out.push({
        kind: 'testIntro',
        phase,
        layout: 'statement',
        tag: L.test,
        title: title || L.test,
        bullets: [directions, minutes ? L.time + ': ' + minutes + ' ' + L.minutes : ''].filter(Boolean),
        question: '',
        notes: '',
    });
    sections.forEach((sec) => {
        const head = sec.title + (sec.context ? ' – ' + sec.context : '');
        if (sec.stimulus || sec.tableRows.length) {
            out.push({
                kind: 'test',
                phase,
                layout: sec.tableRows.length ? 'table' : 'statement',
                tag: L.test,
                title: head,
                bullets: [sec.directions, sec.stimulus].filter(Boolean),
                question: '',
                notes: '',
                table: sec.tableRows.length ? { headers: sec.tableHeaders, rows: sec.tableRows.map((r) => r.cells) } : undefined,
            });
        }
        if (sec.matchingOptions.length) {
            const max = Math.max(sec.items.length, sec.matchingOptions.length);
            const rows: string[][] = [];
            for (let i = 0; i < max; i++) {
                const it = sec.items[i];
                const opt = sec.matchingOptions[i];
                rows.push([it ? '____ ' + it.number + '. ' + it.question : '', opt ? 'ABCDEFGHIJKLMNOP'[i] + '. ' + opt : '']);
            }
            for (let i = 0; i < rows.length; i += 6) {
                out.push({
                    kind: 'test',
                    phase,
                    layout: 'matching',
                    tag: L.test,
                    title: head + (i ? ' ' + L.continued : ''),
                    bullets: i ? [] : [sec.directions].filter(Boolean),
                    question: '',
                    notes: '',
                    table: { headers: [L.columnA, L.columnB], rows: rows.slice(i, i + 6), widths: [0.55, 0.45] },
                });
            }
            return;
        }
        packItems(sec.items, itemWeight).forEach((group, gi) => {
            out.push({
                kind: 'test',
                phase,
                layout: 'question',
                tag: L.test,
                title: head + (gi ? ' ' + L.continued : ''),
                bullets: gi ? [] : [sec.directions].filter(Boolean),
                question: '',
                notes: '',
                items: group.map((it) => ({ number: it.number, question: splitAnswer(it.question).question, choices: it.choices, statements: it.statements, blank: !it.choices.length && !it.statements.length && !isTF(it) })),
            });
        });
    });
    return out;
}

function ptaskSlides(pt: PerformanceTask, L: SlideLabels, phase: number): ComposedSlide[] {
    const due = pt.dueSession ? L.afterSession + ' ' + pt.dueSession : '';
    const out: ComposedSlide[] = [
        {
            kind: 'ptask',
            phase,
            layout: 'bullets',
            tag: L.pt,
            title: pt.title || L.pt,
            bullets: [pt.task, pt.output ? L.ptOutput + ': ' + pt.output : '', pt.grouping ? L.ptGrouping + ': ' + pt.grouping : '', due ? L.ptDue + ': ' + due : ''].filter(Boolean),
            question: '',
            notes: pt.fromBow ? 'BoW: ' + pt.fromBow : '',
        },
    ];
    if (pt.steps.length) {
        out.push({
            kind: 'ptask',
            phase,
            layout: 'steps',
            tag: L.pt,
            title: L.ptSteps,
            bullets: pt.steps.slice(0, 8),
            question: '',
            notes: pt.materials.length ? L.ptMaterials + ': ' + pt.materials.join(', ') : '',
            numbered: true,
        });
    }
    if (pt.rubric.length) {
        out.push({
            kind: 'ptask',
            phase,
            layout: 'table',
            tag: L.pt,
            title: L.ptRubric,
            bullets: [],
            question: '',
            notes: '',
            table: { headers: [L.criterion, ...L.levels], rows: pt.rubric.slice(0, 5).map((r) => [r.criterion, r.excellent, r.good, r.fair, r.poor]), widths: [0.2, 0.2, 0.2, 0.2, 0.2] },
        });
    }
    return out;
}

/** Splits text such as "1. a; 2. b" into lines for a slide. */
function lines(text: string): string[] {
    return text
        .replace(/\.\s+(?=\d+[.)]\s)/g, '.\n')
        .split(/\n|;\s+(?=\d)/)
        .map((x) => x.trim())
        .filter(Boolean);
}

/**
 * The whole PowerPoint of session k, in flow order: title, objectives, the AI slides of each phase with the plan's
 * own check / exit ticket / performance task / test slides in the phase where they are given, then the answer key.
 */
/** The phase where learners work on Activity Sheet C (where its plotting map is shown). */
function findSheetPhase(sp: SessionPlan, k: number, game: GroupActivity | null): number {
    if (game && game.use === 'main') return findGamePhase(sp, game);
    const words = (ph: SessionPlan['flow'][number]) => (ph.phase + ' ' + ph.teacher.join(' ') + ' ' + ph.students.join(' ')).toLowerCase();
    const ma = sp.mainActivity.title.toLowerCase();
    let i = sp.flow.findIndex((ph) => new RegExp('activity sheet|' + k + 'c\\b|plot|map').test(words(ph)) || (!!ma && words(ph).includes(ma)));
    if (i >= 0) return i;
    i = sp.flow.findIndex((ph) => /collaborat|practice|guided|explor|model/i.test(ph.phase));
    return i >= 0 ? i : Math.min(sp.flow.length - 1, 2);
}

/** Map positions as people read them: 8°N, 138°E. */
function pointText(p: { label: string; x: number; y: number }, map: boolean): string {
    if (!map) return (p.label ? p.label + ': ' : '') + '(' + p.x + ', ' + p.y + ')';
    const lon = ((((p.x + 180) % 360) + 360) % 360) - 180;
    const lat = Math.round(Math.abs(p.y) * 100) / 100 + '°' + (p.y > 0 ? 'N' : p.y < 0 ? 'S' : '');
    const lo = Math.round(Math.abs(lon) * 100) / 100 + '°' + (lon > 0 ? 'E' : lon < 0 ? 'W' : '');
    return (p.label ? p.label + ': ' : '') + lat + ', ' + lo;
}

export function composeDeck(d: PlanData, k: number): ComposedSlide[] | null {
    // Few questions, none asked twice: the plan's tidied questions; the slide AI's slides for the questions taken out
    // (or for a report-out question, which the app shows itself) are left out below.
    const s0 = d.sessions[k - 1];
    const dropped = s0 ? tidySession(s0, d.games ? d.games[k - 1] || null : null).dropped : [];
    d = tidyPlan(d);
    const deck = d.decks ? d.decks[k - 1] : null;
    const sp = d.sessions[k - 1];
    if (!deck || !sp) return null;
    const L = slideLabels(d.form.language);
    const n = d.frame.sessions.length;
    const mats = d.materials ? d.materials[k - 1] : null;
    const pts = (d.ptasks || []).filter((p) => p.givenSession === k);
    const withTest = k === n && !!d.form.includeTest;
    const ins = insertPhases(sp, withTest, pts.length > 0);
    const fs = d.frame.sessions[k - 1];
    const visual = mats && mats.picture ? mats.picture : null;
    const game = d.games ? d.games[k - 1] || null : null;
    const gamePhase = game ? findGamePhase(sp, game) : -1;
    const sheet = mats ? mats.activitySheet : null;
    const gridPic = sheet && sheet.answerGrid && sheet.answerGridPicture ? sheet.answerGridPicture : null;
    const sheetPhase = gridPic ? findSheetPhase(sp, k, game) : -1;
    const out: ComposedSlide[] = [];
    // The title slide gets its own photo that makes learners curious, never the Visual Aid (which teaches the lesson's
    // content at its own place in the flow). Decks made before that use the photo of the earliest slide that has one.
    const firstPicture = deck.titlePicture || deck.slides.filter((s) => !s.useVisualAid).map((s) => s.picture).find((p) => !!p) || null;
    out.push({
        kind: 'title',
        phase: 0,
        layout: 'title',
        tag: [d.form.learningArea, d.form.gradeLevel].filter(Boolean).join(' · '),
        title: d.frame.lessonTitle,
        bullets: [L.session + ' ' + k + (fs && fs.focus ? ': ' + fs.focus : '')],
        question: '',
        notes: '',
        picture: firstPicture,
    });
    // The objectives ("Today, I can...") open the part where the teacher states the lesson's purpose; when the flow has
    // no such part, they come right after the title.
    // The standard opening of a Filipino class: checking of attendance, the classroom rules, then the objectives. They go
    // in the Opening Routine (or the lesson-purpose part, or right after the title in plans made before it).
    const openingAt = sp.flow.findIndex((ph) => /opening|routine|preliminar|panimula|paunang|attendance|daily routine/i.test(ph.phase));
    const purposeFound = sp.flow.findIndex((ph) => /purpose|intention|objective|goal|layunin|target/i.test(ph.phase));
    const purposeAt = openingAt >= 0 && (purposeFound < 0 || purposeFound > openingAt + 1) ? openingAt : purposeFound;
    const routineAt = openingAt;
    const objectives = (p: number): ComposedSlide => ({
        kind: 'objectives',
        phase: p,
        layout: 'steps',
        tag: purposeAt >= 0 ? sp.flow[purposeAt].phase : L.session + ' ' + k,
        title: L.iCan,
        bullets: deck.iCan.length ? deck.iCan : fs ? fs.objectives.filter(Boolean) : [],
        question: '',
        notes: (fs ? fs.objectives.filter(Boolean).join(' / ') : '') + (purposeAt >= 0 ? '\n(' + sp.flow[purposeAt].phase + ', ' + sp.flow[purposeAt].minutes + ' min)' : ''),
        numbered: true,
    });
    const fil0 = d.form.language === 'Filipino';
    const routine = (p: number): ComposedSlide[] => {
        const tag = p >= 0 && sp.flow[p] ? sp.flow[p].phase : fil0 ? 'Panimulang Gawain' : 'Opening Routine';
        const ph = Math.max(0, p);
        return [
            {
                kind: 'lesson',
                phase: ph,
                layout: 'steps',
                tag,
                title: fil0 ? 'Pagtatala ng Liban at Pumasok' : 'Checking of Attendance',
                bullets: fil0
                    ? ['Sabihin ang "Present po!" kapag tinawag ang iyong pangalan.', 'Mga lider ng grupo: sino ang liban sa inyong grupo ngayon?']
                    : ['Say "Present!" when your name is called.', 'Group leaders: who is absent in your group today?'],
                question: '',
                notes: fil0 ? 'Tawagin ang pangalan ng bawat mag-aaral o ipaulat sa mga lider ng grupo ang liban. (1 minuto)' : 'Call the roll or let group leaders report who is absent. (1 minute)',
                numbered: true,
                routine: p < 0,
            },
            {
                kind: 'lesson',
                phase: ph,
                layout: 'steps',
                tag,
                title: fil0 ? 'Mga Alituntunin sa Klase' : 'Our Classroom Rules',
                bullets: fil0
                    ? ['Pumasok sa oras at maging handang matuto.', 'Makinig kapag may nagsasalita.', 'Itaas ang kamay bago magsalita.', 'Igalang ang kaklase at ang kanilang mga ideya.', 'Ingatan ang mga gamit at panatilihing malinis ang silid.']
                    : ['Come on time and be ready to learn.', 'Listen when someone is speaking.', 'Raise your hand before you speak.', 'Respect your classmates and their ideas.', 'Take care of materials and keep the room clean.'],
                question: '',
                notes: fil0 ? 'Basahin nang sabay-sabay ng klase ang mga alituntunin. (1 minuto)' : 'Let the class read the rules aloud together. (1 minute)',
                numbered: true,
                routine: p < 0,
            },
        ];
    };
    if (routineAt < 0) out.push(...routine(-1));
    if (purposeAt < 0) out.push(objectives(0));
    const a = withTest ? d.assessment : null;
    // The activity's answers come right after the activity (after the group report-out), in its own part of the
    // lesson: the phone activity's answers, Activity Sheet C's answers and the map with the correct points.
    const actPhase = game ? gamePhase : mats ? findSheetPhase(sp, k, null) : -1;
    const activityKey = (p: number, tag: string): ComposedSlide[] => {
        const fil = d.form.language === 'Filipino';
        const ks: ComposedSlide[] = [];
        if (game) {
            const per = 6;
            for (let i = 0; i < game.items.length; i += per) {
                ks.push({
                    kind: 'answer',
                    phase: p,
                    layout: 'table',
                    tag,
                    title: (fil ? 'Mga Sagot: ' : 'Answers: ') + game.title + (i ? ' ' + L.continued : ''),
                    bullets: [],
                    question: '',
                    notes: game.items.slice(i, i + per).map((it, j) => i + j + 1 + '. ' + (it.explain || '')).join('\n'),
                    table: { headers: ['#', L.answer], rows: game.items.slice(i, i + per).map((it, j) => [String(i + j + 1), AK.answerText(it).slice(0, 260)]), widths: [0.08, 0.92] },
                });
            }
        }
        // With the phone activity as the main activity, Activity Sheet C is its paper sheet: its answers are the above.
        if (mats && mats.activitySheet.answerKey.length && !(game && game.use === 'main')) {
            const ak = mats.activitySheet.answerKey;
            const per = Math.ceil(ak.length / Math.ceil(ak.length / 6));
            for (let i = 0; i < ak.length; i += per) {
                ks.push({ kind: 'answer', phase: p, layout: 'steps', tag, title: L.keyActivity + ' ' + k + 'C: ' + (fil ? 'Mga Sagot' : 'Answers') + (i ? ' ' + L.continued : ''), bullets: ak.slice(i, i + per), question: '', notes: '', numbered: true });
            }
        }
        if (sheet && sheet.answerGridKey && sheet.answerGridKeyPicture) {
            const map = isPhilippineGrid(sheet.answerGridKey);
            ks.push({
                kind: 'answer',
                phase: p,
                layout: 'picture',
                tag,
                title: L.keyActivity + ' ' + k + 'C: ' + (fil ? 'Tamang Plot' : 'Correct Plot'),
                bullets: sheet.answerGridKey.points.slice(0, 9).map((pt) => pointText(pt, map)),
                question: '',
                notes: '',
                picture: sheet.answerGridKeyPicture,
            });
        }
        // A team game as the formative check: its scoring guide follows its answers.
        if (game && game.use === 'assessment' && sp.formative.scoring) ks.push({ kind: 'answer', phase: p, layout: 'bullets', tag, title: fil ? 'Gabay sa Pagmamarka' : 'Scoring Guide', bullets: lines(sp.formative.scoring).slice(0, 6), question: '', notes: '' });
        return ks;
    };

    // ---- Teacher-led simulations (one card, a frame per click), made from the lesson's own data, for any topic ----
    const modelAt = sp.flow.findIndex((ph) => /guided|model|explicit|demonstrat|\bi do\b|pagmomodelo|ginabayan|explor/i.test(ph.phase));
    const demoAt = modelAt >= 0 ? modelAt : actPhase > 0 ? actPhase - 1 : actPhase;
    const degLat = (v: number) => Math.round(Math.abs(v) * 100) / 100 + '°' + (v < 0 ? 'S' : 'N');
    const degLon = (v: number) => {
        const l = ((((v + 180) % 360) + 360) % 360) - 180;
        return Math.round(Math.abs(l) * 100) / 100 + '°' + (l < 0 ? 'W' : 'E');
    };
    const demoSlides: ComposedSlide[] = [];
    // "We do" (the class says where each practice point goes) and a path to follow: after the plan's own modelling.
    const practiceSlides: ComposedSlide[] = [];
    let modelled: DemoPoint | null = null;
    const mp = sheetMapPoints(mats);
    const grid = sheet && sheet.answerGrid && sheet.answerGridPicture ? { spec: sheet.answerGrid, pic: sheet.answerGridPicture } : null;
    const isMapGrid = !!grid && isPhilippineGrid(grid.spec);
    const where = (q: { x: number; y: number }) => (isMapGrid ? latText(q.y) + ', ' + lonText(q.x) : '(' + q.x + ', ' + q.y + ')');
    // Everything the activity, the activity sheet, the test or the exit ticket asks learners to plot or find is
    // theirs to find: the teacher models and the class practises with other points (the plan's own when they are
    // free, else clean ones on the same grid).
    const reserved: { x: number; y: number }[] = [];
    const actLabels: string[] = [];
    let free: PracticePoint[] = [];
    // The plan's slides (by their place in the slide AI's list) that become a plotting simulation, with their point.
    const plotUse = new Map<number, { pt: DemoPoint; from: { x: number; y: number } | null; label: string }>();
    const teachUpTo = demoAt >= 0 ? demoAt : -1;
    if (grid) {
        if (mp) [...mp.shape, ...mp.others].forEach((q) => {
            reserved.push({ x: q.x, y: q.y });
            actLabels.push(q.label);
        });
        const keptText = JSON.stringify([game ? game.items : [], mats ? mats.activitySheet : null, d.assessment ? d.assessment.sections : [], pts, sp.formative]);
        coordsIn(keptText, isMapGrid).forEach((c) => reserved.push({ x: c.x, y: c.y }));
        const preferred: PracticePoint[] = [];
        const planTexts = [
            ...sp.flow.slice(0, teachUpTo + 1).flatMap((ph) => [...ph.teacher, ...ph.questions]),
            ...(deck ? deck.slides.filter((x) => x.phase <= teachUpTo).map((x) => [x.title, x.question, ...x.bullets, x.answer || ''].join(' ')) : []),
        ];
        planTexts.forEach((t) => coordsIn(t, isMapGrid).forEach((c) => preferred.push({ label: pointName(t, c.raw), x: c.x, y: c.y })));
        // Names like the activity's (a, b... or P1, P2...) are not used for practice points.
        const clash = (l: string) => !l || actLabels.some((a) => a.toLowerCase() === l.toLowerCase() || a.replace(/\d+$/, '').toLowerCase() === l.toLowerCase());
        free = practicePoints(grid.spec, reserved, preferred, 9, [...actLabels, ...actLabels.map((a) => a.replace(/\d+$/, ''))]);
        // Names for the plan's unnamed points and for points that would share a name with the activity's.
        const spare = ['P', 'Q', 'R', 'T', 'U', 'V', 'W', 'K', 'M', 'N'].filter((l) => !clash(l) && !free.some((f) => f.label === l));
        free = free.map((f) => (clash(f.label) ? { ...f, label: spare.shift() || f.label } : f));
        const inside = (c: { x: number; y: number }) => {
            const g = grid.spec;
            return c.x > Math.min(g.xMin, g.xMax) && c.x < Math.max(g.xMin, g.xMax) && c.y > Math.min(g.yMin, g.yMax) && c.y < Math.max(g.yMin, g.yMax);
        };
        // The plan's worked examples and practice slides about plotting ONE point become simulations on this grid.
        const plotting = deck
            ? deck.slides
                  .map((x, i) => {
                      if (x.phase > teachUpTo) return null;
                      const text = [x.title, x.question, ...x.bullets, x.answer || ''].join(' ');
                      const cs = coordsIn(text, isMapGrid).filter(inside);
                      const one = cs.filter((c, n) => cs.findIndex((o) => o.x === c.x && o.y === c.y) === n);
                      if (one.length !== 1 || !/plot|locat|find|mark|point|punto|hanap|marka|i-plot|graph|coordinate|koordinat/i.test(text)) return null;
                      const t = text.match(/\b(?:point|punto)\s+([A-Za-z]{1,2}\d{0,2})\b/i);
                      return { i, c: one[0], named: pointName(text, one[0].raw) || (t ? t[1] : '') };
                  })
                  .filter((x): x is { i: number; c: { x: number; y: number; raw: string }; named: string } => !!x)
            : [];
        // First the plan's own free points (they keep their slides), then stand-ins for the activity's points.
        plotting.forEach(({ i, c, named }) => {
            if (isReserved(c, reserved)) return;
            const k2 = free.findIndex((f) => f.x === c.x && f.y === c.y);
            const f = k2 >= 0 ? free.splice(k2, 1)[0] : null;
            plotUse.set(i, { pt: { label: named && !clash(named) ? named : f ? f.label : spare.shift() || 'P', x: c.x, y: c.y }, from: null, label: named });
        });
        const planNamed = new Set(plotting.map((x) => x.named.toLowerCase()).filter(Boolean));
        plotting.forEach(({ i, c, named }) => {
            if (!isReserved(c, reserved)) return;
            // the activity's own point: the same task with a new practice point (not one the plan uses elsewhere)
            const k2 = free.findIndex((f) => !planNamed.has(f.label.toLowerCase()));
            if (k2 < 0) return;
            const f = free.splice(k2, 1)[0];
            plotUse.set(i, { pt: { label: named && !clash(named) ? named : f.label, x: f.x, y: f.y }, from: { x: c.x, y: c.y }, label: named });
        });
    }
    /** The four lines of a plotting simulation (one per click: the task, the longitude, the latitude, the point). */
    const plotSteps = (pt: DemoPoint, guided: boolean) =>
        fil0
            ? [
                  (guided ? 'Ikaw naman: hanapin ang punto ' : 'Hanapin natin ang punto ') + pt.label + ': ' + where(pt) + '.',
                  isMapGrid ? 'Hakbang 1: Hanapin ang ' + lonText(pt.x) + ' sa ibaba (longhitud).' : 'Hakbang 1: Hanapin ang x = ' + pt.x + ' sa pahalang na aksis.',
                  isMapGrid ? 'Hakbang 2: Hanapin ang ' + latText(pt.y) + ' sa gilid (latitud).' : 'Hakbang 2: Hanapin ang y = ' + pt.y + ' sa patayong aksis.',
                  'Hakbang 3: Markahan ang punto ' + pt.label + ' kung saan nagtatagpo ang dalawang linya.',
              ]
            : [
                  (guided ? 'Your turn: find point ' : "Let's find point ") + pt.label + ': ' + where(pt) + '.',
                  isMapGrid ? 'Step 1: Find ' + lonText(pt.x) + ' along the bottom (longitude).' : 'Step 1: Find x = ' + pt.x + ' on the horizontal axis.',
                  isMapGrid ? 'Step 2: Find ' + latText(pt.y) + ' along the side (latitude).' : 'Step 2: Find y = ' + pt.y + ' on the vertical axis.',
                  'Step 3: Mark point ' + pt.label + ' where the two lines meet.',
              ];
    if (demoAt >= 0 && grid && free.length + plotUse.size > 0) {
        const tag = sp.flow[demoAt].phase;
        // I do: the plan's own worked example about plotting (made a simulation below), else one of our own.
        const planModels = deck ? deck.slides.some((x, i) => plotUse.has(i) && x.layout === 'example' && x.phase === demoAt) : false;
        if (!planModels && free.length) {
            const pt = free.shift()!;
            modelled = pt;
            const steps = plotSteps(pt, false);
            demoSlides.push({
                kind: 'lesson',
                phase: demoAt,
                layout: 'picture',
                tag,
                title: (fil0 ? 'Pagmomodelo: Pag-plot ng Punto ' : 'Modeling: Plotting Point ') + pt.label,
                bullets: steps,
                question: '',
                notes: (fil0 ? 'I-click para sa bawat hakbang. (Hindi ito punto sa gawain: sa mga grupo iyon.) ' : "Click for each step. (Not one of the activity's points: those are for the groups.) ") + steps.join(' '),
                picture: grid.pic,
                numbered: true,
                demo: { kind: 'plot', spec: grid.spec, point: pt, steps },
            });
        }
        // We do: the class says where each practice point goes, then a click shows it (not joined).
        const pts3 = free.splice(0, 3);
        if (pts3.length >= 2) {
            practiceSlides.push({
                kind: 'lesson',
                phase: demoAt,
                layout: 'picture',
                tag,
                title: fil0 ? 'Ikaw Naman: Saan ang Bawat Punto?' : 'Your Turn: Where Does Each Point Go?',
                bullets: pts3.map((q) => q.label + ': ' + where(q)),
                question: '',
                notes: fil0
                    ? 'Bawat punto: lalabas muna ang koordinato nito. Itanong kung saan ito ilalagay, saka i-click para ipakita ang punto sa mapa. Mga punto ito para sa pagsasanay, hindi ang nasa gawain.'
                    : "For each point, its coordinates show first: ask the class where it goes, then click to show the point on the map. These are practice points, not the activity's.",
                picture: grid.pic,
                numbered: false,
                demo: { kind: 'points', spec: grid.spec, points: pts3 },
            });
        }
        // A path (e.g. a typhoon's positions in time order): practised on a path of practice points, not the activity's.
        const key = sheet && sheet.answerGridKey;
        if (key && key.shape.length >= 2 && !key.shapeClosed) {
            const usedNames = new Set([...actLabels, ...actLabels.map((a) => a.replace(/\d+$/, ''))].map((l) => l.toLowerCase()));
            const shown = [...demoSlides, ...practiceSlides].flatMap((x) => (x.demo && 'points' in x.demo ? x.demo.points : x.demo && 'point' in x.demo ? [x.demo.point] : []));
            shown.forEach((q) => usedNames.add(q.label.toLowerCase()));
            plotUse.forEach((u) => usedNames.add(u.pt.label.toLowerCase()));
            const base = ['Z', 'K', 'M', 'N', 'H', 'J'].find((b) => !usedNames.has(b.toLowerCase())) || 'Z';
            const names = [1, 2, 3, 4].map((n) => base + n);
            const path = practicePath(grid.spec, reserved, [...shown, ...[...plotUse.values()].map((u) => u.pt)], 4, isMapGrid, names);
            practiceSlides.push({
                kind: 'lesson',
                phase: demoAt,
                layout: 'picture',
                tag,
                title: fil0 ? 'Pagsunod sa Landas' : 'Following the Path',
                bullets: path.map((q) => q.label + ': ' + where(q)),
                question: '',
                notes: fil0
                    ? 'Bawat click: lalabas muna ang koordinato ng susunod na posisyon. Itanong kung saan ito, saka i-click para iguhit ang landas papunta roon. (Halimbawang landas, hindi ang nasa gawain.)'
                    : "Each next position's coordinates show first: ask the class where it is, then click to draw the path to it. (A practice path, not the activity's.)",
                picture: grid.pic,
                demo: { kind: 'track', spec: grid.spec, points: path },
            });
        }
    }
    const inQ0 = (q: string) => splitAnswer(q).question;
    // The activity's, the activity sheet's and the test's own items (a worked example must not be one of them).
    const arr = <T,>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : []);
    const keptItems = [
        ...arr(game && game.items).map((it) => String((it as { text?: string }).text || '')),
        ...arr(mats && mats.activitySheet ? mats.activitySheet.tasks : null).map(String),
        ...arr(d.assessment && d.assessment.sections).flatMap((sec) => arr(sec.items).map((it) => String((it as { text?: string }).text || ''))),
    ].filter((t) => t.trim().length > 12);
    const numbersOf = (t: string) => (t.match(/-?\d+(?:\.\d+)?/g) || []).join(' ');
    const solvesKept = (problem: string) => {
        const pn = numbersOf(problem);
        return keptItems.some((it) => (repeats(problem, it) || repeats(it, problem)) && (!pn || numbersOf(it).includes(pn) || pn.includes(numbersOf(it))));
    };
    // A cycle or a process drawn as the visual aid: its stages appear one per click.
    const vd = mats && mats.visualAid.diagram;
    const vpic = mats && mats.picture && mats.picture.source === 'diagram' ? mats.picture : null;
    let revealed = false;
    if (demoAt >= 0 && vd && vpic && (vd.kind === 'cycle' || vd.kind === 'flow')) {
        const boxes = diagramLabelBoxes(vd).map((b) => ({ x: b.x / 100, y: b.y / 100, w: b.w / 100, h: b.h / 100, label: b.label, detail: b.detail }));
        if (boxes.length >= 3) {
            revealed = true;
            demoSlides.push({
                kind: 'lesson',
                phase: demoAt,
                layout: 'picture',
                tag: sp.flow[demoAt].phase,
                title: vd.title || mats!.visualAid.title,
                bullets: [],
                question: '',
                notes: (fil0 ? 'I-click para sa bawat yugto: ' : 'Click for each stage: ') + boxes.map((b, i) => i + 1 + '. ' + b.label + (b.detail ? ' – ' + b.detail : '')).join(' '),
                picture: vpic,
                demo: { kind: 'reveal', boxes },
            });
        }
    }
    for (let p = 0; p < sp.flow.length; p++) {
        const ph = sp.flow[p];
        if (p === routineAt) out.push(...routine(p));
        if (p === purposeAt) out.push(objectives(p));
        const before = out.length;
        // The group activity on phones: how to start it, first in the phase where the lesson flow plays it.
        if (game && p === gamePhase) {
            const fil = d.form.language === 'Filipino';
            out.push({
                kind: 'lesson',
                phase: p,
                layout: 'steps',
                tag: ph.phase,
                title: '👥 ' + game.title,
                bullets: fil
                    ? ['Pumunta sa inyong grupo (tingnan ang TV).', 'Phone handler: i-scan ang QR code ng grupo.', game.items.length + ' gawain · ' + game.minutes + ' minuto. Magkasundo bago pumindot!', game.use === 'main' && mats ? 'Recorder: isulat ang bawat sagot sa Activity Sheet ' + k + 'C.' : 'Basahin ang inyong mga tungkulin sa telepono.', 'Reporter: ipaliliwanag ang sagot ng grupo.']
                    : ['Go to your group (see the TV).', "Phone handler: scan your group's QR code.", game.items.length + ' tasks · ' + game.minutes + ' minutes. Agree before you tap!', game.use === 'main' && mats ? 'Recorder: write each answer on Activity Sheet ' + k + 'C.' : 'Read your roles on the phone.', "Reporter: get ready to explain your group's answers."],
                question: '',
                notes: (game.intro ? game.intro + ' ' : '') + 'Open Classroom Quiz > Groups > Make groups, then show the TV screen. Tap Start when every group has scanned its code.',
                numbered: true,
            });
        }
        // The plotting map or graph of Activity Sheet C, so the teacher can model plotting the first point on screen.
        if (gridPic && sheet && sheet.answerGrid && p === sheetPhase) {
            const fil = d.form.language === 'Filipino';
            const map = isPhilippineGrid(sheet.answerGrid);
            out.push({
                kind: 'lesson',
                phase: p,
                layout: 'picture',
                tag: ph.phase,
                title: sheet.answerGrid.title || (fil ? 'Ang Ating Mapa' : 'Our Plotting Map'),
                bullets: map
                    ? fil
                        ? ['Hanapin ang longhitud sa ibaba (°E).', 'Hanapin ang latitud sa gilid (°N).', 'Markahan kung saan nagtatagpo ang dalawang linya.']
                        : ['Find the longitude along the bottom (°E).', 'Find the latitude along the side (°N).', 'Mark the point where the two lines meet.']
                    : fil
                      ? ['Hanapin ang halaga sa pahalang na aksis.', 'Hanapin ang halaga sa patayong aksis.', 'Markahan kung saan sila nagtatagpo.']
                      : ['Find the value on the horizontal axis.', 'Find the value on the vertical axis.', 'Mark the point where they meet.'],
                question: '',
                notes: (fil ? 'Ipaalala kung paano basahin ang mapa (gumamit ng punto para sa pagsasanay, hindi ang nasa gawain) bago magtrabaho ang mga grupo. Ito rin ang mapa sa Activity Sheet ' : "Remind the class how to read the map (with a practice point, not one of the activity's) before the groups work. This is the same map as on Activity Sheet ") + k + 'C.',
                picture: gridPic,
                numbered: true,
            });
        }
        // When the main activity is the group activity on phones, the app's own slides show it (above, and the
        // report-out below): a slide of the steps of the activity written by the slide AI would be a second version.
        const mainGameHere = !!game && game.use === 'main' && p === gamePhase;
        // Homework, the exit ticket and the quick check are made by the app from the plan, word for word: slides the
        // slide AI wrote for them would be a second, different version.
        const appMade = (s: { title: string }) => /\b(homework|takdang[- ]aralin|assignment|exit ticket|quick check|mabilisang pagsusuri)\b/i.test(s.title);
        if (p === demoAt) out.push(...demoSlides);
        // "Your turn" comes after the plan's own modelling and practice slides of this part (after "I do").
        let practiceAt = p === demoAt ? out.length : -1;
        // The slide AI's own text version of what a simulation now shows (the same point modelled in words, or the
        // visual aid's diagram once more) is left out.
        const shownByDemo = (s: { layout: string; title: string; question: string; bullets: string[]; useVisualAid?: boolean }) => {
            if (p !== demoAt) return false;
            if (revealed && s.useVisualAid && s.layout === 'picture') return true;
            if (!modelled) return false;
            const t = [s.title, s.question, ...s.bullets].join(' ');
            return (s.layout === 'example' || s.layout === 'problem') && t.includes(degLat(modelled.y)) && t.includes(degLon(modelled.x));
        };
        const reportQs = game ? game.reportOut : [];
        const askedElsewhere = (s: { layout: string; title: string; question: string }) => {
            if (s.layout !== 'question' && s.layout !== 'truefalse') return false;
            const q = splitAnswer(s.question).question || s.title;
            if (ph.questions.some((x) => repeats(q, x) || repeats(x, q))) return false;
            return [...dropped, ...reportQs].some((x) => repeats(q, x) || repeats(x, q));
        };
        deck.slides
            .filter((s) => s.phase === p && !(mainGameHere && s.layout === 'steps') && !appMade(s) && !shownByDemo(s) && !askedElsewhere(s))
            .forEach((s) => {
                const notes = s.notes + (s.notes ? '\n' : '') + '(' + ph.phase + ', ' + ph.minutes + ' min)';
                // The plan's worked example or practice about plotting one point: a simulation on the lesson's grid
                // (with a practice point when the plan used one of the activity's), one step per click.
                const use = grid ? plotUse.get(deck.slides.indexOf(s)) : undefined;
                if (use && grid) {
                    const guided = s.layout !== 'example';
                    const sw = (t: string) => {
                        let x = use.from ? swapPoint(t, use.from, use.pt, isMapGrid) : t;
                        if (use.label && use.label !== use.pt.label) x = x.replace(new RegExp('\\b(point|punto)\\s+' + use.label + '\\b', 'gi'), (_m, w) => w + ' ' + use.pt.label);
                        return x;
                    };
                    const steps = plotSteps(use.pt, guided);
                    const planSteps = [inQ0(s.question), ...s.bullets].map(sw).filter(Boolean);
                    out.push({
                        kind: 'lesson',
                        phase: p,
                        layout: 'picture',
                        tag: ph.phase,
                        title: sw(s.title) || (fil0 ? 'Pag-plot ng Punto ' : 'Plotting Point ') + use.pt.label,
                        bullets: steps,
                        question: '',
                        notes:
                            (guided
                                ? fil0
                                    ? 'Hayaang subukan muna ng magkapares, saka i-click para tingnan ang bawat hakbang. '
                                    : 'Let the pairs find it first, then click to check each step. '
                                : fil0
                                  ? 'I-click para sa bawat hakbang. '
                                  : 'Click for each step. ') +
                            planSteps.join(' ') +
                            (use.from ? (fil0 ? ' (Ibang punto ito sa ginamit ng gawain, para hindi maibigay ang sagot.)' : " (A different point from the activity's, so its answer is not given away.)") : '') +
                            '\n' + notes,
                        picture: grid.pic,
                        numbered: true,
                        demo: { kind: 'plot', spec: grid.spec, point: use.pt, steps },
                    });
                    if (p === demoAt) practiceAt = out.length;
                    return;
                }
                // Before the activity, a worked example that is one of the activity's (or the test's) own items
                // would solve it for the class: it is left out (the teacher models with other examples).
                if (s.layout === 'example' && (actPhase < 0 || p <= actPhase) && solvesKept(splitAnswer(s.question).question || s.title)) return;
                const picture = s.useVisualAid ? visual || s.picture || null : s.picture || null;
                // Decks made earlier are checked again: no answer is ever shown next to its question.
                const inQ = splitAnswer(s.question);
                if (s.layout === 'example') {
                    // A worked example: the problem first, the solution on the next slide.
                    const problem = inQ.question || s.title;
                    const steps = s.bullets.length ? s.bullets : inQ.answer ? [inQ.answer] : [];
                    out.push({ kind: 'lesson', phase: p, layout: 'problem', tag: ph.phase, title: s.title || L.example, bullets: [], question: problem, notes, picture });
                    if (steps.length) {
                        // A worked solution with several steps: one step per click, as the teacher works it out.
                        out.push({ kind: 'answer', phase: p, layout: 'answer', tag: ph.phase, title: L.solution, bullets: steps, question: '', notes: '', prompt: problem, numbered: steps.length > 1, demo: steps.length >= 2 && steps.length <= 6 ? { kind: 'list' } : undefined });
                    }
                    return;
                }
                const ask = s.layout === 'question' || s.layout === 'truefalse';
                const shown = ask ? s.bullets.map((b) => splitAnswer(b).question).filter((b) => !ANSWER_LINE.test(b)) : s.bullets;
                // In the teacher-led part, a list of steps appears one step per click, as the teacher models them.
                const stepByStep = p === demoAt && s.layout === 'steps' && shown.length >= 2 && shown.length <= 6;
                out.push({ kind: 'lesson', phase: p, layout: s.layout, tag: ph.phase, title: s.title, bullets: shown, question: inQ.question, notes, picture, numbered: s.layout === 'steps', demo: stepByStep ? { kind: 'list' } : undefined });
                const answer = s.answer || inQ.answer || answerFromNotes(s.notes);
                if (ask && answer) {
                    const lines = answerLines(answer);
                    out.push({
                        kind: 'answer',
                        phase: p,
                        layout: 'answer',
                        tag: ph.phase,
                        title: lines.length > 1 ? L.answersTitle : L.answerTitle,
                        bullets: lines,
                        question: '',
                        notes: '',
                        prompt: inQ.question || s.title,
                    });
                }
            });
        if (practiceSlides.length && p === demoAt) out.splice(practiceAt, 0, ...practiceSlides);
        // Every guiding question of the plan is on a slide of its phase: those the slide AI left out are added here,
        // word for word, one per slide (the learners' expected responses go in the notes).
        const fil = d.form.language === 'Filipino';
        const phaseText = out.slice(before).map((x) => [x.title, x.question, x.prompt || '', ...x.bullets].join(' '));
        ph.questions
            .filter((q) => q.trim() && !phaseText.some((t) => sameQuestion(q, t)))
            .forEach((q) => {
                out.push({
                    kind: 'lesson',
                    phase: p,
                    layout: 'question',
                    tag: ph.phase,
                    title: fil ? 'Gabay na Tanong' : 'Guiding Question',
                    bullets: [],
                    question: q.trim(),
                    notes: (fil ? 'Inaasahang sagot ng mga mag-aaral: ' : 'Expected learner responses: ') + ph.students.join(' / ') + '\n(' + ph.phase + ', ' + ph.minutes + ' min)',
                });
                phaseText.push(q);
            });
        // After the activity: its answers on the TV (the leaderboard review), then the report-out questions, then their
        // expected answers.
        if (p === actPhase) out.push(...activityKey(p, ph.phase));
        if (game && p === gamePhase) {
            const fil = d.form.language === 'Filipino';
            const ro = game.reportOut.filter((q) => q.trim());
            const ra = game.reportAnswers || [];
            if (ro.length) {
                out.push({
                    kind: 'lesson',
                    phase: p,
                    layout: 'steps',
                    tag: ph.phase,
                    title: fil ? 'Pag-uulat ng Grupo' : 'Group Report-out',
                    bullets: ro,
                    question: '',
                    notes: fil
                        ? 'Tumawag ng 2-3 reporter (iba-iba ang grupo) para sa bawat tanong. Sa susunod na slide ang inaasahang sagot.'
                        : 'Call on 2-3 group reporters (different groups) for each question. The expected answers are on the next slide.',
                    numbered: true,
                });
                const pairs = ro.map((q, i) => ({ q, a: (ra[i] || '').trim() })).filter((x) => x.a);
                if (pairs.length)
                    out.push({
                        kind: 'answer',
                        phase: p,
                        layout: 'answer',
                        tag: ph.phase,
                        title: fil ? 'Pag-uulat: Inaasahang Sagot' : 'Report-out: Expected Answers',
                        bullets: [],
                        question: '',
                        notes: fil ? 'Ipakita pagkatapos sumagot ang mga reporter.' : 'Show this after the reporters have answered.',
                        pairs,
                    });
            }
        }
        // ONE written check at the end of the lesson, as the plan has it: the exit ticket is the formative check's tasks
        // (word for word, with their answers after). When the formative check is the phone game, the exit ticket is the
        // plan's own exit ticket. A task that repeats a guiding question already on the slides is not asked again.
        const phoneCheck = !!game && game.use === 'assessment';
        const written = !phoneCheck && sp.formative.tasks.length > 0;
        const checkAt = written ? (ins.exit >= 0 ? ins.exit : ins.check) : -1;
        if (p === checkAt) {
            const f = sp.formative;
            const asked = out.filter((x) => x.kind === 'lesson' && (x.layout === 'question' || x.layout === 'truefalse')).map((x) => x.question);
            const tasks = f.tasks.map(splitAnswer).filter((x) => x.question && !asked.some((q) => sameQuestion(x.question, q)));
            const answers = deck.checkAnswers || [];
            const groups = packItems(
                tasks.map((x) => x.question),
                (t) => (t.length > 160 ? 1 : t.length > 90 ? 0.5 : 1 / 3),
            );
            groups.forEach((g, gi) =>
                out.push({
                    kind: 'check',
                    phase: p,
                    layout: 'steps',
                    tag: ph.phase,
                    title: L.exit + (gi ? ' ' + L.continued : ''),
                    bullets: g,
                    question: gi ? '' : L.exitNote,
                    notes: [f.description, f.administration, f.scoring ? 'Scoring: ' + f.scoring : ''].filter(Boolean).join('\n'),
                    numbered: true,
                }),
            );
            if (tasks.some((x) => x.answer) || answers.some(Boolean)) {
                const pairs = tasks.map((x) => ({ q: x.question, a: x.answer || answers[f.tasks.map(splitAnswer).findIndex((y) => y.question === x.question)] || '' })).filter((x) => x.a);
                packItems(pairs, (x) => (x.q.length + x.a.length > 220 ? 1 : x.q.length + x.a.length > 110 ? 0.5 : 1 / 3)).forEach((g, gi) =>
                    out.push({ kind: 'answer', phase: p, layout: 'answer', tag: ph.phase, title: L.exitAnswer + (gi ? ' ' + L.continued : ''), bullets: [], question: '', notes: '', pairs: g }),
                );
            }
            if (f.scoring) out.push({ kind: 'answer', phase: p, layout: 'bullets', tag: ph.phase, title: L.keyCheck, bullets: lines(f.scoring).slice(0, 6), question: '', notes: '' });
        }
        if (!written && p === ins.exit && sp.synthesis.exitTicket) {
            // The plan writes the exit ticket with its expected answer (for the teacher): the answer gets its own slide.
            const ex = splitAnswer(sp.synthesis.exitTicket);
            const exAnswer = splitAnswer(deck.exitAnswer || '').answer || deck.exitAnswer || ex.answer;
            out.push({
                kind: 'exit',
                phase: p,
                layout: 'question',
                tag: ph.phase,
                title: L.exit,
                bullets: [L.exitNote],
                question: ex.question,
                notes: (d.form.language === 'Filipino' ? 'Sasagutin nang mag-isa sa papel.' : 'Learners answer on their own, on paper.') + (exAnswer ? (d.form.language === 'Filipino' ? ' Inaasahang sagot: ' : ' Expected answer: ') + exAnswer : ''),
            });
            if (exAnswer) {
                out.push({ kind: 'answer', phase: p, layout: 'answer', tag: ph.phase, title: L.exitAnswer, bullets: answerLines(exAnswer), question: '', notes: '', prompt: ex.question });
            }
        }
        // The plan's homework, word for word, last in the last phase of the lesson (not in a test phase).
        const hw = ((sp.waysForward && sp.waysForward.homework) || '').trim();
        const hwAt = ins.exit >= 0 ? ins.exit : sp.flow.length - 1;
        if (p === hwAt && hw && !/^(none|wala)\b/i.test(hw)) {
            const parts = hw.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((x) => x.trim()).filter(Boolean);
            out.push({ kind: 'lesson', phase: p, layout: 'steps', tag: ph.phase, title: L.homework, bullets: parts.length > 1 && parts.length <= 5 ? parts : [hw], question: '', notes: hw, numbered: parts.length > 1 && parts.length <= 5 });
        }
        if (p === ins.pt) pts.forEach((pt) => out.push(...ptaskSlides(pt, L, p)));
        if (p === ins.test && a && a.sections.length) out.push(...testSlides(a.sections, L, p, a.title, a.generalDirections, a.timeMinutes));
        // Every phase of the flow has at least one slide: one made from the flow when there is none.
        if (out.length === before) {
            out.push(
                ph.questions.length
                    ? {
                          kind: 'lesson',
                          phase: p,
                          layout: 'question',
                          tag: ph.phase,
                          title: ph.phase,
                          bullets: ph.questions.slice(1, 3).map((q) => splitAnswer(q).question),
                          question: splitAnswer(ph.questions[0]).question,
                          notes: ph.teacher.join(' '),
                      }
                    : { kind: 'lesson', phase: p, layout: 'bullets', tag: ph.phase, title: ph.phase, bullets: ph.students.slice(0, 4), question: '', notes: ph.teacher.join(' ') },
            );
        }
    }
    // Answer key at the end, behind a divider: only the end-of-lesson test's answers (the activity's answers and the
    // exit ticket's scoring guide come right after them, above).
    const key: ComposedSlide[] = [];
    if (a && a.sections.length) {
        const all = a.sections.flatMap((s) => s.items);
        const per = Math.ceil(all.length / Math.ceil(all.length / 10));
        for (let i = 0; i < all.length; i += per) {
            key.push({
                kind: 'key',
                phase: -1,
                layout: 'table',
                tag: L.keyTitle,
                title: L.keyTest + (i ? ' ' + L.continued : ''),
                bullets: [],
                question: '',
                notes: all.slice(i, i + per).filter((it) => it.scoring).map((it) => it.number + '. ' + it.scoring).join('\n'),
                table: { headers: ['#', L.answer], rows: all.slice(i, i + per).map((it) => [String(it.number), it.answer]), widths: [0.12, 0.88] },
            });
        }
    }
    if (key.length) {
        out.push({ kind: 'keyDivider', phase: -1, layout: 'divider', tag: '', title: L.keyTitle, bullets: [L.keyNote], question: '', notes: '' });
        out.push(...key);
    }
    out.forEach((x) => {
        const ph = x.phase >= 0 ? sp.flow[x.phase] : null;
        if (ph && x.tag === ph.phase && x.kind !== 'title') x.minutes = ph.minutes;
        // A list of questions with their answers: each answer comes on the click after its question.
        if (!x.demo && x.pairs && x.pairs.length)
            x.notes = (x.notes ? x.notes + '\n' : '') + (fil0 ? 'Itanong muna ang bawat tanong; i-click para ipakita ang sagot nito.' : 'Ask each question first; click to show its answer.');
    });
    return withPartTitles(out, d.form.language);
}

/**
 * A title slide opens each part of the lesson ("Part 2 of 4 · 10 minutes", the part's name, big): the class sees
 * where the lesson is going, for as long as the teacher wants (not a name flying by between slides).
 */
export function withPartTitles(slides: ComposedSlide[], language: string): ComposedSlide[] {
    const fil = language === 'Filipino';
    const groups = deckGroups(slides).filter((g) => g.key !== 'intro' && g.key !== 'key' && !!g.label);
    if (groups.length < 2) return slides;
    const starts = new Map(groups.map((g, i) => [g.cards[0], i]));
    const out: ComposedSlide[] = [];
    slides.forEach((x, i) => {
        const gi = starts.get(i);
        if (gi !== undefined && x.kind !== 'partTitle') {
            const part = (fil ? 'Bahagi ' : 'Part ') + (gi + 1) + (fil ? ' ng ' : ' of ') + groups.length + (x.minutes ? ' · ' + x.minutes + (fil ? ' minuto' : ' minutes') : '');
            out.push({ kind: 'partTitle', phase: x.phase, layout: 'divider', tag: x.tag, title: groups[gi].label, bullets: [part], question: '', notes: '', minutes: x.minutes });
        }
        out.push(x);
    });
    return out;
}

/** "(Slide 3)" or "(Slides 3–5)" for each phase of session k's lesson flow ('' when it has no deck). */
/** Slides that belong together on the deck's board: the opening, one part of the lesson flow, or the answer key. */
export interface DeckGroup {
    key: string;
    /** Name shown on the board above the group ('' for the opening). */
    label: string;
    /** Indexes of the group's slides in composeDeck's list. */
    cards: number[];
}

/** composeDeck's slides grouped in order: the opening, each part of the lesson flow (and the test), the answer key. */
export function deckGroups(slides: ComposedSlide[]): DeckGroup[] {
    const out: DeckGroup[] = [];
    const keyTitle = (slides.find((x) => x.kind === 'keyDivider') || { title: '' }).title;
    let inOpening = false;
    slides.forEach((s, i) => {
        // The opening: the title (and the opening routine and the objectives when they come right after it).
        const opening = s.kind === 'title' || (inOpening && i > 0 && (s.kind === 'objectives' || !!s.routine));
        inOpening = opening;
        const key = opening ? 'intro' : s.phase < 0 ? 'key' : s.phase + '|' + s.tag;
        const last = out[out.length - 1];
        if (last && last.key === key) last.cards.push(i);
        else out.push({ key, label: key === 'intro' ? '' : key === 'key' ? keyTitle || s.tag : s.tag, cards: [i] });
    });
    return out;
}

/**
 * The deck as it is shown, slide by slide: each of composeDeck's slides fills the screen, a slide with a simulation
 * once per frame. One click = one continuous Morph to the next slide (no slides in between).
 */
export type DeckStop = { card: number; group: number; frame: number };

/** Every PowerPoint slide of the deck in order. */
export function deckStops(slides: ComposedSlide[]): DeckStop[] {
    const out: DeckStop[] = [];
    deckGroups(slides).forEach((g, gi) => {
        g.cards.forEach((c) => {
            for (let f = 0; f < framesOf(slides[c]); f++) out.push({ card: c, group: gi, frame: f });
        });
    });
    return out;
}

/** Number of slides in session k's PowerPoint (0 when it has none). */
export function deckSlideCount(d: PlanData, k: number): number {
    const slides = composeDeck(d, k);
    return slides ? deckStops(slides).length : 0;
}

export function flowSlideLabels(d: PlanData, k: number): string[] {
    const slides = composeDeck(d, k);
    const sp = d.sessions[k - 1];
    if (!slides || !sp) return [];
    const stops = deckStops(slides);
    return sp.flow.map((_, p) => {
        const nums: number[] = [];
        stops.forEach((st, i) => {
            const phase = slides[st.card].phase;
            if (phase === p) nums.push(i + 1);
        });
        if (!nums.length) return '';
        const lo = nums[0];
        const hi = nums[nums.length - 1];
        return lo === hi ? '(Slide ' + lo + ')' : '(Slides ' + lo + '–' + hi + ')';
    });
}
