import { useEffect, useRef, useState } from 'react';
import { api, image } from '@appdeploy/client';
import {
    AlertCircle,
    Camera,
    CheckCircle2,
    Download,
    FileDown,
    ImagePlus,
    Loader2,
    RotateCcw,
    ScanLine,
    Trash2,
    UserPlus,
    X,
} from 'lucide-react';
import type { CriterionGrade, DocInfo, GradeResult, Orientation, PaperSize, Rubric } from './types';
import { criterionRanges, formatRange, levelForScore } from './rubricUtils';
import { downloadRubricPdf } from './pdf';

interface Photo {
    id: string;
    width: number;
    height: number;
    url: string;
    data: string;
    mimeType: string;
}

interface GradedEntry {
    name: string;
    group?: string;
    section: string;
    score: number;
    total: number;
    title: string;
    date: string;
}

const MAX_PHOTOS = 20;
const AI_BATCH = 5;

/** First, middle and last pages, used as visual samples when there are many pages. */
function samplePhotos<T>(list: T[], n: number): T[] {
    if (list.length <= n) return list;
    const idx = new Set<number>([0, Math.floor((list.length - 1) / 2), list.length - 1]);
    return Array.from(idx)
        .slice(0, n)
        .map((i) => list[i]);
}
const RECORD_KEY = 'deped-rubric-graded-v1';

function loadRecord(): GradedEntry[] {
    try {
        const raw = localStorage.getItem(RECORD_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as GradedEntry[];
            if (Array.isArray(parsed)) return parsed;
        }
    } catch {
        // storage unavailable
    }
    return [];
}

function errorMessage(e: unknown): string {
    const err = e as { response?: { data?: { error?: string; message?: string } } };
    return (
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        'The output could not be checked right now. Please try again.'
    );
}

function csvCell(v: string | number): string {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

interface Props {
    rubric: Rubric;
    docInfo: DocInfo;
    paper: PaperSize;
    orientation: Orientation;
}

export default function GradePanel({ rubric, docInfo, paper, orientation }: Props) {
    const [learnerName, setLearnerName] = useState('');
    const [section, setSection] = useState('');
    const [photos, setPhotos] = useState<Photo[]>([]);
    const [text, setText] = useState('');
    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState<string | null>(null);
    const [isGroup, setIsGroup] = useState(false);
    const [leniency, setLeniency] = useState<'supportive' | 'strict'>(() => {
        try {
            return localStorage.getItem('deped-rubric-leniency') === 'strict' ? 'strict' : 'supportive';
        } catch {
            return 'supportive';
        }
    });
    useEffect(() => {
        try {
            localStorage.setItem('deped-rubric-leniency', leniency);
        } catch {
            // storage unavailable
        }
    }, [leniency]);
    const [membersText, setMembersText] = useState('');
    const members = membersText
        .split(/[\n,;]/)
        .map((m) => m.trim())
        .filter((m) => m);
    const [preparing, setPreparing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<GradeResult | null>(null);
    const [record, setRecord] = useState<GradedEntry[]>(loadRecord);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
    const uploadRef = useRef<HTMLInputElement>(null);

    const levels = rubric.levelLabels.length;
    const maxTotal = rubric.criteria.reduce((s, c) => s + (Number(c.maxPoints) || 0), 0);

    // A changed rubric structure makes earlier scores invalid.
    useEffect(() => {
        setResult(null);
    }, [rubric.criteria.length, levels]);

    useEffect(() => {
        try {
            localStorage.setItem(RECORD_KEY, JSON.stringify(record));
        } catch {
            // storage unavailable
        }
    }, [record]);

    const addFiles = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setError(null);
        const room = MAX_PHOTOS - photos.length;
        if (room <= 0) {
            setError(`You can add up to ${MAX_PHOTOS} photos per learner.`);
            return;
        }
        const list = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, room);
        if (list.length === 0) {
            setError('Please choose image files (JPG or PNG photos or screenshots).');
            return;
        }
        setPreparing(true);
        try {
            const prepared: Photo[] = [];
            for (const f of list) {
                const p = await image.resizeIfNeeded(f, { maxDimension: 1400, maxPixels: 1_800_000, quality: 0.8 });
                prepared.push({
                    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                    url: `data:${p.mimeType};base64,${p.data}`,
                    data: p.data,
                    mimeType: p.mimeType,
                    width: p.width,
                    height: p.height,
                });
            }
            setPhotos((ps) => [...ps, ...prepared].slice(0, MAX_PHOTOS));
            if (Array.from(files).length > room) {
                setError(`Only ${MAX_PHOTOS} photos can be checked at a time; extra photos were skipped.`);
            }
        } catch (e) {
            console.error(e);
            setError('One of the photos could not be read. Please try another photo.');
        } finally {
            setPreparing(false);
        }
    };

    type Issue = { criterionNumber: number; description: string; item?: string };
    type Research = { verdict: string; note: string; source: string };

    /** Finds problems, double-checks them, and looks up facts online, in small steps that each finish quickly. */
    const runFactCheck = async (base: Record<string, unknown>) => {
        const pleaseCheck: string[] = [];
        const verifiedOnline: string[] = [];
        let issues: Issue[] = [];
        try {
            setProgress('Checking each part of the output…');
            const chk = await api.post('/api/grade', { ...base, mode: 'check' });
            const d = chk.data as { issues?: Issue[]; uncertain?: Array<{ criterionNumber: number; text: string }> };
            issues = Array.isArray(d.issues) ? d.issues : [];
            const uncertain = Array.isArray(d.uncertain) ? [...d.uncertain] : [];
            const isMath = /math/i.test(`${rubric.subject} ${rubric.title}`);
            const drop = new Set<number>();

            let wrong = issues
                .map((x, idx) => ({ x, idx }))
                .filter(({ x }) => x.description.startsWith('Incorrect:'));
            if (wrong.length > 0) {
                setProgress('Double-checking the errors…');
                try {
                    const v = await api.post('/api/verify-facts', {
                        subject: rubric.subject,
                        gradeLevel: rubric.gradeLevel,
                        task: rubric.taskDescription,
                        items: wrong.map(({ x }) => x.description),
                    });
                    const results = (v.data as { results?: Array<{ number: number; verdict: string }> }).results ?? [];
                    results.forEach((res) => {
                        const w = wrong[Math.round(Number(res.number)) - 1];
                        if (w && res.verdict === 'rejected') drop.add(w.idx);
                    });
                } catch {
                    // keep them; the online check below still runs
                }
                wrong = wrong.filter((w) => !drop.has(w.idx));
            }

            const context = `${rubric.subject || 'School subject'}, ${rubric.gradeLevel}. Task: ${rubric.taskDescription || rubric.title}`;
            const flagged = isMath ? [] : wrong.slice(0, 6);
            const unsure = uncertain.slice(0, 4);
            if (flagged.length + unsure.length > 0) {
                setProgress('Looking up facts online…');
                const ask = (claim: string): Promise<Research> =>
                    api
                        .post('/api/research', { claim, context })
                        .then((r) => r.data as Research)
                        .catch(() => ({ verdict: 'unknown', note: '', source: '' }));
                const claimOf = (x: Issue) => x.item || x.description.replace(/^Incorrect:\s*/, '');
                const [fr, ur] = await Promise.all([
                    Promise.all(flagged.map(({ x }) => ask(claimOf(x)))),
                    Promise.all(unsure.map((u) => ask(u.text))),
                ]);
                fr.forEach((res, k) => {
                    const { x, idx } = flagged[k];
                    const src = res.source ? ` Source: ${res.source}` : '';
                    if (res.verdict === 'incorrect') {
                        issues[idx] = { ...x, description: `${x.description}${src}` };
                    } else if (res.verdict === 'correct') {
                        drop.add(idx);
                        verifiedOnline.push(
                            `${claimOf(x)} — checked online and found correct, so it was not deducted.${res.note ? ` ${res.note}` : ''}${src}`,
                        );
                    } else {
                        drop.add(idx);
                        pleaseCheck.push(
                            `${claimOf(x)} — flagged by the app but not confirmed by any online source, so it was not deducted.`,
                        );
                    }
                });
                ur.forEach((res, k) => {
                    const u = unsure[k];
                    const src = res.source ? ` Source: ${res.source}` : '';
                    if (res.verdict === 'incorrect') {
                        issues.push({
                            criterionNumber: u.criterionNumber,
                            description: `Incorrect: ${u.text} (${res.note || 'contradicted by an online source'}.${src})`,
                        });
                    } else if (res.verdict === 'correct') {
                        verifiedOnline.push(`${u.text} — confirmed correct online.${res.note ? ` ${res.note}` : ''}${src}`);
                    } else {
                        pleaseCheck.push(u.text);
                    }
                });
            }
            uncertain.slice(4).forEach((u) => pleaseCheck.push(u.text));
            issues = issues.filter((_, idx) => !drop.has(idx));
        } catch {
            pleaseCheck.push(
                'The detailed fact-check could not finish this time, so the scores come from a quick check only. Tap Re-check to try again.',
            );
        }
        return { issues, pleaseCheck, verifiedOnline };
    };

    const check = async () => {
        setError(null);
        setSavedMsg(null);
        if (photos.length === 0 && text.trim().length < 10) {
            setError('Add at least one photo of the learner\'s output, or type/paste the written work.');
            return;
        }
        setLoading(true);
        try {
            let gradeImages = photos;
            let gradeText = text.trim();
            if (photos.length > AI_BATCH) {
                const parts: string[] = [];
                for (let i = 0; i < photos.length; i += AI_BATCH) {
                    const batch = photos.slice(i, i + AI_BATCH);
                    setProgress(`Reading pages ${i + 1}–${i + batch.length} of ${photos.length}…`);
                    const tr = await api.post('/api/transcribe', {
                        images: batch.map((p) => ({ data: p.data, mimeType: p.mimeType })),
                        startPage: i + 1,
                        gradeLevel: rubric.gradeLevel,
                        task: rubric.taskDescription,
                    });
                    const pages =
                        (tr.data as { pages?: Array<{ page: number; text: string; visual: string }> }).pages ?? [];
                    pages.forEach((pg) =>
                        parts.push(`PAGE ${pg.page}\nText: ${pg.text || '(no text)'}\nVisual: ${pg.visual || '-'}`),
                    );
                }
                gradeText = [
                    gradeText ? `TEACHER-TYPED WORK:\n${gradeText}` : '',
                    `TRANSCRIPTION OF ALL ${photos.length} PAGES:\n${parts.join('\n\n')}`,
                ]
                    .filter((x) => x)
                    .join('\n\n');
                gradeImages = samplePhotos(photos, 3);
            }
            const base: Record<string, unknown> = {
                rubric: {
                    title: rubric.title,
                    taskDescription: rubric.taskDescription,
                    learningCompetency: rubric.learningCompetency,
                    gradeLevel: rubric.gradeLevel,
                    subject: rubric.subject,
                    levelLabels: rubric.levelLabels,
                    criteria: rubric.criteria,
                },
                images: gradeImages.map((p) => ({ data: p.data, mimeType: p.mimeType })),
                totalPages: photos.length,
                text: gradeText,
                isGroup,
                leniency,
                language: rubric.language ?? 'English',
            };
            const audit = await runFactCheck(base);
            setProgress('Scoring with the rubric…');
            const res = await api.post('/api/grade', { ...base, mode: 'score', audit });
            const data = res.data as GradeResult;
            if (!data || !Array.isArray(data.grades) || data.grades.length !== rubric.criteria.length) {
                throw new Error('bad result');
            }
            setResult(data);
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setLoading(false);
            setProgress(null);
        }
    };

    const updateGrade = (i: number, patch: Partial<CriterionGrade>) =>
        setResult((r) => (r ? { ...r, grades: r.grades.map((g, j) => (j === i ? { ...g, ...patch } : g)) } : r));

    const setScore = (i: number, raw: string) => {
        const max = Number(rubric.criteria[i].maxPoints) || 0;
        const n = Math.min(max, Math.max(0, parseInt(raw, 10) || 0));
        updateGrade(i, { score: n, levelIndex: levelForScore(n, criterionRanges(rubric.criteria[i], levels)) });
    };

    const setLevel = (i: number, li: number) => {
        const ranges = criterionRanges(rubric.criteria[i], levels);
        updateGrade(i, { levelIndex: li, score: ranges[li][1] });
    };

    const earned = result ? result.grades.reduce((s, g) => s + (Number(g.score) || 0), 0) : 0;
    const percent = maxTotal > 0 ? Math.round((earned / maxTotal) * 100) : 0;

    const downloadGraded = () => {
        if (!result) return;
        setError(null);
        try {
            downloadRubricPdf(rubric, docInfo, paper, orientation, {
                learnerName,
                section,
                isGroup,
                members: isGroup ? members : [],
                outputImages: photos.map((p) => ({
                    data: p.data,
                    mimeType: p.mimeType,
                    width: p.width,
                    height: p.height,
                })),
                outputText: text.trim(),
                grades: result.grades,
                feedback: result.overallFeedback,
                strengths: result.strengths,
                improvements: result.improvements,
            });
        } catch (e) {
            console.error(e);
            setError(
                `The graded PDF could not be created${e instanceof Error && e.message ? ` (${e.message})` : ''}. Please try again.`,
            );
        }
    };

    const saveToList = () => {
        if (!result) return;
        const entry: GradedEntry = {
            name: learnerName.trim() || `Learner ${record.length + 1}`,
            section: section.trim(),
            score: earned,
            total: maxTotal,
            title: rubric.title,
            date: new Date().toLocaleDateString(),
        };
        if (isGroup) {
            const groupName = learnerName.trim() || `Group ${record.length + 1}`;
            const people = members.length > 0 ? members : [groupName];
            const rows = people.map((m) => ({ ...entry, name: m, group: groupName }));
            setRecord((r) => [...r, ...rows]);
            setSavedMsg(
                `Saved ${groupName} (${people.length} member${people.length === 1 ? '' : 's'}): ${earned} / ${maxTotal}`,
            );
            return;
        }
        setRecord((r) => [...r, entry]);
        setSavedMsg(`Saved ${entry.name}: ${earned} / ${maxTotal}`);
    };

    const nextLearner = () => {
        setLearnerName('');
        setMembersText('');
        setPhotos([]);
        setText('');
        setResult(null);
        setError(null);
        setSavedMsg(null);
    };

    const downloadCsv = () => {
        const header = ['Learner', 'Group', 'Grade & Section', 'Score', 'Total', 'Percent', 'Rubric', 'Date'];
        const rows = record.map((e) => [
            e.name,
            e.group ?? '',
            e.section,
            e.score,
            e.total,
            e.total > 0 ? `${Math.round((e.score / e.total) * 100)}%` : '',
            e.title,
            e.date,
        ]);
        const csv = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Rubric_Scores.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const inputCls =
        'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200';

    return (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
            <div>
                <h2 className="text-lg font-bold text-blue-900">Check &amp; grade an output</h2>
                <div
                    className="my-2 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm"
                    data-testid="rubric-in-use"
                >
                    <span className="font-semibold text-blue-900">Rubric used:</span>
                    <span className="font-medium text-slate-800">{rubric.title || 'Untitled rubric'}</span>
                    <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            rubric.source === 'uploaded' ? 'bg-amber-100 text-amber-900' : 'bg-blue-900 text-white'
                        }`}
                    >
                        {rubric.source === 'uploaded'
                            ? `Uploaded${rubric.sourceFile ? `: ${rubric.sourceFile}` : ''}`
                            : 'Generated in app'}
                    </span>
                    <span className="text-xs text-slate-600">
                        {rubric.criteria.length} criteria · {rubric.levelLabels.length} levels · {maxTotal} pts
                    </span>
                </div>
                <p className="text-sm text-slate-600">
                    Take a clear photo of the output (or several pages), or paste the written work. Scores follow
                    the rubric above.
                </p>
            </div>

            <div
                className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-1"
                role="group"
                aria-label="Individual / Group"
            >
                {(['Individual', 'Group'] as const).map((m) => {
                    const active = (m === 'Group') === isGroup;
                    return (
                        <button
                            key={m}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setIsGroup(m === 'Group')}
                            className={`rounded-md px-4 py-1.5 text-sm font-semibold ${
                                active ? 'bg-blue-900 text-white shadow' : 'text-slate-700 hover:bg-white'
                            }`}
                        >
                            {m}
                        </button>
                    );
                })}
            </div>

            <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="grading-style">
                    Grading style
                </label>
                <select
                    id="grading-style"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-auto"
                    value={leniency}
                    onChange={(e) => setLeniency(e.target.value as 'supportive' | 'strict')}
                >
                    <option value="supportive">Learner-friendly (at least 75% when there are no wrong facts)</option>
                    <option value="strict">Strict (follow the rubric exactly)</option>
                </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="learner-name">
                        {isGroup ? 'Group name' : 'Name of learner'}{' '}
                        <span className="font-normal text-slate-500">(optional)</span>
                    </label>
                    <input
                        id="learner-name"
                        className={inputCls}
                        value={learnerName}
                        onChange={(e) => setLearnerName(e.target.value)}
                        placeholder={isGroup ? 'e.g. Group 1 - Bayanihan' : 'e.g. Juan Dela Cruz'}
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="learner-section">
                        Grade &amp; section
                    </label>
                    <input
                        id="learner-section"
                        className={inputCls}
                        value={section}
                        onChange={(e) => setSection(e.target.value)}
                        placeholder={`e.g. ${rubric.gradeLevel} - Sampaguita`}
                    />
                </div>
                {isGroup && (
                    <div className="sm:col-span-2">
                        <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="group-members">
                            Group members{' '}
                            <span className="font-normal text-slate-500">
                                (optional, one per line or separated by commas)
                            </span>
                        </label>
                        <textarea
                            id="group-members"
                            rows={3}
                            className={inputCls}
                            value={membersText}
                            onChange={(e) => setMembersText(e.target.value)}
                            placeholder={'e.g.\nAna Cruz\nBen Santos\nCarla Reyes'}
                        />
                        {members.length > 0 && (
                            <p className="mt-1 text-xs text-slate-500">
                                {members.length} member{members.length === 1 ? '' : 's'}. Saving to the class list gives
                                each member the group score.
                            </p>
                        )}
                    </div>
                )}
            </div>

            <div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => cameraRef.current?.click()}
                        disabled={photos.length >= MAX_PHOTOS || preparing}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                        <Camera className="h-4 w-4" /> Take photo
                    </button>
                    <button
                        type="button"
                        onClick={() => uploadRef.current?.click()}
                        disabled={photos.length >= MAX_PHOTOS || preparing}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                        <ImagePlus className="h-4 w-4" /> Upload images
                    </button>
                    <span className="self-center text-xs text-slate-500">
                        {photos.length}/{MAX_PHOTOS} photos{photos.length > AI_BATCH ? ' · many pages take a little longer' : ''}
                    </span>
                    {preparing && <Loader2 className="h-4 w-4 animate-spin self-center text-blue-900" />}
                </div>
                <input
                    ref={cameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    aria-label="Take photo of output"
                    onChange={(e) => {
                        void addFiles(e.target.files);
                        e.target.value = '';
                    }}
                />
                <input
                    ref={uploadRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    aria-label="Upload images of output"
                    onChange={(e) => {
                        void addFiles(e.target.files);
                        e.target.value = '';
                    }}
                />
                {photos.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-3">
                        {photos.map((p, i) => (
                            <div key={p.id} className="relative">
                                <img
                                    src={p.url}
                                    alt={`Output page ${i + 1}`}
                                    className="h-28 w-28 rounded-lg object-cover ring-1 ring-slate-300"
                                />
                                <button
                                    type="button"
                                    onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))}
                                    aria-label={`Remove photo ${i + 1}`}
                                    className="absolute -right-2 -top-2 rounded-full bg-white p-1 text-slate-700 shadow ring-1 ring-slate-300 hover:text-red-600"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="learner-text">
                    Written work <span className="font-normal text-slate-500">(optional: type or paste essays, answers, scripts)</span>
                </label>
                <textarea
                    id="learner-text"
                    rows={4}
                    className={inputCls}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Paste the learner's essay or answers here, or add photos above"
                />
            </div>

            {error && (
                <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <button
                type="button"
                onClick={check}
                disabled={loading || preparing}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-base font-bold text-blue-950 shadow hover:bg-amber-400 disabled:cursor-wait disabled:opacity-70 sm:w-auto"
            >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ScanLine className="h-5 w-5" />}
                {loading ? progress ?? 'Checking and fact-checking… (up to 1–2 minutes)' : 'Check & Grade'}
            </button>

            {result && (
                <div className="space-y-4 border-t border-slate-200 pt-4" data-testid="grade-result">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-900 px-4 py-3 text-white">
                        <div>
                            <p className="text-xs uppercase tracking-wide text-blue-200">Total score</p>
                            <p className="text-2xl font-bold" data-testid="grade-total">
                                {earned} / {maxTotal}{' '}
                                <span className="text-base font-semibold text-amber-300">({percent}%)</span>
                            </p>
                        </div>
                        <p className="text-sm text-blue-100">{learnerName || (isGroup ? 'Group' : 'Learner')}
                            {isGroup && members.length > 0 ? ` · ${members.length} members` : ''}</p>
                    </div>

                    {result.issues && result.issues.length > 0 && (
                        <div
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
                            data-testid="grade-issues"
                        >
                            <p className="mb-1 font-semibold">Deductions found ({result.issues.length})</p>
                            <p className="mb-2 flex flex-wrap gap-1 text-[11px]">
                                <span className="rounded bg-red-600 px-1.5 py-0.5 font-bold text-white">Wrong fact</span>
                                <span className="rounded bg-orange-500 px-1.5 py-0.5 font-bold text-white">Missing</span>
                                <span className="rounded bg-amber-200 px-1.5 py-0.5 font-bold text-amber-900">Quality</span>
                            </p>
                            <ul className="list-disc space-y-1 pl-5">
                                {result.issues.map((s, i) => {
                                    const m = s.match(/^(.*?):\s*(Incorrect|Missing|Deduction):\s*([\s\S]*)$/);
                                    const kind = m ? m[2] : '';
                                    const tag =
                                        kind === 'Incorrect'
                                            ? { label: 'Wrong fact', cls: 'bg-red-600 text-white' }
                                            : kind === 'Missing'
                                              ? { label: 'Missing', cls: 'bg-orange-500 text-white' }
                                              : kind === 'Deduction'
                                                ? { label: 'Quality', cls: 'bg-amber-200 text-amber-900' }
                                                : null;
                                    return (
                                        <li key={i}>
                                            {tag && (
                                                <span
                                                    className={`mr-1 rounded px-1.5 py-0.5 text-[11px] font-bold ${tag.cls}`}
                                                >
                                                    {tag.label}
                                                </span>
                                            )}
                                            {m ? `${m[1]}: ${m[3]}` : s}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    {result.adjustment && (
                        <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                            {result.adjustment}
                        </p>
                    )}

                    {result.verifiedOnline && result.verifiedOnline.length > 0 && (
                        <div
                            className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900"
                            data-testid="grade-verified-online"
                        >
                            <p className="mb-1 font-semibold">
                                ✓ Verified online, not deducted ({result.verifiedOnline.length})
                            </p>
                            <ul className="list-disc space-y-1 break-words pl-5">
                                {result.verifiedOnline.map((s, i) => (
                                    <li key={i}>{s}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {result.pleaseCheck && result.pleaseCheck.length > 0 && (
                        <div
                            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                            data-testid="grade-please-check"
                        >
                            <p className="mb-1 font-semibold">
                                Please check (not deducted) ({result.pleaseCheck.length})
                            </p>
                            <p className="mb-1 text-xs">
                                The app searched online but could not find a clear source for these. Adjust the
                                score yourself only if one is wrong.
                            </p>
                            <ul className="list-disc space-y-1 pl-5">
                                {result.pleaseCheck.map((s, i) => (
                                    <li key={i}>{s}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {result.note && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                            {result.note}
                        </p>
                    )}

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[640px] border-collapse text-sm">
                            <thead>
                                <tr className="bg-blue-50 text-left">
                                    <th className="border border-slate-300 p-2">Criterion</th>
                                    <th className="w-48 border border-slate-300 p-2">Level</th>
                                    <th className="w-28 border border-slate-300 p-2">Score</th>
                                    <th className="border border-slate-300 p-2">Reason</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rubric.criteria.map((c, i) => {
                                    const g = result.grades[i];
                                    const ranges = criterionRanges(c, levels);
                                    return (
                                        <tr key={i} className="align-top">
                                            <td className="border border-slate-300 p-2 font-semibold">{c.name}</td>
                                            <td className="border border-slate-300 p-2">
                                                <select
                                                    aria-label={`Level for ${c.name}`}
                                                    className="w-full rounded border border-slate-300 px-1 py-1 text-sm"
                                                    value={g.levelIndex}
                                                    onChange={(e) => setLevel(i, parseInt(e.target.value, 10))}
                                                >
                                                    {rubric.levelLabels.map((l, li) => (
                                                        <option key={li} value={li}>
                                                            {l} ({formatRange(ranges[li])})
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="border border-slate-300 p-2">
                                                <div className="flex items-center gap-1">
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        max={c.maxPoints}
                                                        aria-label={`Score for ${c.name}`}
                                                        className="w-14 rounded border border-slate-300 px-1 py-1 text-sm"
                                                        value={g.score}
                                                        onChange={(e) => setScore(i, e.target.value)}
                                                    />
                                                    <span className="text-slate-500">/ {c.maxPoints}</span>
                                                </div>
                                            </td>
                                            <td className="border border-slate-300 p-2 text-slate-700">{g.justification}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                        <div className="md:col-span-3">
                            <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="feedback">
                                Feedback to the learner
                            </label>
                            <textarea
                                id="feedback"
                                rows={3}
                                className={inputCls}
                                value={result.overallFeedback}
                                onChange={(e) => setResult((r) => (r ? { ...r, overallFeedback: e.target.value } : r))}
                            />
                        </div>
                        <div className="md:col-span-3 grid gap-4 sm:grid-cols-2">
                            <div className="rounded-lg bg-green-50 p-3 text-sm">
                                <p className="mb-1 font-semibold text-green-900">Strengths</p>
                                <ul className="list-disc space-y-1 pl-5 text-green-900">
                                    {result.strengths.map((s, i) => (
                                        <li key={i}>{s}</li>
                                    ))}
                                </ul>
                            </div>
                            <div className="rounded-lg bg-orange-50 p-3 text-sm">
                                <p className="mb-1 font-semibold text-orange-900">Areas for improvement</p>
                                <ul className="list-disc space-y-1 pl-5 text-orange-900">
                                    {result.improvements.map((s, i) => (
                                        <li key={i}>{s}</li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={downloadGraded}
                            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-blue-950 shadow hover:bg-amber-400"
                        >
                            <FileDown className="h-4 w-4" /> Download graded PDF
                        </button>
                        <button
                            type="button"
                            onClick={saveToList}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                        >
                            <CheckCircle2 className="h-4 w-4" /> Save to class list
                        </button>
                        <button
                            type="button"
                            onClick={nextLearner}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                        >
                            <UserPlus className="h-4 w-4" /> {isGroup ? 'Grade next group' : 'Grade next learner'}
                        </button>
                        <button
                            type="button"
                            onClick={check}
                            disabled={loading}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                        >
                            <RotateCcw className="h-4 w-4" /> Re-check
                        </button>
                    </div>
                    {savedMsg && <p className="text-sm font-medium text-green-700">{savedMsg}</p>}
                    <p className="text-xs text-slate-500">
                        AI-suggested scores. Please review and adjust before recording grades. Photos are only used for
                        checking and are not saved.
                    </p>
                </div>
            )}

            {record.length > 0 && (
                <div className="border-t border-slate-200 pt-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold text-blue-900">Class list ({record.length})</h3>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={downloadCsv}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                            >
                                <Download className="h-4 w-4" /> Download CSV
                            </button>
                            <button
                                type="button"
                                onClick={() => setRecord([])}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                            >
                                <Trash2 className="h-4 w-4" /> Clear list
                            </button>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[480px] border-collapse text-sm">
                            <thead>
                                <tr className="bg-slate-50 text-left">
                                    <th className="border border-slate-200 p-2">#</th>
                                    <th className="border border-slate-200 p-2">Learner</th>
                                    <th className="border border-slate-200 p-2">Group</th>
                                    <th className="border border-slate-200 p-2">Section</th>
                                    <th className="border border-slate-200 p-2">Score</th>
                                    <th className="border border-slate-200 p-2">Rubric</th>
                                </tr>
                            </thead>
                            <tbody>
                                {record.map((e, i) => (
                                    <tr key={i}>
                                        <td className="border border-slate-200 p-2">{i + 1}</td>
                                        <td className="border border-slate-200 p-2">{e.name}</td>
                                        <td className="border border-slate-200 p-2">{e.group ?? ''}</td>
                                        <td className="border border-slate-200 p-2">{e.section}</td>
                                        <td className="border border-slate-200 p-2 font-semibold">
                                            {e.score} / {e.total}
                                        </td>
                                        <td className="border border-slate-200 p-2 text-slate-600">{e.title}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </section>
    );
}
