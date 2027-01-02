import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, History } from 'lucide-react';
import type {
    Assessment,
    BowContext,
    BowDetails,
    BowEntry,
    BowState,
    BuildTask,
    DiffSheets,
    FormState,
    Frame,
    PlanData,
    PlanExtras,
    SavedPlan,
    SessionMaterials,
    PerformanceTask,
    PictureRef,
    RefDoc,
    SessionPlan,
    Snapshot,
    StdStatus,
    TaskStatus,
    GameResults,
    GroupActivity,
} from './types';
import { DEFAULT_FORM, MATERIALS, STRATEGY_FROM_STYLE, sessionCountOf, testMinutesOf } from './options';
import { readStrategies } from './server/strategies';
import { flowGaps, gapNames, isOrderNote, majorOf, materialsGaps, minorOf, strategiesFor } from './lib/strategies';
import type { Gap } from './lib/strategies';
import { claudeOn, errorMessage, geminiPaid, loadPartKeys, post, runPool, setRetryListener, withRetry } from './lib/api';
import { creditsOn, creditsReady, lessonFor, newLesson, notePaid, refreshCredits, unitsOfPlan } from './lib/credits';
import type { ExtraSlot } from './components/ExtrasPanel';
import { deckData, downloadFile, listDecks } from './lib/deckLibrary';
import { makeFreeDeck } from './lib/makeFreeDeck';
import { makeSessionIms, saveImSet } from './lib/planIms';
import { designOf } from './lib/designs';
import type { ImSet } from './lib/planIms';
import { scanOfSaved, textOfSaved } from './lib/planScan';
import type { Unit } from './lib/credits';
import { useSpend } from './components/Spend';
import { withReportAnswers } from './lib/planActivities';
import { chosenOf, pickedOf, sessionsText } from './lib/picked';
import { speedReport } from './lib/speed';
import type { SpeedReport } from './lib/speed';
import { RESULTS_EVENT, gameMediaIds, gameSource, gameSummary, normalizeGame, receiveResults, upgradeDiagramItems, upgradeMapTasks } from './lib/game';
import { accountsOn, cachedAccount, startPlan } from './lib/account';
import { addGameMedia } from './lib/gameMedia';
import type { GameSlot } from './components/GamePanel';
import { deleteBowById, deletePlan, loadBowById, loadBowLibrary, loadForm, loadPlans, newId, saveBowById, saveForm, savePlan, setActiveBow } from './lib/storage';
import type { BowLibrary } from './lib/storage';
import type { BowSaveResult } from './lib/storage';
import {
    assembleAssessment,
    diffSource,
    flowSummary,
    materialsSummary,
    normalizeDiff,
    normalizeFrame,
    normalizeMaterials,
    normalizePerformanceTask,
    normalizeSession,
    isCutText,
    taughtSummary,
} from './lib/normalize';
import { lookupStandards, splitBowText, standardsSource } from './lib/bowParse';
import { REF_MAX_OCR, extractReferencePhotos, extractReferenceText, isImageFile } from './lib/fileText';
import { builtInExcerpt, loadRefLibrary, ownPlaces, withCredits } from './lib/builtInRefs';
import type { RefLibrary } from './lib/builtInRefs';
import { REF_MAX_CHARS, deleteRef, loadRefs, pickExcerpt, saveRef, titleFromFile } from './lib/references';
import { loadPictures, prunePictures, savePicture, shrinkForCheck, stripPictureData, toJpeg } from './lib/pictures';
import type { FoundPicture } from './lib/pictures';
import { choosePictures, recheckPictures } from './lib/choosePictures';
import { diagramPng, isPhilippineGrid } from './lib/diagram';
import type { DiagramSpec } from './lib/diagram';
import { imPictureIds, loadImSets } from './lib/planIms';

/** Marks plotting grids drawn with the current map, so older drawings are redrawn. */
const GRID_DRAWING = 'map-3';
import type { PictureNeed, RecheckNeed } from './lib/choosePictures';
import { deckParts, deckSlideCount, guessTheme, insertPhases, normalizeDeck, slideSource } from './lib/slides';
import type { SlideDeck } from './lib/slides';
import { checkSession, finishWhole, solveWhole } from './lib/checkWork';
import type { DepedBow } from './lib/depedBow';
import { depedById, depedFor, isDeped, openDeped, sameClass } from './lib/depedBow';
import { dueFinding, dueSessionOf, ruleAfterActivity, sameDueDate } from './lib/tidyPlan';
import type { ReviewParts } from './lib/review';
import { deckPictureIds, downloadDeck } from './lib/pptxExport';
import { tidyPlan, tidySession } from './lib/questions';
import type { SlideSlot } from './components/SlidesPanel';
import type { CheckSlot } from './components/ChecksPanel';
import { entryWhens, findWeek, termOf, termWordOf, weekLabel } from './lib/bowWeek';
import {
    blocksOf,
    changeDays,
    fitDays,
    lastBlockOfTerm,
    pacingView,
    partsOf,
    planBlock,
    rowsInfo,
    scheduledIn,
    segmentDays,
    segmentsFor,
    termBlocks,
    termKey,
    termsWithoutWeeks,
    weekText,
} from './lib/bowPacing';
import type { BlockPlan, PacingView } from './lib/bowPacing';
import type { Planner } from './components/BowPanel';
import type { WeekMatch } from './lib/bowWeek';
import { planTestParts } from './lib/testPlan';
import { pictureFigure, renderPlan, withLetterhead } from './renderPlan';
import FormView from './components/FormView';
import ReviewPanel from './components/ReviewPanel';
import PlanView from './components/PlanView';
import SavedDrawer from './components/SavedDrawer';
import { Spinner } from './components/ui';
import { Page } from './components/Page';
import { PageIcon } from './components/PageIcon';

type Stage = 'form' | 'framing' | 'review' | 'building' | 'done';

/** A new, empty BoW with its own id (saved once a file is read). */
const emptyBow = (): BowState => ({ id: newId(), entries: [], selectedIds: [], rawText: '', chunks: [], fileName: '', method: '', useRaw: false, truncated: false });

/** A saved BoW, with its text parts rebuilt the same way they were first made. */
function openBow(id: string): BowState | null {
    const saved = id ? loadBowById(id) : null;
    return saved ? { ...saved, chunks: saved.rawText ? splitBowText(saved.rawText).chunks : [] } : null;
}

/** Competency fields filled from a BoW row; cleared when another BoW is used. */
const NO_COMPETENCY = { competency: '', competencyCode: '', topic: '', contentStandard: '', performanceStandard: '' };

function initialForm(): FormState {
    const saved = loadForm();
    const merged = { ...DEFAULT_FORM, ...(saved || {}) } as FormState;
    // Guard against older or partial saved data.
    (['learnerProfile', 'materials', 'activityStyles', 'manualPerSession', 'itemTypes'] as const).forEach((k) => {
        if (!Array.isArray(merged[k])) merged[k] = DEFAULT_FORM[k].slice();
    });
    // Learning stations and experiment were activity styles before they became required strategies.
    const st = new Set(readStrategies(merged.strategies));
    merged.activityStyles.forEach((x) => STRATEGY_FROM_STYLE[x] && st.add(STRATEGY_FROM_STYLE[x]));
    merged.activityStyles = merged.activityStyles.filter((x) => !STRATEGY_FROM_STYLE[x]);
    merged.strategies = readStrategies(Array.from(st));
    if (typeof merged.localContext !== 'string') merged.localContext = '';
    if (merged.planBy !== 'week' && merged.planBy !== 'competency') merged.planBy = 'competency';
    if (!(merged.competencyPart >= 1)) merged.competencyPart = 1;
    return merged;
}

/** Set the number of sessions to the BoW days (1-10). */
function withSessions(f: FormState, days: number): FormState {
    if (!(days > 0 && days <= 10)) return f;
    const next = { ...f };
    if (days === 1) next.planMode = 'daily';
    else if (f.planMode === 'weekly' && days >= 3 && days <= 5) next.weeklySessions = days;
    else {
        next.planMode = 'custom';
        next.customSessions = days;
    }
    return next;
}

/** The Budget of Work saved on this device, with its text parts rebuilt the same way they were first made. */
/** Changes when the term, week, BoW or its pacing changes; the week's competencies are then selected again. */
function weekKeyOf(form: FormState, bow: BowState): string {
    return [form.term, form.week, bow.fileName, bow.entries.length, bow.daysPerWeek || 5, JSON.stringify(bow.pacing || {})].join('|');
}

/** The BoW in use when the app opens (the one used last). */
function initialBow(): BowState {
    return openBow(loadBowLibrary().active) || emptyBow();
}

/** Only the fields the AI needs; teacher and school names are never sent. */
function buildInput(form: FormState, bow: BowContext, refTitles: string[] = []) {
    const count = sessionCountOf(form);
    return {
        gradeLevel: form.gradeLevel,
        learningArea: form.learningArea,
        term: form.term,
        week: form.week,
        language: form.language,
        lessonTitle: form.lessonTitle,
        topic: form.topic,
        competency: form.competency,
        competencyCode: form.competencyCode,
        contentStandard: form.contentStandard,
        performanceStandard: form.performanceStandard,
        sessions: count,
        minutes: form.minutes,
        classSize: form.classSize,
        learnerProfile: form.learnerProfile,
        classNotes: form.classNotes,
        materialsAvailable: form.materials,
        materialsNotAvailable: MATERIALS.filter((m) => !form.materials.includes(m)),
        otherMaterials: form.otherMaterials,
        approach: form.approach,
        strategies: readStrategies(form.strategies),
        localContext: (form.localContext || '').trim(),
        school: form.school,
        activityMode: form.activityMode,
        activityStyles: form.activityStyles,
        manualGeneral: form.manualGeneral,
        manualPerSession: Array.from({ length: count }, (_, i) => form.manualPerSession[i] || ''),
        includeTest: form.includeTest,
        testMinutes: testMinutesOf(form),
        testStyle: form.testStyle,
        itemTypes: form.itemTypes,
        itemCount: form.itemCount,
        pisaUnits: form.pisaUnits,
        // Typed references plus the titles of the uploaded references used for this plan.
        references: [form.references.trim(), ...refTitles].filter(Boolean).join('; '),
        includeMaterials: form.includeMaterials !== false,
        includePictures: form.includeMaterials !== false && form.includePictures !== false,
        includeGames: form.includeGames !== false,
        bow: {
            // The BoW's suggested activities, resources and assessment travel with each selected row.
            selected: bow.selected.map((e) => ({
                ...e,
                activities: e.details ? e.details.activities : '',
                resources: e.details ? e.details.resources : '',
                assessment: e.details ? e.details.assessment : '',
                performanceTask: e.details ? e.details.performanceTask || '' : '',
            })),
            previous: bow.previous,
            next: bow.next,
            rawExcerpt: bow.rawExcerpt,
            allottedDays: bow.allottedDays,
            portion: bow.portion || null,
            schedule: bow.schedule || null,
        },
    };
}

function validate(form: FormState): string {
    if (!form.gradeLevel) return 'Please choose the grade level.';
    if (!form.learningArea.trim()) return 'Please enter the learning area.';
    if (!form.competency.trim()) return 'Please enter the learning competency (or pick it from your Budget of Work).';
    if (!form.minutes || form.minutes < 20 || form.minutes > 240) return 'Minutes per session must be between 20 and 240.';
    if (form.activityMode === 'manual') {
        const count = sessionCountOf(form);
        const any = form.manualGeneral.trim() || form.manualPerSession.slice(0, count).some((t) => t && t.trim());
        if (!any) return 'Describe how the activities should be designed, or switch to Auto-design activities.';
    }
    if (form.includeTest && form.testStyle === 'regular' && !form.itemTypes.length) return 'Choose at least one test item type.';
    return '';
}

/** What the whole lesson is about, for finding the matching parts of the uploaded references. */
const lessonQuery = (snap: Snapshot) => [snap.form.competency, snap.form.topic, snap.form.lessonTitle].filter(Boolean).join(' ');

/** What one session is about: its focus, objectives, and BoW activity. */
const sessionQuery = (fr: Frame, k: number) => {
    const fs = fr.sessions[k - 1];
    return fs ? [fs.focus, ...fs.objectives, fs.bowActivity || ''].join(' ') : '';
};

/** "Science 8 LM — PDF page 12; Science 8 LM — PDF page 13" from an excerpt's SOURCE lines. */
const placesIn = (excerpt: string): string[] => Array.from(new Set((excerpt.match(/^SOURCE: .+$/gm) || []).map((h) => h.slice(8).trim())));
const refPlaces = (excerpt: string, form: FormState) => ownPlaces(form, placesIn(excerpt)).slice(0, 8).join('; ');

/** BoW details read with the current reader (performance task kept apart from the assessment). */
// v4: standards looked up with the competency's term and topic, and checked against it.
// Read again only once more when a standard was cut (v: 5 is the reader that joins the pages).
const isCurrentDetails = (e: BowEntry) => !!e.details && ((e.details.v || 0) >= 5 || ((e.details.v || 0) === 4 && !isCutText(e.details.contentStandard || '') && !isCutText(e.details.performanceStandard || '')));

const taskLabel = (key: string) =>
    key === 'test'
        ? 'End-of-lesson test'
        : key === 'pt'
          ? 'Performance task'
          : /^p\d+$/.test(key)
            ? 'PowerPoint ' + key.slice(1)
            : /^d\d+$/.test(key)
              ? 'Differentiation ' + key.slice(1)
              : key === 'whole'
                ? 'Last check of the plan and test'
              : /^r\d+$/.test(key)
                ? 'Final check ' + key.slice(1)
                : /^g\d+$/.test(key)
                  ? 'Group activity ' + key.slice(1)
                  : 'Session ' + key.slice(1);

/** Session of this plan whose end introduces a BoW performance task (null when it was given in an earlier part). */
const ptGivenSession = (bow: BowContext, e: BowEntry): number | null => {
    const seg = bow.schedule ? bow.schedule.find((x) => x.id === e.id) : undefined;
    return seg ? (seg.fromDay === 1 ? seg.fromSession : null) : 1;
};

/** Selected BoW competencies whose BoW gives a performance task. */
const ptaskEntries = (bow: BowContext) => bow.selected.filter((e) => e.details && e.details.performanceTask);

/** What parts of a plan belong to ("s1" session, "p1" PowerPoint, "d1" sheets; the others come with any session of the plan). */
function unitsOfParts(parts: string[], form: FormState): Unit[] {
    const out: Unit[] = [];
    parts.forEach((x) => {
        const k = Number(x.slice(1));
        if (/^s\d+$/.test(x)) {
            out.push({ kind: 'plan', session: k });
            if (form.includeMaterials !== false) out.push({ kind: 'ims', session: k });
        }
        if (/^p\d+$/.test(x)) out.push({ kind: 'ppt', session: k });
        if (/^d\d+$/.test(x)) out.push({ kind: 'ims', session: k });
        // The test and performance task; a group activity made alone.
        if (/^(test|pt|g\d+)$/.test(x)) out.push({ kind: 'plan', session: 0 });
    });
    // Checks alone (of sessions, of the whole plan) belong to the plan; with something else, they come free with it.
    if (!out.length) out.push({ kind: 'plan', session: 0 });
    return out.some((u) => u.kind === 'plan' && u.session > 0) ? out.filter((u) => !(u.kind === 'plan' && u.session === 0)) : out.filter((u, i) => out.findIndex((v) => v.kind === u.kind && v.session === u.session) === i);
}

function lessonLabel(form: FormState, competency: string): string {
    return (form.lessonTitle || form.topic || competency || form.competency || form.learningArea || 'Lesson plan').trim().slice(0, 100);
}

type ExtraNow = { status: 'waiting' | 'making' | 'failed'; note: string };

export default function Generator({
    onHome,
    backLabel = 'Home',
    onStage,
    openRequest = null,
    plansVersion = 0,
    active = true,
}: {
    onHome?: () => void;
    /** Where the back button goes: the home screen or the Lesson Plans app. */
    backLabel?: string;
    onStage?: (stage: Stage) => void;
    /** A saved plan to open, asked for by the Lesson Plans app (n changes on each request). */
    openRequest?: { id: string; n: number } | null;
    /** Changes when the Lesson Plans app deleted a plan. */
    plansVersion?: number;
    /** On the screen now (it goes on working behind the other pages). */
    active?: boolean;
} = {}) {
    const [form, setFormState] = useState<FormState>(initialForm);
    const [bow, setBowState] = useState<BowState>(initialBow);
    const [library, setLibrary] = useState<BowLibrary>(loadBowLibrary);
    // The BoW in use before "Add another BoW", to go back to on Cancel.
    const beforeAdd = useRef('');
    const [bowSaved, setBowSaved] = useState<BowSaveResult>('');
    const [weekMatch, setWeekMatch] = useState<WeekMatch | null>(null);
    const [bowFocus, setBowFocus] = useState(0);
    const [stage, setStage] = useState<Stage>('form');
    // The home screen shows when a plan is being made, and when it is ready.
    useEffect(() => {
        if (onStage) onStage(stage);
    }, [stage, onStage]);
    const [formError, setFormError] = useState('');
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const [frame, setFrame] = useState<Frame | null>(null);
    const [materials, setMaterials] = useState<(SessionMaterials | null)[]>([]);
    const [sessions, setSessions] = useState<(SessionPlan | null)[]>([]);
    const [assessment, setAssessment] = useState<Assessment | null>(null);
    const [ptasks, setPtasks] = useState<PerformanceTask[] | null>(null);
    // Each session's PowerPoint (AI-written slides): undefined while being made, null when it could not be made.
    const [decks, setDecks] = useState<(SlideDeck | null | undefined)[]>([]);
    // Each session's support sheet and extension task (for the differentiated instruction).
    const [diffs, setDiffs] = useState<(DiffSheets | null | undefined)[]>([]);
    // Each session's interactive group activity on phones (Classroom Quiz): null = none or could not be made.
    const [games, setGames] = useState<(GroupActivity | null | undefined)[]>([]);
    // Scores that came back from Classroom Quiz, by group activity id.
    const [gameResults, setGameResults] = useState<Record<string, GameResults>>({});
    const [tasks, setTasks] = useState<BuildTask[]>([]);
    // How long the last plan took, and where the time went (shown under the plan's tools).
    const [speed, setSpeed] = useState<SpeedReport | null>(null);
    const intentionsMs = useRef(0);
    const intentionsStart = useRef(0);
    const [loadedHtml, setLoadedHtml] = useState<string | null>(null);
    const [planId, setPlanId] = useState('');
    const [plans, setPlans] = useState<SavedPlan[]>(loadPlans);
    const [showSaved, setShowSaved] = useState(false);
    const [toast, setToast] = useState('');
    const [stdStatus, setStdStatus] = useState<StdStatus>('');
    const docRef = useRef<HTMLDivElement>(null);
    const autoSaved = useRef(false);
    const stdRequest = useRef(0);
    // Term, week and pacing already set when the app opened: keep the saved selection instead of re-selecting.
    const lastWeekKey = useRef(weekKeyOf(form, bow));
    const paceBusy = useRef<Set<string>>(new Set());
    const [paceLoading, setPaceLoading] = useState<string[]>([]);
    const autoStd = useRef({ cs: '', ps: '' });
    // BoW details lookups in flight (one per BoW row), and rows already re-read automatically this visit.
    const detailsInflight = useRef<Map<string, Promise<BowDetails | null>>>(new Map());
    const detailsAutoTried = useRef<Set<string>>(new Set());
    // References the teacher uploaded (photos, PDF, Word): kept in the browser's IndexedDB until removed.
    const [refs, setRefs] = useState<RefDoc[]>([]);
    const [refStatus, setRefStatus] = useState('');
    const [refError, setRefError] = useState('');
    const refSaveTimers = useRef<Map<string, number>>(new Map());
    // Pictures of the visual aids shown on screen (id -> image data); also kept in the device's picture store.
    const [picSrc, setPicSrc] = useState<Record<string, string>>({});

    // Pictures no saved plan uses are removed after a few days.
    useEffect(() => {
        const keep = new Set<string>();
        loadPlans().forEach((p) => {
            ((p.data && p.data.materials) || []).forEach((m) => {
                if (m && m.picture) keep.add(m.picture.id);
                if (m && m.activitySheet && m.activitySheet.answerGridPicture) keep.add(m.activitySheet.answerGridPicture.id);
                if (m && m.activitySheet && m.activitySheet.answerGridKeyPicture) keep.add(m.activitySheet.answerGridKeyPicture.id);
            });
            ((p.data && p.data.decks) || []).forEach((dk) => {
                if (dk && dk.titlePicture) keep.add(dk.titlePicture.id);
                ((dk && dk.boardPictures) || []).forEach((x) => keep.add(x.id));
                (dk ? dk.slides : []).forEach((x) => {
                    if (x.picture) keep.add(x.picture.id);
                });
            });
            (p.html.match(/data-pic-id="[^"]+"/g) || []).forEach((a) => keep.add(a.slice(13, -1)));
            ((p.data && p.data.games) || []).forEach((g) => gameMediaIds(g).forEach((id) => keep.add(id)));
        });
        loadImSets().forEach((x) => imPictureIds(x).forEach((id) => keep.add(id)));
        prunePictures(keep, 3 * 24 * 3600 * 1000);
    }, []);

    useEffect(() => {
        loadRefs().then((list) => setRefs((cur) => (cur.length ? cur : list)));
    }, []);

    const addRefs = async (files: File[]) => {
        setRefError('');
        const photos = files.filter(isImageFile);
        const others = files.filter((f) => !isImageFile(f));
        const readFor = { grade: form.gradeLevel, area: form.learningArea };
        const made: RefDoc[] = [];
        const problems: string[] = [];
        const add = (title: string, fileName: string, r: { text: string; method: string; pages?: number }) => {
            const text = r.text.trim();
            if (text.replace(/^\[[^\]]*\]$/gm, '').replace(/\s/g, '').length < 40) {
                problems.push('No text could be read from "' + fileName + '". If it is a photo, retake it in good light, flat and in focus.');
                return;
            }
            if (text.length > REF_MAX_CHARS) problems.push('"' + fileName + '" is very long: only its first part (about 150 pages) is used. Upload the pages for this lesson instead.');
            made.push({ id: newId(), title, fileName, method: r.method, pages: r.pages || 0, text: text.slice(0, REF_MAX_CHARS), use: true, readFor, addedAt: Date.now() + made.length });
        };
        try {
            for (const f of others) {
                try {
                    add(titleFromFile(f.name), f.name, await extractReferenceText(f, setRefStatus));
                } catch (e) {
                    problems.push(errorMessage(e));
                }
            }
            if (photos.length) {
                try {
                    const r = await extractReferencePhotos(photos, setRefStatus);
                    const many = photos.length > 1;
                    add(many ? 'Uploaded pages (' + Math.min(photos.length, REF_MAX_OCR) + ' photos)' : titleFromFile(photos[0].name), many ? photos.length + ' photos' : photos[0].name, r);
                    if (photos.length > REF_MAX_OCR) problems.push('Only the first ' + REF_MAX_OCR + ' photos were read. Add the rest as another upload.');
                } catch (e) {
                    problems.push('The photos could not be read: ' + errorMessage(e));
                }
            }
        } finally {
            setRefStatus('');
        }
        let unsaved = 0;
        for (const r of made) if (!(await saveRef(r))) unsaved += 1;
        if (made.length) setRefs((list) => [...list, ...made]);
        if (unsaved) problems.push('This device could not keep ' + (unsaved > 1 ? 'these references' : 'this reference') + ': it is used now but will be gone when the app is closed.');
        if (problems.length) setRefError(problems.join(' '));
    };

    const updateRef = (id: string, patch: Partial<Pick<RefDoc, 'title' | 'use'>>) => {
        setRefs((list) => {
            const next = list.map((r) => (r.id === id ? { ...r, ...patch } : r));
            const changed = next.find((r) => r.id === id);
            // Saved shortly after the last change (typing a title does not rewrite the stored text on every key).
            const t = refSaveTimers.current.get(id);
            if (t) window.clearTimeout(t);
            if (changed) refSaveTimers.current.set(id, window.setTimeout(() => saveRef(changed), 600));
            return next;
        });
    };

    const removeRef = (id: string) => {
        const t = refSaveTimers.current.get(id);
        if (t) window.clearTimeout(t);
        setRefs((list) => list.filter((r) => r.id !== id));
        deleteRef(id);
    };

    /** The parts of this plan's uploaded references that match `main` (and, at half weight, `context`). */
    const refExcerpt = (snap: Snapshot, main: string, budget: number, context = '') => {
        const ids = snap.refIds || [];
        // The teacher's own references come first and get more of the room; then the free ones that are built in.
        const own = ids.length ? pickExcerpt(refs.filter((r) => ids.includes(r.id)), main, budget, context) : '';
        const more = builtInExcerpt(snap.form, snap.bow, main, own ? Math.max(budget - own.length, budget * 0.5) : budget, context);
        return [own, more].filter(Boolean).join('\n\n');
    };

    /** The frame with the full credits of the built-in references that its sessions are written from. */
    const credited = (fr: Frame, snap: Snapshot): Frame => {
        const from = [refExcerpt(snap, lessonQuery(snap), 5000, snap.form.contentStandard), ...fr.sessions.map((_, k) => refExcerpt(snap, sessionQuery(fr, k + 1), 4000, lessonQuery(snap)))];
        return { ...fr, references: withCredits(snap.form, fr.references, from.flatMap(placesIn)) };
    };

    const [refLibrary, setRefLibrary] = useState<RefLibrary | null>(null);
    useEffect(() => {
        let on = true;
        loadRefLibrary(form).then((l) => on && setRefLibrary(l));
        return () => {
            on = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form.gradeLevel, form.learningArea]);

    const setForm = useCallback((u: (f: FormState) => FormState) => setFormState(u), []);
    const setBow = useCallback((u: (b: BowState) => BowState) => setBowState(u), []);

    useEffect(() => {
        saveForm(form);
    }, [form]);

    // On opening, an empty grade or learning area is filled from the BoW in use.
    useEffect(() => {
        const rf = bow.readFor;
        if (!rf) return;
        setFormState((f) => ({
            ...f,
            gradeLevel: f.gradeLevel || rf.grade || '',
            learningArea: f.learningArea || rf.area || '',
        }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Keep each Budget of Work on this device until the teacher removes it.
    useEffect(() => {
        const result = saveBowById(bow);
        setBowSaved(result);
        if (result === 'ok' || result === 'slim') setLibrary(loadBowLibrary());
    }, [bow]);

    useEffect(() => {
        if (!toast) return;
        const t = setTimeout(() => setToast(''), 3500);
        return () => clearTimeout(t);
    }, [toast]);

    // A short note (at most every 20 seconds) while a part waits to be tried again, so the page does not look stuck.
    useEffect(() => {
        let last = 0;
        setRetryListener((msg) => {
            if (Date.now() - last < 20000) return;
            last = Date.now();
            setToast(msg);
        });
        return () => setRetryListener(null);
    }, []);

    const sessionCount = sessionCountOf(form);
    // Which of these sessions to make now (none chosen: all). Another lesson starts again with all of them.
    const [pick, setPick] = useState<number[]>([]);
    const pickFor = [sessionCount, form.competency, form.topic, form.competencyPart].join('|');
    useEffect(() => setPick([]), [pickFor]);
    const testMinutes = testMinutesOf(form);

    // Term and weeks of every BoW row, for finding the competency of the week the teacher types.
    const whens = useMemo(() => entryWhens(bow.entries), [bow.entries]);

    // Pacing: competencies that share weeks in the BoW are taught one after another, each for its own number of days.
    const perWeek = bow.daysPerWeek || 5;
    const blockPlans = useMemo<BlockPlan[]>(() => {
        // Rows with weeks form blocks by shared weeks; a term with no weeks in the BoW is one block over its weeks.
        const blocks = blocksOf(bow.entries, whens).concat(termBlocks(bow.entries, whens, bow.termWeeks));
        const last = lastBlockOfTerm(blocks);
        return blocks.map((b) => {
            const t = termKey(b.term);
            const reserve = last.get(t) === b.key && bow.reserve ? bow.reserve[t] || 0 : 0;
            return planBlock(b, bow.entries, bow.pacing ? bow.pacing[b.key] : undefined, perWeek, reserve);
        });
    }, [bow.entries, whens, bow.pacing, perWeek, bow.termWeeks, bow.reserve]);
    const rowInfo = useMemo(() => rowsInfo(blockPlans, bow.entries, perWeek), [blockPlans, bow.entries, perWeek]);

    // Plan by competency: pick the term, then one competency; its paced days set the sessions.
    const compMode = form.planBy !== 'week';
    const termWord = termWordOf(bow.entries);
    const termNum = termOf(form.term);
    const bowTerms = useMemo(
        () => Array.from(new Set(whens.map((w) => w.term).filter((t): t is number => t !== null))).sort((a, b) => a - b),
        [whens],
    );
    /** The active term's key for settings, or null while no term is chosen. */
    const activeTerm = bowTerms.length ? (termNum === null ? null : String(termNum)) : '';
    /** Which competency (and which of its days) each run of sessions teaches, for these rows and the typed week. */
    const scheduleFor = (ids: string[], week: string) => segmentsFor(bow.entries, blockPlans, ids, week, perWeek);

    const bowCtx = useMemo<BowContext>(() => {
        const idx = bow.entries.map((e, i) => (bow.selectedIds.includes(e.id) ? i : -1)).filter((i) => i >= 0);
        const selected = idx.map((i) => bow.entries[i]);
        const first = idx.length ? idx[0] : -1;
        const last = idx.length ? idx[idx.length - 1] : -1;
        const previous = first > 0 ? bow.entries.slice(Math.max(0, first - 2), first) : [];
        const next = last >= 0 ? bow.entries.slice(last + 1, last + 4) : [];
        let schedule = selected.length ? segmentsFor(bow.entries, blockPlans, bow.selectedIds, form.week, perWeek) : null;
        if (compMode && schedule && schedule.length === 1) {
            // One competency (or one part of it), whatever the Week field says.
            const seg = schedule[0];
            const parts = partsOf(seg.totalDays);
            const part = parts[Math.min(form.competencyPart || 1, parts.length) - 1];
            schedule = [{ ...seg, fromDay: part.from, toDay: part.to, fromSession: 1, toSession: part.to - part.from + 1 }];
        }
        const allottedDays = schedule ? segmentDays(schedule) : selected.reduce((sum, e) => sum + (e.days || 0), 0);
        const rawExcerpt = !selected.length && bow.useRaw ? bow.rawText.slice(0, 6000) : '';
        return { selected, previous, next, rawExcerpt, allottedDays, portion: null, schedule };
    }, [bow, blockPlans, perWeek, form.week, compMode, form.competencyPart]);

    /**
     * What the BoW gives for these rows (standards, suggested activities, resources, assessment, performance task).
     * Rows already read with the current reader are not read again; others are looked up and saved with the BoW.
     * Returns each row's details (the older ones when a lookup fails; null when there are none).
     */
    const refreshDetails = async (rows: BowEntry[]): Promise<(BowDetails | null)[]> => {
        const bowId = bow.id || '';
        const chunks = bow.chunks;
        const found = await Promise.all(
            rows.map((e) => {
                if (isCurrentDetails(e)) return Promise.resolve(e.details as BowDetails);
                const key = bowId + ':' + e.id;
                let p = detailsInflight.current.get(key);
                if (!p) {
                    p = lookupStandards(chunks, e, standardsSource(bow.rawText, bow.entries, whens, e))
                        .catch(() => null)
                        .finally(() => detailsInflight.current.delete(key));
                    detailsInflight.current.set(key, p);
                }
                return p;
            }),
        );
        const fresh = rows.map((e, k) => (!isCurrentDetails(e) && found[k] ? found[k] : null));
        if (fresh.some(Boolean)) {
            // Standards in the form that came from an older lookup of these rows are replaced by the new ones.
            setFormState((f) => {
                let cs = f.contentStandard;
                let ps = f.performanceStandard;
                rows.forEach((e, k) => {
                    const o = e.details;
                    const n = fresh[k];
                    if (!o || !n) return;
                    if (o.contentStandard && cs.trim() === o.contentStandard.trim()) cs = n.contentStandard;
                    if (o.performanceStandard && ps.trim() === o.performanceStandard.trim()) ps = n.performanceStandard;
                });
                if (cs === f.contentStandard && ps === f.performanceStandard) return f;
                autoStd.current = { cs, ps };
                return { ...f, contentStandard: cs, performanceStandard: ps };
            });
            setBowState((b) =>
                (b.id || '') !== bowId
                    ? b
                    : {
                          ...b,
                          entries: b.entries.map((x) => {
                              const k = rows.findIndex((e) => e.id === x.id);
                              return k >= 0 && fresh[k] ? { ...x, details: fresh[k] as BowDetails } : x;
                          }),
                      },
            );
        }
        return rows.map((e, k) => found[k] || e.details || null);
    };

    // A competency selected before the BoW reader kept the performance task apart (saved with older details)
    // is read again as soon as the app shows it, without tapping it again.
    useEffect(() => {
        if (!bow.chunks.length || !bow.selectedIds.length) return;
        const stale = bow.entries
            .filter((e) => bow.selectedIds.includes(e.id) && e.details && !isCurrentDetails(e))
            .filter((e) => !detailsAutoTried.current.has((bow.id || '') + ':' + e.id))
            .slice(0, 4);
        if (!stale.length) return;
        stale.forEach((e) => detailsAutoTried.current.add((bow.id || '') + ':' + e.id));
        refreshDetails(stale);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bow.id, bow.selectedIds, bow.entries, bow.chunks.length]);

    const onBowSelect = (ids: string[], opts?: { days?: number; week?: string; part?: number }) => {
        setBowState((b) => ({ ...b, selectedIds: ids }));
        const sel = bow.entries.filter((e) => ids.includes(e.id));
        if (!sel.length) {
            stdRequest.current += 1;
            setStdStatus('');
            return;
        }
        const schedule = scheduleFor(ids, form.week);
        const days = opts && opts.days !== undefined ? opts.days : schedule ? segmentDays(schedule) : sel.reduce((sum, e) => sum + (e.days || 0), 0);
        const topics = Array.from(new Set(sel.map((e) => e.topic).filter(Boolean)));
        setFormState((f) => {
            const competency = sel.map((e) => e.competency).join('\n');
            // Another competency: the standards and topic of the one before never stay (they are looked up again below).
            const changed = competency.trim() !== f.competency.trim();
            const next: FormState = {
                ...f,
                competency,
                competencyCode: sel.map((e) => e.code).filter(Boolean).join('; '),
                topic: topics.join('; ') || (changed ? '' : f.topic),
            };
            if (changed) {
                next.contentStandard = '';
                next.performanceStandard = '';
                autoStd.current = { cs: '', ps: '' };
            }
            if (opts && opts.week !== undefined) next.week = opts.week;
            if (opts && opts.part) next.competencyPart = opts.part;
            return withSessions(next, days);
        });
        // Look up what the BoW gives for the selected rows (standards, suggested activities, resources, assessment).
        // Each row is looked up once and kept with the saved BoW.
        if (bow.chunks.length || isDeped(bow.id)) {
            const req = ++stdRequest.current;
            const rows = sel.slice(0, 4);
            setStdStatus('loading');
            rows.forEach((e) => detailsAutoTried.current.add((bow.id || '') + ':' + e.id));
            // Standards the app filled in from the BoW before (for any competency, by an older lookup too) are
            // replaced by the new lookup; only what the teacher typed is kept.
            const fromBow = new Set<string>();
            bow.entries.forEach((e) => {
                if (e.details) [e.details.contentStandard, e.details.performanceStandard].forEach((x) => x && fromBow.add(x.trim()));
            });
            refreshDetails(rows)
                .then((found) => {
                    if (req !== stdRequest.current) return;
                    const r = found[0];
                    if (!r) throw new Error('lookup failed');
                    const cs = (r.contentStandard || '').trim();
                    const ps = (r.performanceStandard || '').trim();
                    setFormState((f) => {
                        const auto = (v: string, last: string) => !v.trim() || v === last || fromBow.has(v.trim());
                        const canCs = auto(f.contentStandard, autoStd.current.cs);
                        const canPs = auto(f.performanceStandard, autoStd.current.ps);
                        const next = {
                            ...f,
                            contentStandard: canCs ? cs : f.contentStandard,
                            performanceStandard: canPs ? ps : f.performanceStandard,
                        };
                        autoStd.current = { cs: next.contentStandard, ps: next.performanceStandard };
                        return next;
                    });
                    setStdStatus(cs || ps ? 'found' : 'none');
                })
                .catch(() => {
                    if (req === stdRequest.current) setStdStatus('error');
                });
        }
    };

    /** Ask the app to estimate the days of each competency in a block (when the BoW does not give them all). */
    const requestPacing = (plan: BlockPlan, fresh = false) => {
        const key = plan.block.key;
        if (paceBusy.current.has(key)) return;
        paceBusy.current.add(key);
        setPaceLoading((l) => l.concat(key));
        const rows = plan.block.idx.map((i) => bow.entries[i]);
        const fixed = rows.map((e) => e.days || 0);
        withRetry(() =>
            post<{ days: number[]; reasons: string[] }>('/api/bow/pace', {
                gradeLevel: form.gradeLevel,
                learningArea: form.learningArea,
                span: (plan.block.term !== null ? termWord + ' ' + plan.block.term + ', ' : '') + weekLabel(plan.block.weeks),
                totalDays: plan.total,
                daysPerWeek: perWeek,
                competencies: rows.map((e) => ({ competency: e.competency, code: e.code, topic: e.topic, days: e.days || 0 })),
                fresh,
            }),
        )
            .then((r) => {
                const raw = rows.map((_, k) => (Array.isArray(r.days) ? Number(r.days[k]) || 1 : 1));
                const days = fitDays(raw, fixed, plan.total);
                const reasons = rows.map((_, k) => (Array.isArray(r.reasons) ? String(r.reasons[k] || '') : ''));
                setBowState((b) => ({ ...b, pacing: { ...(b.pacing || {}), [key]: { days, source: 'ai', reasons, total: plan.total } } }));
            })
            .catch(() => {
                // Keep an even split so the week can still be planned; the teacher can try again or set the days.
                setBowState((b) => ({ ...b, pacing: { ...(b.pacing || {}), [key]: { days: plan.days, source: 'equal', total: plan.total } } }));
            })
            .finally(() => {
                paceBusy.current.delete(key);
                setPaceLoading((l) => l.filter((x) => x !== key));
            });
    };

    // Find the competency for the term and week typed in step 1 and select it in the BoW list. When several
    // competencies share the weeks, select only those whose paced days fall in this week.
    useEffect(() => {
        if (compMode) {
            setWeekMatch(null);
            return;
        }
        const key = weekKeyOf(form, bow);
        const timer = setTimeout(() => {
            let m = findWeek(bow.entries, whens, form.term, form.week);
            if (m && m.status === 'noweeks') {
                // The BoW gives no weeks: use the term's pacing over the school weeks the teacher entered.
                const cand = blockPlans
                    .filter((pl) => pl.block.key.startsWith('term|') && (termNum === null || pl.block.term === null || pl.block.term === termNum))
                    .flatMap((pl) => pl.block.idx.map((i) => bow.entries[i].id));
                if (cand.length) m = { ...m, status: 'found', ids: cand };
            }
            if (!m || m.status !== 'found') {
                setWeekMatch(m);
                return;
            }
            const involved = blockPlans.filter((pl) => pl.block.idx.some((i) => m.ids.includes(bow.entries[i].id)));
            const pending = involved.filter((pl) => pl.needsEstimate);
            if (pending.length) {
                setWeekMatch({ ...m, status: 'pacing' });
                pending.forEach((pl) => requestPacing(pl));
                return;
            }
            const ids = scheduledIn(bow.entries, blockPlans, m.ids, form.week, perWeek);
            if (!ids.length) {
                setWeekMatch({ ...m, status: 'free', ids: [] });
                return;
            }
            setWeekMatch({ ...m, ids });
            if (lastWeekKey.current === key) return;
            lastWeekKey.current = key;
            // Also re-apply when only the pacing changed, so the number of sessions follows the new days.
            onBowSelect(ids);
            setBowFocus((n) => n + 1);
        }, 600);
        return () => clearTimeout(timer);
        // onBowSelect and the selection are read when the timer fires; re-run only when the term, week, BoW or pacing changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form.term, form.week, bow.entries, whens, blockPlans, compMode]);

    // Plan by competency: estimate the days of the chosen term's competencies (once; kept with the BoW).
    useEffect(() => {
        if (!compMode || activeTerm === null) return;
        // Wait until the teacher stops typing (e.g. the number of school weeks) before estimating.
        const timer = setTimeout(() => {
            blockPlans
                .filter((pl) => pl.needsEstimate && (activeTerm === '' || pl.block.term === null || termKey(pl.block.term) === activeTerm))
                .forEach((pl) => requestPacing(pl));
        }, 900);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [compMode, activeTerm, blockPlans]);

    /** Select one competency (or one part of it) and set the sessions and the Week field from its paced days. */
    const applyCompetency = (id: string, partN: number) => {
        const e = bow.entries.find((x) => x.id === id);
        if (!e) return;
        const ri = rowInfo[id];
        const days = ri ? ri.days : e.days || 0;
        const parts = days > 0 ? partsOf(days) : [];
        const part = parts.length ? parts[Math.min(Math.max(1, partN), parts.length) - 1] : null;
        onBowSelect([id], {
            days: part ? part.to - part.from + 1 : days,
            week: ri && part ? weekText(ri.weeksFor(part.from, part.to)) : undefined,
            part: part ? part.n : 1,
        });
    };

    const compPick = compMode && bow.selectedIds.length === 1 ? bow.selectedIds[0] : null;

    // When the pacing changes, keep the chosen competency's sessions and weeks in step with its days.
    useEffect(() => {
        if (!compPick) return;
        const ri = rowInfo[compPick];
        if (!ri) return;
        const parts = partsOf(ri.days);
        const part = parts[Math.min(form.competencyPart || 1, parts.length) - 1];
        const days = part.to - part.from + 1;
        const week = weekText(ri.weeksFor(part.from, part.to));
        if (days !== sessionCount || week !== form.week || part.n !== form.competencyPart) {
            setFormState((f) => withSessions({ ...f, week, competencyPart: part.n }, days));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rowInfo, compPick]);

    const planner: Planner = useMemo(() => {
        const sel = compPick ? bow.entries.find((e) => e.id === compPick) : null;
        const ri = compPick ? rowInfo[compPick] : undefined;
        const days = ri ? ri.days : sel ? sel.days || 0 : 0;
        const parts = days > 10 ? partsOf(days).map((p) => ({ ...p, when: ri ? ri.whenFor(p.from, p.to) : '' })) : [];
        const noWeeks = termsWithoutWeeks(bow.entries, whens);
        const rows: Planner['rows'] = {};
        Object.entries(rowInfo).forEach(([id, r]) => (rows[id] = { days: r.days, when: r.when, estimated: r.source === 'ai' || r.source === 'equal' }));
        return {
            mode: compMode ? 'competency' : 'week',
            terms: bowTerms.map((n) => ({ n, label: termWord + ' ' + n })),
            term: termNum,
            termRows: bowTerms.length ? (termNum === null ? [] : bow.entries.filter((_, i) => whens[i] && (whens[i].term === termNum || whens[i].term === null)).map((e) => e.id)) : null,
            rows,
            parts,
            part: Math.min(form.competencyPart || 1, Math.max(1, parts.length)),
            weeksNeeded: activeTerm !== null && noWeeks.includes(activeTerm),
            termWeeks: activeTerm !== null && bow.termWeeks ? bow.termWeeks[activeTerm] || 0 : 0,
            reserve: activeTerm !== null && bow.reserve ? bow.reserve[activeTerm] || 0 : 0,
            estimating: paceLoading.length > 0,
            termLabel: activeTerm ? termWord + ' ' + activeTerm : 'this term',
        };
    }, [compMode, compPick, bow.entries, bow.termWeeks, bow.reserve, rowInfo, whens, bowTerms, termNum, termWord, activeTerm, form.competencyPart, paceLoading]);

    // With a BoW competency (or week) chosen, the number of sessions is the paced days: shown in step 3, not chosen.
    const lockedDays = bow.selectedIds.length && bowCtx.allottedDays > 0 && bowCtx.allottedDays <= 10 ? bowCtx.allottedDays : 0;
    useEffect(() => {
        if (lockedDays && lockedDays !== sessionCount) setFormState((f) => withSessions(f, lockedDays));
    }, [lockedDays, sessionCount]);


    // ---- Several BoWs (one per subject or class) ----
    /** Use another saved BoW: its grade and learning area come with it; the competency is picked again. */
    const switchBow = (id: string) => {
        const next = openBow(id);
        if (!next) return;
        const hadPick = bow.selectedIds.length > 0;
        stdRequest.current += 1;
        setStdStatus('');
        setBowState({ ...next, selectedIds: [] });
        setActiveBow(id);
        setLibrary(loadBowLibrary());
        const rf = next.readFor;
        setFormState((f) => ({
            ...f,
            ...(rf && rf.grade ? { gradeLevel: rf.grade } : {}),
            ...(rf && rf.area ? { learningArea: rf.area } : {}),
            ...(hadPick ? NO_COMPETENCY : {}),
        }));
    };

    const addBow = () => {
        beforeAdd.current = bow.fileName || bow.entries.length ? bow.id || '' : '';
        if (bow.selectedIds.length) setFormState((f) => ({ ...f, ...NO_COMPETENCY }));
        stdRequest.current += 1;
        setStdStatus('');
        setBowState(emptyBow());
    };

    const cancelAddBow = () => {
        const back = beforeAdd.current || (library.items.length ? library.items[0].id : '');
        if (back) switchBow(back);
    };

    /** Remove the BoW in use; the next saved one (if any) is used instead. */
    const removeBow = () => {
        const lib = bow.id ? deleteBowById(bow.id) : library;
        setLibrary(lib);
        stdRequest.current += 1;
        setStdStatus('');
        if (bow.selectedIds.length) setFormState((f) => ({ ...f, ...NO_COMPETENCY }));
        const next = lib.active ? openBow(lib.active) : null;
        if (next) {
            setBowState({ ...next, selectedIds: [] });
            const rf = next.readFor;
            setFormState((f) => ({ ...f, ...(rf && rf.grade ? { gradeLevel: rf.grade } : {}), ...(rf && rf.area ? { learningArea: rf.area } : {}) }));
        } else {
            setBowState(emptyBow());
        }
    };

    // ---- The DepEd BoWs that come with ILAW ----
    const deped = depedFor(form.gradeLevel, form.learningArea);
    const bowNow = useRef(bow);
    bowNow.current = bow;
    /** Use the DepEd BoW of this class; the one on this device (with the teacher's own days) when it is there. */
    const openDepedBow = (b: DepedBow, keepPick = false) => {
        const from = bowNow.current.id;
        openDeped(b, form.learningArea, loadBowById('deped-' + b.id))
            .then((next) => {
                // The teacher went on to another BoW meanwhile.
                if (bowNow.current.id !== from) return;
                const hadPick = bowNow.current.selectedIds.length > 0;
                stdRequest.current += 1;
                setStdStatus('');
                setBowState(keepPick ? next : { ...next, selectedIds: [] });
                if (hadPick && !keepPick) setFormState((f) => ({ ...f, ...NO_COMPETENCY }));
            })
            .catch(() => setToast('The Budget of Work could not be opened. Please try again.'));
    };
    // Araling Panlipunan, Filipino and Values Education are taught in Filipino: so is their plan, and back to English for the
    // next class. A language the teacher set by hand since the last class stays.
    const lastClass = useRef({ grade: form.gradeLevel, area: form.learningArea, language: form.language });
    const followLanguage = (grade: string, area: string) => {
        const last = lastClass.current;
        const inFilipino = (g: string, a: string) => depedFor(g, a).some((b) => b.language);
        const [was, is] = [inFilipino(last.grade, last.area), inFilipino(grade, area)];
        const language = form.language === last.language && was !== is ? (is ? 'Filipino' : 'English') : form.language;
        lastClass.current = { grade, area, language };
        if (language !== form.language) setFormState((f) => ({ ...f, language }));
    };
    // Grade level and learning area chosen: its BoW opens by itself (the teacher's own saved one first, then DepEd's).
    useEffect(() => {
        const t = setTimeout(() => {
            const now = bowNow.current;
            const grade = form.gradeLevel;
            const area = form.learningArea;
            if (!grade || !area.trim()) return;
            followLanguage(grade, area);
            const has = now.entries.length > 0 || !!now.rawText;
            if (has && sameClass(now.readFor, grade, area)) {
                // A newer version of the same DepEd BoW came with the app.
                const mine = depedById(now.id);
                if (mine && mine.version !== now.deped) openDepedBow(mine, true);
                return;
            }
            const saved = loadBowLibrary().items.map((m) => m.id).filter((id) => id !== now.id).map((id) => loadBowById(id)).find((b) => b && b.entries.length && sameClass(b.readFor, grade, area));
            const found = depedFor(grade, area);
            if (saved && saved.id && !isDeped(saved.id)) switchBow(saved.id);
            else if (found.length === 1) openDepedBow(found[0]);
            // Several for this class (TLE, MAPEH): the one the teacher used before.
            else if (saved && depedById(saved.id)) openDepedBow(depedById(saved.id) as DepedBow);
            // The DepEd list of another class is not left under this one.
            else if (isDeped(now.id)) addBow();
        }, 500);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form.gradeLevel, form.learningArea]);

    const bowLibrary = {
        deped,
        onDeped: openDepedBow,
        items: library.items.map((m) => ({ id: m.id, label: m.label + (m.fileName && m.fileName !== m.label ? ' · ' + m.fileName : '') })),
        activeId: bow.id || '',
        onSwitch: switchBow,
        onAdd: addBow,
        onCancelAdd: cancelAddBow,
        onRemove: removeBow,
    };

    /** The plan's week: from the chosen competency (or part) when planning by competency; the typed week otherwise. */
    const planWeek = (): string => {
        if (!compMode) return form.week.trim();
        const ri = compPick ? rowInfo[compPick] : undefined;
        if (!ri) return '';
        const parts = partsOf(ri.days);
        const part = parts[Math.min(form.competencyPart || 1, parts.length) - 1];
        return weekText(ri.weeksFor(part.from, part.to));
    };

    const plannerActions = {
        // Switching to week mode starts with an empty week, so nothing is selected until the teacher types one.
        onMode: (m: 'competency' | 'week') => setFormState((f) => ({ ...f, planBy: m, week: m === 'week' ? '' : f.week })),
        onTerm: (n: number) => {
            setFormState((f) => ({ ...f, term: termWord + ' ' + n }));
            const keep = bow.selectedIds.filter((id) => {
                const i = bow.entries.findIndex((e) => e.id === id);
                return i >= 0 && (whens[i].term === n || whens[i].term === null);
            });
            if (keep.length !== bow.selectedIds.length) setBowState((b) => ({ ...b, selectedIds: keep }));
        },
        onPick: (id: string) => {
            if (compPick === id) onBowSelect([]);
            else applyCompetency(id, 1);
        },
        onPart: (n: number) => {
            if (compPick) applyCompetency(compPick, n);
        },
        onTermWeeks: (w: number) => {
            if (activeTerm === null) return;
            const v = Math.min(30, Math.round(w) || 0);
            setBowState((b) => {
                const termWeeks = { ...(b.termWeeks || {}) };
                if (v >= 1) termWeeks[activeTerm] = v;
                else delete termWeeks[activeTerm];
                return { ...b, termWeeks };
            });
        },
        onReserve: (d: number) => {
            if (activeTerm === null) return;
            setBowState((b) => ({ ...b, reserve: { ...(b.reserve || {}), [activeTerm]: Math.max(0, Math.min(20, d)) } }));
        },
    };

    // Pacing panels for the blocks of the selected competencies (or of this week's competencies while estimating).
    const pacingViews = useMemo<PacingView[]>(() => {
        const ids = bow.selectedIds.length ? bow.selectedIds : weekMatch && weekMatch.status === 'pacing' ? weekMatch.ids : [];
        const termWord = weekMatch ? weekMatch.termWord : 'Term';
        // Planning by competency, the chosen competency's block is always shown, so its days can be changed there.
        return blockPlans
            .filter((pl) => (compMode || pl.block.idx.length > 1 || pl.block.weeks.length > 1) && pl.block.idx.some((i) => ids.includes(bow.entries[i].id)))
            .map((pl) => pacingView(pl, bow.entries, perWeek, termWord, form.week, paceLoading.includes(pl.block.key)));
    }, [blockPlans, bow.selectedIds, bow.entries, weekMatch, perWeek, form.week, paceLoading, compMode]);

    const sessionLock = useMemo(() => {
        if (!lockedDays) return null;
        let detail = '';
        if (compMode && compPick && rowInfo[compPick]) {
            const ri = rowInfo[compPick];
            const parts = partsOf(ri.days);
            const part = parts[Math.min(form.competencyPart || 1, parts.length) - 1];
            detail =
                (parts.length > 1 ? 'Part ' + part.n + ' of ' + parts.length + ': days ' + part.from + '–' + part.to + ' of ' + ri.days + ' · ' : '') +
                (form.term ? form.term + ', ' : '') +
                ri.whenFor(part.from, part.to);
        } else if (!compMode && form.week.trim()) {
            detail = (form.term ? form.term + ', ' : '') + 'Week ' + form.week.trim();
        }
        return { days: lockedDays, detail, canAdjust: pacingViews.length > 0 };
    }, [lockedDays, compMode, compPick, rowInfo, form.competencyPart, form.term, form.week, pacingViews]);

    const setPaceDays = (key: string, k: number, days: number) => {
        const pl = blockPlans.find((x) => x.block.key === key);
        if (!pl) return;
        const next = changeDays(pl.days, k, days, pl.total);
        setBowState((b) => ({ ...b, pacing: { ...(b.pacing || {}), [key]: { days: next, source: 'teacher', reasons: pl.reasons, total: pl.total } } }));
    };

    const reestimatePace = (key: string) => {
        const pl = blockPlans.find((x) => x.block.key === key);
        if (pl) requestPacing(pl, true);
    };

    const setDaysPerWeek = (d: number) => setBowState((b) => ({ ...b, daysPerWeek: d }));

    const applyWeekMatch = () => {
        if (!weekMatch || weekMatch.status !== 'found') return;
        onBowSelect(weekMatch.ids);
        setBowFocus((n) => n + 1);
    };

    // With credits: what this plan was bought with, and whether a part failed (then trying again is not a new purchase).
    const spend = useSpend();
    const paidFor = useRef<{ lesson: string; start: () => void; finish: () => void } | null>(null);
    const taskErrors = useRef(false);

    const updateTask = (key: string, patch: Partial<BuildTask>) => {
        if (patch.status === 'error') taskErrors.current = true;
        setTasks((list) => list.map((t) => (t.key === key ? { ...t, ...patch } : t)));
    };

    // The PowerPoints and materials asked for together with the plan: made by themselves once the plan is finished and saved.
    const [extras, setExtras] = useState<PlanExtras | null>(null);
    const [extraNow, setExtraNow] = useState<Record<string, ExtraNow>>({});
    /** The plan on the screen (a run that belongs to another plan only saves its results), and what is going on for each plan. */
    const extrasOf = useRef('');
    const extraLive = useRef<Record<string, Record<string, ExtraNow>>>({});
    const autoExtras = useRef(false);
    /** Only for these sessions (those added to a plan later); null: for all it has. */
    const extrasFor = useRef<number[] | null>(null);

    const buildPlan = async (frame0: Frame, snap: Snapshot, fresh: boolean, only?: string[]) => {
        const runStart = Date.now();
        await loadRefLibrary(snap.form);
        // The objectives may have been edited since the intentions were drafted: the credits follow what is used now.
        let fr = only ? frame0 : credited(frame0, snap);
        setSpeed(null);
        taskErrors.current = false;
        const n = fr.sessions.length;
        // The sessions this plan has now. The test belongs to the last one.
        const mine = pickedOf(snap, n);
        const complete = mine.length === n;
        const withTest = !!snap.form.includeTest && mine.includes(n);
        const ptRows = ptaskEntries(snap.bow);
        /** After which session the performance task told in session k is due (null: in a later plan, or none). */
        const dueOf = (k: number): number | null => {
            const here = ptRows.filter((e) => {
                const seg = snap.bow.schedule ? snap.bow.schedule.find((x) => x.id === e.id) : undefined;
                return !seg || (k >= seg.fromSession && k <= seg.toSession);
            });
            const all = here.length ? here : ptRows;
            return all.length === 1 ? dueSessionOf(snap.bow, all[0], n) : null;
        };
        const slidesOn = snap.form.includeSlides !== false;
        const gameOn = (i: number) => snap.form.includeGames !== false && !!(fr.sessions[i] && fr.sessions[i].groupGame);
        const keys = [
            ...mine.map((k) => 's' + k),
            ...mine.filter((k) => gameOn(k - 1)).map((k) => 'g' + k),
            ...(slidesOn ? mine.map((k) => 'p' + k) : []),
            // (The support and extension sheets, kE and kF, are no longer made: the main activity, kC, is what matters.)
            // The final check of each finished session, like a master teacher reviewing it before class.
            ...mine.map((k) => 'r' + k),
            ...(ptRows.length ? ['pt'] : []),
            ...(withTest ? ['test'] : []),
            // At the very end: the intentions, the preparation and the test against what the finished sessions teach.
            // (With some sessions still to be made, the intentions stay: they are for all of them.)
            'whole',
        ];
        // A test made again is checked again.
        const run = only ? (only.includes('test') && !only.includes('whole') ? [...only, 'whole'] : only) : keys;
        // The last check starts from the preparation as first written for all sessions, not as fitted to those made before.
        if (fr.prepAll && run.includes('whole')) fr = { ...fr, ...fr.prepAll, prepAll: undefined };
        setFrame(fr);
        setLoadedHtml(null);
        setStage('building');
        autoSaved.current = false;
        setTasks((prev) =>
            keys.map((k) => {
                if (run.includes(k)) return { key: k, label: taskLabel(k), status: 'pending' as TaskStatus };
                return prev.find((t) => t.key === k) || { key: k, label: taskLabel(k), status: 'done' as TaskStatus };
            }),
        );
        const useMats = snap.form.includeMaterials !== false;
        const usePics = useMats && snap.form.includePictures !== false;
        const prevMats = only ? materials : [];
        const prevSessions = only ? sessions : [];
        const prevDecks = only ? decks : [];
        const prevDiffs = only ? diffs : [];
        const prevGames = only ? games : [];
        // The sessions and the test as they are made, for the last check of the whole plan.
        const finished: (SessionPlan | null)[] = Array.from({ length: n }, (_, j) => (run.includes('s' + (j + 1)) ? null : prevSessions[j] || null));
        let test: Assessment | null = only && !run.includes('test') ? assessment : null;
        if (!only) {
            setGames(Array.from({ length: n }, () => undefined));
            setMaterials(Array.from({ length: n }, () => null));
            setSessions(Array.from({ length: n }, () => null));
            setAssessment(null);
            setPtasks(null);
            setDecks(Array.from({ length: n }, () => undefined));
            setDiffs(Array.from({ length: n }, () => undefined));
        } else {
            setDecks((prev) => Array.from({ length: n }, (_, i) => (run.includes('p' + (i + 1)) ? undefined : prev[i])));
            setDiffs((prev) => Array.from({ length: n }, (_, i) => (run.includes('d' + (i + 1)) ? undefined : prev[i])));
            setGames((prev) => Array.from({ length: n }, (_, i) => (run.includes('g' + (i + 1)) ? undefined : prev[i])));
            setMaterials((prev) => Array.from({ length: n }, (_, i) => (run.includes('s' + (i + 1)) ? null : prev[i] || null)));
            setSessions((prev) => prev.map((s, i) => (run.includes('s' + (i + 1)) ? null : s)));
            if (run.includes('test')) setAssessment(null);
            if (run.includes('pt')) setPtasks(null);
        }
        const input = { ...buildInput(snap.form, snap.bow, snap.refTitles), factSheet: fr.factSheet || [] };

        // Each session's materials are written first; the test waits for all of them so it assesses what they teach.
        const matResolvers: ((m: SessionMaterials | null) => void)[] = [];
        const matPromises = Array.from(
            { length: n },
            (_, j) => new Promise<SessionMaterials | null>((resolve) => {
                matResolvers[j] = resolve;
            }),
        );
        for (let j = 0; j < n; j++) {
            if (!run.includes('s' + (j + 1))) matResolvers[j](useMats ? prevMats[j] || null : null);
        }

        // Pictures already used in this plan, so the same photo is not repeated on other slides.
        const usedPictures = new Set<string>();
        const lesson = { gradeLevel: snap.form.gradeLevel, learningArea: snap.form.learningArea, topic: input.lessonTitle || input.topic || input.competency };

        /** The empty grid or map learners plot on, drawn on the activity sheet (always, even without photos). */
        const addAnswerGrid = async (mats: SessionMaterials): Promise<SessionMaterials> => {
            const sheet = mats.activitySheet;
            if (!sheet.answerGrid) return mats;
            const empty = await drawGridPicture(sheet.answerGrid);
            const key = sheet.answerGridKey ? await drawGridPicture(sheet.answerGridKey) : null;
            return { ...mats, activitySheet: { ...sheet, answerGridPicture: empty || sheet.answerGridPicture || null, answerGridKeyPicture: key } };
        };

        /**
         * The picture of session i's visual aid: a free-to-use photo found online that the AI checked really shows it.
         * Never fails the session: without a picture the visual aid keeps its drawing description.
         */
        const addPicture = async (i: number, given: SessionMaterials): Promise<SessionMaterials> => {
            const mats = await addAnswerGrid(given);
            const req = mats.visualAid.picture;
            const dg = mats.visualAid.diagram;
            if (!usePics) return mats;
            let picture: PictureRef | null = null;
            // A map grid, graph, cycle, process or timeline: the app draws it exactly from the lesson's data.
            if (dg) {
                try {
                    const img = await diagramPng(dg);
                    const id = newId();
                    await savePicture(id, img.dataUrl);
                    setPicSrc((prev) => ({ ...prev, [id]: img.dataUrl }));
                    picture = {
                        id,
                        subject: dg.title || mats.visualAid.title,
                        caption: dg.title || mats.visualAid.title,
                        source: 'diagram',
                        creator: '',
                        license: GRID_DRAWING,
                        link: '',
                        width: img.width,
                        height: img.height,
                    };
                } catch {
                    picture = null;
                }
            }
            if (!picture && (!req || !req.subject)) return mats;
            if (!picture && req) try {
                const id = newId();
                // At most about half a minute, so a slow photo search never holds up the lesson.
                const chosen = await Promise.race([
                    choosePictures(
                        [{ id: 'va', subject: req.subject, search: req.search, context: 'visual aid "' + (mats.visualAid.title || '') + '"' }],
                        lesson,
                        usedPictures,
                    ),
                    new Promise<Record<string, never>>((resolve) => window.setTimeout(() => resolve({}), 35000)),
                ]);
                const made = chosen.va;
                if (!made) throw new Error('No fitting free photo found.');
                await savePicture(id, made.dataUrl);
                const dataUrl = made.dataUrl;
                setPicSrc((prev) => ({ ...prev, [id]: dataUrl }));
                picture = {
                    id,
                    subject: req.subject,
                    caption: req.caption,
                    source: made.source,
                    creator: made.creator,
                    license: made.license,
                    link: made.link,
                    width: made.width,
                    height: made.height,
                };
            } catch {
                picture = null;
            }
            const next: SessionMaterials = { ...mats, picture };
            setMaterials((prev) => {
                const copy = Array.from({ length: n }, (_, j) => prev[j] || null);
                copy[i - 1] = next;
                return copy;
            });
            return next;
        };

        const setDeck = (i: number, dk: SlideDeck | null) =>
            setDecks((prev) => {
                const copy = Array.from({ length: n }, (_, j) => prev[j]);
                copy[i - 1] = dk;
                return copy;
            });

        /** Checked free photos for the slides that asked for one; a slide without a fitting one keeps its text. */
        const addDeckPictures = async (dk: SlideDeck): Promise<SlideDeck> => {
            const slides = dk.slides.slice();
            const needs: PictureNeed[] = slides
                .map((sl, j) => ({ id: 's' + j, subject: sl.pictureSearch + (sl.title ? ' (for the slide "' + sl.title + '")' : ''), search: sl.pictureSearch, context: 'slide "' + sl.title + '"' }))
                .filter((_, j) => !!slides[j].pictureSearch);
            // The title slide's own photo: real, and one that makes learners curious (checked like the others).
            const tq = dk.titlePictureSearch || '';
            if (tq) needs.unshift({ id: 'title', subject: tq + ' (title slide photo that makes learners curious about "' + lesson.topic + '"; no diagram, labels or text)', search: tq, context: 'title slide' });
            // One wide photo of the topic shown big behind all the slides (the PowerPoint's board): three searches, the
            // first one that finds a fitting photo is used.
            const bq = (dk.boardPictureSearches || []).slice(0, 3);
            bq.forEach((q, b) =>
                needs.push({
                    id: 'board' + b,
                    subject: q + ' (one wide landscape photo shown full screen behind all the slides of a lesson on "' + lesson.topic + '": clearly about the topic, sharp and attractive, a wide scene; no text, labels, diagram, chart or watermark)',
                    search: q,
                    context: 'slide background',
                    big: true,
                }),
            );
            // At most about a minute and a half for the slide photos. The photos found by then are kept (they arrive one by
            // one); slides without one keep their text.
            const chosen: Record<string, FoundPicture> = {};
            if (needs.length)
                await Promise.race([
                    choosePictures(needs, lesson, usedPictures, chosen),
                    new Promise<void>((resolve) => window.setTimeout(resolve, 90000)),
                ]);
            for (let j = 0; j < slides.length; j++) {
                const q = slides[j].pictureSearch;
                if (!q) continue;
                try {
                    const made = chosen['s' + j];
                    if (!made) continue;
                    const id = newId();
                    await savePicture(id, made.dataUrl);
                    const dataUrl = made.dataUrl;
                    setPicSrc((prev) => ({ ...prev, [id]: dataUrl }));
                    slides[j] = {
                        ...slides[j],
                        picture: { id, subject: q, caption: '', source: made.source, creator: made.creator, license: made.license, link: made.link, width: made.width, height: made.height },
                    };
                } catch {
                    // keep the slide without a photo
                }
            }
            let titlePicture: PictureRef | null = null;
            const tmade = tq ? chosen['title'] : undefined;
            if (tmade) {
                try {
                    const id = newId();
                    await savePicture(id, tmade.dataUrl);
                    const dataUrl = tmade.dataUrl;
                    setPicSrc((prev) => ({ ...prev, [id]: dataUrl }));
                    titlePicture = { id, subject: tq, caption: '', source: tmade.source, creator: tmade.creator, license: tmade.license, link: tmade.link, width: tmade.width, height: tmade.height };
                } catch {
                    // the title slide keeps no photo
                }
            }
            const boardPictures: PictureRef[] = [];
            for (let b = 0; b < bq.length && !boardPictures.length; b++) {
                const made = chosen['board' + b];
                if (!made) continue;
                try {
                    const id = newId();
                    await savePicture(id, made.dataUrl);
                    const dataUrl = made.dataUrl;
                    setPicSrc((prev) => ({ ...prev, [id]: dataUrl }));
                    boardPictures.push({ id, subject: bq[b], caption: '', source: made.source, creator: made.creator, license: made.license, link: made.link, width: made.width, height: made.height });
                } catch {
                    // the board shows its colors instead
                }
            }
            return { ...dk, slides, titlePicture, boardPictures };
        };

        const setDiff = (i: number, d: DiffSheets | null) =>
            setDiffs((prev) => {
                const copy = Array.from({ length: n }, (_, j) => prev[j]);
                copy[i - 1] = d;
                return copy;
            });

        /** Session i's support sheet and extension task, made from its activity sheet and the plan's differentiation. */
        const makeDiff = async (i: number, sp: SessionPlan, mats: SessionMaterials | null): Promise<DiffSheets | null> => {
            const key = 'd' + i;
            if (!mats) {
                setDiff(i, null);
                updateTask(key, { status: 'error', error: 'The support and extension sheets of Session ' + i + ' need its learning materials.' });
                return null;
            }
            updateTask(key, { status: 'running', error: undefined });
            try {
                const fs = fr.sessions[i - 1];
                const r = await withRetry(() =>
                    post<{ sheets: unknown }>('/api/plan/differentiate', {
                        lesson: snap.lesson,
                        input,
                        source: diffSource(fr.lessonTitle, sp, mats, fs ? fs.focus : '', fs ? fs.objectives : [], snap.form.minutes),
                        fresh,
                    }),
                );
                const d = normalizeDiff(r.sheets, i);
                if (!d) throw new Error('The sheets came back empty. Please retry.');
                setDiff(i, d);
                updateTask(key, { status: 'done' });
                return d;
            } catch (e) {
                setDiff(i, null);
                updateTask(key, { status: 'error', error: 'Support and extension sheets for Session ' + i + ': ' + (e as Error).message });
                return null;
            }
        };

        /** Session i's PowerPoint: the AI writes the slides of its lesson flow (in 1-2 parts); the app checks and keeps them. */
        const makeDeck = async (i: number, sp0: SessionPlan, mats: SessionMaterials | null, game: GroupActivity | null = null): Promise<SlideDeck | null> => {
            const key = 'p' + i;
            // The slides follow the plan's tidied questions (few, none asked twice).
            const sp = tidySession(sp0, game).sp;
            updateTask(key, { status: 'running', error: undefined });
            try {
                const withPt = ptRows.some((e) => ptGivenSession(snap.bow, e) === i);
                const ins = insertPhases(sp, i === n && !!snap.form.includeTest, withPt);
                const parts = deckParts(sp, snap.form.minutes);
                const hasPic = !!(mats && mats.picture);
                const raws = await Promise.all(
                    parts.map((part) =>
                        withRetry(() =>
                            post<{ deck: unknown }>('/api/plan/slides', {
                                lesson: snap.lesson,
                                input,
                                source: slideSource({ form: snap.form, frame: fr }, i, sp, mats, ins, part, hasPic, usePics),
                                fresh,
                            }),
                        ).then((r) => r.deck),
                    ),
                );
                const fs = fr.sessions[i - 1];
                let dk = normalizeDeck(raws, parts, sp, mats, guessTheme(snap.form.learningArea, fr.lessonTitle + ' ' + snap.form.topic), fs ? fs.objectives : [], snap.form.language);
                if (usePics) dk = await addDeckPictures(dk);
                setDeck(i, dk);
                updateTask(key, { status: 'done' });
                return dk;
            } catch (e) {
                setDeck(i, null);
                updateTask(key, { status: 'error', error: 'PowerPoint for Session ' + i + ': ' + (e as Error).message });
                return null;
            }
        };

        const setGame = (i: number, g: GroupActivity | null) =>
            setGames((prev) => {
                const copy = Array.from({ length: n }, (_, j) => prev[j]);
                copy[i - 1] = g;
                return copy;
            });

        /** Real photos and a short clip for session i's group activity (never fails: without them the tasks still work). */
        const gameMediaFor = async (i: number, g: GroupActivity): Promise<GroupActivity> => {
            try {
                const withMedia = await addGameMedia(g, lesson, usedPictures);
                setGame(i, withMedia);
                return withMedia;
            } catch {
                return g;
            }
        };

        /** Session i's interactive group activity on phones; never fails the session (it then has none). */
        const makeGame = async (i: number, mats: SessionMaterials | null, keepTitle = ''): Promise<GroupActivity | null> => {
            const key = 'g' + i;
            updateTask(key, { status: 'running', error: undefined });
            const fs = fr.sessions[i - 1];
            const use = fs && fs.groupGame === 'assessment' ? 'assessment' : 'main';
            const source = gameSource(i, use, fs ? fs.focus : '', fs ? fs.objectives : [], mats);
            let lastError = '';
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    const r = await withRetry(() => post<{ game: unknown }>('/api/plan/game', { lesson: snap.lesson, input, source, fresh: fresh || attempt > 0 }));
                    let g = await normalizeGame(r.game, i, use, mats, form.language === 'Filipino');
                    if (keepTitle) g.title = keepTitle;
                    g = (await withReportAnswers(g, { topic: frame ? frame.lessonTitle : form.topic, gradeLevel: form.gradeLevel, learningArea: form.learningArea, language: form.language })) || g;
                    setGame(i, g);
                    updateTask(key, { status: 'done' });
                    return g;
                } catch (e) {
                    lastError = (e as Error).message;
                }
            }
            setGame(i, null);
            updateTask(key, { status: 'error', error: 'Group activity for Session ' + i + ': ' + lastError });
            return null;
        };

        /**
         * The final check of finished session i: the AI compares its lesson flow, materials, picture, slides and sheets,
         * and the app puts its corrections in place. Never fails the session: without the check the parts stay as written.
         */
        const reviewSession = async (i: number, parts: ReviewParts) => {
            const key = 'r' + i;
            updateTask(key, { status: 'running', error: undefined });
            try {
                const fs = fr.sessions[i - 1];
                const res = await checkSession(parts, { lesson: snap.lesson, input, focus: fs ? fs.focus : '', objectives: fs ? fs.objectives : [], strategies: strategiesFor(fr, snap.form, i), fresh, findings: dueFinding(parts.sp, dueOf(i)) });
                const now = res.value;
                const sp: SessionPlan = { ...now.sp, review: { at: Date.now(), summary: res.summary, fixes: res.applied.map((a) => ({ where: a.where, problem: a.problem })) } };
                // The check may have fixed what the teacher's strategies still lacked: look again.
                const ids = strategiesFor(fr, snap.form, i);
                if (ids.length) {
                    const all = [...materialsGaps(now.mats, ids), ...flowGaps(sp, ids, now.mats)].filter((g) => !isOrderNote(g));
                    sp.strategyGaps = majorOf(all);
                    sp.strategyNotes = minorOf(all);
                }
                sessionFixes.push(...res.applied.map((a) => 'Session ' + i + ', ' + a.where + ': ' + a.problem));
                finished[i - 1] = sp;
                setSessions((prev) => {
                    const copy = Array.from({ length: n }, (_, j) => prev[j] || null);
                    copy[i - 1] = sp;
                    return copy;
                });
                if (res.applied.length) {
                    const m = now.mats;
                    if (m)
                        setMaterials((prev) => {
                            const copy = Array.from({ length: n }, (_, j) => prev[j] || null);
                            copy[i - 1] = m;
                            return copy;
                        });
                    if (now.deck) setDeck(i, now.deck);
                    if (now.diff) setDiff(i, now.diff);
                    if (now.game) setGame(i, now.game);
                }
                updateTask(key, { status: 'done' });
            } catch (e) {
                updateTask(key, { status: 'error', error: 'Final check of Session ' + i + ': ' + (e as Error).message + ' The session itself is complete; retry to check it.' });
            }
        };

        // The test and the intentions are checked while the sessions are: both need only what is already written.
        const draftDone: (() => void)[] = [];
        const drafts = Array.from({ length: n }, (_, j) => new Promise<void>((r) => (run.includes('s' + (j + 1)) ? (draftDone[j] = r) : r())));
        const wrote = (i: number) => draftDone[i - 1] && draftDone[i - 1]();
        const sessionFixes: string[] = [];

        const sessionJobs = run
            .filter((k) => /^s\d+$/.test(k))
            .map((k) => async () => {
                const i = Number(k.slice(1));
                updateTask(k, { status: 'running', error: undefined, note: undefined });
                // The parts of the uploaded references that match this session.
                const sessionRefs = refExcerpt(snap, sessionQuery(fr, i), useMats ? 6000 : 4000, lessonQuery(snap));
                // The teacher's strategies for this session; what is still missing after one more try is kept for the teacher.
                const ids = strategiesFor(fr, snap.form, i);
                const gaps: Gap[] = [];
                // Asked again only when a chosen strategy itself is missing; keep the draft with fewer missing strategies (then fewer details).
                const better = (a: Gap[], b: Gap[]) => majorOf(a).length < majorOf(b).length || (majorOf(a).length === majorOf(b).length && a.length < b.length);
                const doing = (note: string) => updateTask(k, { note });
                try {
                    let mats: SessionMaterials | null = null;
                    try {
                        if (useMats) {
                            const askMats = (fix: string[] = []) =>
                                withRetry(() =>
                                    post<{ materials: unknown }>('/api/plan/materials', { lesson: snap.lesson, input, frame: fr, session: i, refs: sessionRefs, fresh: fresh || fix.length > 0, fix }),
                                );
                            doing('writing the learning materials');
                            let draft = normalizeMaterials((await askMats()).materials, i);
                            let missing = materialsGaps(draft, ids);
                            if (majorOf(missing).length) {
                                // Ask once more, naming exactly what was missing; keep the draft that follows the teacher's choices better.
                                doing('writing the learning materials again: ' + gapNames(majorOf(missing)).join(', ') + ' was missing');
                                const again = await askMats(missing.map((x) => x.text)).catch(() => null);
                                if (again) {
                                    const d2 = normalizeMaterials(again.materials, i);
                                    const m2 = materialsGaps(d2, ids);
                                    if (better(m2, missing)) {
                                        draft = d2;
                                        missing = m2;
                                    }
                                }
                            }
                            gaps.push(...missing);
                            const made = draft;
                            mats = made;
                            setMaterials((prev) => {
                                const copy = Array.from({ length: n }, (_, j) => prev[j] || null);
                                copy[i - 1] = made;
                                return copy;
                            });
                        }
                    } finally {
                        matResolvers[i - 1](mats);
                    }
                    // The picture and the group activity come before the lesson flow, so the flow can refer to both. They do not
                    // depend on each other, so they are made at the same time.
                    const gameNow = run.includes('g' + i);
                    if (mats || gameNow) doing(mats && gameNow ? 'finding the picture and making the group activity' : mats ? 'finding the picture for the visual aid' : 'making the group activity');
                    const matsNow = mats;
                    const [withPicture, madeGame] = await Promise.all([
                        matsNow ? addPicture(i, matsNow) : Promise.resolve(matsNow),
                        gameNow ? makeGame(i, matsNow) : Promise.resolve(prevGames[i - 1] || null),
                    ]);
                    mats = withPicture;
                    let game = madeGame;
                    const gameInfo = game ? gameSummary(game) : undefined;
                    // Its real photos and clip are found while the lesson flow is written.
                    const withMedia = game && run.includes('g' + i) && usePics ? gameMediaFor(i, game) : null;
                    const summary = materialsSummary(mats);
                    // Lesson flow from the materials, then the checks that match both.
                    const askFlow = (fix: string[] = []) =>
                        withRetry(() =>
                            post<{ session: unknown }>('/api/plan/session', {
                                lesson: snap.lesson,
                                input,
                                frame: fr,
                                session: i,
                                step: 'flow',
                                materials: summary,
                                game: gameInfo,
                                // With materials, only where the reference parts are (so learners can be told which pages to open).
                                refs: useMats ? refPlaces(sessionRefs, snap.form) : sessionRefs,
                                fresh: fresh || fix.length > 0,
                                fix,
                            }),
                        );
                    doing('writing the lesson flow');
                    let flowRes = await askFlow();
                    if (ids.length) {
                        const testMin = i === n && snap.form.includeTest ? input.testMinutes : 0;
                        const probe = (r: { session: unknown }) => normalizeSession(r.session, i, snap.form.minutes, testMin);
                        let missing = flowGaps(probe(flowRes), ids, mats);
                        if (majorOf(missing).length) {
                            doing('writing the lesson flow again: ' + gapNames(majorOf(missing)).join(', ') + ' was not followed');
                            const again = await askFlow(missing.map((x) => x.text)).catch(() => null);
                            if (again) {
                                const m2 = flowGaps(probe(again), ids, mats);
                                if (better(m2, missing)) {
                                    flowRes = again;
                                    missing = m2;
                                }
                            }
                        }
                        gaps.push(...missing);
                    }
                    doing('writing the checks and ways forward');
                    const supportRes = await withRetry(() =>
                        post<{ session: unknown }>('/api/plan/session', {
                            lesson: snap.lesson,
                            input,
                            frame: fr,
                            session: i,
                            step: 'support',
                            flow: flowSummary(flowRes.session),
                            materials: summary,
                            game: gameInfo,
                            fresh,
                        }),
                    );
                    const flowObj = flowRes.session && typeof flowRes.session === 'object' ? (flowRes.session as Record<string, unknown>) : {};
                    const supportObj = supportRes.session && typeof supportRes.session === 'object' ? (supportRes.session as Record<string, unknown>) : {};
                    const made = sameDueDate(ruleAfterActivity(normalizeSession({ ...supportObj, ...flowObj }, i, snap.form.minutes, i === n && snap.form.includeTest ? input.testMinutes : 0), ids.includes('inductive')), dueOf(i));
                    const sp: SessionPlan = ids.length ? { ...made, strategyGaps: majorOf(gaps), strategyNotes: minorOf(gaps) } : made;
                    if (!sp.flow.length) throw new Error('Session ' + i + ' came back empty. Please retry.');
                    finished[i - 1] = sp;
                    setSessions((prev) => {
                        const copy = Array.from({ length: n }, (_, j) => prev[j] || null);
                        copy[i - 1] = sp;
                        return copy;
                    });
                    wrote(i);
                    updateTask(k, { status: 'done', note: undefined });
                    // The PowerPoint follows the finished lesson flow; the support and extension sheets follow its differentiation.
                    const [dk, df] = await Promise.all([
                        run.includes('p' + i) ? makeDeck(i, sp, mats, game || null) : Promise.resolve(prevDecks[i - 1] || null),
                        run.includes('d' + i) ? makeDiff(i, sp, mats) : Promise.resolve(prevDiffs[i - 1] || null),
                    ]);
                    if (withMedia) game = await withMedia;
                    // Last, the final check of the whole session, so all its parts agree.
                    if (run.includes('r' + i)) await reviewSession(i, { sp, mats, deck: dk || null, diff: df || null, game });
                } catch (e) {
                    wrote(i);
                    updateTask(k, { status: 'error', error: (e as Error).message });
                    if (run.includes('g' + i) && !games[i - 1]) updateTask('g' + i, { status: 'error', error: 'The group activity waits for Session ' + i + '. Use "Retry failed parts".' });
                    if (run.includes('p' + i)) {
                        setDeck(i, null);
                        updateTask('p' + i, { status: 'error', error: 'The PowerPoint waits for Session ' + i + '. Use "Retry failed parts".' });
                    }
                    if (run.includes('d' + i)) {
                        setDiff(i, null);
                        updateTask('d' + i, { status: 'error', error: 'The support and extension sheets wait for Session ' + i + '. Use "Retry failed parts".' });
                    }
                    if (run.includes('r' + i)) updateTask('r' + i, { status: 'error', error: 'The final check waits for Session ' + i + '. Use "Retry failed parts".' });
                }
            });

        // Sessions that are kept: their PowerPoint, support sheets and final check made again (the check comes last).
        const keptJobs = Array.from({ length: n }, (_, j) => j + 1)
            .filter((i) => !run.includes('s' + i) && (run.includes('p' + i) || run.includes('d' + i) || run.includes('r' + i) || run.includes('g' + i)))
            .map((i) => async () => {
                const sp = prevSessions[i - 1];
                if (!sp) {
                    ['p', 'd', 'r'].forEach((x) => {
                        if (!run.includes(x + i)) return;
                        if (x === 'p') setDeck(i, null);
                        if (x === 'd') setDiff(i, null);
                        updateTask(x + i, { status: 'error', error: 'Session ' + i + ' must be made first.' });
                    });
                    return;
                }
                const mats = (useMats ? prevMats[i - 1] : null) || null;
                // A group activity made again keeps its title, so the lesson flow still names it.
                const old = prevGames[i - 1];
                let game = run.includes('g' + i) ? await makeGame(i, mats, old ? old.title : '') : old || null;
                if (game && run.includes('g' + i) && usePics) game = await gameMediaFor(i, game);
                const [dk, df] = await Promise.all([
                    run.includes('p' + i) ? makeDeck(i, sp, mats, game || null) : Promise.resolve(prevDecks[i - 1] || null),
                    run.includes('d' + i) ? makeDiff(i, sp, mats) : Promise.resolve(prevDiffs[i - 1] || null),
                ]);
                if (run.includes('r' + i)) await reviewSession(i, { sp, mats, deck: dk || null, diff: df || null, game });
            });

        const testJob = async () => {
            if (!run.includes('test')) return;
            updateTask('test', { status: 'running', error: undefined });
            try {
                const taught = taughtSummary(await Promise.all(matPromises));
                const parts = planTestParts(snap.form);
                const results: unknown[][] = parts.map(() => []);
                await runPool(
                    parts.map((part, idx) => async () => {
                        const r = await withRetry(() => post<{ sections: unknown[] }>('/api/plan/assessment', { lesson: snap.lesson, input, frame: fr, part, taught, fresh }));
                        results[idx] = Array.isArray(r.sections) ? r.sections : [];
                    }),
                    2,
                );
                const a = assembleAssessment(results.flat(), snap.form, fr, input.testMinutes);
                if (!a.sections.length) throw new Error('The test came back empty. Please retry.');
                test = a;
                setAssessment(a);
                updateTask('test', { status: 'done' });
            } catch (e) {
                updateTask('test', { status: 'error', error: (e as Error).message });
            }
        };

        // The BoW performance task: done outside the sessions, introduced at the end of the competency's first session.
        const ptJob = async () => {
            if (!run.includes('pt') || !ptRows.length) return;
            updateTask('pt', { status: 'running', error: undefined });
            try {
                const made: PerformanceTask[] = [];
                for (const e of ptRows) {
                    const seg = snap.bow.schedule ? snap.bow.schedule.find((x) => x.id === e.id) : undefined;
                    const given = seg ? (seg.fromDay === 1 ? seg.fromSession : null) : 1;
                    const due = dueSessionOf(snap.bow, e, n);
                    const timing =
                        (given ? 'introduced at the end of Session ' + given + ' of this plan' : 'introduced in an earlier part of this competency') +
                        '; ' +
                        (due ? 'due after Session ' + due + ' of this plan' : 'due after the next part of this competency');
                    const r = await withRetry(() =>
                        post<{ ptask: unknown }>('/api/plan/ptask', {
                            lesson: snap.lesson,
                            input,
                            frame: fr,
                            code: e.code,
                            competency: e.competency,
                            timing,
                            refs: refExcerpt(snap, (e.details ? e.details.performanceTask : '') + ' ' + e.competency, 2500),
                            fresh,
                        }),
                    );
                    made.push(normalizePerformanceTask(r.ptask, e, given, due));
                }
                setPtasks(made);
                updateTask('pt', { status: 'done' });
            } catch (e) {
                updateTask('pt', { status: 'error', error: (e as Error).message });
            }
        };

        // With separate keys for the parts (each project has its own per-minute limit), or with Claude (high limits on a
        // paid key), every session can be made at once.
        // A paid Gemini key: every session at once.
        const pool = geminiPaid() && !creditsOn() ? Math.max(5, sessionJobs.length + keptJobs.length) : creditsOn() || claudeOn() || Object.keys(loadPartKeys()).length >= 3 ? 5 : 3;
        const testMade = testJob();
        const wholeAsk = { lesson: snap.lesson, input, fresh };
        const solved = (async () => {
            if (!run.includes('whole')) return null;
            await Promise.all([...drafts, testMade]);
            if (mine.some((k) => !finished[k - 1]) || (withTest && !test)) return null;
            updateTask('whole', { status: 'running', error: undefined });
            return solveWhole({ frame: fr, assessment: test, last: null }, finished.slice(), wholeAsk);
        })();
        solved.catch(() => undefined); // told below
        await Promise.all([runPool([...sessionJobs, ...keptJobs], pool), testMade, ptJob()]);

        // Last of all: the intentions, the preparation and the test, against what the finished sessions really teach.
        if (run.includes('whole')) {
            updateTask('whole', { status: 'running', error: undefined });
            if (mine.some((k) => !finished[k - 1]) || (withTest && !test)) {
                updateTask('whole', { status: 'error', error: 'The last check waits for the parts above. Use "Retry failed parts".' });
            } else {
                try {
                    const one = await solved;
                    const start = { ...(one ? one.value : { frame: fr, assessment: test }), last: finished[n - 1] };
                    const early = one ? one.applied : [];
                    // The careful corrections stay even when this short last look cannot be made.
                    const two = await finishWhole(start, finished, [...early.map((a) => a.where + ': ' + a.problem), ...sessionFixes], wholeAsk, !complete).catch((e) => {
                        if (!early.length) throw e;
                        return { value: start, applied: [] };
                    });
                    const r = { value: two.value, applied: [...early, ...two.applied] };
                    if (r.applied.length) {
                        const { preLesson, primaryMaterials, emergencyAlternatives } = fr;
                        setFrame(complete ? r.value.frame : { ...r.value.frame, prepAll: { preLesson, primaryMaterials, emergencyAlternatives } });
                        if (r.value.assessment) setAssessment(r.value.assessment);
                        const last = r.value.last;
                        if (last) setSessions((prev) => prev.map((s, j) => (j === n - 1 ? last : s)));
                    }
                    updateTask('whole', { status: 'done' });
                } catch (e) {
                    updateTask('whole', { status: 'error', error: 'Last check of the plan and test: ' + (e as Error).message + ' The plan itself is complete; retry to check it.' });
                }
            }
        }
        setStage('done');
        if (creditsOn()) {
            // Made in full: the same form again is a new plan. With parts that failed it is still the same purchase.
            if (!only && paidFor.current && !taskErrors.current) paidFor.current.finish();
            void refreshCredits();
        }
        // The time on the review screen is the teacher's, so it is not counted.
        setSpeed(speedReport(runStart, intentionsMs.current, intentionsStart.current));
        intentionsMs.current = 0;
        intentionsStart.current = 0;
    };

    const generate = async (fresh = false) => {
        const err = validate(form);
        if (err) {
            setFormError(err);
            return;
        }
        setFormError('');
        const count = sessionCountOf(form);
        const mine = chosenOf(pick, count);
        let lesson = '';
        if (await creditsReady()) {
            // The price first; nothing is made or paid without a yes.
            try {
                // Only what the AI writes from: another section, teacher name or slide design is not a new lesson.
                const { teacher: _t, school: _s, schoolHead: _h, schoolHeadPosition: _hp, region: _rg, division: _dv, hideSeal: _hs, dates: _dt, section: _c, aiDeclaration: _a, design: _d, reviewFirst: _r, includeSlides: _p, includeMaterials: _m, includePictures: _v, withSlides: _ws, withIms: _wi, slidesDesign: _sd, ...asked } = form;
                const paid = await lessonFor('p', [asked, bowCtx.selected.map((e) => e.code + e.competency), refs.filter((r) => r.use).map((r) => r.id), ...(mine.length < count ? [mine] : [])]);
                const ok = await spend.ask({ lesson: paid.lesson, label: lessonLabel(form, bowCtx.selected[0] ? bowCtx.selected[0].competency : ''), units: unitsOfPlan(mine, !!form.withSlides, !!form.withIms) });
                if (!ok) return;
                paid.start();
                paidFor.current = paid;
                lesson = paid.lesson;
            } catch (e) {
                setFormError((e as Error).message);
                return;
            }
        }
        // The week printed in the plan: from the chosen competency's pacing, or the week typed when planning by week.
        const usedRefs = refs.filter((r) => r.use && r.text.trim());
        let snap: Snapshot = {
            // Only the lesson plan: PanindutAi makes the PowerPoint, and Materials the IMs, from the finished plan.
            form: { ...form, week: planWeek(), manualPerSession: form.manualPerSession.slice(), includeMaterials: false, includePictures: false, includeSlides: false, includeGames: false },
            bow: bowCtx,
            refIds: usedRefs.map((r) => r.id),
            refTitles: usedRefs.map((r) => r.title.trim() || titleFromFile(r.fileName)),
            ...(lesson ? { lesson } : {}),
            ...(mine.length < count ? { picked: mine } : {}),
        };
        setSnapshot(snap);
        setFrame(null);
        setMaterials([]);
        setSessions([]);
        setAssessment(null);
        setPtasks(null);
        setDecks([]);
        setDiffs([]);
        setTasks([]);
        setLoadedHtml(null);
        setPlanId('');
        extrasOf.current = '';
        autoExtras.current = true;
        extrasFor.current = null;
        setExtras(form.withSlides || form.withIms ? { slides: !!form.withSlides, ims: !!form.withIms, design: form.slidesDesign || 'editorial', made: {}, imSet: '' } : null);
        setExtraNow({});
        setStage('framing');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        try {
            // Selected competencies whose BoW details are missing or older (performance task not kept apart) are read first,
            // so the plan gets the BoW activities and the performance task in their own places.
            const stale = snap.bow.selected.slice(0, 8);
            if (bow.chunks.length && stale.some((e) => !isCurrentDetails(e))) {
                const det = await refreshDetails(stale);
                snap = {
                    ...snap,
                    bow: { ...snap.bow, selected: snap.bow.selected.map((e, k) => (k < det.length && det[k] ? { ...e, details: det[k] as BowDetails } : e)) },
                };
                setSnapshot(snap);
            }
            // With ILAW accounts: counted as one lesson plan, or stopped (AI paused, today's limit reached).
            const t0 = Date.now();
            // (With credits, buying it already checked and counted it.)
            if (!lesson) await startPlan();
            await loadRefLibrary(snap.form);
            const input = buildInput(snap.form, snap.bow, snap.refTitles);
            const lessonRefs = refExcerpt(snap, lessonQuery(snap), 5000, snap.form.contentStandard);
            const [core, extras] = await Promise.all([
                withRetry(() => post<{ frame: unknown }>('/api/plan/frame', { lesson: snap.lesson, input, refs: lessonRefs, fresh })),
                withRetry(() => post<{ extras: unknown }>('/api/plan/frame-extras', { lesson: snap.lesson, input, refs: refExcerpt(snap, lessonQuery(snap), 2500), fresh })).catch(() => ({ extras: {} })),
            ]);
            const coreObj = core.frame && typeof core.frame === 'object' ? (core.frame as Record<string, unknown>) : {};
            const extrasObj = extras.extras && typeof extras.extras === 'object' ? (extras.extras as Record<string, unknown>) : {};
            const fr = credited(normalizeFrame({ ...extrasObj, ...coreObj }, sessionCountOf(snap.form), snap.form), snap);
            intentionsMs.current = Date.now() - t0;
            intentionsStart.current = t0;
            setFrame(fr);
            if (snap.form.reviewFirst) setStage('review');
            else await buildPlan(fr, snap, fresh);
        } catch (e) {
            setFormError('Could not draft the lesson plan: ' + (e as Error).message);
            setStage('form');
        }
    };

    const planData: PlanData | null =
        frame && snapshot
            ? { ...snapshot, frame, materials, sessions, assessment, ptasks, decks: decks as (SlideDeck | null)[], diffs: diffs as (DiffSheets | null)[], games: games as (GroupActivity | null)[], gameResults, ...(extras ? { extras } : {}), ...(tasks.some((t) => t.status === 'error') ? { failed: Object.fromEntries(tasks.filter((t) => t.status === 'error').map((t) => [t.key, t.error || ''])) } : {}) }
            : null;

    const planHtml = useMemo(() => {
        if (loadedHtml !== null) return loadedHtml;
        if (!frame || !snapshot) return '';
        const status: Record<string, TaskStatus> = {};
        tasks.forEach((t) => {
            status[t.key] = t.status;
        });
        return renderPlan(
            { ...snapshot, frame, materials, sessions, assessment, ptasks, decks: decks as (SlideDeck | null)[], diffs: diffs as (DiffSheets | null)[], games: games as (GroupActivity | null)[], gameResults },
            status,
            picSrc,
        );
    }, [loadedHtml, frame, snapshot, materials, sessions, assessment, ptasks, decks, diffs, games, gameResults, tasks, picSrc]);

    const title = frame ? frame.lessonTitle : 'ILAW Lesson Plan';
    const subtitle = snapshot
        ? [snapshot.form.learningArea, snapshot.form.gradeLevel, (frame ? sessionsText(snapshot, frame.sessions.length) : '1 session')].filter(Boolean).join(' · ')
        : '';

    const persist = (html: string, silent: boolean, data: SavedPlan['data'] = planData) => {
        const id = planId || newId();
        // The images stay in the device's picture store; the saved plan keeps their ids.
        const rec: SavedPlan = { id, title, subtitle, savedAt: Date.now(), html: stripPictureData(html), data };
        const res = savePlan(rec);
        setPlans(res.plans);
        setPlanId(id);
        if (!silent) setToast(res.ok ? 'Saved on this device.' : 'Browser storage is full. Download a Word copy instead.');
    };

    // Auto-save once when a plan finishes.
    useEffect(() => {
        if (stage !== 'done' || autoSaved.current || !frame || loadedHtml !== null) return;
        autoSaved.current = true;
        persist(planHtml, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage, planHtml]);

    /** The session is written: without its lesson flow there is nothing to make slides or materials from. */
    const hasFlow = (k: number) => !!(sessions[k - 1] && sessions[k - 1]!.flow.length);

    /** Makes these PowerPoints ("ppt1") and materials ("ims1") from the finished plan, as PanindutAi and Materials do. */
    const makeExtras = async (keys: string[]) => {
        keys = keys.filter((key) => hasFlow(Number(key.slice(3))));
        if (!snapshot || !frame || !planData || !extras || !keys.length) return;
        const id = planId;
        const rec = loadPlans().find((p) => p.id === id);
        const scan = scanOfSaved(planData);
        const text = textOfSaved(rec ? rec.html : stripPictureData(planHtml));
        const lesson = snapshot.lesson || '';
        const design = designOf(extras.design).id;
        extrasOf.current = id;
        const tell = (key: string, now: ExtraNow | null) => {
            const next = { ...(extraLive.current[id] || {}) };
            if (now) next[key] = now;
            else delete next[key];
            extraLive.current[id] = next;
            if (extrasOf.current === id) setExtraNow(next);
        };
        // Kept with the saved plan at once, so closing the app loses nothing that was made.
        const kept: PlanExtras = { ...extras, made: { ...extras.made } };
        const keep = (key: string, madeId: string) => {
            kept.made[key] = madeId;
            const now = { ...kept, made: { ...kept.made } };
            if (extrasOf.current === id) setExtras(now);
            const p = loadPlans().find((x) => x.id === id);
            if (p && p.data) setPlans(savePlan({ ...p, data: { ...p.data, extras: now } }).plans);
        };
        const old = kept.imSet ? loadImSets().find((x) => x.id === kept.imSet) : undefined;
        const set: ImSet = old ? { ...old, scan, made: old.made.slice() } : { id: newId(), madeAt: Date.now(), scan, made: [] };
        const used = new Set<string>();
        keys.forEach((key) => tell(key, { status: 'waiting', note: '' }));
        await runPool(
            keys.map((key) => async () => {
                const k = Number(key.slice(3));
                tell(key, { status: 'making', note: '' });
                try {
                    if (key.startsWith('ppt')) {
                        const d = await makeFreeDeck({ k, lesson, plan: { text, scan }, mode: 'upload', request: '', language: scan.language, grade: scan.gradeLevel, subject: scan.subject, term: '', count: 0, design, planId: id, say: (note) => tell(key, { status: 'making', note }) });
                        if (lesson) notePaid('t', ['upload', text, scan], lesson, k);
                        keep(key, d.id);
                    } else {
                        const m = await makeSessionIms(text, scan, k, '', used, lesson);
                        set.made = [...set.made.filter((x) => x.session !== k), { session: k, materials: m }].sort((a, b) => a.session - b.session);
                        if (!saveImSet({ ...set, made: set.made.slice() })) throw new Error("This device's storage is full, so the materials could not be kept. Delete old ones in Materials, then try again.");
                        if (lesson) notePaid('m', [text, scan], lesson, k);
                        kept.imSet = set.id;
                        keep(key, set.id);
                    }
                    tell(key, null);
                } catch (e) {
                    tell(key, { status: 'failed', note: (e as Error).message || 'Could not be made. Please try again.' });
                }
            }),
            creditsOn() || geminiPaid() ? 4 : 1,
        );
        if (lesson) void refreshCredits();
    };

    /** Asked again by the teacher: free within the day of the purchase, else its price is shown first. */
    const retryExtras = async (keys: string[]) => {
        keys = keys.filter((key) => hasFlow(Number(key.slice(3))));
        if (!snapshot || !frame || !keys.length) return;
        if (await creditsReady()) {
            try {
                let lesson = snapshot.lesson;
                if (!lesson) {
                    lesson = newLesson('p');
                    snapshot.lesson = lesson;
                }
                if (!(await spend.ask({ lesson, label: frame.lessonTitle || lessonLabel(snapshot.form, ''), units: keys.map((x) => ({ kind: x.slice(0, 3) as 'ppt' | 'ims', session: Number(x.slice(3)) })) }))) return;
            } catch (e) {
                setToast((e as Error).message);
                return;
            }
        }
        await makeExtras(keys);
    };

    const extraKeys = !extras || !frame ? [] : frame.sessions.filter((fs) => pickedOf(snapshot || {}, frame.sessions.length).includes(fs.session)).flatMap((fs) => [...(extras.slides ? ['ppt' + fs.session] : []), ...(extras.ims ? ['ims' + fs.session] : [])]);
    const extraSlots: ExtraSlot[] = extraKeys.map((key) => {
        const k = Number(key.slice(3));
        const now = extraNow[key];
        const fs = frame!.sessions.find((x) => x.session === k);
        return { key, kind: key.slice(0, 3) as 'ppt' | 'ims', session: k, focus: fs ? fs.focus : '', status: !hasFlow(k) && stage === 'done' ? 'blocked' : now ? now.status : extras!.made[key] ? 'ready' : 'none', note: now ? now.note : '' };
    });

    // A plan just finished (and saved by the effect above): what was asked for with it starts by itself.
    useEffect(() => {
        if (stage !== 'done' || !planId || !autoExtras.current || loadedHtml !== null || !frame) return;
        const todo = extraKeys.filter((key) => !extras!.made[key] && !extraNow[key] && !!sessions[Number(key.slice(3)) - 1] && (!extrasFor.current || extrasFor.current.includes(Number(key.slice(3)))));
        if (todo.length) void makeExtras(todo);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage, planId]);

    /** The sessions planned but not written yet, and what each would cost with the extras of this plan. */
    const laterSessions = !frame || !snapshot ? [] : frame.sessions.filter((fs) => !pickedOf(snapshot, frame.sessions.length).includes(fs.session)).map((fs) => ({ session: fs.session, focus: fs.focus }));
    const unitsLater = (ks: number[]) => unitsOfPlan(ks, !!(extras && extras.slides), !!(extras && extras.ims));
    /** Writes these sessions too, into the same plan. */
    const makeLater = async (ks: number[]) => {
        if (!frame || !snapshot || !ks.length) return;
        let lesson = snapshot.lesson;
        if (await creditsReady()) {
            try {
                if (!lesson) lesson = newLesson('p');
                if (!(await spend.ask({ lesson, label: frame.lessonTitle || lessonLabel(snapshot.form, ''), units: unitsLater(ks) }))) return;
            } catch (e) {
                setToast((e as Error).message);
                return;
            }
        }
        const n = frame.sessions.length;
        const all = chosenOf([...pickedOf(snapshot, n), ...ks], n);
        const { picked: _before, ...rest } = snapshot;
        const snap: Snapshot = { ...rest, ...(lesson ? { lesson } : {}), ...(all.length < n ? { picked: all } : {}) };
        setSnapshot(snap);
        autoExtras.current = true;
        extrasFor.current = ks;
        const test = !!snap.form.includeTest && ks.includes(n);
        const game = (k: number) => snap.form.includeGames !== false && !!frame.sessions[k - 1].groupGame;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await buildPlan(frame, snap, false, [...ks.map((k) => 's' + k), ...ks.filter(game).map((k) => 'g' + k), ...(snap.form.includeSlides !== false ? ks.map((k) => 'p' + k) : []), ...ks.map((k) => 'r' + k), ...(test ? ['test'] : []), 'whole']);
    };

    const openExtra = async (key: string) => {
        const list = extras ? await listDecks() : [];
        const entry = list.find((x) => x.id === extras!.made[key]);
        const data = entry && (await deckData(entry.id));
        if (entry && data) downloadFile(data, entry.name);
        else setToast('That PowerPoint is no longer on this device.');
    };

    const saveNow = () => {
        const html = docRef.current ? docRef.current.innerHTML : planHtml;
        persist(html, false);
    };

    /** The visual aids of this plan, for the Pictures panel (only when the plan has learning materials). */
    const pictureSlots = useMemo(() => {
        if (!frame || !snapshot || snapshot.form.includeMaterials === false) return [];
        return frame.sessions
            .map((fs) => {
                const m = materials[fs.session - 1];
                return m ? { k: fs.session, title: m.visualAid.title, has: !!m.picture } : null;
            })
            .filter((x): x is { k: number; title: string; has: boolean } => !!x);
    }, [frame, snapshot, materials]);

    /**
     * "Check all pictures": the AI looks again at every picture in the plan (visual aids) and its PowerPoints
     * (slide photos) and keeps it, swaps in a fitting free photo, or removes it. The teacher's own pictures are
     * left alone. Works on the plan as shown (edited text is kept) and saves it.
     */
    const checkAllPictures = async () => {
        const root = docRef.current;
        if (!root || !snapshot || !frame) return;
        const ids: string[] = [];
        materials.forEach((m) => {
            if (m && m.picture && m.picture.source !== 'teacher' && m.picture.source !== 'diagram') ids.push(m.picture.id);
        });
        decks.forEach((dk) => {
            if (dk) dk.slides.forEach((sl) => sl.picture && sl.picture.source !== 'teacher' && sl.picture.source !== 'diagram' && ids.push(sl.picture.id));
            if (dk && dk.titlePicture) ids.push(dk.titlePicture.id);
        });
        if (!ids.length) {
            setToast('This plan has no pictures from the internet to check.');
            return;
        }
        const missing = ids.filter((id) => !picSrc[id]);
        const stored = missing.length ? await loadPictures(missing) : {};
        const srcOf = (id: string) => picSrc[id] || stored[id] || '';
        const needs: RecheckNeed[] = [];
        for (let i = 0; i < materials.length; i++) {
            const m = materials[i];
            if (!m || !m.picture || m.picture.source === 'teacher' || m.picture.source === 'diagram' || !srcOf(m.picture.id)) continue;
            const req = m.visualAid.picture;
            try {
                needs.push({
                    id: 'va' + (i + 1),
                    subject: (req && req.subject) || m.picture.subject || m.visualAid.title,
                    search: (req && req.search) || m.picture.subject || m.visualAid.title,
                    context: 'visual aid "' + m.visualAid.title + '"',
                    current: await shrinkForCheck(srcOf(m.picture.id)),
                });
            } catch {
                // picture cannot be read: leave it
            }
        }
        for (let i = 0; i < decks.length; i++) {
            const dk = decks[i];
            if (!dk) continue;
            const tp = dk.titlePicture;
            if (tp && srcOf(tp.id)) {
                try {
                    needs.push({
                        id: 'pt' + (i + 1),
                        subject: (dk.titlePictureSearch || tp.subject) + ' (title slide photo that makes learners curious about "' + frame.lessonTitle + '")',
                        search: dk.titlePictureSearch || tp.subject,
                        context: 'title slide',
                        current: await shrinkForCheck(srcOf(tp.id)),
                    });
                } catch {
                    // picture cannot be read: leave it
                }
            }
            for (let j = 0; j < dk.slides.length; j++) {
                const sl = dk.slides[j];
                if (!sl.picture || sl.picture.source === 'teacher' || sl.picture.source === 'diagram' || !srcOf(sl.picture.id)) continue;
                const words = sl.pictureSearch || sl.picture.subject;
                try {
                    needs.push({
                        id: 'p' + (i + 1) + '-' + j,
                        subject: words + (sl.title ? ' (for the slide "' + sl.title + '")' : ''),
                        search: words,
                        context: 'slide "' + sl.title + '"',
                        current: await shrinkForCheck(srcOf(sl.picture.id)),
                    });
                } catch {
                    // picture cannot be read: leave it
                }
            }
        }
        const lesson = { gradeLevel: snapshot.form.gradeLevel, learningArea: snapshot.form.learningArea, topic: frame.lessonTitle };
        let results;
        try {
            results = await recheckPictures(needs, lesson, new Set<string>());
        } catch (e) {
            setToast('The pictures could not be checked: ' + (e as Error).message);
            return;
        }
        const newSrc: Record<string, string> = {};
        const toRef = async (found: FoundPicture, subject: string, caption: string): Promise<PictureRef> => {
            const id = newId();
            await savePicture(id, found.dataUrl);
            newSrc[id] = found.dataUrl;
            return { id, subject, caption, source: found.source, creator: found.creator, license: found.license, link: found.link, width: found.width, height: found.height };
        };
        let kept = 0;
        let replaced = 0;
        let removed = 0;
        const nextMats = materials.slice();
        for (let i = 0; i < nextMats.length; i++) {
            const m = nextMats[i];
            const r = results['va' + (i + 1)];
            if (!m || !m.picture || !r) continue;
            const k = i + 1;
            const fig = root.querySelector('figure.pic[data-k="' + k + '"]');
            if (r.action === 'keep') {
                kept += 1;
            } else if (r.action === 'replace') {
                const pic = await toRef(r.picture, m.picture.subject, m.picture.caption);
                if (fig) fig.outerHTML = pictureFigure(pic, k, snapshot.form.language, r.picture.dataUrl);
                nextMats[i] = { ...m, picture: pic };
                replaced += 1;
            } else {
                if (fig) fig.remove();
                nextMats[i] = { ...m, picture: null };
                removed += 1;
            }
        }
        const nextDecks = decks.slice();
        for (let i = 0; i < nextDecks.length; i++) {
            const dk = nextDecks[i];
            if (!dk) continue;
            const slides = dk.slides.slice();
            let changed = false;
            let titlePicture = dk.titlePicture || null;
            const rt = results['pt' + (i + 1)];
            if (titlePicture && rt) {
                if (rt.action === 'keep') kept += 1;
                else if (rt.action === 'replace') {
                    titlePicture = await toRef(rt.picture, titlePicture.subject, '');
                    replaced += 1;
                    changed = true;
                } else {
                    titlePicture = null;
                    removed += 1;
                    changed = true;
                }
            }
            for (let j = 0; j < slides.length; j++) {
                const sl = slides[j];
                const r = results['p' + (i + 1) + '-' + j];
                if (!sl.picture || !r) continue;
                if (r.action === 'keep') {
                    kept += 1;
                } else if (r.action === 'replace') {
                    slides[j] = { ...sl, picture: await toRef(r.picture, sl.picture.subject, '') };
                    replaced += 1;
                    changed = true;
                } else {
                    slides[j] = { ...sl, picture: null };
                    removed += 1;
                    changed = true;
                }
            }
            if (changed) nextDecks[i] = { ...dk, slides, titlePicture };
        }
        setPicSrc((prev) => ({ ...prev, ...newSrc }));
        setMaterials(nextMats);
        setDecks(nextDecks);
        const shown = root.innerHTML;
        setLoadedHtml(shown);
        persist(shown, true, planData ? { ...planData, materials: nextMats, decks: nextDecks as (SlideDeck | null)[] } : planData);
        setToast('Pictures checked: ' + kept + ' kept, ' + replaced + ' replaced, ' + removed + ' removed. The plan is saved.');
    };

    /**
     * Puts the teacher's own picture (e.g., made in Canva or the Gemini app) in Visual Aid kD, or removes the picture.
     * Works on the plan as shown, so text the teacher edited is kept; the plan is saved right away.
     */
    const changePicture = async (k: number, file: File | null) => {
        const root = docRef.current;
        if (!root || !snapshot) return;
        const anchor = root.querySelector('[data-vis="' + k + '"]');
        const fig = root.querySelector('figure.pic[data-k="' + k + '"]');
        if (!anchor && !fig) {
            setToast('This plan was made before pictures could be added. Generate it again to add pictures.');
            return;
        }
        let picture: PictureRef | null = null;
        if (file) {
            const url = URL.createObjectURL(file);
            try {
                const img = await toJpeg(url);
                const m = materials[k - 1];
                const req = m && m.visualAid.picture;
                picture = {
                    id: newId(),
                    subject: (req && req.subject) || (m ? m.visualAid.title : ''),
                    caption: (req && req.caption) || (m ? m.visualAid.title : ''),
                    source: 'teacher',
                    creator: '',
                    license: '',
                    link: '',
                    width: img.width,
                    height: img.height,
                };
                if (!(await savePicture(picture.id, img.dataUrl))) setToast('This device could not keep the picture; it will be gone when the app is closed.');
                const pid = picture.id;
                setPicSrc((prev) => ({ ...prev, [pid]: img.dataUrl }));
                const html = pictureFigure(picture, k, snapshot.form.language, img.dataUrl);
                const note = root.querySelector('.pic-none[data-k="' + k + '"]');
                if (fig) fig.outerHTML = html;
                else if (note) note.outerHTML = html;
                else if (anchor) anchor.insertAdjacentHTML('afterend', html);
            } catch {
                setToast('That picture could not be opened. Use a JPG or PNG image.');
                return;
            } finally {
                URL.revokeObjectURL(url);
            }
        } else if (fig) {
            fig.remove();
        }
        const nextMats = Array.from({ length: Math.max(materials.length, k) }, (_, j) => materials[j] || null);
        const cur = nextMats[k - 1];
        if (cur) nextMats[k - 1] = { ...cur, picture };
        setMaterials(nextMats);
        // Keep the plan as it is on screen (with any edited text) instead of re-drawing it from the data.
        const shown = root.innerHTML;
        setLoadedHtml(shown);
        persist(shown, true, planData ? { ...planData, materials: nextMats } : planData);
        setToast(file ? 'Picture added to Visual Aid ' + k + 'D and saved.' : 'Picture removed from Visual Aid ' + k + 'D and saved.');
    };

    const retryFailed = () => {
        if (!frame || !snapshot) return;
        const failed = tasks.filter((t) => t.status === 'error').map((t) => t.key);
        if (failed.length) void makeParts(false, failed);
    };

    /** Makes parts of the open plan (again). With credits: included for 24 hours after the purchase; after that, its price is asked first. */
    const makeParts = async (fresh: boolean, parts: string[]) => {
        if (!frame || !snapshot) return;
        let snap = snapshot;
        if (await creditsReady()) {
            if (!snap.lesson) {
                // A plan from before credits.
                snap = { ...snap, lesson: newLesson('p') };
                setSnapshot(snap);
            }
            try {
                if (!(await spend.ask({ lesson: snap.lesson!, label: frame.lessonTitle || lessonLabel(snap.form, ''), units: unitsOfParts(parts, snap.form) }))) return;
            } catch (e) {
                setToast((e as Error).message);
                return;
            }
        }
        await buildPlan(frame, snap, fresh, parts);
    };

    const regeneratePart = (key: string) => {
        if (!frame || !snapshot) return;
        // A session made again gets a new PowerPoint too, so it keeps following it.
        const k = key.slice(1);
        const parts = [key];
        if (/^s\d+$/.test(key) && snapshot.form.includeSlides !== false) parts.push('p' + k);
        const fsk = frame.sessions[Number(k) - 1];
        if (/^s\d+$/.test(key) && snapshot.form.includeGames !== false && fsk && fsk.groupGame) parts.push('g' + k);
        // Anything made again is checked again with the rest of its session.
        if (/^[spdg]\d+$/.test(key)) parts.push('r' + k);
        void makeParts(true, parts);
    };

    /** The PowerPoints of this plan, for the PowerPoint panel. */
    const slideSlots: SlideSlot[] = useMemo(() => {
        if (!frame || !snapshot || !planData) return [];
        const making = tasks.filter((t) => /^p\d+$/.test(t.key) && (t.status === 'running' || t.status === 'pending')).map((t) => Number(t.key.slice(1)));
        if (snapshot.form.includeSlides === false && !decks.some(Boolean) && !making.length) return [];
        return frame.sessions.map((fs) => {
            const k = fs.session;
            const dk = decks[k - 1];
            if (dk) return { k, focus: fs.focus, status: 'ready' as const, count: deckSlideCount(planData, k) };
            if (making.includes(k)) return { k, focus: fs.focus, status: 'making' as const, count: 0 };
            return { k, focus: fs.focus, status: dk === null ? ('failed' as const) : ('none' as const), count: 0 };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [frame, snapshot, decks, tasks, sessions, materials, assessment, ptasks]);

    /** The group activities of this plan, for the Group play panel. */
    const gameSlots: GameSlot[] = useMemo(() => {
        if (!frame) return [];
        const making = tasks.filter((t) => /^g\d+$/.test(t.key) && (t.status === 'running' || t.status === 'pending')).map((t) => Number(t.key.slice(1)));
        return frame.sessions
            .filter((fs) => fs.groupGame || games[fs.session - 1])
            .map((fs) => {
                const g = games[fs.session - 1];
                const status: GameSlot['status'] = g ? 'ready' : making.includes(fs.session) || (g === undefined && stage === 'building') ? 'making' : 'failed';
                return { k: fs.session, focus: fs.focus, game: g, status, results: g ? gameResults[g.id] : undefined };
            });
    }, [frame, games, gameResults, tasks, stage]);

    // Results from Classroom Quiz for a group activity of the open plan: into the Reflections, and saved.
    const saveAfterResults = useRef(false);
    useEffect(() => {
        const on = (e: Event) => {
            const d = (e as CustomEvent<{ gameId: string; results: GameResults }>).detail;
            if (!games.some((g) => g && g.id === d.gameId)) return;
            (e as CustomEvent & { handled?: boolean }).handled = true;
            setGameResults((prev) => ({ ...prev, [d.gameId]: d.results }));
            setLoadedHtml(null);
            saveAfterResults.current = true;
            setToast('Classroom Quiz results added to the Reflections.');
        };
        window.addEventListener(RESULTS_EVENT, on);
        return () => window.removeEventListener(RESULTS_EVENT, on);
    }, [games]);
    useEffect(() => {
        if (!saveAfterResults.current || !planData || stage !== 'done') return;
        saveAfterResults.current = false;
        persist(planHtml, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gameResults, planHtml, games]);

    /**
     * The expected answers to an activity's report-out questions, when it has none yet (activities made before the app
     * asked for them, or an AI answer that left them out). Kept to the first 2 questions. Never throws: on failure the
     * activity stays as it was.
     */

    /** A grid, graph or map drawn as a saved picture (marked as drawn by the current map code). */
    const drawGridPicture = async (g: DiagramSpec): Promise<PictureRef | null> => {
        try {
            const img = await diagramPng(g);
            const id = newId();
            await savePicture(id, img.dataUrl);
            setPicSrc((prev) => ({ ...prev, [id]: img.dataUrl }));
            return { id, subject: g.title, caption: g.title, source: 'diagram', creator: '', license: GRID_DRAWING, link: '', width: img.width, height: img.height };
        } catch {
            return null;
        }
    };

    // Maps and plotting grids drawn by an older version of the app (e.g. the first, hand-drawn Philippine map) are
    // drawn again with the current map when the plan is open, and the plan is saved: the activity sheet's empty grid,
    // its answer key, and a visual aid that is a latitude/longitude map.
    const redrawing = useRef(false);
    useEffect(() => {
        if (redrawing.current || stage !== 'done') return;
        const stale = (ref: PictureRef | null | undefined) => !ref || ref.license !== GRID_DRAWING;
        const todo = materials
            .map((m, i) => {
                if (!m) return null;
                const as = m.activitySheet;
                const grid = !!as.answerGrid && stale(as.answerGridPicture);
                const key = !!as.answerGridKey && stale(as.answerGridKeyPicture);
                const vd = m.visualAid.diagram;
                const va = !!vd && isPhilippineGrid(vd) && !!m.picture && m.picture.source === 'diagram' && stale(m.picture);
                return grid || key || va ? { i, grid, key, va } : null;
            })
            .filter((x): x is { i: number; grid: boolean; key: boolean; va: boolean } => x !== null);
        if (!todo.length) return;
        redrawing.current = true;
        (async () => {
            const fresh: Record<number, { grid?: PictureRef; key?: PictureRef; va?: PictureRef }> = {};
            for (const t of todo) {
                const m = materials[t.i]!;
                const f: { grid?: PictureRef; key?: PictureRef; va?: PictureRef } = {};
                if (t.grid) f.grid = (await drawGridPicture(m.activitySheet.answerGrid!)) || undefined;
                if (t.key) f.key = (await drawGridPicture(m.activitySheet.answerGridKey!)) || undefined;
                if (t.va) {
                    const r = await drawGridPicture(m.visualAid.diagram!);
                    if (r) f.va = { ...m.picture!, id: r.id, width: r.width, height: r.height, license: GRID_DRAWING };
                }
                if (f.grid || f.key || f.va) fresh[t.i] = f;
            }
            if (Object.keys(fresh).length) {
                setMaterials((prev) =>
                    prev.map((m, i) => {
                        const f = fresh[i];
                        if (!m || !f) return m;
                        return {
                            ...m,
                            picture: f.va || m.picture,
                            activitySheet: { ...m.activitySheet, answerGridPicture: f.grid || m.activitySheet.answerGridPicture, answerGridKeyPicture: f.key || m.activitySheet.answerGridKeyPicture },
                        };
                    }),
                );
                saveAfterResults.current = true;
            }
            redrawing.current = false;
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [materials, stage]);

    /** What the final check of each session found and corrected (sessions checked so far). */
    const checkSlots: CheckSlot[] = useMemo(() => {
        if (!frame) return [];
        return frame.sessions
            .map((fs) => {
                const sp = sessions[fs.session - 1];
                return sp && sp.review ? { k: fs.session, focus: fs.focus, ...sp.review } : null;
            })
            .filter((x): x is CheckSlot => x !== null);
    }, [frame, sessions]);

    /** Builds session k's PowerPoint (.pptx) on this device and downloads it. */
    const downloadSlides = async (k: number) => {
        if (!planData) return;
        try {
            const ids = deckPictureIds(planData, k).filter((id) => !picSrc[id]);
            const pics = ids.length ? { ...picSrc, ...(await loadPictures(ids)) } : picSrc;
            const count = await downloadDeck(planData, k, pics, planId || '');
            setToast(count ? 'PowerPoint for Session ' + k + ' downloaded (' + count + ' slides).' : 'Session ' + k + ' has no PowerPoint yet.');
        } catch (e) {
            console.error('PowerPoint', e);
            setToast('Could not create the PowerPoint. Please try again.');
        }
    };

    const openSaved = (p: SavedPlan) => {
        setShowSaved(false);
        setPlanId(p.id);
        autoExtras.current = false;
        // What is still being made for this plan keeps showing.
        extrasOf.current = p.id;
        setExtraNow(extraLive.current[p.id] || {});
        // A PowerPoint or materials made while their session was still missing are not "ready": they follow nothing.
        const missing = p.data ? pickedOf(p.data, p.data.frame.sessions.length).filter((k) => !p.data!.sessions[k - 1] || !p.data!.sessions[k - 1]!.flow.length) : [];
        const ex = (p.data && p.data.extras) || null;
        setExtras(ex && missing.length ? { ...ex, made: Object.fromEntries(Object.entries(ex.made).filter(([key]) => !missing.includes(Number(key.slice(3))))) } : ex);
        setLoadedHtml(withLetterhead(p.html, { region: form.region, division: form.division, hideSeal: form.hideSeal }));
        autoSaved.current = true;
        if (p.data) {
            setSnapshot({ form: p.data.form, bow: p.data.bow, refIds: p.data.refIds, refTitles: p.data.refTitles, ...(p.data.lesson ? { lesson: p.data.lesson } : {}), ...(p.data.picked ? { picked: p.data.picked } : {}) });
            setFrame(p.data.frame);
            setMaterials(p.data.materials || []);
            setSessions(p.data.sessions);
            setAssessment(p.data.assessment);
            setPtasks(p.data.ptasks || null);
            setDecks(p.data.decks || []);
            setDiffs(p.data.diffs || []);
            setGames(p.data.games || []);
            setGameResults(p.data.gameResults || {});
            // Plans made before the few-questions rule show their tidied questions (the page is made again from the data).
            if (tidyPlan(p.data) !== p.data) setLoadedHtml(null);
            // labeling tasks from before 1.0.34 are redrawn with large clues under the picture
            const oldGames = p.data.games || [];
            const oldMats = p.data.materials || [];
            void (async () => {
                const up = await Promise.all(oldGames.map((g, i) => (g ? upgradeDiagramItems(g, oldMats[i] || null).catch(() => null) : Promise.resolve(null))));
                // Activities made before the app added the map tasks itself get them now (Activity Sheet C's points).
                const filp = !!p.data && p.data.form.language === 'Filipino';
                const maps = oldGames.map((g, i) => {
                    const base = up[i] || g;
                    return base ? upgradeMapTasks(base, oldMats[i] || null, filp) : null;
                });
                // Report-out questions get their expected answers (for the plan, the answer key and the slides).
                const pd = p.data!;
                const answered = await Promise.all(
                    oldGames.map((g, i) => {
                        const base = maps[i] || up[i] || g;
                        return base ? withReportAnswers(base, { topic: pd.frame.lessonTitle, gradeLevel: pd.form.gradeLevel, learningArea: pd.form.learningArea, language: pd.form.language }) : Promise.resolve(null);
                    }),
                );
                if (answered.some(Boolean)) {
                    setGames((prev) => prev.map((g, i) => (g && answered[i] && answered[i]!.id === g.id ? answered[i]! : g)));
                    setLoadedHtml(null);
                    saveAfterResults.current = true;
                    if (!up.some(Boolean) && !maps.some(Boolean)) {
                        setToast('The report-out questions now have their expected answers (in the plan, the answer key and the PowerPoint).');
                        return;
                    }
                }
                if (!up.some(Boolean) && !maps.some(Boolean)) return;
                setGames((prev) => prev.map((g, i) => (g && (maps[i] || up[i]) && (maps[i] || up[i])!.id === g.id ? (answered[i] || maps[i] || up[i])! : g)));
                setLoadedHtml(null);
                saveAfterResults.current = true;
                setToast(
                    maps.some(Boolean)
                        ? 'Map tasks were added to the group activity (' + maps.map((x, i) => (x ? 'Session ' + (i + 1) : '')).filter(Boolean).join(', ') + '). Send it to Classroom Quiz again to update it there.'
                        : 'The labeling task was redrawn: the clues are now large, under the picture. Send it to Classroom Quiz again to update it there.',
                );
            })();
            const n = p.data.frame.sessions.length;
            const hasPt = !!(p.data.ptasks && p.data.ptasks.length);
            const mine = pickedOf(p.data, n);
            const test = p.data.form.includeTest && mine.includes(n);
            const keys = [
                ...mine.map((k) => 's' + k),
                ...mine.filter((k) => p.data!.frame.sessions[k - 1].groupGame).map((k) => 'g' + k),
                ...(p.data.decks && p.data.decks.some(Boolean) ? mine.map((k) => 'p' + k) : []),
                // Plans saved before the final check existed can run it (Final check n in "Not satisfied with a part?").
                ...mine.map((k) => 'r' + k),
                ...(hasPt ? ['pt'] : []),
                ...(test ? ['test'] : []),
                'whole',
            ];
            // Parts that are not in the plan are shown as failed, with their reason, so they can be tried again.
            const why = p.data.failed || {};
            const lost = (k: string) => (/^s\d+$/.test(k) && missing.includes(Number(k.slice(1))) ? why[k] || 'This session was not written. Tap "Retry failed parts".' : missing.length && (k === 'whole' || (/^r\d+$/.test(k) && missing.includes(Number(k.slice(1))))) ? 'This check waits for the session.' : k === 'test' && !p.data!.assessment ? why[k] || 'The test was not written.' : '');
            setTasks(keys.map((k) => (lost(k) ? { key: k, label: taskLabel(k), status: 'error' as TaskStatus, error: lost(k) } : { key: k, label: taskLabel(k), status: 'done' as TaskStatus })));
        } else {
            setSnapshot(null);
            setFrame(null);
            setTasks([]);
        }
        setStage('done');
        window.scrollTo({ top: 0 });
    };

    // A plan picked in the Lesson Plans app opens here.
    const openedRequest = useRef(0);
    useEffect(() => {
        if (!openRequest || openRequest.n === openedRequest.current) return;
        openedRequest.current = openRequest.n;
        if (stage === 'framing' || stage === 'building') {
            setToast('MugnAi is still making a plan. Open the other one from Saved plans when it is done.');
            return;
        }
        const p = loadPlans().find((x) => x.id === openRequest.id);
        if (p) openSaved(p);
        else setToast('That plan is no longer saved on this device.');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openRequest]);

    // A plan deleted in the Lesson Plans app: the list is read again, and the open plan, if it was that one, is
    // saved as a new plan next time.
    useEffect(() => {
        if (!plansVersion) return;
        const list = loadPlans();
        setPlans(list);
        if (planId && !list.some((p) => p.id === planId)) setPlanId('');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [plansVersion]);

    const removeSaved = (id: string) => {
        setPlans(deletePlan(id));
        if (id === planId) setPlanId('');
    };

    const showPlan = stage === 'building' || stage === 'done';

    return (
        <Page active={active}>
            <header className="no-print pane pg-top" data-top="">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 py-2.5 pl-2 pr-3 sm:gap-3 sm:px-4">
                    <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                        {onHome && (
                            <button
                                type="button"
                                onClick={onHome}
                                aria-label={backLabel === 'Home' ? 'Home' : 'Back to ' + backLabel}
                                title={backLabel === 'Home' ? 'Home' : 'Back to ' + backLabel}
                                className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg pl-1 pr-1.5 text-sm font-medium text-stone-800 hover:text-navy sm:pr-2.5"
                            >
                                <ChevronLeft className="h-5 w-5" />
                                <span className="hidden sm:inline">{backLabel}</span>
                            </button>
                        )}
                        <button type="button" className="flex min-w-0 items-center gap-2.5 text-left" onClick={() => {
                                if (stage !== 'framing' && stage !== 'building') setStage('form');
                            }}>
                            <PageIcon id="mugnai" />
                            <span className="min-w-0">
                                <span className="pg-name block truncate leading-tight">MugnAi</span>
                                <span className="block truncate text-[13px] text-stone-600">ILAW Lesson Plan Generator · DO 016, s. 2026</span>
                            </span>
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowSaved(true)}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-400/60 px-3 py-1.5 text-sm font-medium hover:border-navy"
                    >
                        <History className="h-4 w-4" /> <span className="hidden sm:inline">Saved plans</span><span className="sm:hidden">Saved</span>{plans.length ? ' (' + plans.length + ')' : ''}
                    </button>
                </div>
            </header>

            <main className="mx-auto max-w-5xl px-4 pb-16 pt-5">
                {stage === 'form' && (
                    <div className="no-print pane mb-5 rounded-3xl p-5 sm:p-7">
                        <h1 className="text-2xl font-bold text-navy sm:text-3xl">Plan a lesson in the ILAW format</h1>
                        <p className="mt-1 max-w-3xl text-[15px] text-stone-600">
                            Intentions, Learning Experience, Assessing Learning, and Ways Forward &mdash; scoped to your Budget of Work and built only from the materials you
                            actually have. You review the objectives; the generator drafts the rest.
                        </p>
                    </div>
                )}

                {stage === 'form' && (
                    <FormView
                        form={form}
                        setForm={setForm}
                        bow={bow}
                        bowSaved={bowSaved}
                        setBow={setBow}
                        onBowSelect={onBowSelect}
                        weekMatch={weekMatch}
                        onApplyWeekMatch={applyWeekMatch}
                        bowFocus={bowFocus}
                        pacing={pacingViews}
                        onPaceDays={setPaceDays}
                        onReestimate={reestimatePace}
                        onDaysPerWeek={setDaysPerWeek}
                        forWeek={!!bowCtx.schedule && !!form.week.trim() && !compMode}
                        planner={planner}
                        plannerActions={plannerActions}
                        sessionLock={sessionLock}
                        bowLibrary={bowLibrary}
                        stdStatus={stdStatus}
                        allottedDays={bowCtx.allottedDays}
                        sessionCount={sessionCount}
                        pick={chosenOf(pick, sessionCount)}
                        onPick={setPick}
                        testMinutes={testMinutes}
                        onGenerate={() => generate(false)}
                        busy={false}
                        error={formError}
                        references={{ list: refs, status: refStatus, error: refError, onAdd: addRefs, onUpdate: updateRef, onRemove: removeRef, library: refLibrary }}
                        hasPlan={!!(frame || loadedHtml)}
                        onViewPlan={() => setStage(frame && !tasks.length && snapshot ? 'review' : 'done')}
                    />
                )}

                {stage === 'framing' && (
                    <div className="no-print pane flex flex-col items-center gap-3 rounded-3xl px-6 py-16 text-center">
                        <Spinner className="!h-8 !w-8 text-amber-500" />
                        <p className="text-lg font-semibold text-navy">Drafting the Intentions...</p>
                        <p className="max-w-md text-sm text-stone-600">
                            Unpacking the competency into session objectives and checking the scope against your Budget of Work. This usually takes 10-30 seconds.
                        </p>
                    </div>
                )}

                {stage === 'review' && frame && snapshot && (
                    <ReviewPanel
                        frame={frame}
                        picked={pickedOf(snapshot, frame.sessions.length)}
                        onBack={() => setStage('form')}
                        onRegenerate={() => generate(true)}
                        onBuild={(f) => buildPlan(f, snapshot, false)}
                    />
                )}

                {showPlan && (
                    <PlanView
                        html={planHtml}
                        hasMaterials={materials.some(Boolean)}
                        docRef={docRef}
                        title={title}
                        building={stage === 'building'}
                        tasks={tasks}
                        speed={!accountsOn() || cachedAccount()?.is_admin ? speed : null}
                        strategyNotes={sessions
                            .map((sp, j) => ({ session: j + 1, names: sp && sp.strategyGaps ? gapNames(sp.strategyGaps) : [] }))
                            .filter((x) => x.names.length)}
                        canRegenerate={!!(frame && snapshot)}
                        onBack={() => setStage('form')}
                        onSave={saveNow}
                        onRetryFailed={retryFailed}
                        onRegenerate={regeneratePart}
                        notify={setToast}
                        pictures={picSrc}
                        pictureSlots={pictureSlots}
                        onChangePicture={changePicture}
                        onCheckPictures={checkAllPictures}
                        laterSessions={laterSessions}
                        unitsLater={unitsLater}
                        onMakeLater={(ks) => void makeLater(ks)}
                        extraSlots={extraSlots}
                        extraSet={extras ? extras.imSet : ''}
                        onOpenExtra={(key) => void openExtra(key)}
                        onMakeExtras={(keys) => void retryExtras(keys)}
                        slideSlots={slideSlots}
                        onDownloadSlides={downloadSlides}
                        onMakeSlides={(k) => regeneratePart('p' + k)}
                        checkSlots={checkSlots}
                        onCheckSession={(k) => regeneratePart('r' + k)}
                        gameSlots={gameSlots}
                        onRemakeGame={(k) => regeneratePart('g' + k)}
                        onGameResults={receiveResults}
                    />
                )}
            </main>

            {spend.dialog}
            {showSaved && <SavedDrawer plans={plans} onOpen={openSaved} onDelete={removeSaved} onClose={() => setShowSaved(false)} />}

            {toast && (
                <div role="status" className="no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm text-white shadow-lg">
                    {toast}
                </div>
            )}
        </Page>
    );
}
