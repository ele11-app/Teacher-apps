import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { BookOpen, Check, ChevronLeft, FileText, Presentation, RotateCcw, Save, ShieldCheck, Upload, Users } from 'lucide-react';
import type { BuildTask } from '../types';
import { PAPERS } from '../lib/exportDoc';
import { downloadDocx } from '../lib/docxExport';
import { downloadIms, findIms } from '../lib/ims';
import type { ImItem } from '../lib/ims';
import { drawMath } from '../lib/mathDraw';
import { hydratePictures } from '../lib/pictures';
import type { PaperKey } from '../lib/exportDoc';
import { Notice, Spinner } from './ui';
import ImsPanel from './ImsPanel';
import PicturesPanel from './PicturesPanel';
import type { PictureSlot } from './PicturesPanel';
import SlidesPanel from './SlidesPanel';
import ExtrasPanel from './ExtrasPanel';
import type { ExtraSlot } from './ExtrasPanel';
import ChecksPanel from './ChecksPanel';
import { duration, money } from '../lib/speed';
import type { SpeedReport } from '../lib/speed';
import GamePanel from './GamePanel';
import LaterPanel from './LaterPanel';
import type { Unit } from '../lib/credits';
import type { GameSlot } from './GamePanel';
import type { CheckSlot } from './ChecksPanel';
import type { SlideSlot } from './SlidesPanel';

interface Props {
    html: string;
    hasMaterials: boolean;
    docRef: RefObject<HTMLDivElement | null>;
    title: string;
    building: boolean;
    tasks: BuildTask[];
    /** How long the last plan took and where the time went. */
    speed?: SpeedReport | null;
    /** Sessions where some of the teacher's chosen strategies are still not fully built (after asking the AI again). */
    strategyNotes?: { session: number; names: string[] }[];
    canRegenerate: boolean;
    onBack: () => void;
    onSave: () => void;
    onRetryFailed: () => void;
    onRegenerate: (key: string) => void;
    notify: (msg: string) => void;
    /** Sessions planned but not written yet. */
    laterSessions: { session: number; focus: string }[];
    unitsLater: (sessions: number[]) => Unit[];
    onMakeLater: (sessions: number[]) => void;
    /** Images of the visual aids already in memory (id -> data); others are read from the device's picture store. */
    pictures: Record<string, string>;
    /** Visual aids that can get the teacher's own picture. */
    pictureSlots: PictureSlot[];
    onChangePicture: (k: number, file: File | null) => Promise<void>;
    onCheckPictures: () => Promise<void>;
    /** The PowerPoints and materials asked for together with this plan. */
    extraSlots: ExtraSlot[];
    extraSet: string;
    onOpenExtra: (key: string) => void;
    onMakeExtras: (keys: string[]) => void;
    /** Each session's PowerPoint. */
    slideSlots: SlideSlot[];
    onDownloadSlides: (k: number) => Promise<void>;
    onMakeSlides: (k: number) => void;
    /** What the final check of each session corrected. */
    checkSlots: CheckSlot[];
    onCheckSession: (k: number) => void;
    /** Each session's interactive group activity on phones (Classroom Quiz). */
    gameSlots: GameSlot[];
    onRemakeGame: (k: number) => void;
    onGameResults: (text: string) => string;
}

/** The three files a teacher takes from a plan: big tiles, one row. */
const tile =
    'flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-1.5 py-2.5 text-center shadow-sm transition hover:border-amber-400 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50';
const tileOn = ' !border-amber-500 !bg-amber-50 ring-1 ring-amber-400';
const small =
    'inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 shadow-sm transition hover:border-amber-400 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50';

type Panel = '' | 'slides' | 'ims' | 'pics' | 'checks' | 'games';

export default function PlanView(props: Props) {
    const { docRef, html } = props;
    const [paper, setPaper] = useState<PaperKey>(() => {
        try {
            const p = localStorage.getItem('ilaw.paper');
            return p && p in PAPERS ? (p as PaperKey) : 'a4';
        } catch {
            return 'a4';
        }
    });
    const [part, setPart] = useState('');
    const [confirmPart, setConfirmPart] = useState(false);
    const [wordBusy, setWordBusy] = useState(false);
    const [panel, setPanel] = useState<Panel>('');
    const [ims, setIms] = useState<ImItem[]>([]);

    useEffect(() => {
        if (!docRef.current) return;
        docRef.current.innerHTML = html;
        // Saved plans keep only picture ids: put the images back.
        hydratePictures(docRef.current, props.pictures);
        void drawMath(docRef.current);
        setIms(findIms(docRef.current));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [html, docRef]);

    useEffect(() => {
        try {
            localStorage.setItem('ilaw.paper', paper);
        } catch {
            // ignore
        }
    }, [paper]);

    const failed = props.tasks.filter((t) => t.status === 'error');
    const done = props.tasks.filter((t) => t.status === 'done').length;
    const toggle = (p: Panel) => setPanel((v) => (v === p ? '' : p));

    const doWord = async () => {
        if (!docRef.current || wordBusy) return;
        setWordBusy(true);
        try {
            await downloadDocx(docRef.current, props.title, paper);
        } catch {
            props.notify('Could not create the Word file. Please try again.');
        } finally {
            setWordBusy(false);
        }
    };

    const getIms = async (items: ImItem[], name: string) => {
        if (!docRef.current) return;
        try {
            await downloadIms(docRef.current, items, props.title + ' - ' + name, paper);
        } catch {
            props.notify('Could not create the Word file. Please try again.');
        }
    };

    const has = (kind: 'ppt' | 'ims') => props.extraSlots.some((x) => x.kind === kind);
    const tiles = 1 + (props.slideSlots.length ? 1 : 0) + (ims.length ? 1 : 0) + (props.gameSlots.length ? 1 : 0);

    /** What is being made, or what failed and can be tried again. Failed parts come first on the page: nothing else can follow them. */
    const progress = (props.building || failed.length > 0) && props.tasks.length > 0 && (
                <div className="no-print pane rounded-3xl p-5">
                    <div className="mb-2 flex items-center justify-between text-sm">
                        <span className="font-semibold text-navy">
                            {props.building ? 'Building your lesson plan...' : 'Some parts could not be generated'}
                        </span>
                        <span className="text-stone-500">
                            {done} / {props.tasks.length}
                        </span>
                    </div>
                    <div className="mb-3 h-2 overflow-hidden rounded-full bg-stone-100">
                        <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: Math.round((done / props.tasks.length) * 100) + '%' }} />
                    </div>
                    <ul className="flex flex-wrap gap-2 text-xs">
                        {props.tasks.map((t) => (
                            <li
                                key={t.key}
                                title={t.error || ''}
                                className={
                                    'flex items-center gap-1 rounded-full border px-2.5 py-1 ' +
                                    (t.status === 'done'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                        : t.status === 'error'
                                            ? 'border-red-200 bg-red-50 text-red-800'
                                            : t.status === 'running'
                                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                                : 'border-stone-200 bg-stone-50 text-stone-500')
                                }
                            >
                                {t.status === 'running' && <Spinner className="!h-3 !w-3" />}
                                {t.status === 'done' && <Check className="h-3 w-3" />}
                                {t.label}
                            </li>
                        ))}
                    </ul>
                    {props.building && props.tasks.some((t) => t.status === 'running' && t.note) && (
                        <ul className="mt-3 space-y-0.5 text-xs text-stone-600" aria-label="Now working on">
                            {props.tasks
                                .filter((t) => t.status === 'running' && t.note)
                                .map((t) => (
                                    <li key={t.key}>
                                        <b className="text-stone-800">{t.label}:</b> {t.note}
                                    </li>
                                ))}
                        </ul>
                    )}
                    {failed.length > 0 && !props.building && (
                        <div className="mt-3 space-y-2">
                            {/* Each different reason, e.g. one key's daily limit and another part's problem. */}
                            {Array.from(new Set(failed.map((t) => (/waits for/.test(t.error || '') ? '' : t.label + ': ') + (t.error || 'A part failed to generate.'))))
                                .slice(0, 4)
                                .map((msg) => (
                                    <Notice key={msg} tone="error">
                                        {msg}
                                    </Notice>
                                ))}
                            <button type="button" className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white" onClick={props.onRetryFailed}>
                                Retry failed parts
                            </button>
                        </div>
                    )}
                </div>
    );

    return (
        <div className="space-y-4">
            {!props.building && progress}
            <div className="no-print pg-dock pg-dock-top">
                <div className="flex items-center justify-between gap-2">
                    <button type="button" className={small} disabled={props.building} onClick={props.onBack}>
                        <ChevronLeft className="h-4 w-4" /> Settings
                    </button>
                    <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-navy/90 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={props.building}
                        onClick={props.onSave}
                    >
                        <Save className="h-4 w-4" /> Save
                    </button>
                </div>

                <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(' + tiles + ', minmax(0, 1fr))' }}>
                    <button type="button" className={tile} disabled={props.building || wordBusy} onClick={doWord}>
                        {wordBusy ? <Spinner className="!h-5 !w-5" /> : <FileText className="h-5 w-5 text-navy" />}
                        <span className="text-sm font-semibold leading-tight text-stone-800">Lesson Plan</span>
                        <span className="text-[11px] leading-tight text-stone-500">Word (.docx)</span>
                    </button>
                    {props.slideSlots.length > 0 && (
                        <button type="button" className={tile + (panel === 'slides' ? tileOn : '')} onClick={() => toggle('slides')} aria-pressed={panel === 'slides'}>
                            <Presentation className="h-5 w-5 text-navy" />
                            <span className="text-sm font-semibold leading-tight text-stone-800">PowerPoint</span>
                            <span className="text-[11px] leading-tight text-stone-500">Each session</span>
                        </button>
                    )}
                    {ims.length > 0 && (
                        <button type="button" className={tile + (panel === 'ims' ? tileOn : '')} onClick={() => toggle('ims')} aria-pressed={panel === 'ims'}>
                            <BookOpen className="h-5 w-5 text-navy" />
                            <span className="text-sm font-semibold leading-tight text-stone-800">{props.hasMaterials ? 'IMs' : 'Test'}</span>
                            <span className="text-[11px] leading-tight text-stone-500">For learners</span>
                        </button>
                    )}
                    {props.gameSlots.length > 0 && (
                        <button type="button" className={tile + (panel === 'games' ? tileOn : '')} onClick={() => toggle('games')} aria-pressed={panel === 'games'}>
                            <Users className="h-5 w-5 text-navy" />
                            <span className="text-sm font-semibold leading-tight text-stone-800">Group play</span>
                            <span className="text-[11px] leading-tight text-stone-500">Classroom Quiz</span>
                        </button>
                    )}
                </div>

                {!props.building && props.laterSessions.length > 0 && <LaterPanel sessions={props.laterSessions} units={props.unitsLater} onMake={props.onMakeLater} />}

                {props.extraSlots.length > 0 && <ExtrasPanel slots={props.extraSlots} building={props.building} imSet={props.extraSet} onOpen={props.onOpenExtra} onMake={props.onMakeExtras} />}

                {!props.building && !props.slideSlots.length && !props.hasMaterials && (
                    <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
                        <p className="text-sm font-semibold text-navy">Next, from this lesson plan:</p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                            {!has('ppt') && <a href="#/panindutai/create" onClick={props.onSave} className="flex items-center justify-center gap-1.5 rounded-lg bg-navy px-2 py-2.5 text-center text-sm font-semibold text-white">
                                <Presentation className="h-4 w-4 shrink-0" /> Make PowerPoint
                            </a>}
                            {!has('ims') && <a href="#/ims" onClick={props.onSave} className="flex items-center justify-center gap-1.5 rounded-lg bg-navy px-2 py-2.5 text-center text-sm font-semibold text-white">
                                <BookOpen className="h-4 w-4 shrink-0" /> Make IMs
                            </a>}
                            <a href="#/activities" onClick={props.onSave} className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2 py-2.5 text-center text-sm font-semibold text-navy">
                                <Users className="h-4 w-4 shrink-0" /> Group activity on phones (needs Classroom Quiz)
                            </a>
                        </div>
                    </div>
                )}

                <div className="mt-2 grid grid-cols-2 gap-2">
                    {props.pictureSlots.length > 0 && (
                        <button
                            type="button"
                            className={small + ' justify-center' + (panel === 'pics' ? ' !border-amber-500 !bg-amber-100' : '')}
                            disabled={props.building}
                            onClick={() => toggle('pics')}
                            aria-pressed={panel === 'pics'}
                        >
                            <Upload className="h-4 w-4" /> Pictures
                        </button>
                    )}
                    {props.checkSlots.length > 0 && (
                        <button
                            type="button"
                            className={small + ' justify-center' + (panel === 'checks' ? ' !border-amber-500 !bg-amber-100' : '')}
                            disabled={props.building}
                            onClick={() => toggle('checks')}
                            aria-pressed={panel === 'checks'}
                        >
                            <ShieldCheck className="h-4 w-4" /> Final check
                        </button>
                    )}
                    <label
                        className={
                            'flex min-w-0 items-center rounded-lg border border-stone-300 bg-white text-sm shadow-sm focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-200' +
                            ((props.pictureSlots.length ? 1 : 0) + (props.checkSlots.length ? 1 : 0) === 1 ? '' : ' col-span-2')
                        }
                    >
                        <span className="shrink-0 pl-3 text-stone-500">Paper</span>
                        <select
                            className="min-w-0 flex-1 cursor-pointer bg-transparent py-2 pl-2 pr-1 text-sm font-medium text-stone-800 outline-none"
                            value={paper}
                            onChange={(e) => setPaper(e.target.value as PaperKey)}
                            aria-label="Paper size"
                        >
                            {(Object.keys(PAPERS) as PaperKey[]).map((k) => (
                                <option key={k} value={k}>
                                    {PAPERS[k].label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                {panel === 'pics' && !props.building && <PicturesPanel slots={props.pictureSlots} disabled={props.building} onChange={props.onChangePicture} onCheckAll={props.onCheckPictures} />}

                {panel === 'slides' && <SlidesPanel slots={props.slideSlots} disabled={props.building} onDownload={props.onDownloadSlides} onMake={props.onMakeSlides} />}

                {panel === 'ims' && <ImsPanel items={ims} disabled={props.building} paperLabel={PAPERS[paper].label} onDownload={getIms} />}

                {panel === 'games' && (
                    <div className="mt-3">
                        <GamePanel
                            slots={props.gameSlots}
                            lessonTitle={props.title}
                            building={props.building}
                            onRemake={props.onRemakeGame}
                            onResults={props.onGameResults}
                            notify={props.notify}
                        />
                    </div>
                )}

                {panel === 'checks' && !props.building && <ChecksPanel slots={props.checkSlots} disabled={props.building} onCheck={props.onCheckSession} />}

                {!props.building && props.speed && props.speed.requests > 0 && (
                    // Opened by itself when a part failed, so the reason (which AI, what happened) is in view.
                    <details open={failed.length > 0} className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
                        <summary className="cursor-pointer font-semibold text-stone-800">
                            Made in {duration(props.speed.intentionsMs + props.speed.buildMs)}
                            {props.speed.intentionsMs ? ' (intentions ' + duration(props.speed.intentionsMs) + ', sessions and test ' + duration(props.speed.buildMs) + ')' : ''} · Speed report
                        </summary>
                        <ul className="mt-1.5 space-y-0.5">
                            <li>
                                {props.speed.requests} AI requests; an answer took {duration(props.speed.avgMs)} on average.
                            </li>
                            <li>Waited {duration(props.speed.waitedMs)} in all for the AI to be free again.</li>
                            {props.speed.inTok + props.speed.outTok > 0 && (
                                <li>
                                    Tokens: {props.speed.inTok.toLocaleString('en-US')} read, {props.speed.outTok.toLocaleString('en-US')} written.
                                    {props.speed.claudeUsd > 0 ? ' Claude cost: ' + money(props.speed.claudeUsd) + '.' : ''}
                                    {props.speed.geminiUsd
                                        ? props.speed.geminiPaid
                                            ? ' Gemini cost: ' + money(props.speed.geminiUsd) + '.'
                                            : ' Gemini: free on a free key; ' + money(props.speed.geminiUsd) + ' on a paid key.'
                                        : ''}
                                </li>
                            )}
                            {props.speed.models.length > 0 && (
                                <li>
                                    Answered by: {props.speed.models.map((m) => m.model + ' ' + m.count + '× (' + duration(m.avgMs) + ' each)').join(', ')}
                                </li>
                            )}
                            {props.speed.busy + props.speed.slow + props.speed.limit > 0 && (
                                <li>
                                    Not answered: {props.speed.busy} busy, {props.speed.slow} too slow, {props.speed.limit} at a free limit (ILAW then used another model).
                                </li>
                            )}
                            {props.speed.errors.length > 0 && (
                                <li>
                                    Errors: {props.speed.errors.slice(0, 4).map((e) => e.model + ' ' + e.count + '× (' + e.detail + ')').join(', ')}
                                </li>
                            )}
                        </ul>
                    </details>
                )}
                {!props.building && props.strategyNotes && props.strategyNotes.length > 0 && (
                    <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                        <b>Check your chosen strategies.</b>{' '}
                        {props.strategyNotes.map((x) => 'Session ' + x.session + ': ' + x.names.join(', ')).join('; ')}
                        {props.strategyNotes.reduce((a, x) => a + x.names.length, 0) > 1 ? ' are' : ' is'} not fully built yet. Regenerate {props.strategyNotes.length > 1 ? 'those sessions' : 'that session'} below, or edit the plan after downloading.
                    </div>
                )}
                {props.canRegenerate && !props.building && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-3 text-sm">
                        <span className="text-stone-600">Not satisfied with a part?</span>
                        <select
                            className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm"
                            value={part}
                            onChange={(e) => {
                                setPart(e.target.value);
                                setConfirmPart(false);
                            }}
                            aria-label="Part to regenerate"
                        >
                            <option value="">Choose a part...</option>
                            {props.tasks.map((t) => (
                                <option key={t.key} value={t.key}>
                                    {t.label}
                                </option>
                            ))}
                        </select>
                        {part && !confirmPart && (
                            <button type="button" className={small + ' !py-1.5'} onClick={() => setConfirmPart(true)}>
                                <RotateCcw className="h-4 w-4" /> Regenerate
                            </button>
                        )}
                        {part && confirmPart && (
                            <span className="flex flex-wrap items-center gap-2">
                                <span className="text-amber-800">This part will be written again.</span>
                                <button
                                    type="button"
                                    className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white"
                                    onClick={() => {
                                        props.onRegenerate(part);
                                        setPart('');
                                        setConfirmPart(false);
                                    }}
                                >
                                    Yes, regenerate
                                </button>
                                <button type="button" className="text-sm underline" onClick={() => setConfirmPart(false)}>
                                    Cancel
                                </button>
                            </span>
                        )}
                    </div>
                )}
            </div>

            {props.building && progress}

            <div className="doc-shell overflow-x-auto pane rounded-3xl p-4 sm:p-8">
                <div ref={docRef} className="ilaw-doc" />
            </div>

            <p className="no-print text-center text-xs text-stone-500">
                AI-assisted draft. Review, validate, and adapt before use — the teacher remains accountable (DO 003 and DO 016, s. 2026).
            </p>
        </div>
    );
}
