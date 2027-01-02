// PanindutAi's second kind of PowerPoint: a student's report or presentation (college, senior high), not a lesson.
// The AI writes the parts, the slides and what to say; the app adds the presenters, the outline, the references the
// student gave and the thank-you slide, and keeps out everything that belongs to a class (quizzes, hidden answers,
// notes to a teacher).
import type { FreeDeck, FreeSlide } from './freeDeck';
import { composeFree } from './freeDeck';
import type { ComposedSlide } from './slides';
import { answerLines, packItems } from './slides';
import type { PictureRef } from '../types';

export type ReportKind = 'topic' | 'research' | 'review';

export const REPORT_KINDS: { id: ReportKind; label: string; about: string; ask: string; example: string }[] = [
    { id: 'topic', label: 'Topic report', about: 'Explain an assigned topic', ask: 'What is your topic?', example: "e.g. The causes and effects of inflation\n\ne.g. Maslow's hierarchy of needs: the five levels, with examples" },
    { id: 'research', label: 'Research or thesis', about: 'Present your own study', ask: 'What is the title of your study?', example: 'e.g. Effects of part-time work on the grades of second year BSBA students' },
    { id: 'review', label: 'Book or article review', about: 'Summary and your view', ask: 'What did you read?', example: 'e.g. Noli Me Tangere by Jose Rizal. Focus on the theme of education' },
];

/** How long the talk is, and how many slides the AI writes for it (the app adds the outline, references and thank you). */
export const TALK_TIMES = [
    { minutes: 5, label: '5 minutes', slides: 8 },
    { minutes: 10, label: '10 minutes', slides: 10 },
    { minutes: 15, label: '15 minutes', slides: 13 },
    { minutes: 20, label: '20 minutes', slides: 16 },
    { minutes: 30, label: '30 minutes', slides: 22 },
    { minutes: 45, label: '45 minutes', slides: 30 },
];
export const slidesFor = (minutes: number) => (TALK_TIMES.find((t) => t.minutes === minutes) || TALK_TIMES[1]).slides;

export const LEVELS = ['College', 'Graduate school', 'Senior High School', 'Junior High School', 'Work or community'];

export interface ReportAsk {
    kind: ReportKind;
    topic: string;
    /** The student's own notes and the text of the files she gave. */
    material: string;
    /** As typed: names with commas or one on each line. */
    presenters: string;
    course: string;
    school: string;
    minutes: number;
    /** As typed, one on each line. */
    references: string;
}

const PARTS: Record<ReportKind, string> = {
    topic: 'Introduction (why the topic matters, what it means), then 2 to 4 parts named after the main ideas of the topic, then Conclusion',
    research: 'Introduction (background, problem and objectives), Methods, Results, Discussion, Conclusion and Recommendations; use only what the material says: every number, respondent, method and finding comes from it, and a part it does not have is left out',
    review: 'About the Work (author, year, kind), Summary, Main Ideas or Themes, Strengths and Weaknesses, Conclusion',
};

/** What the AI is asked (the server reads at most 2000 characters of it; notes and files go beside it as the material). */
export function reportRequest(a: ReportAsk): string {
    const topic = a.topic.replace(/\s+/g, ' ').trim();
    return [
        'A STUDENT presents this report in front of a class: "' + topic.slice(0, 500) + '". It is NOT a class lesson: no objectives, activity, quiz, question to answer, assignment or "answer". Never use the layouts "question" and "truefalse", except one short question without an answer as an interesting opening.',
        'PARTS: ' + PARTS[a.kind] + '. Short names (1 to 4 words). Give each part minutes; together ' + a.minutes + '.',
        'Do NOT write a title slide, an outline, a list of references or a thank-you slide: the app adds them.',
        'SLIDES: each title says the point of its slide. 3 to 5 short lines, no paragraphs; explain with one concrete example, from the Philippines when it fits. Use "terms" for meanings, "steps" for a process or events in order, "statement" for the one idea to remember. The last slide is the conclusion: 3 to 4 takeaways. pictureSearch for about half of the slides.',
        'NOTES: what the student SAYS at this slide, in the first person, simple spoken sentences that explain more than the slide shows; never instructions to a teacher.',
        'FACTS: ' + (a.material.trim() ? 'follow the material first. ' : '') + 'Only what is well established. Leave out a number, year, quote or law you are not sure of. Never name a study, author or source that the material does not name.',
    ].join('\n');
}

const HEAD = /^\W*(?:\d+[.)]?\s*)?(?:references?(?: list| cited)?|bibliography|works cited|literature cited|sources|(?:mga )?sanggunian|talasanggunian)\W*$/i;
const YEAR = /\b(?:1[5-9]|20)\d\d\b|\bn\.\s?d\.|https?:|www\.|doi/i;

/** The references a paper or notes already list at the end, as written there. */
export function referencesIn(text: string): string[] {
    const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim());
    let at = -1;
    lines.forEach((l, i) => {
        if (HEAD.test(l)) at = i;
    });
    if (at < 0) return [];
    const out: string[] = [];
    for (const l of lines.slice(at + 1)) {
        if (!l || /^\[?(?:PDF page|Photo) \d+\]?$|^\d{1,4}$/i.test(l)) continue;
        if (/^\W*(?:appendi(?:x|ces)|annex|curriculum vitae|acknowledge?ments?)\b/i.test(l)) break;
        const prev = out[out.length - 1];
        // A long entry of a PDF goes on over the next lines; a new one starts after a finished one.
        const finished = prev !== undefined && YEAR.test(prev) && /[.)\]]$|(?:https?:|www\.|doi)\S+$/i.test(prev);
        const starts = /^(?:\[?\d+[\].)]|[•▪●-])\s/.test(l) || (/^["“A-ZÑ]/.test(l) && YEAR.test(l) && (finished || (YEAR.test(prev || '') && /^[A-ZÑ][\p{L}'’-]+(?: [A-ZÑ][\p{L}'’-]+)?, [A-ZÑ]\./u.test(l))));
        const goesOn = prev !== undefined && !starts && prev.length < 400;
        if (goesOn) out[out.length - 1] = prev + ' ' + l;
        else out.push(l);
    }
    return out.map(clean).filter((x) => x.length >= 12 && YEAR.test(x)).slice(0, 20);
}
const clean = (x: string) => x.replace(/^(?:\[?\d{1,3}[\].)]|[•▪●*-])\s+/, '').replace(/\s+/g, ' ').trim().slice(0, 400);

/** The references to show: the ones typed, else the ones the student's own paper lists. Never any other. */
export function referencesOf(a: Pick<ReportAsk, 'references' | 'material'>): string[] {
    const typed = a.references.split(/\r?\n/).map(clean).filter((x) => x.length >= 4);
    return (typed.length ? typed : referencesIn(a.material)).filter((x, i, l) => l.indexOf(x) === i).slice(0, 20);
}

export const namesOf = (t: string) => t.split(/[\n,;]+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 15);

/** Class things the AI wrote anyway become plain slides: nothing is asked with a hidden answer. */
export function asReport(fd: FreeDeck): FreeDeck {
    const slides: FreeSlide[] = [];
    fd.slides.forEach((x, i) => {
        const t = x.title.trim();
        // The app's own slides, when the AI wrote them too.
        if (/^\W*(?:outline|table of contents|contents|agenda|references?|bibliography|sources|sanggunian|balangkas|thank you.*|(?:maraming )?salamat.*|questions\??|any questions\??|q ?& ?a)\W*$/i.test(t) || /^\W*(?:learning )?(?:objectives|targets?|layunin)\W*$/i.test(t) && !/stud|research/i.test(fd.title) && !x.notes) return;
        if (x.layout === 'question' || x.layout === 'truefalse') {
            if (!x.answer && x.question && i <= 1) slides.push({ ...x, layout: 'question' });
            else if (x.answer) slides.push({ ...x, layout: 'bullets', title: x.question && x.question.length <= 70 && x.layout === 'question' ? x.question : t, bullets: [...(x.layout === 'truefalse' || x.question.length > 70 ? [x.question] : []), ...x.bullets, ...answerLines(x.answer)].filter(Boolean).slice(0, 5), question: '', answer: '' });
            else if (x.bullets.length) slides.push({ ...x, layout: 'bullets', question: '' });
            else slides.push({ ...x, layout: 'statement', bullets: [] });
        } else slides.push(x);
    });
    return { ...fd, slides };
}

/** The list on n slides with about the same number on each (never one left over on the last). */
const evenly = <T,>(l: T[], n: number): T[][] => Array.from({ length: n }, (_, i) => l.slice(Math.ceil((l.length * i) / n), Math.ceil((l.length * (i + 1)) / n)));

/** All the slides of a report: the title with the presenters, the outline, the parts, the references and the thank you. */
export function composeReport(fd: FreeDeck, photos: { title: PictureRef | null; bySearch: Record<string, PictureRef> }, a: ReportAsk, language: string): ComposedSlide[] {
    const fil = language === 'Filipino';
    const body = composeFree(asReport(fd), photos, language, true);
    const title = body.shift()!;
    const names = namesOf(a.presenters);
    const by = fil ? (names.length > 1 ? 'Inihanda nina ' : 'Inihanda ni ') : 'Presented by ';
    const line = names.length > 1 ? names.slice(0, -1).join(', ') + (fil ? ' at ' : ' and ') + names[names.length - 1] : names[0] || '';
    const fits = (by + line).length <= 96;
    title.tag = [a.course.trim(), a.school.trim()].filter(Boolean).join(' · ');
    title.bullets = names.length ? [fits ? by + line : fil ? 'Ulat ng pangkat' : 'A group report'] : fd.subtitle ? [fd.subtitle] : [];
    title.notes = fil ? 'Batiin ang klase, ipakilala ang sarili, at sabihin ang paksa.' : 'Greet the class, introduce yourself, and say your topic.';
    const extra = (x: Partial<ComposedSlide>): ComposedSlide => ({ kind: 'lesson', phase: 0, tag: '', layout: 'bullets', title: '', bullets: [], question: '', notes: '', picture: null, ...x });
    const out: ComposedSlide[] = [title];
    // A big group: all the names on one slide, two or three on a line.
    if (names.length && !fits) out.push(extra({ title: fil ? 'Mga Tagapag-ulat' : 'Our Group', bullets: evenly(names, names.length <= 6 ? names.length : Math.ceil(names.length / (names.length <= 12 ? 2 : 3))).map((g) => g.join(',  ')), notes: fil ? 'Ipakilala ang bawat kasapi.' : 'Introduce each member.' }));
    const parts = fd.parts.map((p) => p.name).filter((_, i) => fd.slides.some((x) => x.part === i + 1));
    if (parts.length >= 3) out.push(extra({ title: fil ? 'Balangkas ng Ulat' : 'Outline', bullets: parts.slice(0, 8), numbered: true, notes: fil ? 'Sabihin nang maikli kung ano ang tatalakayin.' : 'Say briefly what you will talk about.' }));
    out.push(...body);
    const last = { phase: Math.max(0, fd.parts.length - 1) };
    const refs = referencesOf(a);
    evenly(refs, packItems(refs, (r) => Math.max(0.16, (Math.ceil(r.length / 90) + 0.5) / 14)).length).forEach((g, i) =>
        out.push(extra({ ...last, title: (fil ? 'Mga Sanggunian' : 'References') + (i ? (fil ? ' (karugtong)' : ' (continued)') : ''), bullets: g, small: true })),
    );
    out.push(extra({ ...last, layout: 'statement', title: '', question: fil ? 'Maraming salamat!' : 'Thank you!', bullets: [fil ? 'May mga tanong ba kayo?' : 'Do you have any questions?'], notes: fil ? 'Pasalamatan ang klase at tanggapin ang mga tanong.' : 'Thank the class and take their questions.' }));
    return out;
}
