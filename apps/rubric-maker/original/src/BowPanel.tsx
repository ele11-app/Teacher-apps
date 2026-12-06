import { useRef, useState } from 'react';
import { api } from '@appdeploy/client';
import { AlertCircle, BookOpen, CheckSquare, FileUp, Loader2, Search, Target, Trash2 } from 'lucide-react';
import type { Bow } from './types';
import { periodLabel, readBowFile, weekRange } from './bow';
import type { BowInput } from './bow';

function errorMessage(e: unknown): string {
    const err = e as { response?: { data?: { error?: string; message?: string } }; message?: string };
    return (
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        (err instanceof Error && err.message && !err.message.startsWith('Request failed') ? err.message : '') ||
        'The Budget of Work could not be read right now. Please try again.'
    );
}

interface Props {
    bow: Bow | null;
    selected: string[];
    gradeLevel: string;
    term: string;
    onTermChange: (term: string) => void;
    onLoaded: (bow: Bow) => void;
    onSelectedChange: (ids: string[]) => void;
    onRemove: () => void;
}

export default function BowPanel({
    bow,
    selected,
    gradeLevel,
    term,
    onTermChange,
    onLoaded,
    onSelectedChange,
    onRemove,
}: Props) {
    const [open, setOpen] = useState(bow !== null);
    const [status, setStatus] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pasteMode, setPasteMode] = useState(false);
    const [pasted, setPasted] = useState('');
    const [week, setWeek] = useState('');
    const [findMsg, setFindMsg] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const fileRef = useRef<HTMLInputElement>(null);

    const analyze = async (input: BowInput, fileName: string) => {
        setStatus('Finding learning competencies in the BOW…');
        const res = await api.post('/api/bow', { text: input.text, images: input.images, fileName });
        const data = res.data as Omit<Bow, 'fileName'>;
        if (!data || !Array.isArray(data.competencies) || data.competencies.length === 0) {
            throw new Error('No learning competencies were found in this file.');
        }
        onLoaded({ ...data, fileName });
        setWeek('');
        setFindMsg(null);
        setQuery('');
        setPasteMode(false);
        setPasted('');
        if (input.truncated) {
            setStatus('Note: the file is very long, so only the first part was read.');
        } else {
            setStatus(null);
        }
    };

    const onFile = async (files: FileList | null) => {
        const file = files && files[0];
        if (!file) return;
        setError(null);
        setBusy(true);
        try {
            setStatus(`Reading ${file.name}…`);
            const input = await readBowFile(file);
            if (!input.text && input.images.length === 0) {
                throw new Error('No text could be found in this file. Try a clearer copy or paste the BOW text.');
            }
            await analyze(input, file.name);
        } catch (e) {
            console.error(e);
            setError(errorMessage(e));
            setStatus(null);
        } finally {
            setBusy(false);
        }
    };

    const onPasteAnalyze = async () => {
        setError(null);
        if (pasted.trim().length < 30) {
            setError('Please paste more of the Budget of Work (at least one learning competency).');
            return;
        }
        setBusy(true);
        try {
            await analyze({ text: pasted.trim().slice(0, 60000), images: [], truncated: pasted.length > 60000 }, 'Pasted BOW');
        } catch (e) {
            console.error(e);
            setError(errorMessage(e));
            setStatus(null);
        } finally {
            setBusy(false);
        }
    };

    const periods = bow ? Array.from(new Set(bow.competencies.map((c) => c.quarter).filter((x) => x))) : [];
    const weekNum = parseInt(week, 10);
    const inWeek = (w: string) => {
        if (!Number.isFinite(weekNum)) return true;
        const r = weekRange(w);
        return r !== null && weekNum >= r[0] && weekNum <= r[1];
    };
    const termComps = bow ? bow.competencies.filter((c) => term === 'All' || c.quarter === term) : [];
    let maxWeek = 0;
    termComps.forEach((c) => {
        const r = weekRange(c.week);
        if (r && r[1] > maxWeek) maxWeek = r[1];
    });
    const weekOptions = Array.from({ length: Math.min(Math.max(maxWeek, 10), 20) }, (_, i) => String(i + 1));
    const q = query.trim().toLowerCase();
    const visible = termComps.filter(
        (c) => inWeek(c.week) && (!q || `${c.code} ${c.competency} ${c.week}`.toLowerCase().includes(q)),
    );

    const findCompetency = () => {
        if (!bow) return;
        const where = [term !== 'All' ? periodLabel(term) : '', week ? `Week ${week}` : ''].filter((x) => x).join(', ');
        if (!where) {
            setFindMsg('Choose a term and/or week first.');
            return;
        }
        const matches = visible.slice(0, 10);
        if (matches.length === 0) {
            setFindMsg(`No competency was found for ${where} in this BOW.`);
            return;
        }
        onSelectedChange(matches.map((c) => c.id));
        setFindMsg(`Ticked ${matches.length} competenc${matches.length === 1 ? 'y' : 'ies'} for ${where}.`);
    };

    const toggle = (id: string) =>
        onSelectedChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id].slice(0, 10));

    const gradeMismatch = bow && bow.gradeLevel && bow.gradeLevel !== gradeLevel;

    return (
        <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50/40">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-blue-900"
            >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="flex-1">
                    Budget of Work (optional): align the rubric to your BOW
                    {bow && (
                        <span className="ml-2 rounded-full bg-blue-900 px-2 py-0.5 text-xs font-medium text-white">
                            {selected.length > 0 ? `${selected.length} selected` : 'loaded'}
                        </span>
                    )}
                </span>
                <span className="text-xs text-blue-700">{open ? 'Hide' : 'Show'}</span>
            </button>

            {open && (
                <div className="space-y-3 border-t border-blue-200 p-4">
                    {!bow && (
                        <>
                            <p className="text-sm text-slate-600">
                                Upload your Budget of Work (PDF, Word, Excel or a photo). The app lists its learning
                                competencies so you can choose the ones this task covers.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => fileRef.current?.click()}
                                    className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                                >
                                    <FileUp className="h-4 w-4" /> Upload BOW file
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setPasteMode((p) => !p)}
                                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
                                >
                                    Paste BOW text
                                </button>
                            </div>
                            <input
                                ref={fileRef}
                                type="file"
                                className="hidden"
                                aria-label="Upload Budget of Work file"
                                accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,image/*"
                                onChange={(e) => {
                                    void onFile(e.target.files);
                                    e.target.value = '';
                                }}
                            />
                            {pasteMode && (
                                <div className="space-y-2">
                                    <textarea
                                        rows={6}
                                        aria-label="Budget of Work text"
                                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                                        placeholder="Paste the Budget of Work here (terms, weeks, competency codes and learning competencies)"
                                        value={pasted}
                                        onChange={(e) => setPasted(e.target.value)}
                                    />
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={onPasteAnalyze}
                                        className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                                    >
                                        Read competencies
                                    </button>
                                </div>
                            )}
                        </>
                    )}

                    {busy && (
                        <p className="flex items-center gap-2 text-sm text-blue-900">
                            <Loader2 className="h-4 w-4 animate-spin" /> {status ?? 'Working…'}
                        </p>
                    )}
                    {!busy && status && <p className="text-sm text-amber-800">{status}</p>}

                    {error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                        >
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {bow && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="text-sm">
                                    <p className="font-semibold text-slate-800" data-testid="bow-summary">
                                        {bow.competencies.length} learning competencies found
                                        {bow.subject ? ` · ${bow.subject}` : ''}
                                        {bow.gradeLevel ? ` · ${bow.gradeLevel}` : ''}
                                    </p>
                                    <p className="text-xs text-slate-500">{bow.fileName}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={onRemove}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                                >
                                    <Trash2 className="h-3.5 w-3.5" /> Remove BOW
                                </button>
                            </div>

                            {gradeMismatch && (
                                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                                    This BOW is for {bow.gradeLevel}, but the grade level selected above is {gradeLevel}.
                                </p>
                            )}

                            <p className="text-xs text-slate-600">
                                <CheckSquare className="mr-1 inline h-3.5 w-3.5" />
                                Pick the term (and week) to find the competency, or tick them yourself (up to 10). If you tick
                                none, the best match within the chosen term is picked automatically.
                            </p>

                            <div className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="bow-term">
                                        Term
                                    </label>
                                    <select
                                        id="bow-term"
                                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
                                        value={term}
                                        onChange={(e) => {
                                            onTermChange(e.target.value);
                                            setFindMsg(null);
                                        }}
                                    >
                                        <option value="All">All terms</option>
                                        {periods.map((p) => (
                                            <option key={p} value={p}>
                                                {periodLabel(p)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="bow-week">
                                        Week <span className="font-normal text-slate-500">(optional)</span>
                                    </label>
                                    <select
                                        id="bow-week"
                                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
                                        value={week}
                                        onChange={(e) => {
                                            setWeek(e.target.value);
                                            setFindMsg(null);
                                        }}
                                    >
                                        <option value="">Any week</option>
                                        {weekOptions.map((w) => (
                                            <option key={w} value={w}>
                                                Week {w}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <button
                                    type="button"
                                    onClick={findCompetency}
                                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-900 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                                >
                                    <Target className="h-4 w-4" /> Find competency
                                </button>
                                {findMsg && <p className="text-xs font-medium text-blue-900 sm:col-span-3">{findMsg}</p>}
                                {periods.length === 0 && (
                                    <p className="text-xs text-slate-600 sm:col-span-3">
                                        This BOW does not show terms or quarters, so all competencies are listed.
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <p className="text-xs text-slate-600">
                                    Showing {visible.length} of {bow.competencies.length}
                                </p>
                                <div className="relative ml-auto min-w-[180px] flex-1 sm:flex-none">
                                    <Search className="absolute left-2 top-2 h-4 w-4 text-slate-400" />
                                    <input
                                        aria-label="Search competencies"
                                        className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-sm"
                                        placeholder="Search code or keyword"
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                                {visible.length === 0 && (
                                    <p className="p-2 text-sm text-slate-500">No competencies match.</p>
                                )}
                                {visible.map((c) => (
                                    <label
                                        key={c.id}
                                        className={`flex cursor-pointer items-start gap-2 rounded-md p-2 text-sm hover:bg-blue-50 ${
                                            selected.includes(c.id) ? 'bg-amber-50 ring-1 ring-amber-300' : ''
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            className="mt-1"
                                            checked={selected.includes(c.id)}
                                            onChange={() => toggle(c.id)}
                                        />
                                        <span>
                                            <span className="block text-xs font-semibold text-blue-900">
                                                {[c.quarter ? periodLabel(c.quarter) : '', c.week, c.code]
                                                    .filter((x) => x)
                                                    .join(' · ')}
                                            </span>
                                            {c.competency}
                                        </span>
                                    </label>
                                ))}
                            </div>
                            {selected.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => onSelectedChange([])}
                                    className="text-xs font-medium text-blue-800 underline"
                                >
                                    Clear selection
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
