// PanindutAi: the PowerPoints. "Create PowerPoint" makes the PowerPoint of a saved lesson plan's sessions in a design
// the teacher picks; "My PowerPoints" keeps every PowerPoint made, by subject and term, in folders she makes.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Download, FileStack, Folder, FolderInput, FolderPlus, Loader2, Pencil, Presentation, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import DesignGallery from './components/DesignGallery';
import { coverOf, termName, useLongPress } from './Plans';
import { loadForm, loadPlans } from './lib/storage';
import PlanUpload, { SessionPicker, sessionName } from './components/PlanUpload';
import type { ReadPlan } from './components/PlanUpload';
import { scanOfSaved, sessionBrief, textOfSaved } from './lib/planScan';
import { post, withRetry } from './lib/api';
import { costNote, creditsReady, lessonFor, refreshCredits, useCredits } from './lib/credits';
import { useSpend } from './components/Spend';
import { choosePictures } from './lib/choosePictures';
import type { PictureNeed } from './lib/choosePictures';
import type { FoundPicture } from './lib/pictures';
import { composeFree, freeDeckFile, readFreeDeck } from './lib/freeDeck';
import { deckStops } from './lib/slides';
import { checkDeck } from './lib/checkWork';
import { saveDeck } from './lib/deckLibrary';
import { termOf } from './lib/bowWeek';
import { loadPictures } from './lib/pictures';
import { deckFile, deckFileName, deckPictureIds, keepInLibrary } from './lib/pptxExport';
import { deckSlideCount } from './lib/slides';
import { DECKS_EVENT, deckData, deleteDeck, deleteFolder, downloadFile, listDecks, listFolders, makeFolder, renameFolder, sizeText, updateDeck } from './lib/deckLibrary';
import type { DeckEntry, DeckFolder } from './lib/deckLibrary';
import { readDeck } from './lib/readDeck';
import type { DeckPage } from './lib/readDeck';
import { DESIGNS, designOf } from './lib/designs';
import type { DesignId } from './lib/designs';
import { subjectOf } from './lib/library';
import type { PictureRef, SavedPlan } from './types';

const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
const designName = (id: string) => (DESIGNS.find((d) => d.id === id) || DESIGNS[0]).name;
const when = (ms: number) => {
    try {
        return new Date(ms).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
        return '';
    }
};

function Header(props: { title: string; sub: string; back: string; onBack: () => void }) {
    return (
        <header className="border-b border-stone-200 bg-navy text-white">
            <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                <button
                    type="button"
                    onClick={props.onBack}
                    aria-label={'Back to ' + props.back}
                    title={'Back to ' + props.back}
                    className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg pl-1 pr-1.5 text-sm font-medium text-white/90 hover:bg-white/10 sm:pr-2.5"
                >
                    <ChevronLeft className="h-5 w-5" />
                    <span className="hidden sm:inline">{props.back}</span>
                </button>
                <img src="./icons/panindutai.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                <div className="ml-1.5 min-w-0">
                    <h1 className="truncate text-base font-bold leading-tight tracking-wide">{props.title}</h1>
                    <p className="truncate text-[11px] text-amber-200/90">{props.sub}</p>
                </div>
            </div>
        </header>
    );
}

/** A bottom sheet (the same as Lesson Plans' details sheet). */
function Sheet(props: { label: string; onClose: () => void; children: React.ReactNode }) {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (box.current) box.current.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') props.onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
        <div className="sheet-backdrop" onClick={props.onClose}>
            <div ref={box} role="dialog" aria-modal="true" aria-label={props.label} tabIndex={-1} className="sheet" onClick={(e) => e.stopPropagation()}>
                <div className="sheet-grip" aria-hidden="true" />
                <div className="mb-3 flex items-start justify-between gap-3">
                    <h2 className="min-w-0 break-words text-lg font-bold leading-snug text-navy">{props.label}</h2>
                    <button type="button" onClick={props.onClose} aria-label="Close" className="-mr-1 -mt-1 rounded-lg p-1.5 text-stone-500 hover:bg-stone-100">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                {props.children}
            </div>
        </div>
    );
}

/** Every slide's words, pictures and teacher notes, to check a PowerPoint without opening it. */
function SlideReader(props: { deck: DeckEntry; onClose: () => void }) {
    const [pages, setPages] = useState<DeckPage[] | null>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let on = true;
        void (async () => {
            try {
                const data = await deckData(props.deck.id);
                const list = data ? await readDeck(data) : [];
                if (on) (list.length ? setPages(list) : setFailed(true));
            } catch {
                if (on) setFailed(true);
            }
        })();
        return () => {
            on = false;
        };
    }, [props.deck.id]);
    return (
        <Sheet label={props.deck.name.replace(/\.pptx$/i, '')} onClose={props.onClose}>
            {failed && <p className="text-sm text-stone-600">This PowerPoint could not be read here. Open it instead.</p>}
            {!failed && !pages && <p className="text-sm text-stone-600">Reading the slides…</p>}
            {pages && (
                <ol className="space-y-3" aria-label="Slides">
                    {pages.map((x) => (
                        <li key={x.n} className="rounded-xl border border-stone-200 bg-white p-3">
                            <p className="text-xs font-semibold text-stone-500">{x.to > x.n ? 'Slides ' + x.n + '-' + x.to : 'Slide ' + x.n}</p>
                            {x.lines.map((t, i) => (
                                <p key={i} className={i ? 'mt-1 text-sm text-stone-800' : 'mt-0.5 text-[15px] font-semibold leading-snug text-navy'}>
                                    {t}
                                </p>
                            ))}
                            {x.pictures.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {x.pictures.map((src, i) => (
                                        <img key={i} src={src} alt={'Picture ' + (i + 1) + ' on slide ' + x.n} className="h-24 max-w-full rounded-lg border border-stone-200 object-contain" />
                                    ))}
                                </div>
                            )}
                            {x.notes.length > 0 && (
                                <details className="mt-2 text-sm text-stone-700">
                                    <summary className="cursor-pointer text-xs font-semibold text-stone-600">Teacher notes</summary>
                                    {x.notes.map((t, i) => (
                                        <p key={i} className="mt-1">
                                            {t}
                                        </p>
                                    ))}
                                </details>
                            )}
                        </li>
                    ))}
                </ol>
            )}
        </Sheet>
    );
}

/** A name to type (new folder, rename). */
function NameSheet(props: { label: string; initial: string; action: string; onSave: (name: string) => void; onClose: () => void }) {
    const [name, setName] = useState(props.initial);
    return (
        <Sheet label={props.label} onClose={props.onClose}>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (name.trim()) props.onSave(name.trim());
                }}
            >
                <input
                    autoFocus
                    value={name}
                    maxLength={60}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-base outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
                    aria-label="Name"
                />
                <div className="mt-4 grid grid-cols-2 gap-2">
                    <button type="button" onClick={props.onClose} className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-stone-800">
                        Cancel
                    </button>
                    <button type="submit" disabled={!name.trim()} className="rounded-lg bg-navy px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                        {props.action}
                    </button>
                </div>
            </form>
        </Sheet>
    );
}

// ---------- Create PowerPoint ----------

interface Made {
    session: number;
    entry: DeckEntry | null;
    error?: string;
}

function CreateDeck(props: { openPlan: (id: string) => void; openLibrary: () => void }) {
    const plans = useMemo(() => loadPlans().filter((p) => !!p.data), []);
    const [query, setQuery] = useState('');
    const [planId, setPlanId] = useState('');
    const plan = plans.find((p) => p.id === planId) || null;
    const d = plan ? plan.data! : null;
    const none = !!plan && !!plan.data && !(plan.data.decks || []).some((x) => !!x && x.slides.length > 0);
    const n = d ? d.frame.sessions.length : 0;
    const hasSlides = (k: number) => !!(d && d.decks && d.decks[k - 1] && d.decks[k - 1]!.slides.length);
    const [sessions, setSessions] = useState<number[]>([]);
    const [design, setDesign] = useState<DesignId>('editorial');
    const [busy, setBusy] = useState('');
    const [made, setMade] = useState<Made[]>([]);
    const top = useRef<HTMLDivElement>(null);

    const pick = (p: SavedPlan) => {
        setPlanId(p.id);
        setMade([]);
        const dd = p.data!;
        const ks = Array.from({ length: dd.frame.sessions.length }, (_, i) => i + 1).filter((k) => !!(dd.decks && dd.decks[k - 1] && dd.decks[k - 1]!.slides.length));
        setSessions(ks.slice(0, 1));
        setDesign(designOf(dd.form.design).id);
    };
    const shown = plans.filter((p) => !query.trim() || (p.title + ' ' + p.subtitle).toLowerCase().includes(query.trim().toLowerCase()));

    const generate = async () => {
        if (!plan || !d) return;
        const out: Made[] = [];
        for (const k of sessions) {
            setBusy('Making Session ' + k + '…');
            try {
                const pics = await loadPictures(deckPictureIds(d, k));
                const data = await deckFile(d, k, pics, 'journey', design);
                if (!data) throw new Error('This session has no slides yet.');
                await keepInLibrary(d, k, data, plan.id, design);
                const entry = (await listDecks()).find((x) => x.planId === plan.id && x.session === k && x.design === design) || null;
                out.push({ session: k, entry, error: entry ? undefined : 'Made, but the storage on this device is full: it was not kept in My PowerPoints.' });
                if (!entry) downloadFile(data, deckFileName(d, k));
            } catch (e) {
                out.push({ session: k, entry: null, error: (e as Error).message || 'Could not make it.' });
            }
        }
        setBusy('');
        setMade(out);
        window.setTimeout(() => top.current && top.current.scrollIntoView({ behavior: 'smooth' }), 50);
    };

    const save = async (m: Made) => {
        if (!m.entry) return;
        const data = await deckData(m.entry.id);
        if (data) downloadFile(data, m.entry.name);
    };

    return (
        <div ref={top} className="space-y-6">
            {made.length > 0 && (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <h2 className="flex items-center gap-2 text-base font-bold text-emerald-900">
                        <Check className="h-5 w-5" /> {made.some((m) => m.entry) ? 'Your PowerPoint is ready' : 'Not made'}
                    </h2>
                    <ul className="mt-3 space-y-2">
                        {made.map((m) => (
                            <li key={m.session} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5">
                                <Presentation className="h-5 w-5 shrink-0 text-emerald-700" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-navy">{m.entry ? m.entry.name : 'Session ' + m.session}</span>
                                    <span className="block text-xs text-stone-600">{m.entry ? plural(m.entry.slides, 'slide', 'slides') + ' · ' + designName(m.entry.design) + ' · ' + sizeText(m.entry.size) : m.error}</span>
                                </span>
                                {m.entry && (
                                    <button type="button" onClick={() => save(m)} className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-white">
                                        <Download className="h-4 w-4" /> Open
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                    <button type="button" onClick={props.openLibrary} className="mt-3 text-sm font-semibold text-emerald-900 underline">
                        See it in My PowerPoints
                    </button>
                </section>
            )}

            <section>
                <h2 className="step-title">1. Choose the lesson plan</h2>
                {plans.length ? (
                    <>
                        <label className="relative mt-2 block">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                            <input
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Search your lesson plans"
                                className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
                            />
                        </label>
                        <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                            {shown.map((p) => {
                                const on = p.id === planId;
                                const sub = subjectOf(p.data!.form.learningArea);
                                return (
                                    <li key={p.id}>
                                        <button
                                            type="button"
                                            onClick={() => pick(p)}
                                            className={'plan-card w-full ' + (on ? 'ring-2 ring-navy' : '')}
                                            style={{ borderLeftColor: coverOf(sub.key).color }}
                                            aria-pressed={on}
                                        >
                                            <span className="min-w-0 flex-1 text-left">
                                                <span className="block text-[15px] font-semibold leading-snug text-navy">{p.title}</span>
                                                <span className="mt-1 block text-xs text-stone-500">
                                                    {[sub.name, p.data!.form.gradeLevel, plural(p.data!.frame.sessions.length, 'session', 'sessions'), when(p.savedAt)].filter(Boolean).join(' · ')}
                                                </span>
                                            </span>
                                            {on ? <Check className="h-5 w-5 shrink-0 text-navy" /> : <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                ) : (
                    <p className="mt-2 rounded-xl bg-white p-4 text-sm text-stone-600">No lesson plans yet. Make one in MugnAi first: PanindutAi uses it as the reference for the PowerPoint.</p>
                )}
            </section>

            {plan && none && <FreeDeckMaker key={plan.id} mode="upload" saved={plan} openLibrary={props.openLibrary} />}

            {d && !none && (
                <section>
                    <h2 className="step-title">2. Choose the session{n > 1 ? 's' : ''}</h2>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {Array.from({ length: n }, (_, i) => i + 1).map((k) => {
                            const ok = hasSlides(k);
                            const on = sessions.includes(k);
                            return (
                                <button
                                    key={k}
                                    type="button"
                                    disabled={!ok}
                                    aria-pressed={on}
                                    onClick={() => setSessions((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k].sort((a, b) => a - b)))}
                                    className={'rounded-full border px-4 py-2 text-sm font-semibold ' + (on ? 'border-navy bg-navy text-white' : 'border-stone-300 bg-white text-navy') + (ok ? '' : ' opacity-50')}
                                >
                                    {on && <Check className="-ml-1 mr-1 inline h-4 w-4" />}Session {k}
                                    {ok && <span className={'ml-1.5 text-xs font-normal ' + (on ? 'text-white/80' : 'text-stone-500')}>{deckSlideCount(d, k)} slides</span>}
                                </button>
                            );
                        })}
                    </div>
                    {Array.from({ length: n }, (_, i) => i + 1).some((k) => !hasSlides(k)) && (
                        <p className="mt-2 text-xs text-stone-600">
                            A session without slides yet needs them written first:{' '}
                            <button type="button" className="font-semibold text-navy underline" onClick={() => props.openPlan(plan!.id)}>
                                open the plan in MugnAi
                            </button>{' '}
                            and make its PowerPoint.
                        </p>
                    )}
                </section>
            )}

            {d && !none && (
                <section>
                    <h2 className="step-title">3. Choose the design</h2>
                    <div className="mt-2">
                        <DesignGallery value={design} onChange={setDesign} />
                    </div>
                </section>
            )}

            {d && !none && (
                <div className="sticky bottom-0 -mx-4 border-t border-stone-200 bg-paper/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                    <button
                        type="button"
                        disabled={!sessions.length || !!busy}
                        onClick={generate}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-base font-bold text-white shadow-sm disabled:opacity-50"
                    >
                        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Presentation className="h-5 w-5" />}
                        {busy || (sessions.length ? 'Generate ' + (sessions.length > 1 ? sessions.length + ' PowerPoints' : 'the PowerPoint') : 'Choose a session')}
                    </button>
                </div>
            )}
        </div>
    );
}

// ---------- From an uploaded lesson plan, or from a request ----------

type Source = 'saved' | 'upload' | 'prompt';
const SLIDE_COUNTS = [
    { v: 0, label: 'Auto' },
    { v: 15, label: 'About 15' },
    { v: 25, label: 'About 25' },
    { v: 35, label: 'About 35' },
];

/** saved: a lesson plan of MugnAi without slides yet; its sessions are known, so nothing is uploaded or read. */
function FreeDeckMaker(props: { mode: 'upload' | 'prompt'; openLibrary: () => void; saved?: SavedPlan }) {
    const fil0 = (loadForm() || {}).language === 'Filipino';
    const [plan, setPlan] = useState<ReadPlan | null>(() => {
        if (!props.saved || !props.saved.data) return null;
        const scan = scanOfSaved(props.saved.data);
        return { text: textOfSaved(props.saved.html), scan, sessions: scan.sessions.length === 1 ? [1] : [] };
    });
    const [request, setRequest] = useState('');
    const [subject, setSubject] = useState('');
    const [grade, setGrade] = useState('');
    const [term, setTerm] = useState('');
    const [language, setLanguage] = useState(fil0 ? 'Filipino' : 'English');
    const [count, setCount] = useState(0);
    const [design, setDesign] = useState<DesignId>('editorial');
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [made, setMade] = useState<DeckEntry[]>([]);
    const top = useRef<HTMLDivElement>(null);
    const upload = props.mode === 'upload';
    const credit = useCredits();
    const spend = useSpend();

    /** One PowerPoint: of the whole request (k = 0), or of session k of the uploaded plan. */
    const makeOne = async (k: number, prefix: string, lesson: string): Promise<DeckEntry> => {
            const say = (m: string) => prefix + m;
            const text = plan ? plan.text : '';
            const lang = plan ? plan.scan.language : language;
            const gr = plan ? plan.scan.gradeLevel : grade;
            const sub0 = plan ? plan.scan.subject : subject;
            const planTerm = plan ? plan.scan.term : '';
            const tagOf = k && plan && plan.scan.sessions.length > 1 ? 'S' + k + ' ' : '';
            setBusy(say(upload ? 'Writing the slides from your lesson plan…' : 'Planning and writing your slides…'));
            const r = await withRetry(() =>
                post<{ deck: unknown }>('/api/deck/free', { lesson, mode: upload ? 'plan' : 'prompt', text, request, language: lang, gradeLevel: gr, subject: sub0, slides: count || 0, session: k && plan ? sessionBrief(plan.scan, k) : undefined }),
            );
            setBusy(say('Checking every fact and answer…'));
            const fd = (await checkDeck(readFreeDeck(r.deck), { lesson, reference: text || request, language: lang, gradeLevel: gr, subject: sub0, session: k, focus: k && plan ? sessionBrief(plan.scan, k).title : '' })).value;
            if (sub0.trim()) fd.subject = sub0.trim();
            if (gr.trim()) fd.gradeLevel = gr.trim();
            // Real photos: the title, the background and the slides that asked for one (checked by the AI to fit).
            setBusy(say('Finding photos for the slides…'));
            const needs: PictureNeed[] = [];
            if (fd.titlePictureSearch) needs.push({ id: 'title', subject: fd.titlePictureSearch + ' (title slide photo for "' + fd.title + '"; no text)', search: fd.titlePictureSearch, context: 'title slide' });
            fd.boardPictureSearches.forEach((q, b) => needs.push({ id: 'board' + b, subject: q + ' (one wide landscape photo shown behind all the slides of "' + fd.title + '"; no text, diagram or chart)', search: q, context: 'slide background', big: true }));
            const searches = Array.from(new Set(fd.slides.map((x) => x.pictureSearch).filter(Boolean))).slice(0, 12);
            searches.forEach((q, i) => needs.push({ id: 's' + i, subject: q, search: q, context: 'slide photo' }));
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
            setBusy(say('Drawing the PowerPoint in ' + designName(design) + '…'));
            const slides = composeFree(fd, { title, bySearch }, lang);
            const data = await freeDeckFile(fd, slides, pics, board, design, lang);
            const sub = subjectOf(fd.subject || 'Other');
            const n = termOf(term || planTerm || fd.term) || (/^\s*(\d)\s*$/.test(term || planTerm || fd.term) ? Number((term || planTerm || fd.term).trim()) : null);
            const entry = await saveDeck(
                {
                    name: 'ILAW - ' + tagOf + fd.title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) + '.pptx',
                    subjectKey: sub.key,
                    subject: sub.name,
                    termKey: n ? String(n) : 'none',
                    grade: fd.gradeLevel,
                    planId: '',
                    planTitle: fd.title,
                    session: k,
                    design,
                    slides: deckStops(slides).length,
                },
                data,
            );
            if (!entry) {
                downloadFile(data, 'ILAW - ' + tagOf + fd.title + '.pptx');
                throw new Error('The PowerPoint was made and downloaded, but the storage on this device is full: it was not kept in My PowerPoints.');
            }
            return entry;
    };

    // The plan, or the topic described: what a purchase is for.
    const asked = upload && plan ? [props.mode, plan.text, plan.scan] : [props.mode, request.trim(), subject, grade, language];

    const generate = async () => {
        setError('');
        const list = upload && plan ? plan.sessions : [0];
        let paid: Awaited<ReturnType<typeof lessonFor>> | null = null;
        if (await creditsReady()) {
            try {
                paid = await lessonFor('t', asked);
                if (!(await spend.ask({ lesson: paid.lesson, label: (plan ? plan.scan.title : request).trim().slice(0, 100) || 'PowerPoint', units: list.map((session) => ({ kind: 'ppt', session })) }))) return;
                paid.start();
            } catch (e) {
                setError((e as Error).message);
                return;
            }
        }
        setMade([]);
        const out: DeckEntry[] = [];
        const bad: string[] = [];
        for (const k of list) {
            const label = k && plan ? sessionName(plan.scan, k) : '';
            try {
                out.push(await makeOne(k, list.length > 1 ? label + ' (' + (list.indexOf(k) + 1) + ' of ' + list.length + '): ' : '', paid ? paid.lesson : ''));
                setMade(out.slice());
            } catch (e) {
                bad.push((list.length > 1 ? label + ': ' : '') + ((e as Error).message || 'Could not make the PowerPoint. Please try again.'));
                // A missing key or today's limit stops the other sessions too.
                if ((e as { setup?: boolean }).setup || (e as { daily?: boolean }).daily) break;
            }
        }
        if (paid) {
            paid.finish(
                out.map((x) => x.session),
                out.length === list.length,
            );
            void refreshCredits();
        }
        setBusy('');
        setError(bad.join(' '));
        window.setTimeout(() => top.current && top.current.scrollIntoView({ behavior: 'smooth' }), 50);
    };

    const ready = upload ? !!plan && plan.sessions.length > 0 : request.trim().length >= 5;
    const field = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/20';
    return (
        <div ref={top} className="space-y-6">
            {spend.dialog}
            {made.length > 0 && (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <h2 className="flex items-center gap-2 text-base font-bold text-emerald-900">
                        <Check className="h-5 w-5" /> {made.length > 1 ? 'Your ' + made.length + ' PowerPoints are ready' : 'Your PowerPoint is ready'}
                    </h2>
                    {made.map((m) => (
                    <div key={m.id} className="mt-3 flex items-center gap-3 rounded-xl bg-white px-3 py-2.5">
                        <Presentation className="h-5 w-5 shrink-0 text-emerald-700" />
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-navy">{m.name}</span>
                            <span className="block text-xs text-stone-600">{plural(m.slides, 'slide', 'slides') + ' · ' + designName(m.design) + ' · ' + sizeText(m.size)}</span>
                        </span>
                        <button
                            type="button"
                            onClick={async () => {
                                const d = await deckData(m.id);
                                if (d) downloadFile(d, m.name);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-white"
                        >
                            <Download className="h-4 w-4" /> Open
                        </button>
                    </div>
                    ))}
                    <button type="button" onClick={props.openLibrary} className="mt-3 text-sm font-semibold text-emerald-900 underline">
                        See it in My PowerPoints
                    </button>
                </section>
            )}
            {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>}

            {upload ? (
                <>
                    {props.saved && plan ? (
                        <section>
                            <h2 className="step-title">2. Choose the sessions</h2>
                            <p className="mt-1 text-xs text-stone-600">Each one you tick becomes its own PowerPoint.</p>
                            <SessionPicker scan={plan.scan} chosen={plan.sessions} disabled={!!busy} onChange={(sessions) => setPlan({ ...plan, sessions })} />
                        </section>
                    ) : (
                        <PlanUpload value={plan} disabled={!!busy} onChange={setPlan} makes="Each one you tick becomes its own PowerPoint." />
                    )}
                    {plan && (
                        <label className="block text-sm font-semibold text-stone-800">
                            Anything to add? <span className="font-normal text-stone-500">(optional)</span>
                            <textarea value={request} onChange={(e) => setRequest(e.target.value)} rows={2} placeholder="e.g. Add more practice examples; make it fun for Grade 4" className={field + ' mt-1'} />
                        </label>
                    )}
                </>
            ) : (
                <section>
                    <h2 className="step-title">1. Describe your presentation</h2>
                    <textarea
                        value={request}
                        onChange={(e) => setRequest(e.target.value)}
                        rows={5}
                        placeholder={'e.g. A Grade 8 Science lesson on how typhoons form, with a short activity and a 5-item quiz\n\ne.g. A report for our PTA meeting on the school\'s reading program results'}
                        className={field + ' mt-2'}
                    />
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject (optional)" className={field} aria-label="Subject" />
                        <input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="Grade (optional)" className={field} aria-label="Grade" />
                    </div>
                </section>
            )}

            <section>
                <h2 className="step-title">{props.saved ? 3 : upload ? 4 : 2}. Options</h2>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {!upload && (
                    <label className="text-sm font-semibold text-stone-800">
                        Language
                        <select value={language} onChange={(e) => setLanguage(e.target.value)} className={field + ' mt-1'}>
                            <option>English</option>
                            <option>Filipino</option>
                        </select>
                    </label>
                    )}
                    <label className="text-sm font-semibold text-stone-800">
                        Number of slides
                        <select value={count} onChange={(e) => setCount(Number(e.target.value))} className={field + ' mt-1'}>
                            {SLIDE_COUNTS.map((c) => (
                                <option key={c.v} value={c.v}>
                                    {c.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="text-sm font-semibold text-stone-800">
                        Term (for My PowerPoints)
                        <select value={term} onChange={(e) => setTerm(e.target.value)} className={field + ' mt-1'}>
                            <option value="">{upload ? 'As the plan says' : 'None'}</option>
                            <option value="1">Term 1</option>
                            <option value="2">Term 2</option>
                            <option value="3">Term 3</option>
                        </select>
                    </label>
                </div>
            </section>

            <section>
                <h2 className="step-title">{props.saved ? 4 : upload ? 5 : 3}. Choose the design</h2>
                <div className="mt-2">
                    <DesignGallery value={design} onChange={setDesign} />
                </div>
            </section>

            <div className="sticky bottom-0 -mx-4 border-t border-stone-200 bg-paper/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                <button
                    type="button"
                    disabled={!ready || !!busy}
                    onClick={generate}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-base font-bold text-white shadow-sm disabled:opacity-50"
                >
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
                    {busy || (ready ? (upload && plan && plan.sessions.length > 1 ? 'Generate ' + plan.sessions.length + ' PowerPoints' : 'Generate the PowerPoint') + (credit ? ' · ' + costNote('t', asked, (upload && plan ? plan.sessions : [0]).map((session) => ({ kind: 'ppt', session })), credit.prices) : '') : upload ? (plan ? 'Choose a session' : 'Upload a lesson plan first') : 'Describe your presentation first')}
                </button>
                {busy && <p className="mt-1.5 text-center text-xs text-stone-600">This takes 1-3 minutes{upload && plan && plan.sessions.length > 1 ? ' for each PowerPoint' : ''}. Keep the app open.</p>}
            </div>
        </div>
    );
}

/** Create PowerPoint: from a saved plan, an uploaded plan, or a request. */
function CreateScreen(props: { openPlan: (id: string) => void; openLibrary: () => void }) {
    const [source, setSource] = useState<Source>(() => (loadPlans().some((p) => !!p.data) ? 'saved' : 'upload'));
    const tabs: { id: Source; label: string; Icon: typeof FileStack }[] = [
        { id: 'saved', label: 'My lesson plans', Icon: FileStack },
        { id: 'upload', label: 'Upload a lesson plan', Icon: Upload },
        { id: 'prompt', label: 'Describe it', Icon: Sparkles },
    ];
    return (
        <>
            <div className="mb-5 grid grid-cols-3 gap-1 rounded-2xl bg-stone-200/70 p-1" role="tablist" aria-label="Make it from">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={source === t.id}
                        onClick={() => setSource(t.id)}
                        className={'flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[12px] font-semibold leading-tight sm:flex-row sm:justify-center sm:text-sm ' + (source === t.id ? 'bg-white text-navy shadow-sm' : 'text-stone-600')}
                    >
                        <t.Icon className="h-4 w-4" /> {t.label}
                    </button>
                ))}
            </div>
            {source === 'saved' && <CreateDeck openPlan={props.openPlan} openLibrary={props.openLibrary} />}
            {source === 'upload' && <FreeDeckMaker key="upload" mode="upload" openLibrary={props.openLibrary} />}
            {source === 'prompt' && <FreeDeckMaker key="prompt" mode="prompt" openLibrary={props.openLibrary} />}
        </>
    );
}

// ---------- My PowerPoints ----------

function DeckCard(props: { deck: DeckEntry; color: string; press: ReturnType<ReturnType<typeof useLongPress>>; onTap: () => void }) {
    const x = props.deck;
    return (
        <button type="button" onClick={props.onTap} {...props.press} className="plan-card w-full" style={{ borderLeftColor: props.color }} aria-description="Tap for options">
            <Presentation className="h-6 w-6 shrink-0" style={{ color: props.color }} />
            <span className="min-w-0 flex-1 text-left">
                <span className="block text-[15px] font-semibold leading-snug text-navy">{x.name.replace(/\.pptx$/i, '')}</span>
                <span className="mt-1 block text-xs text-stone-500">{[designName(x.design), plural(x.slides, 'slide', 'slides'), sizeText(x.size), when(x.madeAt)].join(' · ')}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />
        </button>
    );
}

function Library(props: { path: string[]; go: (hash: string) => void }) {
    const [decks, setDecks] = useState<DeckEntry[]>([]);
    const [folders, setFolders] = useState<DeckFolder[]>([]);
    const [loaded, setLoaded] = useState(false);
    const reload = useCallback(async () => {
        const [a, b] = await Promise.all([listDecks(), listFolders()]);
        setDecks(a);
        setFolders(b);
        setLoaded(true);
    }, []);
    useEffect(() => {
        void reload();
        window.addEventListener(DECKS_EVENT, reload);
        return () => window.removeEventListener(DECKS_EVENT, reload);
    }, [reload]);

    const [subjectKey, termKey, folderId] = props.path;
    const subjects = useMemo(() => {
        const map = new Map<string, { key: string; name: string; count: number; latest: number }>();
        decks.forEach((x) => {
            const g = map.get(x.subjectKey) || { key: x.subjectKey, name: x.subject, count: 0, latest: 0 };
            g.count++;
            g.latest = Math.max(g.latest, x.madeAt);
            map.set(x.subjectKey, g);
        });
        folders.forEach((f) => {
            if (!map.has(f.subjectKey)) map.set(f.subjectKey, { key: f.subjectKey, name: f.subject, count: 0, latest: f.madeAt });
        });
        return Array.from(map.values()).sort((a, b) => b.latest - a.latest);
    }, [decks, folders]);
    const subject = subjects.find((s) => s.key === subjectKey);
    const terms = useMemo(() => {
        if (!subject) return [];
        const keys = ['1', '2', '3'];
        const inSub = decks.filter((x) => x.subjectKey === subject.key);
        [...inSub.map((x) => x.termKey), ...folders.filter((f) => f.subjectKey === subject.key).map((f) => f.termKey)].forEach((k) => {
            if (!keys.includes(k)) keys.push(k);
        });
        return keys.map((key) => ({ key, count: inSub.filter((x) => x.termKey === key).length }));
    }, [subject, decks, folders]);
    const termOk = !!subject && !!termKey && terms.some((t) => t.key === termKey);
    const here = termOk ? decks.filter((x) => x.subjectKey === subjectKey && x.termKey === termKey) : [];
    const termFolders = termOk ? folders.filter((f) => f.subjectKey === subjectKey && f.termKey === termKey) : [];
    const folder = folderId ? termFolders.find((f) => f.id === folderId) : undefined;
    const list = folder ? here.filter((x) => x.folderId === folder.id) : here.filter((x) => !x.folderId || !termFolders.some((f) => f.id === x.folderId));

    const [sheet, setSheet] = useState<{ kind: 'deck'; deck: DeckEntry } | { kind: 'read'; deck: DeckEntry } | { kind: 'folder'; folder: DeckFolder } | { kind: 'new' } | { kind: 'rename-folder'; folder: DeckFolder } | { kind: 'rename-deck'; deck: DeckEntry } | { kind: 'move'; deck: DeckEntry } | null>(null);
    const [confirm, setConfirm] = useState(false);
    const close = () => {
        setSheet(null);
        setConfirm(false);
    };
    const press = useLongPress((id) => {
        const dk = decks.find((x) => x.id === id);
        if (dk) setSheet({ kind: 'deck', deck: dk });
        const f = folders.find((x) => x.id === id);
        if (f) setSheet({ kind: 'folder', folder: f });
    });
    const color = subject ? coverOf(subject.key).color : '#1d3557';
    const base = '#/panindutai/library';

    if (!loaded) return <p className="pt-10 text-center text-sm text-stone-500">Opening your PowerPoints…</p>;

    return (
        <>
            {!subject &&
                (subjects.length ? (
                    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-label="Subjects">
                        {subjects.map((s) => {
                            const c = coverOf(s.key);
                            return (
                                <li key={s.key} className="min-w-0">
                                    <button type="button" onClick={() => props.go(base + '/' + encodeURIComponent(s.key))} className={'cover ' + c.cls} style={{ backgroundColor: c.color }}>
                                        <c.Icon className="cover-icon" strokeWidth={1.6} />
                                        <span className="cover-label">
                                            <span className="cover-name">{s.name}</span>
                                            <span className="cover-meta">{plural(s.count, 'PowerPoint', 'PowerPoints')}</span>
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <div className="mx-auto max-w-sm pt-10 text-center">
                        <FileStack className="mx-auto h-14 w-14 text-stone-400" strokeWidth={1.4} />
                        <h2 className="mt-4 text-lg font-semibold text-navy">No PowerPoints yet</h2>
                        <p className="mt-1.5 text-sm text-stone-600">Every PowerPoint you make, here or in MugnAi, is kept here by subject and term.</p>
                        <button type="button" onClick={() => props.go('#/panindutai/create')} className="mt-5 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white">
                            Create a PowerPoint
                        </button>
                    </div>
                ))}

            {subject && !termOk && (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {terms.map((t) => (
                        <li key={t.key}>
                            <button type="button" onClick={() => props.go(base + '/' + encodeURIComponent(subject.key) + '/' + t.key)} className="term-card" style={{ borderLeftColor: color }}>
                                <span className={'term-num ' + coverOf(subject.key).cls} style={{ backgroundColor: color }} aria-hidden="true">
                                    {t.key === 'none' ? '–' : t.key}
                                </span>
                                <span className="min-w-0 flex-1 text-left">
                                    <span className="block text-base font-semibold text-navy">{termName(t.key)}</span>
                                    <span className="block text-sm text-stone-600">{t.count ? plural(t.count, 'PowerPoint', 'PowerPoints') : 'Empty'}</span>
                                </span>
                                <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {termOk && (
                <div className="space-y-5">
                    {!folder && (
                        <section>
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500">Folders</h2>
                                <button type="button" onClick={() => setSheet({ kind: 'new' })} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-navy shadow-sm ring-1 ring-stone-200">
                                    <FolderPlus className="h-4 w-4" /> New folder
                                </button>
                            </div>
                            {termFolders.length ? (
                                <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    {termFolders.map((f) => {
                                        const count = here.filter((x) => x.folderId === f.id).length;
                                        return (
                                            <li key={f.id}>
                                                <button
                                                    type="button"
                                                    onClick={() => props.go(base + '/' + encodeURIComponent(subject!.key) + '/' + termKey + '/' + f.id)}
                                                    {...press(f.id)}
                                                    className="flex w-full items-center gap-3 rounded-xl bg-white px-3 py-3 text-left shadow-sm ring-1 ring-stone-200"
                                                    aria-description="Press and hold to rename or delete"
                                                >
                                                    <Folder className="h-8 w-8 shrink-0" style={{ color, fill: color + '22' }} />
                                                    <span className="min-w-0">
                                                        <span className="block truncate text-sm font-semibold text-navy">{f.name}</span>
                                                        <span className="block text-xs text-stone-500">{plural(count, 'PowerPoint', 'PowerPoints')}</span>
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="mt-2 text-xs text-stone-500">No folders yet. Make one to group PowerPoints, for example by week or by section.</p>
                            )}
                        </section>
                    )}
                    <section>
                        {!folder && <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500">PowerPoints</h2>}
                        {list.length ? (
                            <ul className="mt-3 space-y-3">
                                {list.map((x) => (
                                    <li key={x.id}>
                                        <DeckCard deck={x} color={color} press={press(x.id)} onTap={() => setSheet({ kind: 'deck', deck: x })} />
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="mt-2 text-sm text-stone-600">{folder ? 'This folder is empty. Open a PowerPoint and choose Move to folder.' : 'No PowerPoints here.'}</p>
                        )}
                    </section>
                    {folder && (
                        <div className="flex gap-2">
                            <button type="button" onClick={() => setSheet({ kind: 'rename-folder', folder })} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-navy ring-1 ring-stone-200">
                                <Pencil className="h-4 w-4" /> Rename folder
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setSheet({ kind: 'folder', folder });
                                    setConfirm(true);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200"
                            >
                                <Trash2 className="h-4 w-4" /> Delete folder
                            </button>
                        </div>
                    )}
                </div>
            )}

            {sheet && sheet.kind === 'read' && <SlideReader deck={sheet.deck} onClose={close} />}
            {sheet && sheet.kind === 'deck' && (
                <Sheet label={sheet.deck.name.replace(/\.pptx$/i, '')} onClose={close}>
                    <p className="text-sm text-stone-600">{[sheet.deck.subject, termName(sheet.deck.termKey), designName(sheet.deck.design), plural(sheet.deck.slides, 'slide', 'slides'), sizeText(sheet.deck.size)].join(' · ')}</p>
                    {confirm ? (
                        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                            <p className="text-sm text-red-900">Delete this PowerPoint from this device? This cannot be undone. (The lesson plan stays; you can make the PowerPoint again.)</p>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                                <button type="button" onClick={() => setConfirm(false)} className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold">
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await deleteDeck(sheet.deck.id);
                                        close();
                                    }}
                                    className="rounded-lg bg-red-700 px-3 py-2.5 text-sm font-semibold text-white"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="mt-4 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={async () => {
                                    const data = await deckData(sheet.deck.id);
                                    if (data) downloadFile(data, sheet.deck.name);
                                    close();
                                }}
                                className="col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-navy px-3 py-3 text-sm font-semibold text-white"
                            >
                                <Download className="h-4 w-4" /> Open / Download
                            </button>
                            <button type="button" onClick={() => setSheet({ kind: 'read', deck: sheet.deck })} className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy">
                                <BookOpen className="h-4 w-4" /> Read the slides
                            </button>
                            <button type="button" onClick={() => setSheet({ kind: 'rename-deck', deck: sheet.deck })} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy">
                                <Pencil className="h-4 w-4" /> Rename
                            </button>
                            <button type="button" onClick={() => setSheet({ kind: 'move', deck: sheet.deck })} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy">
                                <FolderInput className="h-4 w-4" /> Move to folder
                            </button>
                            <button type="button" onClick={() => setConfirm(true)} className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2.5 text-sm font-semibold text-red-700">
                                <Trash2 className="h-4 w-4" /> Delete
                            </button>
                        </div>
                    )}
                </Sheet>
            )}

            {sheet && sheet.kind === 'move' && (
                <Sheet label="Move to folder" onClose={close}>
                    <ul className="space-y-2">
                        {[{ id: '', name: termName(sheet.deck.termKey) + ' (no folder)' }, ...folders.filter((f) => f.subjectKey === sheet.deck.subjectKey && f.termKey === sheet.deck.termKey)].map((f) => (
                            <li key={f.id || 'none'}>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await updateDeck(sheet.deck.id, { folderId: f.id });
                                        close();
                                    }}
                                    className="flex w-full items-center gap-3 rounded-xl bg-stone-50 px-3 py-3 text-left text-sm font-semibold text-navy"
                                >
                                    <Folder className="h-5 w-5" style={{ color }} />
                                    <span className="flex-1">{f.name}</span>
                                    {sheet.deck.folderId === f.id && <Check className="h-4 w-4" />}
                                </button>
                            </li>
                        ))}
                    </ul>
                    <button
                        type="button"
                        onClick={async () => {
                            const f = await makeFolder({ name: 'New folder', subjectKey: sheet.deck.subjectKey, subject: sheet.deck.subject, termKey: sheet.deck.termKey });
                            if (f) setSheet({ kind: 'rename-folder', folder: f });
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-navy"
                    >
                        <FolderPlus className="h-4 w-4" /> New folder
                    </button>
                </Sheet>
            )}

            {sheet && sheet.kind === 'folder' && (
                <Sheet label={sheet.folder.name} onClose={close}>
                    {confirm ? (
                        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                            <p className="text-sm text-red-900">Delete the folder "{sheet.folder.name}"?</p>
                            <div className="mt-3 grid gap-2">
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await deleteFolder(sheet.folder.id, false);
                                        close();
                                        if (folderId) props.go(base + '/' + encodeURIComponent(subjectKey) + '/' + termKey);
                                    }}
                                    className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy"
                                >
                                    Delete the folder only (keep its PowerPoints)
                                </button>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await deleteFolder(sheet.folder.id, true);
                                        close();
                                        if (folderId) props.go(base + '/' + encodeURIComponent(subjectKey) + '/' + termKey);
                                    }}
                                    className="rounded-lg bg-red-700 px-3 py-2.5 text-sm font-semibold text-white"
                                >
                                    Delete the folder and its PowerPoints
                                </button>
                                <button type="button" onClick={() => setConfirm(false)} className="px-3 py-2 text-sm font-semibold text-stone-600">
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            <button type="button" onClick={() => setSheet({ kind: 'rename-folder', folder: sheet.folder })} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy">
                                <Pencil className="h-4 w-4" /> Rename
                            </button>
                            <button type="button" onClick={() => setConfirm(true)} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2.5 text-sm font-semibold text-red-700">
                                <Trash2 className="h-4 w-4" /> Delete
                            </button>
                        </div>
                    )}
                </Sheet>
            )}

            {sheet && sheet.kind === 'new' && subject && termOk && (
                <NameSheet
                    label="New folder"
                    initial=""
                    action="Create"
                    onClose={close}
                    onSave={async (name) => {
                        await makeFolder({ name, subjectKey: subject.key, subject: subject.name, termKey: termKey! });
                        close();
                    }}
                />
            )}
            {sheet && sheet.kind === 'rename-folder' && (
                <NameSheet
                    label="Rename folder"
                    initial={sheet.folder.name}
                    action="Save"
                    onClose={close}
                    onSave={async (name) => {
                        await renameFolder(sheet.folder.id, name);
                        close();
                    }}
                />
            )}
            {sheet && sheet.kind === 'rename-deck' && (
                <NameSheet
                    label="Rename PowerPoint"
                    initial={sheet.deck.name.replace(/\.pptx$/i, '')}
                    action="Save"
                    onClose={close}
                    onSave={async (name) => {
                        await updateDeck(sheet.deck.id, { name: name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.pptx' });
                        close();
                    }}
                />
            )}
            {termOk && <p className="mt-6 text-center text-xs text-stone-500">Tap a PowerPoint to open, rename, move or delete it. Press and hold a folder to rename or delete it.</p>}
        </>
    );
}

// ---------- The app ----------

export default function Panindutai(props: { path: string[]; go: (hash: string) => void; up: (parent: string) => void; openPlan: (id: string) => void; backLabel: string }) {
    const [screen, ...rest] = props.path;
    const [count, setCount] = useState<number | null>(null);
    useEffect(() => {
        const read = () => void listDecks().then((l) => setCount(l.length));
        read();
        window.addEventListener(DECKS_EVENT, read);
        return () => window.removeEventListener(DECKS_EVENT, read);
    }, []);

    if (screen === 'create')
        return (
            <div className="min-h-screen bg-paper">
                <Header title="Create PowerPoint" sub="From a lesson plan or your own idea, in the design you choose" back="PanindutAi" onBack={() => props.up('#/panindutai')} />
                <main className="mx-auto max-w-5xl px-4 pb-6 pt-5 sm:px-6">
                    <CreateScreen openPlan={props.openPlan} openLibrary={() => props.go('#/panindutai/library')} />
                </main>
            </div>
        );

    if (screen === 'library') {
        const [s, t, f] = rest;
        const parent = f ? '#/panindutai/library/' + encodeURIComponent(s) + '/' + t : t ? '#/panindutai/library/' + encodeURIComponent(s) : s ? '#/panindutai/library' : '#/panindutai';
        const title = f ? 'Folder' : t ? termName(t) : s ? decodeURIComponent(s) : 'My PowerPoints';
        return (
            <div className="min-h-screen bg-paper">
                <LibraryHeader path={rest} title={title} parent={parent} up={props.up} />
                <main className="mx-auto max-w-5xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
                    <Library path={rest} go={props.go} />
                </main>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-paper">
            <Header title="PanindutAi" sub="PowerPoint presentations from your lesson plans" back={props.backLabel} onBack={() => props.up('')} />
            <main className="mx-auto grid max-w-5xl gap-4 px-4 pb-16 pt-6 sm:grid-cols-2 sm:px-6 sm:pt-10">
                <button type="button" onClick={() => props.go('#/panindutai/create')} className="pa-card pa-create">
                    <span className="pa-card-icon">
                        <Presentation className="h-8 w-8" />
                    </span>
                    <span className="pa-card-title">Create PowerPoint</span>
                    <span className="pa-card-text">From your saved lesson plans, an uploaded lesson plan in any format, or just a description, in one of {DESIGNS.length} designs.</span>
                </button>
                <button type="button" onClick={() => props.go('#/panindutai/library')} className="pa-card pa-library">
                    <span className="pa-card-icon">
                        <FileStack className="h-8 w-8" />
                    </span>
                    <span className="pa-card-title">My PowerPoints</span>
                    <span className="pa-card-text">
                        {count === null ? 'Every PowerPoint you made' : count ? plural(count, 'PowerPoint', 'PowerPoints') : 'No PowerPoints yet'}, by subject and term, in your own folders.
                    </span>
                </button>
            </main>
        </div>
    );
}

/** My PowerPoints' header: the subject's and folder's real names. */
function LibraryHeader(props: { path: string[]; title: string; parent: string; up: (p: string) => void }) {
    const [names, setNames] = useState<{ subject: string; folder: string }>({ subject: '', folder: '' });
    useEffect(() => {
        const [s, , f] = props.path;
        const read = () =>
            void Promise.all([listDecks(), listFolders()]).then(([d, fs]) => {
                const sub = (d.find((x) => x.subjectKey === s) || fs.find((x) => x.subjectKey === s) || { subject: '' }).subject;
                const fol = f ? (fs.find((x) => x.id === f) || { name: '' }).name : '';
                setNames({ subject: sub, folder: fol });
            });
        read();
        // A folder renamed here shows its new name at once.
        window.addEventListener(DECKS_EVENT, read);
        return () => window.removeEventListener(DECKS_EVENT, read);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.path.join('/')]);
    const [s, t, f] = props.path;
    const title = f ? names.folder || 'Folder' : t ? termName(t) : s ? names.subject || props.title : 'My PowerPoints';
    const sub = f ? names.subject + ' · ' + termName(t) : t ? names.subject : s ? 'By term' : 'By subject and term';
    const back = f ? termName(t) : t ? names.subject || 'Subject' : s ? 'My PowerPoints' : 'PanindutAi';
    return <Header title={title} sub={sub} back={back} onBack={() => props.up(props.parent)} />;
}
