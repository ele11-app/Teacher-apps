// PanindutAi's presentations that do not come from a MugnAi plan: from any uploaded lesson plan, or from the
// teacher's own request. The AI writes the parts and the slides; the app checks them, finds the photos and draws the
// deck in the chosen design, like every other ILAW PowerPoint (questions and answers on separate slides, worked
// examples step by step, signposts between the parts).
import PptxGenJS from 'pptxgenjs';
import type { PictureRef } from '../types';
import { SLIDE_LAYOUTS, answerLines, guessTheme, packItems, splitAnswer, themeById, withPartTitles } from './slides';
import type { ComposedSlide, SlideLayout } from './slides';
import { decodePictures, deckFromSlides, finishDeck, loadDesignArt, slidePictures } from './pptxExport';
import { lessonArt } from './lessonArt';
import { mathDeep } from './mathText';
import { footerText, tidyWords } from './tidyPlan';
import { photoMainColor, themeFromColor } from './palette';
import type { DesignId } from './designs';

export interface FreeSlide {
    part: number;
    layout: SlideLayout;
    title: string;
    bullets: string[];
    question: string;
    answer: string;
    pictureSearch: string;
    notes: string;
}

export interface FreeDeck {
    title: string;
    subtitle: string;
    subject: string;
    gradeLevel: string;
    term: string;
    titlePictureSearch: string;
    boardPictureSearches: string[];
    parts: { name: string; minutes: number }[];
    slides: FreeSlide[];
}

const s = (v: unknown, n = 400) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const sa = (v: unknown, k: number, n = 300) => (Array.isArray(v) ? v.map((x) => s(x, n)).filter(Boolean).slice(0, k) : []);

/** The AI's answer, checked: known layouts only, parts in range, no empty slides. Throws when nothing is usable. */
export function readFreeDeck(raw: unknown): FreeDeck {
    const o = (raw && typeof raw === 'object' ? tidyWords(raw) : {}) as Record<string, unknown>;
    const parts = (Array.isArray(o.parts) ? o.parts : [])
        .map((p) => {
            const x = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
            const m = Math.round(Number(x.minutes));
            return { name: s(x.name, 80), minutes: Number.isFinite(m) && m > 0 && m <= 120 ? m : 0 };
        })
        .filter((p) => p.name)
        .slice(0, 12);
    const slides = (Array.isArray(o.slides) ? o.slides : [])
        .map((r) => {
            const x = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
            let layout = (SLIDE_LAYOUTS as string[]).includes(String(x.layout)) ? (x.layout as SlideLayout) : 'bullets';
            if (layout === 'picture') layout = 'bullets';
            const part = Math.max(1, Math.min(Math.max(1, parts.length), Math.round(Number(x.part)) || 1));
            return { part, layout, title: s(x.title, 120), bullets: sa(x.bullets, 6), question: s(x.question, 500), answer: s(x.answer, 600), pictureSearch: s(x.pictureSearch, 80), notes: s(x.notes, 900) };
        })
        .filter((x) => x.title || x.question || x.bullets.length)
        .slice(0, 60);
    if (slides.length < 3) throw new Error('The presentation came back nearly empty. Please try again.');
    // Formulas as a textbook prints them, also when the AI typed m^2.
    return mathDeep<FreeDeck>({
        title: s(o.title, 160) || 'Presentation',
        subtitle: s(o.subtitle, 200),
        subject: s(o.subject, 80),
        gradeLevel: s(o.gradeLevel, 40),
        term: s(o.term, 20),
        titlePictureSearch: s(o.titlePictureSearch, 80),
        boardPictureSearches: sa(o.boardPictureSearches, 3, 80),
        parts: parts.length ? parts : [{ name: 'Presentation', minutes: 0 }],
        slides,
    });
}

/** Parts where the teacher explains or models (their step lists appear one step per click). */
const TEACHER_LED = /discuss|model|explor|explain|lesson proper|presentation|instruction|i do|pagtalakay|paglalahad|pagmomodelo|guided|teach/i;

/** Questions learners answer on their own, in writing: an exit ticket, a quiz, the evaluation. By the slide's title or its part. */
const WRITTEN_TITLE = /exit (?:ticket|slip|card|pass)|\bquiz\b|(?:post|pre)-?test\b|\btest (?:item|question)|quick check|formative (?:check|test|assessment)|\bassessment\b|\bevaluation\b|seatwork|pagtataya|pagsusulit|maikling pagsusuri|mabilisang pagsusuri|ebalwasyon/i;
const WRITTEN_PART = /^\W*(?:[a-z0-9]{1,2}[.)]\s*)?(?:(?:formative |summative |end-of-lesson |post-?|pre-?)?(?:assessment|evaluation|evaluating learning|evaluate|quiz|test)|pagtataya|pagsusulit|ebalwasyon|pagtataya ng aralin)\b/i;

/**
 * The deck's slides: the title slide, then each slide in its part; a question's answer on the next slide; a worked
 * example's problem, then its solution step by step. pics = the photos found (by search words).
 */
export function composeFree(fd: FreeDeck, photos: { title: PictureRef | null; bySearch: Record<string, PictureRef> }, language: string): ComposedSlide[] {
    const fil = language === 'Filipino';
    const out: ComposedSlide[] = [];
    out.push({
        kind: 'title',
        phase: 0,
        layout: 'title',
        tag: [fd.subject, fd.gradeLevel].filter(Boolean).join(' · '),
        title: fd.title,
        bullets: fd.subtitle ? [fd.subtitle] : [],
        question: '',
        notes: '',
        picture: photos.title,
    });
    let lastPart = 0;
    // The answers of a written check wait until its last question was shown: learners are still writing.
    let waiting: { base: Pick<ComposedSlide, 'phase' | 'tag' | 'notes'>; pairs: { q: string; a: string }[] } | null = null;
    const showAnswers = () => {
        if (!waiting) return;
        const { base, pairs } = waiting;
        waiting = null;
        packItems(pairs, (x) => (x.q.length + x.a.length > 320 ? 1 : x.q.length + x.a.length > 170 ? 0.5 : 1 / 3)).forEach((g, i) =>
            out.push({ ...base, kind: 'answer', layout: 'answer', title: (fil ? 'Mga Sagot' : 'Answers') + (i ? (fil ? ' (karugtong)' : ' (continued)') : ''), bullets: [], question: '', notes: i ? '' : fil ? 'Ipakita lamang ito pagkatapos makolekta ang mga papel. I-click para sa bawat tanong at sagot.' : 'Show this only after the papers are collected. Click for each question and its answer.', pairs: g }),
        );
    };
    fd.slides.forEach((x) => {
        const p = fd.parts[x.part - 1] || fd.parts[0];
        const tag = p.name;
        const first = x.part !== lastPart;
        lastPart = x.part;
        const base = { phase: x.part - 1, tag, notes: x.notes, minutes: first && p.minutes ? p.minutes : undefined } as const;
        const picture = x.pictureSearch ? photos.bySearch[x.pictureSearch] || null : null;
        const inQ = splitAnswer(x.question);
        const answer = x.answer || inQ.answer;
        if (waiting && !((x.layout === 'question' || x.layout === 'truefalse') && answer && waiting.base.tag === tag && (WRITTEN_TITLE.test(x.title) || WRITTEN_PART.test(tag)))) showAnswers();
        if (x.layout === 'example') {
            const problem = inQ.question || x.title;
            out.push({ ...base, kind: 'lesson', layout: 'problem', title: x.title || (fil ? 'Halimbawa' : 'Example'), bullets: [], question: problem, picture: null });
            const steps = x.bullets.length ? x.bullets : answer ? [answer] : [];
            // A long solution (many steps, or steps with fractions) goes on over a second slide instead of becoming small.
            const size = (t: string) => Math.ceil(t.length / 88) + (/\d\s*[/⁄]\s*\d/.test(t) ? 0.8 : 0);
            const all = steps.reduce((n, t) => n + size(t), 0);
            const cut = steps.length >= 4 && all > 6 ? Math.ceil(steps.length / 2) : steps.length;
            [steps.slice(0, cut), steps.slice(cut)].forEach((part, i) => {
                if (!part.length) return;
                out.push({ ...base, minutes: undefined, kind: 'answer', layout: 'answer', title: (fil ? 'Solusyon' : 'Solution') + (i ? (fil ? ' (karugtong)' : ' (continued)') : ''), bullets: part, question: '', notes: '', prompt: problem, numbered: steps.length > 1, startAt: i ? cut + 1 : undefined, demo: part.length >= 2 && part.length <= 6 ? { kind: 'list' } : undefined });
            });
            return;
        }
        const ask = x.layout === 'question' || x.layout === 'truefalse';
        const written = ask && !!answer && (WRITTEN_TITLE.test(x.title) || WRITTEN_PART.test(tag));
        const stepByStep = x.layout === 'steps' && TEACHER_LED.test(tag) && x.bullets.length >= 2 && x.bullets.length <= 6;
        out.push({ ...base, kind: 'lesson', layout: x.layout, title: x.title, bullets: x.bullets, question: ask || x.layout === 'statement' ? inQ.question : x.question, picture, numbered: x.layout === 'steps', demo: stepByStep ? { kind: 'list' } : undefined });
        if (written) {
            if (!waiting) waiting = { base: { phase: x.part - 1, tag, notes: '' }, pairs: [] };
            waiting.pairs.push({ q: inQ.question || x.title, a: answer });
        } else if (ask && answer) {
            const lines = answerLines(answer);
            out.push({ ...base, minutes: undefined, kind: 'answer', layout: 'answer', title: lines.length > 1 ? (fil ? 'Mga Sagot' : 'Answers') : fil ? 'Sagot' : 'Answer', bullets: lines, question: '', notes: '', prompt: inQ.question || x.title });
        }
    });
    showAnswers();
    return withPartTitles(out, language);
}

/** The finished .pptx of a free deck, in a design and style, with its photos (data URLs by picture id). */
export async function freeDeckFile(
    fd: FreeDeck,
    slides: ComposedSlide[],
    pics: Record<string, string>,
    board: PictureRef[],
    design: DesignId,
    language: string,
    style: 'journey' | 'classic' = 'journey',
): Promise<ArrayBuffer> {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.title = fd.title;
    pptx.subject = [fd.subject, fd.gradeLevel].filter(Boolean).join(' ');
    let theme = themeById(guessTheme(fd.subject, fd.title));
    const photo = board[0] ? pics[board[0].id] : '';
    const main = photo ? await photoMainColor(photo).catch(() => null) : null;
    if (main) theme = themeFromColor(main, theme);
    const footer = footerText(fd.title, fd.subtitle);
    const small = await slidePictures(pics);
    const [designArt, lesson] = await Promise.all([loadDesignArt(design), lessonArt({ design, title: fd.title + (fd.subtitle ? ' (' + fd.subtitle + ')' : ''), subject: fd.subject || '', grade: fd.gradeLevel || '' })]);
    await decodePictures([...Object.values(small), lesson.cover || '', lesson.wide || '', ...(lesson.parts || [])]);
    deckFromSlides(pptx, slides, theme, footer, small, language, style, 0, board, design, designArt, lesson);
    const data = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
    return finishDeck(data, style);
}
