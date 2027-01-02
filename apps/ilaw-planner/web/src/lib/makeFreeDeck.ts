// One PowerPoint in a chosen design: of a lesson plan's session, or of a topic described. Used by PanindutAi, and by MugnAi
// when the PowerPoint is asked for together with the lesson plan.
import { post, withRetry } from './api';
import { termOf } from './bowWeek';
import { creditLine } from './builtInRefs';
import { checkDeck } from './checkWork';
import { choosePictures } from './choosePictures';
import type { PictureNeed } from './choosePictures';
import { downloadFile, saveDeck } from './deckLibrary';
import type { DeckEntry } from './deckLibrary';
import { DESIGNS } from './designs';
import type { DesignId } from './designs';
import { composeFree, freeDeckFile, pictureFits, readFreeDeck } from './freeDeck';
import { subjectOf } from './library';
import { asReport, composeReport, reportRequest, slidesFor } from './reportDeck';
import type { ReportAsk } from './reportDeck';
import type { FoundPicture } from './pictures';
import { sessionBrief } from './planScan';
import { INDUCTIVE_DECK, saysInductive } from './tidyPlan';
import type { PlanScan } from './planScan';
import { diagramWishes, modelsFor, structureLesson } from './structures';
import { addPlotMap, isPlotLesson, plotLesson } from './plotLesson';
import type { PictureRef } from '../types';

const designName = (id: string) => (DESIGNS.find((d) => d.id === id) || DESIGNS[0]).name;

export interface DeckAsk {
    /** Session of the plan; 0: the whole request. */
    k: number;
    /** The purchase it belongs to ('' without credits). */
    lesson: string;
    plan: { text: string; scan: PlanScan } | null;
    mode: 'upload' | 'prompt';
    request: string;
    language: string;
    grade: string;
    subject: string;
    term: string;
    /** 0: as many slides as the lesson needs. */
    count: number;
    design: DesignId;
    /** The saved plan it was made with, so making it again replaces it. */
    planId?: string;
    /** A student's report or presentation instead of a lesson (mode 'prompt'). */
    report?: ReportAsk;
    say: (m: string) => void;
}

/** Writes, checks, illustrates and draws one PowerPoint, and keeps it in My PowerPoints. */
export async function makeFreeDeck(a: DeckAsk): Promise<DeckEntry> {
    const { k, lesson, plan, language, grade, subject, term, design, say, report } = a;
    const request = report ? reportRequest(report) : a.request;
    const count = report ? slidesFor(report.minutes) : a.count;
    const upload = a.mode === 'upload';
    const text = report ? report.material : plan ? plan.text : '';
    const lang = plan ? plan.scan.language : language;
    const gr = plan ? plan.scan.gradeLevel : grade;
    const sub0 = plan ? plan.scan.subject : subject;
    const planTerm = plan ? plan.scan.term : '';
    const tagOf = k && plan && plan.scan.sessions.length > 1 ? 'S' + k + ' ' : '';
    // An inductive lesson: the slides never tell the rule before the learners' own activity.
    const inductive = upload && saysInductive(text);
    const asked = inductive ? [request.trim().slice(0, 1200), INDUCTIVE_DECK].filter(Boolean).join('\n') : request;
    say(upload ? 'Writing the slides from your lesson plan…' : 'Planning and writing your slides…');
    const r = await withRetry(() =>
        post<{ deck: unknown }>('/api/deck/free', { lesson, mode: upload ? 'plan' : 'prompt', text, request: asked, language: lang, gradeLevel: gr, subject: sub0, slides: count || 0, session: k && plan ? sessionBrief(plan.scan, k) : undefined }),
    );
    say('Checking every fact and answer…');
    const written = readFreeDeck(r.deck);
    const fd = (await checkDeck(report ? asReport(written) : written, { lesson, reference: report ? ["This is a student's own report for a class, not a lesson plan. Its topic: " + report.topic, text].filter(Boolean).join('\n\n') : text || request, language: lang, gradeLevel: gr, subject: sub0, session: k, focus: k && plan ? sessionBrief(plan.scan, k).title : '', strategies: inductive ? ['inductive'] : [] })).value;
    if (sub0.trim()) fd.subject = sub0.trim();
    if (gr.trim()) fd.gradeLevel = gr.trim();
    // A lesson on plotting places works on a real map, not on photos.
    const plots = !report && isPlotLesson(fd.slides);
    // Real photos: the title, the background and the slides that asked for one (checked by the AI to fit).
    say('Finding photos for the slides…');
    const needs: PictureNeed[] = [];
    if (fd.titlePictureSearch) needs.push({ id: 'title', subject: fd.titlePictureSearch + ' (title slide photo for "' + fd.title + '"; no text)', search: fd.titlePictureSearch, context: 'title slide' });
    fd.boardPictureSearches.forEach((q, b) => needs.push({ id: 'board' + b, subject: q + ' (one wide landscape photo shown behind all the slides of "' + fd.title + '"; no text, diagram or chart)', search: q, context: 'slide background', big: true }));
    const searches = Array.from(new Set(fd.slides.filter((x) => (report ? !!x.pictureSearch && (x.layout === 'bullets' || x.layout === 'statement') : pictureFits(x)) && !((x.layout === 'question' || x.layout === 'truefalse') && x.answer)).map((x) => x.pictureSearch))).slice(0, plots ? 3 : 12);
    // (In a report the photo is judged together with the slide it is for: it must show what the slide says.)
    const onSlide = (q: string) => {
        const x = fd.slides.find((y) => y.pictureSearch === q)!;
        return (q + ' (must fit this slide: "' + [x.title, ...x.bullets].join('; ') + '")').slice(0, 280);
    };
    searches.forEach((q, i) => needs.push({ id: 's' + i, subject: report ? onSlide(q) : q, search: q, context: 'slide photo' }));
    // A lesson on something with parts: the app's own model when it has one, else a free labeled diagram.
    const bare = composeFree(fd, { title: null, bySearch: {} }, lang);
    const wishes = plots || (lang !== 'Filipino' && modelsFor(bare, fd.title).length) ? [] : diagramWishes(fd);
    wishes.forEach((w, i) => needs.push({ id: 'd' + i, subject: w.subject, search: w.search, context: 'labeled diagram on the slide "' + w.slide.title + '"', diagram: true }));
    const chosen: Record<string, FoundPicture> = {};
    await Promise.race([choosePictures(needs, { gradeLevel: fd.gradeLevel, learningArea: fd.subject, topic: fd.title }, new Set(), chosen), new Promise<void>((res) => window.setTimeout(res, 90000))]);
    const pics: Record<string, string> = {};
    const ref = (id: string, q: string, f: FoundPicture): PictureRef => {
        pics[id] = f.dataUrl;
        return { id, subject: q, caption: '', source: f.source, creator: f.creator, license: f.license, link: f.link, width: f.width, height: f.height };
    };
    const title = chosen.title ? ref('free-title', fd.titlePictureSearch, chosen.title) : null;
    const bi = fd.boardPictureSearches.findIndex((_, b) => !!chosen['board' + b]);
    const board = bi >= 0 ? [ref('free-board', fd.boardPictureSearches[bi], chosen['board' + bi])] : [];
    const bySearch: Record<string, PictureRef> = {};
    searches.forEach((q, i) => {
        if (chosen['s' + i]) bySearch[q] = ref('free-s' + i, q, chosen['s' + i]);
    });
    say('Drawing the PowerPoint in ' + designName(design) + '…');
    let slides = report ? composeReport(fd, { title, bySearch }, report, lang) : composeFree(fd, { title, bySearch }, lang);
    const pack = plots ? plotLesson(slides, text, lang === 'Filipino') : null;
    if (pack) {
        await addPlotMap(pack, pics);
        slides = pack.slides;
    } else if (lang !== 'Filipino') slides = structureLesson(slides, fd.title, !!report);
    wishes.forEach((w, i) => {
        const f = chosen['d' + i];
        if (!f) return;
        const pic: PictureRef = { ...ref('free-d' + i, w.search, f), diagram: true };
        slides = slides.map((s) => (s.kind === 'lesson' && s.title === w.slide.title && !s.question && !s.demo ? { ...s, layout: 'picture' as const, picture: pic } : s));
    });
    // The free books and pages the plan's facts come from are credited in the notes of the first slide.
    const from = report ? '' : creditLine(text);
    if (from && slides[0]) slides[0] = { ...slides[0], notes: [slides[0].notes, from].filter(Boolean).join('\n\n') };
    if (report) fd.subtitle = '';
    const data = await freeDeckFile(fd, slides, pics, board, design, lang, 'clicks', !!pack);
    const sub = subjectOf(fd.subject || 'Other');
    const n = termOf(term || planTerm || fd.term) || (/^\s*(\d)\s*$/.test(term || planTerm || fd.term) ? Number((term || planTerm || fd.term).trim()) : null);
    const entry = await saveDeck(
        {
            name: (report ? 'Report - ' : 'ILAW - ') + tagOf + fd.title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) + '.pptx',
            subjectKey: sub.key,
            subject: sub.name,
            termKey: n ? String(n) : 'none',
            grade: fd.gradeLevel,
            planId: a.planId || '',
            planTitle: fd.title,
            session: k,
            design,
            slides: slides.filter((x) => !x.hidden).length,
        },
        data,
    );
    if (!entry) {
        downloadFile(data, (report ? 'Report - ' : 'ILAW - ') + tagOf + fd.title + '.pptx');
        throw new Error('The PowerPoint was made and downloaded, but the storage on this device is full: it was not kept in My PowerPoints.');
    }
    return entry;
}
