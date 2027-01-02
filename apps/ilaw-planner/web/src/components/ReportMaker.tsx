// PanindutAi, "Report or presentation": a student writes the topic (and may give her own paper or notes), and ILAW makes
// the slides she presents, with what to say under each one.
import { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, Upload, X } from 'lucide-react';
import DesignGallery from './DesignGallery';
import MadeDecks from './MadeDecks';
import { useSpend } from './Spend';
import { REF_ACCEPTED_FILES, REF_MAX_OCR, extractReferencePhotos, extractReferenceText, isImageFile } from '../lib/fileText';
import { costNote, creditsReady, lessonFor, refreshCredits, useCredits } from '../lib/credits';
import type { DeckEntry } from '../lib/deckLibrary';
import type { DesignId } from '../lib/designs';
import { makeFreeDeck } from '../lib/makeFreeDeck';
import { LEVELS, REPORT_KINDS, TALK_TIMES, referencesOf } from '../lib/reportDeck';
import type { ReportAsk, ReportKind } from '../lib/reportDeck';

const field = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-navy focus:ring-2 focus:ring-navy/20';
const label = 'block text-sm font-semibold text-stone-800';
const MAX_TEXT = 55000;

/** Who presents stays on this device, so it is typed once. */
const ME = 'ilaw.report.me';
interface Me {
    presenters: string;
    course: string;
    school: string;
    level: string;
}
function loadMe(): Me {
    const none = { presenters: '', course: '', school: '', level: LEVELS[0] };
    try {
        const v = JSON.parse(localStorage.getItem(ME) || 'null') as Partial<Me> | null;
        const t = (x: unknown) => (typeof x === 'string' ? x.slice(0, 600) : '');
        return v ? { presenters: t(v.presenters), course: t(v.course), school: t(v.school), level: LEVELS.includes(t(v.level)) ? t(v.level) : LEVELS[0] } : none;
    } catch {
        return none;
    }
}

export default function ReportMaker(props: { openLibrary: () => void }) {
    const [kind, setKind] = useState<ReportKind>('topic');
    const [topic, setTopic] = useState('');
    const [me, setMe] = useState<Me>(loadMe);
    const [notes, setNotes] = useState('');
    const [file, setFile] = useState<{ name: string; text: string } | null>(null);
    const [reading, setReading] = useState('');
    const [fileError, setFileError] = useState('');
    const [references, setReferences] = useState('');
    const [minutes, setMinutes] = useState(10);
    const [language, setLanguage] = useState('English');
    const [design, setDesign] = useState<DesignId>('editorial');
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [made, setMade] = useState<DeckEntry[]>([]);
    const [noRefs, setNoRefs] = useState(false);
    const top = useRef<HTMLDivElement>(null);
    const run = useRef(0);
    const credit = useCredits();
    const spend = useSpend();
    const k = REPORT_KINDS.find((x) => x.id === kind)!;

    useEffect(() => {
        try {
            localStorage.setItem(ME, JSON.stringify(me));
        } catch {
            // typed again next time
        }
    }, [me]);

    const read = async (fs: File[]) => {
        if (!fs.length) return;
        const id = ++run.current;
        const say = (m: string) => run.current === id && setReading(m);
        setFileError('');
        setFile(null);
        say('Reading the file…');
        try {
            const photos = fs.filter(isImageFile);
            const parts: string[] = [];
            for (const f of fs.filter((x) => !isImageFile(x))) parts.push((await extractReferenceText(f, say)).text);
            if (photos.length) parts.push((await extractReferencePhotos(photos, say)).text);
            const all = parts.join('\n\n').trim();
            if (run.current !== id) return;
            if (all.replace(/\[(PDF page|Photo) \d+\]/g, '').trim().length < 80) throw new Error('Very little text could be read. Upload a clearer file, or type the main points below.');
            setFile({ name: fs.map((f) => f.name).join(', '), text: all });
        } catch (e) {
            if (run.current === id) setFileError((e as Error).message || 'The file could not be read.');
        } finally {
            if (run.current === id) setReading('');
        }
    };

    // A long paper: its beginning and its end (the results, the conclusion) are both kept.
    const long = !!file && file.text.length > MAX_TEXT;
    const fileText = !file ? '' : long ? file.text.slice(0, MAX_TEXT * 0.55) + '\n\n[...]\n\n' + file.text.slice(-MAX_TEXT * 0.45) : file.text;
    const ask: ReportAsk = { kind, topic: topic.trim(), material: [notes.trim(), fileText].filter(Boolean).join('\n\n'), presenters: me.presenters, course: me.course, school: me.school, minutes, references };
    // What a purchase is for: names, references, time and design can be corrected today without paying again.
    const asked = ['report', kind, topic.trim(), notes.trim(), fileText, language];
    const needsPaper = kind === 'research' && ask.material.length < 300;
    const ready = topic.trim().length >= 5 && !needsPaper && !reading;
    const grade = me.level === 'Work or community' ? '' : me.level;

    const generate = async () => {
        setError('');
        let paid: Awaited<ReturnType<typeof lessonFor>> | null = null;
        if (await creditsReady()) {
            try {
                paid = await lessonFor('t', asked);
                if (!(await spend.ask({ lesson: paid.lesson, label: topic.trim().slice(0, 100) || 'Report', units: [{ kind: 'ppt', session: 0 }] }))) return;
                paid.start();
            } catch (e) {
                setError((e as Error).message);
                return;
            }
        }
        setMade([]);
        const out: DeckEntry[] = [];
        try {
            out.push(await makeFreeDeck({ k: 0, lesson: paid ? paid.lesson : '', plan: null, mode: 'prompt', request: topic.trim(), language, grade, subject: me.course.trim(), term: '', count: 0, design, report: ask, say: setBusy }));
            setNoRefs(!referencesOf(ask).length);
            setMade(out);
        } catch (e) {
            setError((e as Error).message || 'Could not make the PowerPoint. Please try again.');
        }
        if (paid) {
            paid.finish(out.map((x) => x.session), out.length > 0);
            void refreshCredits();
        }
        setBusy('');
        window.setTimeout(() => top.current && top.current.scrollIntoView({ behavior: 'smooth' }), 50);
    };

    return (
        <div ref={top} className="space-y-6">
            {spend.dialog}
            <MadeDecks made={made} openLibrary={props.openLibrary} note={'Read every slide before you present: what to say is in the notes under each slide.' + (noRefs ? ' It has no References slide because none were given. Add yours in step 4 and make it again.' : '')} />
            {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>}

            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">1. What will you present?</h2>
                <div className="mt-2 grid gap-2 sm:grid-cols-3" role="group" aria-label="Kind of presentation">
                    {REPORT_KINDS.map((x) => (
                        <button key={x.id} type="button" aria-pressed={kind === x.id} disabled={!!busy} onClick={() => setKind(x.id)} className={'rounded-xl border px-3 py-2.5 text-left ' + (kind === x.id ? 'border-navy bg-navy text-white' : 'border-stone-300 bg-white text-navy')}>
                            <span className="block text-sm font-semibold">{x.label}</span>
                            <span className={'block text-xs ' + (kind === x.id ? 'text-white/85' : 'text-stone-600')}>{x.about}</span>
                        </button>
                    ))}
                </div>
                <label className={label + ' mt-4'}>
                    {k.ask}
                    <textarea value={topic} maxLength={500} disabled={!!busy} onChange={(e) => setTopic(e.target.value)} rows={4} placeholder={k.example} className={field + ' mt-1'} />
                </label>
            </section>

            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">2. Who will present?</h2>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className={label + ' sm:col-span-2'}>
                        Your name or group members
                        <textarea value={me.presenters} disabled={!!busy} onChange={(e) => setMe({ ...me, presenters: e.target.value })} rows={2} placeholder="Separate the names with commas" className={field + ' mt-1'} />
                    </label>
                    <label className={label}>
                        Course or subject
                        <input value={me.course} maxLength={80} disabled={!!busy} onChange={(e) => setMe({ ...me, course: e.target.value })} placeholder="e.g. Introduction to Psychology" className={field + ' mt-1'} />
                    </label>
                    <label className={label}>
                        School
                        <input value={me.school} maxLength={80} disabled={!!busy} onChange={(e) => setMe({ ...me, school: e.target.value })} placeholder="Optional" className={field + ' mt-1'} />
                    </label>
                    <label className={label}>
                        Level
                        <select value={me.level} disabled={!!busy} onChange={(e) => setMe({ ...me, level: e.target.value })} className={field + ' mt-1'}>
                            {LEVELS.map((x) => (
                                <option key={x}>{x}</option>
                            ))}
                        </select>
                    </label>
                </div>
            </section>

            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">
                    3. {kind === 'research' ? 'Your paper' : 'Your notes or readings'} {kind !== 'research' && <span className="font-normal text-stone-500">(optional)</span>}
                </h2>
                <p className="mt-1 text-xs text-stone-600">{kind === 'research' ? 'Needed, so the results on the slides are your own and not made up.' : 'With these, the slides follow what your teacher gave you.'}</p>
                {file ? (
                    <p className="mt-2 flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm">
                        <span className="min-w-0 flex-1 truncate font-semibold text-navy">{file.name}</span>
                        <button type="button" disabled={!!busy} onClick={() => setFile(null)} aria-label="Remove the file" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100">
                            <X className="h-4 w-4" />
                        </button>
                    </p>
                ) : (
                    <label className={'mt-2 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-stone-300 bg-white px-4 py-5 text-center hover:border-navy ' + (busy || reading ? 'pointer-events-none opacity-60' : '')}>
                        <Upload className="h-6 w-6 text-navy" />
                        <span className="text-sm font-semibold text-navy">Choose a file or photos</span>
                        <span className="text-xs text-stone-500">Word, PDF, text, or up to {REF_MAX_OCR} photos</span>
                        <input
                            type="file"
                            multiple
                            accept={REF_ACCEPTED_FILES}
                            className="sr-only"
                            disabled={!!busy || !!reading}
                            onChange={(e) => {
                                const fs = Array.from(e.target.files || []);
                                e.target.value = '';
                                void read(fs);
                            }}
                        />
                    </label>
                )}
                {reading && (
                    <p className="mt-2 flex items-center gap-2 text-sm text-stone-700" role="status">
                        <Loader2 className="h-4 w-4 animate-spin" /> {reading}
                    </p>
                )}
                {fileError && (
                    <p className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
                        {fileError}
                    </p>
                )}
                {long && <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This file is very long, so some of its middle pages were not read. Type what must not be missed below.</p>}
                <label className={label + ' mt-3'}>
                    Points you must include
                    <textarea value={notes} maxLength={4000} disabled={!!busy} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Type or paste your notes, or your teacher's instructions" className={field + ' mt-1'} />
                </label>
            </section>

            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">
                    4. References <span className="font-normal text-stone-500">(optional)</span>
                </h2>
                <p className="mt-1 text-xs text-stone-600">ILAW shows only the references you give. It never makes one up. If your file has its own list, that one is used.</p>
                <textarea value={references} maxLength={6000} disabled={!!busy} onChange={(e) => setReferences(e.target.value)} rows={3} placeholder="One reference on each line" aria-label="References" className={field + ' mt-2'} />
            </section>

            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">5. Time and language</h2>
                <div className="mt-2 grid grid-cols-2 gap-3">
                    <label className={label}>
                        How long is your talk?
                        <select value={minutes} disabled={!!busy} onChange={(e) => setMinutes(Number(e.target.value))} className={field + ' mt-1'}>
                            {TALK_TIMES.map((t) => (
                                <option key={t.minutes} value={t.minutes}>
                                    {t.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={label}>
                        Language
                        <select value={language} disabled={!!busy} onChange={(e) => setLanguage(e.target.value)} className={field + ' mt-1'}>
                            <option>English</option>
                            <option>Filipino</option>
                        </select>
                    </label>
                </div>
            </section>

            <section className="pane rounded-3xl p-5">
                <h2 className="step-title">6. Choose the design</h2>
                <div className="mt-2">
                    <DesignGallery value={design} onChange={setDesign} />
                </div>
            </section>

            <div className="pg-dock">
                <button type="button" disabled={!ready || !!busy} onClick={generate} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-base font-bold text-white shadow-sm disabled:opacity-50">
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
                    {busy || (topic.trim().length < 5 ? 'Write your topic first' : needsPaper ? 'Add your paper first' : 'Generate my presentation' + (credit ? ' · ' + costNote('t', asked, [{ kind: 'ppt', session: 0 }], credit.prices) : ''))}
                </button>
                {busy && <p className="mt-1.5 text-center text-xs text-stone-600">This takes 1-3 minutes. Keep the app open.</p>}
            </div>
        </div>
    );
}
