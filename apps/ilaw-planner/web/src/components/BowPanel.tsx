import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, FileText, Upload, X } from 'lucide-react';
import type { BowState } from '../types';
import type { PacingView } from '../lib/bowPacing';
import type { BowSaveResult } from '../lib/storage';
import type { DepedBow } from '../lib/depedBow';
import { depedById, isDeped } from '../lib/depedBow';
import { ACCEPTED_FILES, extractTextFromFile } from '../lib/fileText';
import { BOW_READER, keepIds, mayHaveJoinedRows, parseBow } from '../lib/bowParse';
import { inputCls, Notice, Spinner } from './ui';

/** Plan by competency: what the term list shows. */
export interface Planner {
    mode: 'competency' | 'week';
    terms: { n: number; label: string }[];
    term: number | null;
    /** Rows of the chosen term; null when the BoW shows no terms (all rows). */
    termRows: string[] | null;
    /** Paced days and place in the term of each row. */
    rows: Record<string, { days: number; when: string; estimated: boolean }>;
    /** Parts of the chosen competency when it needs more than 10 days. */
    parts: { n: number; from: number; to: number; when: string }[];
    part: number;
    weeksNeeded: boolean;
    termWeeks: number;
    reserve: number;
    estimating: boolean;
    termLabel: string;
}

export interface PlannerActions {
    onMode: (m: 'competency' | 'week') => void;
    onTerm: (n: number) => void;
    onPick: (id: string) => void;
    onPart: (n: number) => void;
    onTermWeeks: (w: number) => void;
    onReserve: (d: number) => void;
}

/** The saved BoWs (one per subject or class) and what can be done with them. */
export interface BowLibraryView {
    /** DepEd BoWs that come with ILAW for the class chosen in step 1. */
    deped: DepedBow[];
    onDeped: (b: DepedBow) => void;
    items: { id: string; label: string }[];
    activeId: string;
    onSwitch: (id: string) => void;
    onAdd: () => void;
    onCancelAdd: () => void;
    onRemove: () => void;
}

interface Props {
    bowLibrary: BowLibraryView;
    /** The sessions are set from the BoW pacing (no mismatch to warn about). */
    sessionsFromBow: boolean;
    /** The week input and its note, shown only when planning by week. */
    weekBox: ReactNode;
    planner: Planner;
    plannerActions: PlannerActions;
    bow: BowState;
    saved: BowSaveResult;
    setBow: (updater: (b: BowState) => BowState) => void;
    gradeLevel: string;
    learningArea: string;
    onSelect: (ids: string[]) => void;
    /** Changes when the week's competency was selected from step 1: scroll the list to it. */
    focusKey: number;
    pacing: PacingView[];
    onPaceDays: (key: string, index: number, days: number) => void;
    onReestimate: (key: string) => void;
    onDaysPerWeek: (days: number) => void;
    /** The days and sessions are for the typed week only. */
    forWeek: boolean;
    allottedDays: number;
    sessionCount: number;
    onMatchDays: () => void;
}

const SOURCE_TEXT: Record<string, string> = {
    bow: 'The number of sessions is from the Budget of Work.',
    ai: 'The number of sessions is suggested by ILAW from what each competency asks.',
    teacher: 'The number of sessions is set by you.',
    equal: 'The sessions are split evenly because the estimate could not be made.',
    weeks: 'This competency takes all the school days of its weeks.',
};

/** The DepEd BoW in use: what it is, and what ILAW did with it. */
function DepedCard(props: { bow: DepedBow; fromDeped: boolean; busy: boolean; onOwn: () => void }) {
    const b = props.bow;
    // "DepEd gives no weeks: two days a week are for ..." keeps only what the teacher needs to know.
    const rest = (b.note || '').replace(/^DepEd gives [^:;]*[:;]\s*/, '').replace(/^teachers group the competencies for each week\.$/, '');
    const note = rest ? rest[0].toUpperCase() + rest.slice(1) : '';
    return (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950" aria-label="About this Budget of Work">
            <div className="flex items-start gap-2.5">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" />
                <div className="min-w-0 space-y-1.5">
                    <p className="text-base font-bold leading-snug">DepEd Budget of Work: {b.title}</p>
                    <p className="text-xs text-emerald-900">Already in ILAW, nothing to upload. Updated by DepEd on {b.updated}.</p>
                    <p className="text-sm">
                        {props.fromDeped
                            ? 'ILAW has unpacked this Budget of Work. The number of sessions for each competency is from DepEd.'
                            : 'ILAW has unpacked this Budget of Work and identified the number of sessions for each competency.'}{' '}
                        You can change the number of sessions if your class needs more or less time.
                    </p>
                    {note && <p className="text-xs text-emerald-900">{note}</p>}
                    <button type="button" disabled={props.busy} onClick={props.onOwn} className="text-xs font-semibold text-navy underline underline-offset-2">
                        Use my own BoW
                    </button>
                </div>
            </div>
        </section>
    );
}

/** Days per competency for competencies that share weeks, with where each one falls. */
function PacingPanel(props: {
    view: PacingView;
    onDays: (key: string, index: number, days: number) => void;
    onReestimate: (key: string) => void;
    onPerWeek: (days: number) => void;
}) {
    const v = props.view;
    const btn = 'flex h-7 w-7 items-center justify-center rounded-md border border-stone-300 bg-white text-base font-bold text-stone-700 disabled:opacity-40';
    return (
        <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 p-3" aria-label={'Pacing for ' + v.label}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-navy">
                    Sessions for {v.label} &middot; {v.total} school days
                </p>
                <label className="flex items-center gap-1 text-xs text-stone-600">
                    School days per week
                    <select
                        className="rounded-md border border-stone-300 bg-white px-1.5 py-0.5 text-xs"
                        value={v.perWeek}
                        onChange={(e) => props.onPerWeek(Number(e.target.value))}
                        aria-label="School days per week"
                    >
                        {[1, 2, 3, 4, 5, 6].map((d) => (
                            <option key={d} value={d}>
                                {d}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            {v.loading && (
                <p className="flex items-center gap-2 text-xs text-stone-600">
                    <Spinner className="text-amber-600" /> Estimating how many days each competency needs...
                </p>
            )}
            <ol className="space-y-1.5">
                {v.rows.map((r, k) => (
                    <li key={r.id} className={'rounded-lg border px-2 py-1.5 text-xs ' + (r.inWeek ? 'border-amber-400 bg-amber-50' : 'border-stone-200 bg-white')}>
                        <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 text-stone-800">
                                {k + 1}. {r.competency.length > 110 ? r.competency.slice(0, 107) + '...' : r.competency}
                                {r.code && <span className="ml-1 font-mono text-stone-500">({r.code})</span>}
                            </span>
                            <span className="flex shrink-0 items-center gap-1">
                                <button type="button" className={btn} disabled={v.loading || r.days <= 1} onClick={() => props.onDays(v.key, k, r.days - 1)} aria-label={'One session less for competency ' + (k + 1)}>
                                    &minus;
                                </button>
                                <span className="w-16 text-center font-semibold text-navy">
                                    {r.days} session{r.days === 1 ? '' : 's'}
                                </span>
                                <button type="button" className={btn} disabled={v.loading || r.days >= 30} onClick={() => props.onDays(v.key, k, r.days + 1)} aria-label={'One session more for competency ' + (k + 1)}>
                                    +
                                </button>
                            </span>
                        </div>
                        <p className="mt-0.5 text-stone-500">
                            {r.when}
                            {r.reason ? ' · ' + r.reason : ''}
                            {r.inWeek ? ' · in this plan' : ''}
                        </p>
                    </li>
                ))}
            </ol>
            <p className={'text-xs ' + (v.sum === v.total ? 'text-stone-600' : 'text-amber-800')}>
                {v.sum === v.total
                    ? 'Total: ' + v.sum + ' of ' + v.total + ' school days. A session added to one competency is taken from the next one. '
                    : 'Total: ' + v.sum + ' sessions, but ' + v.label + ' has ' + v.total + ' school days (' + v.perWeek + ' per week). '}
                {SOURCE_TEXT[v.source] || ''}{' '}
                {(v.source === 'ai' || v.source === 'equal') && !v.loading && (
                    <button type="button" className="font-semibold text-navy underline" onClick={() => props.onReestimate(v.key)}>
                        Estimate again
                    </button>
                )}
            </p>
        </div>
    );
}

export default function BowPanel(props: Props) {
    const { bow, setBow } = props;
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState('');
    const [err, setErr] = useState('');
    const [warn, setWarn] = useState('');
    const [showPaste, setShowPaste] = useState(false);
    const [paste, setPaste] = useState('');
    const [query, setQuery] = useState('');
    const [confirmRemove, setConfirmRemove] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);

    useEffect(() => {
        if (!props.focusKey) return;
        setQuery('');
        // Scroll only the list (not the page) so the selected competency is in view.
        const t = setTimeout(() => {
            const ul = listRef.current;
            const btn = ul ? ul.querySelector<HTMLElement>('button[aria-pressed="true"]') : null;
            const li = btn ? (btn.closest('li') as HTMLElement | null) : null;
            if (ul && li) ul.scrollTop = Math.max(0, li.offsetTop - 8);
        }, 80);
        return () => clearTimeout(t);
    }, [props.focusKey]);

    const analyze = async (text: string, fileName: string, method: string) => {
        setErr('');
        setWarn('');
        setBusy(true);
        setStatus('Finding the learning competencies in your Budget of Work...');
        const readFor = { grade: props.gradeLevel, area: props.learningArea };
        setBow((b) => ({ ...b, rawText: text, chunks: [], fileName, method, entries: [], selectedIds: [], useRaw: false, truncated: false, readFor }));
        try {
            const res = await parseBow(text, props.gradeLevel, props.learningArea, (done, total) => {
                if (total > 1) setStatus('Finding the learning competencies... (' + done + ' of ' + total + ' parts read)');
            });
            setBow((b) => ({ ...b, entries: res.entries, chunks: res.chunks, truncated: res.truncated, reader: BOW_READER }));
            if (res.failedParts > 0) {
                setWarn(res.failedParts + ' part(s) of the file could not be read. If your competency is missing, remove the file and try again, or paste the rows for your week.');
            }
            setStatus('');
        } catch (e) {
            setErr((e as Error).message);
            setStatus('');
        } finally {
            setBusy(false);
        }
    };

    /**
     * A BoW read by an older reader that may have joined competencies starting with the same words is read again
     * once, keeping the rows (and their looked-up details) that do not change. Others are only marked as checked.
     */
    const rereadTried = useRef<Set<string>>(new Set());
    useEffect(() => {
        if (busy || !bow.entries.length || (bow.reader || 1) >= BOW_READER) return;
        const id = bow.id || '';
        if (rereadTried.current.has(id)) return;
        rereadTried.current.add(id);
        if (!bow.rawText || !mayHaveJoinedRows(bow.rawText, bow.entries)) {
            setBow((b) => ((b.id || '') === id ? { ...b, reader: BOW_READER } : b));
            return;
        }
        const text = bow.rawText;
        const old = bow.entries;
        const picked = bow.selectedIds;
        const label = 'Updating your Budget of Work with an improved reader (one time only)...';
        setErr('');
        setWarn('');
        setBusy(true);
        setStatus(label);
        parseBow(text, (bow.readFor && bow.readFor.grade) || props.gradeLevel, (bow.readFor && bow.readFor.area) || props.learningArea, (done, total) => {
            if (total > 1) setStatus(label + ' (' + done + ' of ' + total + ' parts read)');
        })
            .then((res) => {
                // A part that could not be read would drop its rows: keep the BoW as it is and try again next time.
                if (res.failedParts > 0) return;
                const entries = keepIds(old, res.entries);
                const ids = new Set(entries.map((e) => e.id));
                setBow((b) =>
                    (b.id || '') !== id
                        ? b
                        : { ...b, entries, chunks: res.chunks, truncated: res.truncated, reader: BOW_READER, selectedIds: b.selectedIds.filter((x) => ids.has(x)) },
                );
                if (picked.some((x) => !ids.has(x))) setWarn('Your Budget of Work was read again with an improved reader, and some competencies changed. Please pick your competency again.');
            })
            .catch(() => {
                // Kept as it is; it is tried again the next time the app is opened.
            })
            .finally(() => {
                setStatus('');
                setBusy(false);
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bow.id, bow.reader, bow.entries.length, busy]);

    const onFile = async (file: File | undefined) => {
        if (!file) return;
        setErr('');
        setBusy(true);
        try {
            const res = await extractTextFromFile(file, setStatus);
            if (res.text.replace(/\s/g, '').length < 30) {
                throw new Error('No readable text was found in this file. Try a clearer photo or paste the text.');
            }
            setBusy(false);
            await analyze(res.text, file.name, res.method);
        } catch (e) {
            setErr((e as Error).message);
            setStatus('');
            setBusy(false);
        } finally {
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const clear = () => {
        props.bowLibrary.onRemove();
        setConfirmRemove(false);
        setErr('');
        setWarn('');
        setStatus('');
        setPaste('');
    };

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return bow.entries;
        return bow.entries.filter((e) =>
            [e.period, e.topic, e.competency, e.code].join(' ').toLowerCase().includes(q),
        );
    }, [bow.entries, query]);

    const pl = props.planner;
    const act = props.plannerActions;
    const comp = pl.mode === 'competency';
    const termChosen = !pl.terms.length || pl.term !== null;
    const visible = comp && pl.termRows ? filtered.filter((e) => pl.termRows!.includes(e.id)) : filtered;
    const smallBtn = 'flex h-6 w-6 items-center justify-center rounded-md border border-stone-300 bg-white text-sm font-bold text-stone-700 disabled:opacity-40';

    const stepBtn = 'flex h-10 w-10 items-center justify-center rounded-lg border border-stone-400 bg-white text-xl font-bold text-stone-800 disabled:opacity-40';
    /** Where the sessions of a competency are changed. */
    const paceOf = (id: string) => {
        for (const v of props.pacing) {
            const k = v.rows.findIndex((r) => r.id === id);
            if (k >= 0) return { key: v.key, k, days: v.rows[k].days, loading: v.loading };
        }
        return null;
    };

    const toggle = (id: string) => {
        const ids = bow.selectedIds.includes(id) ? bow.selectedIds.filter((x) => x !== id) : [...bow.selectedIds, id];
        props.onSelect(ids);
    };

    const hasSource = !!bow.rawText || !!bow.fileName;
    const settled = !busy && (bow.entries.length > 0 || bow.useRaw);
    // Reading stopped before it finished (for example, the app was closed while reading).
    const interrupted = hasSource && !busy && !err && !!bow.rawText && !bow.entries.length && !bow.useRaw;

    const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
    const differs = (a: string, b: string) => {
        const x = norm(a);
        const y = norm(b);
        return !!x && !!y && !x.includes(y) && !y.includes(x);
    };
    const rf = bow.readFor;
    const mismatch = !!rf && settled && (differs(rf.grade, props.gradeLevel) || differs(rf.area, props.learningArea));

    const recoverButtons = (tone: 'error' | 'info') => (
        <div className="mt-2 flex flex-wrap gap-2">
            <button
                type="button"
                disabled={busy}
                className={'rounded-md px-3 py-1 text-xs font-semibold text-white disabled:opacity-50 ' + (tone === 'error' ? 'bg-red-700' : 'bg-navy')}
                onClick={() => analyze(bow.rawText, bow.fileName, bow.method)}
            >
                {tone === 'error' ? 'Try again' : 'Read it again'}
            </button>
            <button
                type="button"
                className={'rounded-md border bg-white px-3 py-1 text-xs font-semibold ' + (tone === 'error' ? 'border-red-300 text-red-800' : 'border-stone-300 text-stone-800')}
                onClick={() => {
                    setBow((b) => ({ ...b, useRaw: true }));
                    setErr('');
                }}
            >
                Use the BoW text as context anyway
            </button>
        </div>
    );

    const lib = props.bowLibrary;
    /** The teacher's own BoWs: only these need a list to switch between. The DepEd one opens by itself. */
    const own = lib.items.filter((i) => !isDeped(i.id));
    const saved = own.length > 0;
    const mine = depedById(bow.id);
    /** DepEd BoWs of this class that are not the one in use and not in the list yet. */
    const offer = lib.deped.filter((d) => 'deped-' + d.id !== bow.id);
    const activeLabel = (lib.items.find((i) => i.id === lib.activeId) || { label: 'this Budget of Work' }).label;

    return (
        <div className="space-y-3">
            {mine && hasSource && <DepedCard bow={mine} fromDeped={bow.entries.some((e) => e.days > 0)} busy={busy} onOwn={lib.onAdd} />}
            {saved && !mine && (
                <div className="space-y-1">
                    <label htmlFor="bow-select" className="block text-sm font-medium text-stone-700">
                        Budget of Work to use
                    </label>
                    <select
                        id="bow-select"
                        className={inputCls + ' font-medium'}
                        value={hasSource ? lib.activeId : '__new'}
                        disabled={busy}
                        onChange={(e) => {
                            setErr('');
                            setWarn('');
                            setConfirmRemove(false);
                            if (e.target.value === '__new') lib.onAdd();
                            else lib.onSwitch(e.target.value);
                        }}
                    >
                        {own.map((i) => (
                            <option key={i.id} value={i.id}>
                                {i.label}
                            </option>
                        ))}
                        <option value="__new">+ Add another BoW (another subject or class)</option>
                    </select>
                </div>
            )}
            {offer.length > 0 && !busy && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-sm text-emerald-900">
                        {mine ? 'DepEd has another list for this subject:' : hasSource ? 'ILAW also has the DepEd Budget of Work for this class.' : 'ILAW already has the DepEd Budget of Work for this class. Nothing to upload.'}
                    </p>
                    {offer.length > 4 ? (
                        <select
                            className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm text-stone-900"
                            value=""
                            onChange={(e) => {
                                const d = offer.find((x) => x.id === e.target.value);
                                if (d) lib.onDeped(d);
                            }}
                            aria-label="Choose the DepEd BoW"
                        >
                            <option value="">{mine ? 'Choose another' : 'Choose yours'} ({offer.length})...</option>
                            {offer.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.title}
                                </option>
                            ))}
                        </select>
                    ) : (
                    <div className="flex flex-wrap gap-2">
                        {offer.map((d) => (
                            <button key={d.id} type="button" onClick={() => lib.onDeped(d)} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white">
                                Use DepEd BoW: {d.title}
                            </button>
                        ))}
                    </div>
                    )}
                </div>
            )}
            {!hasSource && !saved && !offer.length && !busy && (
                <Notice>
                    <b>Choose your grade level and learning area in step 1.</b> The DepEd Budget of Work opens by itself. You can also upload your own below.
                </Notice>
            )}
            {!hasSource && saved && !busy && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-stone-700">
                    Upload the BoW of another subject or class. Set its grade and learning area in step 1 first, so it is labelled correctly.
                    <button type="button" onClick={lib.onCancelAdd} className="font-semibold text-navy underline underline-offset-2">
                        Cancel
                    </button>
                </p>
            )}
            {!hasSource && (
                <>
                    <label
                        className={
                            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ' +
                            (busy ? 'border-stone-300 bg-stone-50' : 'border-amber-300 bg-amber-50/50 hover:border-amber-500 hover:bg-amber-50')
                        }
                    >
                        {busy ? <Spinner className="text-amber-600" /> : <Upload className="h-6 w-6 text-amber-600" />}
                        <span className="text-sm font-medium text-stone-800">Upload Budget of Work</span>
                        <span className="text-xs text-stone-500">PDF, Word (.docx), Excel (.xlsx), CSV, or a clear photo</span>
                        <input
                            ref={fileRef}
                            type="file"
                            accept={ACCEPTED_FILES}
                            className="sr-only"
                            disabled={busy}
                            aria-label="Upload Budget of Work file"
                            onChange={(e) => onFile(e.target.files ? e.target.files[0] : undefined)}
                        />
                    </label>
                    <div className="text-center">
                        <button type="button" className="text-sm font-medium text-navy underline underline-offset-2" onClick={() => setShowPaste((v) => !v)}>
                            {showPaste ? 'Hide paste box' : 'Paste BoW text instead'}
                        </button>
                    </div>
                    {showPaste && (
                        <div className="space-y-2">
                            <textarea
                                className={inputCls + ' min-h-[140px] font-mono text-[13px]'}
                                placeholder="Paste the rows of your Budget of Work (period, topic, competency, code, no. of days)..."
                                value={paste}
                                onChange={(e) => setPaste(e.target.value)}
                                aria-label="Budget of Work text"
                            />
                            <button
                                type="button"
                                disabled={busy || paste.trim().length < 30}
                                onClick={() => analyze(paste, 'Pasted text', 'pasted text')}
                                className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                Analyze BoW
                            </button>
                        </div>
                    )}
                </>
            )}

            {hasSource && (
                <div className="space-y-1.5">
                    {!mine && <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2 text-sm">
                            <FileText className="h-4 w-4 shrink-0 text-navy" />
                            <span className="truncate font-medium text-stone-800">{bow.fileName}</span>
                            {bow.method && <span className="shrink-0 text-xs text-stone-500">({bow.method})</span>}
                        </div>
                        {!confirmRemove && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmRemove(true)}
                                className="flex shrink-0 items-center gap-1 text-xs font-medium text-stone-600 hover:text-red-700 disabled:opacity-40"
                            >
                                <X className="h-3.5 w-3.5" /> Remove
                            </button>
                        )}
                    </div>}
                    {confirmRemove && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
                            <span>Remove {activeLabel} from this device?</span>
                            <span className="flex gap-2">
                                <button type="button" onClick={clear} className="rounded-md bg-red-700 px-3 py-1 text-xs font-semibold text-white">
                                    Remove
                                </button>
                                <button type="button" onClick={() => setConfirmRemove(false)} className="rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700">
                                    Keep
                                </button>
                            </span>
                        </div>
                    )}
                    {settled && !mine && props.saved === 'ok' && !confirmRemove && (
                        <p className="flex items-center gap-1.5 text-xs text-emerald-800">
                            <Check className="h-3.5 w-3.5 shrink-0" /> Saved on this device. It stays here, even after you close the app, until you tap Remove.
                        </p>
                    )}
                    {settled && props.saved === 'slim' && (
                        <Notice tone="warn">
                            This device's storage for this app is almost full, so only the list of competencies was kept. Delete some old saved plans if you want the full BoW text kept too.
                        </Notice>
                    )}
                    {settled && props.saved === 'fail' && (
                        <Notice tone="warn">
                            This device's storage for this app is full, so this BoW will be lost when you close the app. Delete some old saved plans, then upload the BoW again.
                        </Notice>
                    )}
                </div>
            )}

            {status && (
                <p className="flex items-center gap-2 text-sm text-stone-600">
                    <Spinner className="text-amber-600" /> {status}
                </p>
            )}

            {err && (
                <Notice tone="error">
                    <p>{err}</p>
                    {hasSource && !!bow.rawText && !bow.entries.length && !bow.useRaw && recoverButtons('error')}
                </Notice>
            )}

            {interrupted && (
                <Notice>
                    <p>Reading of this Budget of Work did not finish. Read it again to list its competencies.</p>
                    {recoverButtons('info')}
                </Notice>
            )}

            {mismatch && rf && (
                <Notice tone="warn">
                    This BoW was read for <b>{[rf.grade, rf.area].filter(Boolean).join(' ')}</b>, but you are now planning{' '}
                    <b>{[props.gradeLevel, props.learningArea].filter(Boolean).join(' ')}</b>. If it is for another class, tap Remove and upload the right one.{' '}
                    <button
                        type="button"
                        className="font-semibold underline"
                        onClick={() => setBow((b) => ({ ...b, readFor: { grade: props.gradeLevel, area: props.learningArea } }))}
                    >
                        It's the right BoW
                    </button>
                </Notice>
            )}

            {bow.useRaw && !bow.entries.length && (
                <Notice>The BoW text will be sent as context. Type the exact competency below so the plan stays within it.</Notice>
            )}

            {warn && <Notice tone="warn">{warn}</Notice>}

            {bow.truncated && (
                <Notice tone="warn">This file is very long, so only its first part was read. If your competency is missing, upload only the pages for your term or quarter.</Notice>
            )}

            {bow.entries.length > 0 && (
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium text-stone-700">Plan by:</span>
                        <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5" role="group" aria-label="Plan by">
                            {(['competency', 'week'] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    aria-pressed={pl.mode === m}
                                    onClick={() => act.onMode(m)}
                                    className={'rounded-md px-3 py-1 text-xs font-semibold ' + (pl.mode === m ? 'bg-navy text-white' : 'text-stone-700')}
                                >
                                    {m === 'competency' ? 'Competency' : 'Week'}
                                </button>
                            ))}
                        </div>
                    </div>
                    {comp && (
                        <ol className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 text-sm text-stone-800" aria-label="What to do here">
                            {['Choose the term.', 'Tap the competency you will teach.', 'Check its number of sessions. To change it, tap − or + under the competency.'].map((t, i) => (
                                <li key={t} className="flex gap-2">
                                    <b className="w-4 shrink-0 text-amber-800">{i + 1}.</b>
                                    <span>{t}</span>
                                </li>
                            ))}
                        </ol>
                    )}
                    {!comp && props.weekBox}
                    {comp && (
                        <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5">
                            {pl.terms.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Term">
                                    {pl.terms.map((t) => (
                                        <button
                                            key={t.n}
                                            type="button"
                                            aria-pressed={pl.term === t.n}
                                            onClick={() => act.onTerm(t.n)}
                                            className={
                                                'rounded-full border px-3 py-1 text-xs font-semibold ' +
                                                (pl.term === t.n ? 'border-navy bg-navy text-white' : 'border-stone-300 bg-white text-stone-700')
                                            }
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {pl.weeksNeeded && (
                                <label className="flex flex-wrap items-center gap-2 text-xs text-stone-700">
                                    School weeks in {pl.termLabel}:
                                    <input
                                        type="number"
                                        min={1}
                                        max={30}
                                        inputMode="numeric"
                                        className="w-16 rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
                                        value={pl.termWeeks || ''}
                                        onChange={(e) => act.onTermWeeks(Number(e.target.value) || 0)}
                                        aria-label="School weeks in the term"
                                    />
                                </label>
                            )}
                            {termChosen && (
                                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-700">
                                    <span>Days kept for review and the term test:</span>
                                    <span className="flex items-center gap-2">
                                    <button type="button" className={smallBtn} disabled={pl.reserve <= 0} onClick={() => act.onReserve(pl.reserve - 1)} aria-label="One review day less">
                                        &minus;
                                    </button>
                                    <b className="w-5 text-center">{pl.reserve}</b>
                                    <button type="button" className={smallBtn} disabled={pl.reserve >= 20} onClick={() => act.onReserve(pl.reserve + 1)} aria-label="One review day more">
                                        +
                                    </button>
                                    </span>
                                </div>
                            )}
                            {pl.estimating && (
                                <p className="flex items-center gap-2 text-xs text-stone-600">
                                    <Spinner className="text-amber-600" /> Working out how many days each competency needs...
                                </p>
                            )}
                        </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-stone-700">
                            {!comp
                                ? bow.entries.length + ' competencies found — pick the one(s) to plan:'
                                : !termChosen
                                  ? 'Choose the term to see its competencies.'
                                  : visible.length + (visible.length === 1 ? ' competency' : ' competencies') + (pl.terms.length ? ' in ' + pl.termLabel : '') + ' — tap the one you will teach:'}
                        </p>
                    </div>
                    {termChosen && bow.entries.length > 6 && (
                        <input className={inputCls} placeholder="Search by week, topic, code..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search competencies" />
                    )}
                    {termChosen && (
                    <ul ref={listRef} className="relative max-h-96 space-y-2 overflow-y-auto pr-1" aria-label="Budget of Work competencies">
                        {visible.map((e) => {
                            const on = bow.selectedIds.includes(e.id);
                            const info = comp ? pl.rows[e.id] : undefined;
                            const pace = comp && on ? paceOf(e.id) : null;
                            return (
                                <li key={e.id}>
                                    <button
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => (comp ? act.onPick(e.id) : toggle(e.id))}
                                        className={
                                            'w-full rounded-xl border px-3 py-2 text-left transition ' +
                                            (on ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-200' : 'border-stone-200 bg-white hover:border-amber-400')
                                        }
                                    >
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                            <span
                                                className={
                                                    'flex h-4 w-4 items-center justify-center border ' +
                                                    (comp ? 'rounded-full ' : 'rounded ') +
                                                    (on ? 'border-amber-600 bg-amber-500 text-white' : 'border-stone-400')
                                                }
                                            >
                                                {on ? '✓' : ''}
                                            </span>
                                            {e.period && <span className="font-semibold text-navy">{e.period}</span>}
                                            {e.code && <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-stone-700">{e.code}</span>}
                                            {info ? (
                                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">
                                                    {info.days} session{info.days > 1 ? 's' : ''}
                                                </span>
                                            ) : (
                                                e.days > 0 && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{e.days} day{e.days > 1 ? 's' : ''}</span>
                                            )}
                                        </div>
                                        {info && <p className="mt-0.5 text-xs text-stone-500">{info.when}</p>}
                                        {e.topic && <p className="mt-1 text-xs text-stone-500">{e.topic}</p>}
                                        <p className="mt-0.5 text-sm text-stone-800">{e.competency}</p>
                                        {on && e.details && (e.details.activities || e.details.assessment || e.details.performanceTask) && (
                                            <div className="mt-1.5 space-y-0.5 rounded-lg bg-emerald-50 px-2 py-1 text-xs text-emerald-900">
                                                {e.details.activities && (
                                                    <p>
                                                        <b>BoW suggested activities:</b> <span className="whitespace-pre-line">{e.details.activities}</span>
                                                    </p>
                                                )}
                                                {e.details.resources && (
                                                    <p>
                                                        <b>Resources:</b> {e.details.resources}
                                                    </p>
                                                )}
                                                {(e.details.v || 0) < 3 ? (
                                                    <p className="text-emerald-800">
                                                        Reading this competency again from the BoW, to separate its activities and performance task...
                                                    </p>
                                                ) : (
                                                    e.details.assessment && (
                                                        <p>
                                                            <b>Assessment:</b> {e.details.assessment}
                                                        </p>
                                                    )
                                                )}
                                                {e.details.performanceTask && (
                                                    <p>
                                                        <b>Performance task (done outside class):</b> {e.details.performanceTask}
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </button>
                                    {comp && on && pace && (
                                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-white px-3 py-2" role="group" aria-label="Number of sessions">
                                            <span className="text-sm font-semibold text-stone-800">Number of sessions</span>
                                            <span className="flex items-center gap-2">
                                                <button type="button" className={stepBtn} disabled={pace.loading || pace.days <= 1} onClick={() => props.onPaceDays(pace.key, pace.k, pace.days - 1)} aria-label="One session less">
                                                    &minus;
                                                </button>
                                                <b className="w-8 text-center text-lg text-navy">{pace.days}</b>
                                                <button type="button" className={stepBtn} disabled={pace.loading || pace.days >= 30} onClick={() => props.onPaceDays(pace.key, pace.k, pace.days + 1)} aria-label="One session more">
                                                    +
                                                </button>
                                            </span>
                                            <span className="w-full text-xs text-stone-600">1 session = 1 class day</span>
                                        </div>
                                    )}
                                    {comp && on && pl.parts.length > 1 && (
                                        <div className="mt-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs text-stone-700">
                                            <p>
                                                This competency needs {pl.parts[pl.parts.length - 1].to} sessions, more than one plan holds (10 sessions). Plan it in parts:
                                            </p>
                                            <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Part to plan">
                                                {pl.parts.map((p) => (
                                                    <button
                                                        key={p.n}
                                                        type="button"
                                                        aria-pressed={pl.part === p.n}
                                                        onClick={() => act.onPart(p.n)}
                                                        className={
                                                            'rounded-full border px-2.5 py-0.5 font-semibold ' +
                                                            (pl.part === p.n ? 'border-navy bg-navy text-white' : 'border-stone-300 bg-white text-stone-700')
                                                        }
                                                    >
                                                        Part {p.n} &middot; Days {p.from}&ndash;{p.to}
                                                    </button>
                                                ))}
                                            </div>
                                            {pl.parts[pl.part - 1] && pl.parts[pl.part - 1].when && <p className="mt-1 text-stone-500">{pl.parts[pl.part - 1].when}</p>}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                        {!visible.length && <li className="text-sm text-stone-500">{query ? 'No match for "' + query + '".' : 'No competencies found for this term.'}</li>}
                    </ul>
                    )}
                    {props.pacing.map((pv) => {
                        const panel = <PacingPanel key={pv.key} view={pv} onDays={props.onPaceDays} onReestimate={props.onReestimate} onPerWeek={props.onDaysPerWeek} />;
                        // The chosen competency has its own − and +; the others that share its weeks are one tap away.
                        return comp && !pv.loading ? (
                            <details key={pv.key} className="rounded-xl border border-stone-200 bg-white px-3 py-2">
                                <summary className="cursor-pointer text-sm font-semibold text-navy">See the sessions of all competencies in {pv.label}</summary>
                                <div className="mt-2">{panel}</div>
                            </details>
                        ) : (
                            panel
                        );
                    })}
                    {!props.sessionsFromBow && props.allottedDays > 0 && props.allottedDays !== props.sessionCount && (
                        <Notice tone="warn">
                            The BoW allots <b>{props.allottedDays} day{props.allottedDays > 1 ? 's' : ''}</b> {props.forWeek ? 'for this week' : 'for your selection'}, but you are planning{' '}
                            <b>{props.sessionCount} session{props.sessionCount > 1 ? 's' : ''}</b>. The plan will not add content beyond the competency.{' '}
                            {props.allottedDays <= 10 && (
                                <button type="button" onClick={props.onMatchDays} className="ml-1 font-semibold underline">
                                    Match the BoW
                                </button>
                            )}
                        </Notice>
                    )}
                </div>
            )}
        </div>
    );
}
