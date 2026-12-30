// Group Activities: interactive activities on phones (Classroom Quiz) for chosen sessions of a lesson plan the teacher already
// has. Kept on this device; the scores from Classroom Quiz come back here.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, FileStack, Loader2, Sparkles, Trash2, Upload } from 'lucide-react';
import GamePanel from './components/GamePanel';
import PlanUpload, { SessionPicker, sessionName } from './components/PlanUpload';
import type { ReadPlan } from './components/PlanUpload';
import { receiveResults } from './lib/game';
import { costNote, creditsReady, lessonFor, refreshCredits, useCredits } from './lib/credits';
import { useSpend } from './components/Spend';
import { ACTIVITIES_EVENT, deleteActivitySet, loadActivitySets, makeSessionActivity, saveActivitySet } from './lib/planActivities';
import type { ActivitySet } from './lib/planActivities';
import { scanOfSaved, textOfSaved } from './lib/planScan';
import { loadPlans, newId } from './lib/storage';
import type { SavedPlan } from './types';

const field = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-navy focus:ring-2 focus:ring-navy/20';

/** One set of activities, with its buttons (send, try, answers, paper). */
function SetView(props: { set: ActivitySet; onDelete?: () => void }) {
    const { set } = props;
    const [msg, setMsg] = useState('');
    const [confirm, setConfirm] = useState(false);
    return (
        <div>
            <GamePanel
                alone
                slots={set.made.map((m) => ({ k: m.session, focus: set.scan.sessions[m.session - 1] ? set.scan.sessions[m.session - 1].title : '', game: m.game, status: 'ready' as const, results: m.results }))}
                lessonTitle={set.scan.title || 'Lesson'}
                building={false}
                onRemake={() => undefined}
                onResults={receiveResults}
                notify={setMsg}
            />
            {msg && <p role="status" className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">{msg}</p>}
            <p className="mt-2 text-xs text-stone-600">Made by AI from your lesson plan. Try it and check the answers before class.</p>
            {props.onDelete &&
                (confirm ? (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                        <span className="flex-1">Delete these activities from this device?</span>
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

export default function Activities(props: { path: string[]; go: (hash: string) => void; up: (parent: string) => void }) {
    const plans = useMemo(() => loadPlans().filter((p) => !!p.data && p.data.frame.sessions.length > 0), []);
    const [source, setSource] = useState<'upload' | 'saved'>(() => (plans.length ? 'saved' : 'upload'));
    const [plan, setPlan] = useState<ReadPlan | null>(null);
    const [planId, setPlanId] = useState('');
    const [request, setRequest] = useState('');
    const [use, setUse] = useState<'main' | 'assessment'>('main');
    const [busy, setBusy] = useState('');
    const [errors, setErrors] = useState<string[]>([]);
    const [made, setMade] = useState<ActivitySet | null>(null);
    const [sets, setSets] = useState<ActivitySet[]>(loadActivitySets);
    const credit = useCredits();
    const spend = useSpend();
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const f = () => setSets(loadActivitySets());
        window.addEventListener(ACTIVITIES_EVENT, f);
        return () => window.removeEventListener(ACTIVITIES_EVENT, f);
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
                paid = await lessonFor('g', [use, plan.text, plan.scan]);
                if (!(await spend.ask({ lesson: paid.lesson, label: plan.scan.title || 'Group activity', units: plan.sessions.map((session) => ({ kind: 'act', session })) }))) return;
                paid.start();
            } catch (e) {
                setErrors([(e as Error).message]);
                return;
            }
        }
        setMade(null);
        const set: ActivitySet = { id: newId(), madeAt: Date.now(), scan: plan.scan, made: [] };
        const bad: string[] = [];
        const used = new Set<string>();
        for (const k of plan.sessions) {
            setBusy('Making ' + sessionName(plan.scan, k) + (plan.sessions.length > 1 ? ' (' + (plan.sessions.indexOf(k) + 1) + ' of ' + plan.sessions.length + ')' : '') + '…');
            try {
                set.made.push({ session: k, game: await makeSessionActivity(plan.text, plan.scan, k, use, request, used, paid ? paid.lesson : '') });
                // Kept after every session, so closing the app does not lose the ones already made.
                if (!saveActivitySet({ ...set, made: set.made.slice() }) && !bad.some((x) => x.startsWith('This device'))) bad.push("This device's storage is full, so these activities are not kept in the list below. Send them to Classroom Quiz now.");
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
                    <button type="button" onClick={() => props.up(props.path[0] ? '#/activities' : '')} aria-label="Back" className="flex h-10 shrink-0 items-center rounded-lg pl-1 pr-1.5 text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/activities.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Group Activities</h1>
                        <p className="truncate text-[11px] text-amber-200/90">{opened ? opened.scan.title : 'On phones, with Classroom Quiz'}</p>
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
                                deleteActivitySet(opened.id);
                                props.up('#/activities');
                            }}
                        />
                    ) : (
                        <p className="text-sm text-stone-600">These activities are no longer on this device.</p>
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
                                <Check className="h-5 w-5" /> Your group activity is ready
                            </h2>
                            <SetView key={made.id} set={made} />
                        </section>
                    )}

                    <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-stone-800">
                        You need the free <b>Classroom Quiz</b> app on an Android phone to play these.{' '}
                        <a className="font-semibold text-navy underline" href="https://github.com/ele11-app/Teacher-apps/releases/tag/classroom-quiz-latest" target="_blank" rel="noreferrer">
                            Get Classroom Quiz
                        </a>
                    </p>
                    <div className="grid grid-cols-2 gap-1 rounded-2xl bg-stone-200/70 p-1" role="tablist" aria-label="Make them from">
                        {tab('upload', 'Upload a plan', Upload)}
                        {tab('saved', 'My lesson plans', FileStack)}
                    </div>

                    {source === 'upload' && <PlanUpload value={plan} disabled={!!busy} onChange={setPlan} makes="Tick the ones that need a group activity." />}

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
                                                    <span className="mt-1 block text-xs text-stone-500">{p.subtitle}</span>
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
                            Use it as
                            <select value={use} disabled={!!busy} onChange={(e) => setUse(e.target.value as 'main' | 'assessment')} className={field + ' mt-1'}>
                                <option value="main">The main activity: groups explore and practice</option>
                                <option value="assessment">A team game that checks what they learned</option>
                            </select>
                        </label>
                    )}
                    {plan && (
                        <label className="block text-sm font-semibold text-stone-800">
                            Anything to add? <span className="font-normal text-stone-500">(optional)</span>
                            <textarea value={request} disabled={!!busy} onChange={(e) => setRequest(e.target.value)} rows={2} maxLength={1000} placeholder="e.g. Make it easier; use examples from our barangay" className={field + ' mt-1'} />
                        </label>
                    )}

                    <div className="sticky bottom-0 z-10 -mx-4 border-t border-stone-200 bg-paper/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                        <button type="button" disabled={!!missing || !!busy} onClick={generate} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-base font-bold text-white shadow-sm disabled:opacity-50">
                            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
                            {busy || missing || 'Make the activity for ' + plan!.sessions.length + (plan!.sessions.length === 1 ? ' session' : ' sessions') + (credit ? ' · ' + costNote('g', [use, plan!.text, plan!.scan], plan!.sessions.map((session) => ({ kind: 'act', session })), credit.prices) : '')}
                        </button>
                        {busy && <p className="mt-1.5 text-center text-xs text-stone-600">Each session takes 1-2 minutes. Keep this page open.</p>}
                    </div>

                    {sets.length > 0 && (
                        <section>
                            <h2 className="step-title">My group activities</h2>
                            <p className="mt-1 text-xs text-stone-600">Kept on this device (the latest 30).</p>
                            <ul className="mt-2 space-y-2">
                                {sets.map((x) => (
                                    <li key={x.id}>
                                        <button type="button" disabled={!!busy} onClick={() => props.go('#/activities/' + x.id)} className="plan-card w-full">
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
