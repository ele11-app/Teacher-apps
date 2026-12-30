// Learning Materials: the IMs of chosen sessions, made from a lesson plan the teacher already has (uploaded in any
// format, or made in MugnAi). Every set made is kept on this device and can be downloaded again as Word files.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, FileStack, Loader2, Sparkles, Trash2, Upload } from 'lucide-react';
import ImsPanel from './components/ImsPanel';
import PlanUpload, { SessionPicker, sessionName } from './components/PlanUpload';
import type { ReadPlan } from './components/PlanUpload';
import { downloadDocx } from './lib/docxExport';
import { PAPERS } from './lib/exportDoc';
import type { PaperKey } from './lib/exportDoc';
import { downloadIms, findIms } from './lib/ims';
import { drawMath } from './lib/mathDraw';
import type { ImItem } from './lib/ims';
import { costNote, creditsReady, lessonFor, refreshCredits, useCredits } from './lib/credits';
import { useSpend } from './components/Spend';
import { loadPictures } from './lib/pictures';
import { IMS_EVENT, deleteImSet, imPictureIds, loadImSets, makeSessionIms, planDataOf, saveImSet } from './lib/planIms';
import type { ImSet } from './lib/planIms';
import { scanOfSaved, textOfSaved } from './lib/planScan';
import { loadPlans, newId } from './lib/storage';
import { renderMaterials } from './renderPlan';
import type { SavedPlan } from './types';

const field = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-navy focus:ring-2 focus:ring-navy/20';

/** One set of materials: its Word files and how it looks. */
function SetView(props: { set: ImSet; onDelete?: () => void }) {
    const { set } = props;
    const doc = useRef<HTMLDivElement>(null);
    const [pics, setPics] = useState<Record<string, string> | null>(null);
    const [items, setItems] = useState<ImItem[]>([]);
    const [paper, setPaper] = useState<PaperKey>('a4');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [confirm, setConfirm] = useState(false);
    useEffect(() => {
        let on = true;
        void loadPictures(imPictureIds(set)).then((p) => on && setPics(p));
        return () => {
            on = false;
        };
    }, [set]);
    const html = useMemo(() => (pics ? renderMaterials(planDataOf(set), pics) : ''), [set, pics]);
    useEffect(() => {
        if (!doc.current || !html) return;
        setItems(findIms(doc.current));
        void drawMath(doc.current);
    }, [html]);
    const name = 'IMs - ' + (set.scan.title || 'Lesson') + ' - ' + set.made.map((m) => 'S' + m.session).join(' ');
    const safely = async (fn: () => Promise<void>) => {
        setError('');
        try {
            await fn();
        } catch (e) {
            setError((e as Error).message || 'Could not make the Word file.');
        }
    };
    if (!pics) return <p className="text-sm text-stone-600">Opening the materials…</p>;
    return (
        <div>
            <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm font-semibold text-stone-800">
                    Paper
                    <select value={paper} onChange={(e) => setPaper(e.target.value as PaperKey)} className={field + ' mt-1'}>
                        {(Object.keys(PAPERS) as PaperKey[]).map((k) => (
                            <option key={k} value={k}>
                                {PAPERS[k].label}
                            </option>
                        ))}
                    </select>
                </label>
                <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true);
                        await safely(() => downloadDocx(doc.current!, name, paper));
                        setBusy(false);
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Complete set with answer keys (Word)
                </button>
            </div>
            {error && <p className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
            <ImsPanel items={items} disabled={busy} paperLabel={PAPERS[paper].label} onDownload={(list, what) => safely(() => downloadIms(doc.current!, list, name + ' - ' + what, paper))} />
            <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 bg-white p-4 sm:p-8">
                <div ref={doc} className="ilaw-doc" dangerouslySetInnerHTML={{ __html: html }} />
            </div>
            <p className="mt-2 text-xs text-stone-600">Made by AI from your lesson plan. Check the facts and answer keys before you use them.</p>
            {props.onDelete &&
                (confirm ? (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                        <span className="flex-1">Delete these materials from this device?</span>
                        <button type="button" onClick={() => setConfirm(false)} className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold text-stone-800">
                            Cancel
                        </button>
                        <button type="button" onClick={props.onDelete} className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white">
                            Delete
                        </button>
                    </div>
                ) : (
                    <button type="button" onClick={() => setConfirm(true)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-red-700">
                        <Trash2 className="h-4 w-4" /> Delete
                    </button>
                ))}
        </div>
    );
}

export default function Ims(props: { path: string[]; go: (hash: string) => void; up: (parent: string) => void }) {
    const plans = useMemo(() => loadPlans().filter((p) => !!p.data && p.data.frame.sessions.length > 0), []);
    const [source, setSource] = useState<'upload' | 'saved'>(() => (plans.length ? 'saved' : 'upload'));
    const [plan, setPlan] = useState<ReadPlan | null>(null);
    const [planId, setPlanId] = useState('');
    const [request, setRequest] = useState('');
    const [busy, setBusy] = useState('');
    const [errors, setErrors] = useState<string[]>([]);
    const [made, setMade] = useState<ImSet | null>(null);
    const [sets, setSets] = useState<ImSet[]>(loadImSets);
    const credit = useCredits();
    const spend = useSpend();
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const f = () => setSets(loadImSets());
        window.addEventListener(IMS_EVENT, f);
        return () => window.removeEventListener(IMS_EVENT, f);
    }, []);

    const pick = (p: SavedPlan) => {
        const scan = scanOfSaved(p.data!);
        setPlanId(p.id);
        setPlan({ text: textOfSaved(p.html), scan, sessions: scan.sessions.length === 1 ? [1] : [] });
    };

    const missing = !plan ? 'Choose a lesson plan first' : !plan.scan.subject.trim() ? 'Type the subject first' : !plan.scan.gradeLevel.trim() ? 'Type the grade level first' : !plan.sessions.length ? 'Choose a session' : '';

    const generate = async () => {
        if (!plan || missing) return;
        setErrors([]);
        let paid: Awaited<ReturnType<typeof lessonFor>> | null = null;
        if (await creditsReady()) {
            try {
                paid = await lessonFor('m', [plan.text, plan.scan]);
                if (!(await spend.ask({ lesson: paid.lesson, label: plan.scan.title || 'Learning materials', units: plan.sessions.map((session) => ({ kind: 'ims', session })) }))) return;
                paid.start();
            } catch (e) {
                setErrors([(e as Error).message]);
                return;
            }
        }
        setMade(null);
        const set: ImSet = { id: newId(), madeAt: Date.now(), scan: plan.scan, made: [] };
        const bad: string[] = [];
        const used = new Set<string>();
        for (const k of plan.sessions) {
            setBusy('Making ' + sessionName(plan.scan, k) + (plan.sessions.length > 1 ? ' (' + (plan.sessions.indexOf(k) + 1) + ' of ' + plan.sessions.length + ')' : '') + '…');
            try {
                set.made.push({ session: k, materials: await makeSessionIms(plan.text, plan.scan, k, request, used, paid ? paid.lesson : '') });
                // Kept after every session, so closing the app does not lose the ones already made.
                if (!saveImSet({ ...set, made: set.made.slice() }) && !bad.some((x) => x.startsWith('This device'))) bad.push("This device's storage is full, so these materials are not kept in the list below. Download them now.");
            } catch (e) {
                bad.push(sessionName(plan.scan, k) + ': ' + ((e as Error).message || 'could not be made.'));
                // A missing key or today's limit stops the other sessions too.
                if ((e as { setup?: boolean; daily?: boolean }).setup || (e as { daily?: boolean }).daily) break;
            }
        }
        if (paid) {
            paid.finish(
                set.made.map((x) => x.session),
                set.made.length === plan.sessions.length,
            );
            void refreshCredits();
        }
        setBusy('');
        setErrors(bad);
        if (set.made.length) setMade(set);
        window.setTimeout(() => top.current && top.current.scrollIntoView({ behavior: 'smooth' }), 50);
    };

    const opened = props.path[0] ? sets.find((x) => x.id === props.path[0]) : undefined;
    const tab = (id: 'upload' | 'saved', label: string, Icon: typeof Upload) => (
        <button
            type="button"
            role="tab"
            aria-selected={source === id}
            disabled={!!busy}
            onClick={() => {
                if (source === id) return;
                setSource(id);
                setPlan(null);
                setPlanId('');
            }}
            className={'flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-semibold ' + (source === id ? 'bg-white text-navy shadow-sm' : 'text-stone-600')}
        >
            <Icon className="h-4 w-4" /> {label}
        </button>
    );

    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button type="button" onClick={() => props.up(props.path[0] ? '#/ims' : '')} aria-label="Back" className="flex h-10 shrink-0 items-center rounded-lg pl-1 pr-1.5 text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/ims.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Learning Materials</h1>
                        <p className="truncate text-[11px] text-amber-200/90">{opened ? opened.scan.title : 'IMs from your lesson plan'}</p>
                    </div>
                </div>
            </header>
            {spend.dialog}
            <main ref={top} className="mx-auto max-w-3xl space-y-6 px-4 pb-16 pt-5 sm:px-6">
                {props.path[0] &&
                    (opened ? (
                        <SetView
                            key={opened.id}
                            set={opened}
                            onDelete={() => {
                                deleteImSet(opened.id);
                                props.up('#/ims');
                            }}
                        />
                    ) : (
                        <p className="text-sm text-stone-600">These materials are no longer on this device.</p>
                    ))}

                {/* Kept while a set is open, so work in progress is not lost. */}
                <div hidden={!!props.path[0]} className="space-y-6">
                    {errors.map((x) => (
                        <p key={x} role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                            {x}
                        </p>
                    ))}
                    {made && (
                        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-emerald-900">
                                <Check className="h-5 w-5" /> Your learning materials are ready
                            </h2>
                            <SetView key={made.id} set={made} />
                        </section>
                    )}

                    <div className="grid grid-cols-2 gap-1 rounded-2xl bg-stone-200/70 p-1" role="tablist" aria-label="Make them from">
                        {tab('upload', 'Upload a plan', Upload)}
                        {tab('saved', 'My lesson plans', FileStack)}
                    </div>

                    {source === 'upload' && <PlanUpload value={plan} disabled={!!busy} onChange={setPlan} makes="Tick the ones that need materials." />}

                    {source === 'saved' && (
                        <section>
                            <h2 className="step-title">1. Choose the lesson plan</h2>
                            {plans.length ? (
                                <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto p-0.5">
                                    {plans.map((p) => (
                                        <li key={p.id}>
                                            <button type="button" disabled={!!busy} onClick={() => pick(p)} aria-pressed={p.id === planId} className={'plan-card w-full ' + (p.id === planId ? 'ring-2 ring-navy' : '')}>
                                                <span className="min-w-0 flex-1 text-left">
                                                    <span className="block text-[15px] font-semibold leading-snug text-navy">{p.title}</span>
                                                    <span className="mt-1 block text-xs text-stone-500">{p.subtitle.replace(/(\d+) session\(s\)/, (_, n) => n + (n === '1' ? ' session' : ' sessions'))}</span>
                                                </span>
                                                {p.id === planId ? <Check className="h-5 w-5 shrink-0 text-navy" /> : <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="mt-2 rounded-xl bg-white p-4 text-sm text-stone-600">No saved lesson plans on this device. Make one in MugnAi, or upload one.</p>
                            )}
                        </section>
                    )}
                    {source === 'saved' && plan && (
                        <section>
                            <h2 className="step-title">2. Choose the sessions</h2>
                            <SessionPicker scan={plan.scan} chosen={plan.sessions} disabled={!!busy} onChange={(sessions) => setPlan({ ...plan, sessions })} />
                        </section>
                    )}

                    {plan && (
                        <label className="block text-sm font-semibold text-stone-800">
                            Anything to add? <span className="font-normal text-stone-500">(optional)</span>
                            <textarea value={request} disabled={!!busy} onChange={(e) => setRequest(e.target.value)} rows={2} maxLength={1000} placeholder="e.g. Make the reading shorter; use examples from our barangay" className={field + ' mt-1'} />
                        </label>
                    )}

                    <div className="sticky bottom-0 z-10 -mx-4 border-t border-stone-200 bg-paper/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                        <button type="button" disabled={!!missing || !!busy} onClick={generate} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-base font-bold text-white shadow-sm disabled:opacity-50">
                            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
                            {busy || missing || 'Generate IMs for ' + plan!.sessions.length + (plan!.sessions.length === 1 ? ' session' : ' sessions') + (credit ? ' · ' + costNote('m', [plan!.text, plan!.scan], plan!.sessions.map((session) => ({ kind: 'ims', session })), credit.prices) : '')}
                        </button>
                        {busy && <p className="mt-1.5 text-center text-xs text-stone-600">Each session takes 1-2 minutes. Keep this page open.</p>}
                    </div>

                    {sets.length > 0 && (
                        <section>
                            <h2 className="step-title">My learning materials</h2>
                            <p className="mt-1 text-xs text-stone-600">Kept on this device (the latest 30).</p>
                            <ul className="mt-2 space-y-2">
                                {sets.map((x) => (
                                    <li key={x.id}>
                                        <button type="button" disabled={!!busy} onClick={() => props.go('#/ims/' + x.id)} className="plan-card w-full">
                                            <span className="min-w-0 flex-1 text-left">
                                                <span className="block text-[15px] font-semibold leading-snug text-navy">{x.scan.title || 'Lesson'}</span>
                                                <span className="mt-1 block text-xs text-stone-500">
                                                    {[x.scan.subject, x.scan.gradeLevel, x.made.map((m) => sessionName(x.scan, m.session)).join(', '), new Date(x.madeAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })].filter(Boolean).join(' · ')}
                                                </span>
                                            </span>
                                            <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            </main>
        </div>
    );
}
