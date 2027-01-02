// The shared first steps of PanindutAi and Learning Materials: upload a lesson plan in any format, ILAW reads it and
// shows what it found, and the teacher chooses the sessions to make. Nothing is generated before she has checked it.
import { useRef, useState } from 'react';
import { Check, Loader2, Minus, Plus, RotateCw, Upload } from 'lucide-react';
import { REF_ACCEPTED_FILES, REF_MAX_OCR, extractReferencePhotos, extractReferenceText, isImageFile } from '../lib/fileText';
import { MAX_SESSIONS, PLAN_MAX_CHARS, blankSession, scanPlan, withCount, onlySession } from '../lib/planScan';
import type { PlanScan } from '../lib/planScan';

export interface ReadPlan {
    text: string;
    scan: PlanScan;
    sessions: number[];
}

const field = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-navy focus:ring-2 focus:ring-navy/20';

/** The sessions found, to choose from. */
export function SessionPicker(props: { scan: PlanScan; chosen: number[]; disabled?: boolean; onChange: (sessions: number[]) => void }) {
    const { scan, chosen } = props;
    const all = scan.sessions.flatMap((x, i) => (x.unmade ? [] : [i + 1]));
    const every = chosen.length === all.length;
    const failed = scan.sessions.flatMap((x, i) => (x.failed ? [i + 1] : []));
    return (
        <>
            {failed.length > 0 && (
                <p role="alert" className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                    Session {failed.join(', ')} of this lesson plan is not finished, so nothing can be made from it yet. Open the plan in MugnAi and tap &quot;Retry failed parts&quot; first.
                </p>
            )}
            {all.length > 1 && (
                <button type="button" disabled={props.disabled} onClick={() => props.onChange(every ? [] : all)} className="mt-1 text-sm font-semibold text-navy underline underline-offset-2">
                    {every ? 'Clear all' : 'Choose all ' + all.length}
                </button>
            )}
            <ul className="mt-2 space-y-2" aria-label="Sessions">
                {scan.sessions.map((x, i) => {
                    const k = i + 1;
                    if (x.unmade) return null;
                    const on = chosen.includes(k);
                    return (
                        <li key={k}>
                            <label className={'flex cursor-pointer items-start gap-3 rounded-xl border bg-white px-3 py-3 ' + (on ? 'border-navy ring-1 ring-navy' : 'border-stone-300')}>
                                <input
                                    type="checkbox"
                                    className="mt-0.5 h-5 w-5 shrink-0 accent-amber-700"
                                    checked={on}
                                    disabled={props.disabled}
                                    onChange={() => props.onChange(on ? chosen.filter((y) => y !== k) : [...chosen, k].sort((a, b) => a - b))}
                                />
                                <span className="min-w-0">
                                    <span className="block text-sm font-semibold text-navy">
                                        {x.label}
                                        {x.title ? ': ' + x.title : ''}
                                    </span>
                                    {x.activity && <span className="mt-0.5 line-clamp-2 block text-xs text-stone-600">{x.activity}</span>}
                                </span>
                            </label>
                        </li>
                    );
                })}
            </ul>
        </>
    );
}

export default function PlanUpload(props: { value: ReadPlan | null; disabled: boolean; onChange: (v: ReadPlan | null) => void; makes: string }) {
    const { value } = props;
    const [name, setName] = useState('');
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    // The text already read, so a failed session check can be tried again without reading the file again.
    const [text, setText] = useState('');
    const run = useRef(0);

    const scan = async (all: string, id: number) => {
        setError('');
        setStatus('Finding the sessions in your lesson plan…');
        try {
            const c = await scanPlan(all);
            if (run.current !== id) return;
            props.onChange({ text: all, scan: c, sessions: onlySession(c) });
        } catch (e) {
            if (run.current === id) setError((e as Error).message || 'The sessions could not be read. Please try again.');
        } finally {
            if (run.current === id) setStatus('');
        }
    };

    const read = async (fs: File[]) => {
        if (!fs.length) return;
        const id = ++run.current;
        const say = (m: string) => run.current === id && setStatus(m);
        setName(fs.map((f) => f.name).join(', '));
        setError('');
        setInfo('');
        setText('');
        props.onChange(null);
        say('Reading the file…');
        try {
            const photos = fs.filter(isImageFile);
            const parts: string[] = [];
            for (const f of fs.filter((x) => !isImageFile(x))) parts.push((await extractReferenceText(f, say)).text);
            if (photos.length) parts.push((await extractReferencePhotos(photos, say)).text);
            const all = parts.join('\n\n').trim();
            if (run.current !== id) return;
            if (all.replace(/\[(PDF page|Photo) \d+\]/g, '').trim().length < 80) throw new Error('Very little text could be read. Upload a clearer file, or photos of each page taken straight on, in good light.');
            // A plan of ILAW downloaded while a session was missing: nothing could follow it.
            if (/Session \d+ could not be generated\. Use .Retry failed parts|Sesyon \d+ ay hindi nagawa\. Pindutin ang .Retry failed parts/.test(all)) throw new Error('This ILAW lesson plan is not finished: one of its sessions is missing. Open it in MugnAi, tap "Retry failed parts", then use it here.');
            const notes: string[] = [];
            if (photos.length > REF_MAX_OCR) notes.push('Only the first ' + REF_MAX_OCR + ' photos were read.');
            if (all.length > PLAN_MAX_CHARS) notes.push('This plan is very long, so only its first part was read. If a session is missing, upload just the pages of that week.');
            setInfo(notes.join(' '));
            setText(all);
            await scan(all, id);
        } catch (e) {
            if (run.current === id) {
                setError((e as Error).message || 'The file could not be read.');
                setStatus('');
            }
        }
    };

    const edit = (change: Partial<PlanScan>) => value && props.onChange({ ...value, scan: { ...value.scan, ...change } });
    const setCount = (n: number) => {
        if (!value) return;
        const c = withCount(value.scan, n);
        props.onChange({ ...value, scan: c, sessions: value.sessions.filter((k) => k <= c.sessions.length) });
    };
    const c = value ? value.scan : null;
    const step = 'flex h-9 w-9 items-center justify-center rounded-lg border border-stone-300 bg-white text-navy disabled:opacity-40';

    return (
        <>
            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">1. Upload your lesson plan</h2>
                <p className="mt-1 text-xs text-stone-600">Any format: DLL, DLP, detailed or semi-detailed, 4As, 5Es, 7Es, MATATAG, ILAW… as Word (.docx), PDF, or photos of the printed pages. Please remove learners' names first.</p>
                <label className={'mt-2 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-stone-300 bg-white px-4 py-6 text-center hover:border-navy ' + (props.disabled ? 'pointer-events-none opacity-60' : '')}>
                    <Upload className="h-7 w-7 text-navy" />
                    <span className="max-w-full break-words text-sm font-semibold text-navy">{name || 'Choose a file or photos'}</span>
                    <span className="text-xs text-stone-500">Word, PDF, text, or up to {REF_MAX_OCR} photos</span>
                    <input
                        type="file"
                        multiple
                        accept={REF_ACCEPTED_FILES}
                        className="sr-only"
                        disabled={props.disabled}
                        onChange={(e) => {
                            const fs = Array.from(e.target.files || []);
                            // The same file can be chosen again after it was corrected.
                            e.target.value = '';
                            void read(fs);
                        }}
                    />
                </label>
                {status && (
                    <p className="mt-2 flex items-center gap-2 text-sm text-stone-700" role="status">
                        <Loader2 className="h-4 w-4 animate-spin" /> {status}
                    </p>
                )}
                {error && (
                    <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
                        <p>{error}</p>
                        {text && (
                            <button type="button" onClick={() => void scan(text, ++run.current)} className="mt-2 inline-flex items-center gap-1.5 font-semibold underline">
                                <RotateCw className="h-4 w-4" /> Try again
                            </button>
                        )}
                    </div>
                )}
                {info && <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{info}</p>}
            </section>

            {value && c && (
                <section className="pane rounded-3xl p-5">
                    <h2 className="step-title">2. Check what ILAW read</h2>
                    <div className="mt-2 grid grid-cols-2 gap-3 text-sm font-semibold text-stone-800">
                        <label className="col-span-2">
                            Lesson title
                            <input value={c.title} disabled={props.disabled} onChange={(e) => edit({ title: e.target.value })} className={field + ' mt-1'} />
                        </label>
                        <label>
                            Subject
                            <input value={c.subject} disabled={props.disabled} onChange={(e) => edit({ subject: e.target.value })} placeholder="e.g. Science" className={field + ' mt-1'} />
                        </label>
                        <label>
                            Grade level
                            <input value={c.gradeLevel} disabled={props.disabled} onChange={(e) => edit({ gradeLevel: e.target.value })} placeholder="e.g. Grade 8" className={field + ' mt-1'} />
                        </label>
                        <label className="col-span-2 sm:col-span-1">
                            Language
                            <select value={c.language} disabled={props.disabled} onChange={(e) => edit({ language: e.target.value as PlanScan['language'] })} className={field + ' mt-1'}>
                                <option>English</option>
                                <option>Filipino</option>
                            </select>
                        </label>
                    </div>
                </section>
            )}

            {value && c && (
                <section className="pane rounded-3xl p-5">
                    <h2 className="step-title">3. Choose the sessions</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
                        <Check className="h-4 w-4 shrink-0" /> {c.sessions.length === 1 ? 'ILAW found 1 session.' : 'ILAW found ' + c.sessions.length + ' sessions.'} {props.makes}
                    </p>
                    <SessionPicker scan={c} chosen={value.sessions} disabled={props.disabled} onChange={(sessions) => props.onChange({ ...value, sessions })} />
                    <div className="mt-3 flex items-center gap-2 text-sm text-stone-700">
                        <span className="flex-1">Wrong number of sessions? Correct it:</span>
                        <button type="button" className={step} aria-label="One session less" disabled={props.disabled || c.sessions.length <= 1} onClick={() => setCount(c.sessions.length - 1)}>
                            <Minus className="h-4 w-4" />
                        </button>
                        <b className="w-6 text-center text-navy">{c.sessions.length}</b>
                        <button type="button" className={step} aria-label="One session more" disabled={props.disabled || c.sessions.length >= MAX_SESSIONS} onClick={() => setCount(c.sessions.length + 1)}>
                            <Plus className="h-4 w-4" />
                        </button>
                    </div>
                </section>
            )}
        </>
    );
}

export const sessionName = (scan: PlanScan, k: number) => (scan.sessions[k - 1] || blankSession(k, scan.language)).label;
