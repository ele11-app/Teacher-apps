import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Printer, RotateCcw, Send, Upload, X } from 'lucide-react';
import type { GameResults, GroupActivity } from '../types';
import { AK } from '../lib/activityKit';
import type { ActivityItem, KitView } from '../lib/activityKit';
import { PAPER_CSS, paperHtml, resolveGame, sendToQuiz } from '../lib/game';
import { Notice, Spinner } from './ui';

export interface GameSlot {
    k: number;
    focus: string;
    game: GroupActivity | null | undefined;
    status: 'ready' | 'making' | 'failed';
    results?: GameResults;
}

interface Props {
    slots: GameSlot[];
    lessonTitle: string;
    building: boolean;
    onRemake: (k: number) => void;
    /** Reads a results file from Classroom Quiz; returns what happened, for the teacher. */
    onResults: (text: string) => string;
    notify: (msg: string) => void;
    /** Made on its own (Group Activities), not inside a plan. */
    alone?: boolean;
}

const btn =
    'inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 shadow-sm transition hover:border-amber-400 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50';
const primary =
    'inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-navy/90 disabled:cursor-not-allowed disabled:opacity-50';

let cssDone = false;
function addCss() {
    if (cssDone) return;
    cssDone = true;
    AK.injectCss();
    const st = document.createElement('style');
    st.textContent =
        PAPER_CSS +
        '\n.gp-overlay{position:fixed;inset:0;z-index:80;background:#fff;overflow:auto;padding:16px}' +
        '\n.gp-overlay .gp-bar{position:sticky;top:0;display:flex;gap:8px;justify-content:flex-end;background:#fff;padding-bottom:8px;z-index:2}' +
        '\n.gp-overlay .gp-print{max-width:760px;margin:0 auto}' +
        '\n@media print{body.gp-printing>*:not(.gp-overlay){display:none!important}.gp-overlay{position:static;padding:0;overflow:visible}.gp-overlay .gp-bar{display:none}}';
    document.head.appendChild(st);
}

/** One task drawn by the activity kit, the way the groups see it on the phone. */
function KitItem({ item, n, onValue }: { item: ActivityItem; n: number; onValue: (v: unknown) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    const cb = useRef(onValue);
    cb.current = onValue;
    useEffect(() => {
        if (!ref.current) return;
        const view: KitView = AK.render(ref.current, item, { number: n, onChange: (v: unknown) => cb.current(v) });
        return () => view.destroy();
    }, [item, n]);
    return <div ref={ref} />;
}

function Html({ html }: { html: string }) {
    const ref = useRef<HTMLDivElement>(null);
    // cards placed on a picture are sized to be readable
    useEffect(() => {
        if (ref.current) AK.fit(ref.current);
    }, [html]);
    return <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />;
}

function TryIt({ game }: { game: GroupActivity }) {
    const [values, setValues] = useState<Record<string, unknown>>({});
    const [checked, setChecked] = useState(false);
    const score = game.items.reduce((t, it) => t + AK.grade(it, values[it.id]).earned, 0);
    const max = game.items.reduce((t, it) => t + it.points, 0);
    return (
        <div className="mt-3 space-y-3">
            <p className="text-xs text-stone-500">Try it the way a group does on the phone. Then check the answers to see the feedback the groups get.</p>
            {game.items.map((it, i) =>
                checked ? (
                    <div key={it.id} className="rounded-xl border border-stone-200 bg-white p-3">
                        <Html html={AK.reviewHtml(it, values[it.id], null, { number: i + 1, showType: true })} />
                    </div>
                ) : (
                    <div key={it.id} className="rounded-xl border border-stone-200 bg-white p-3">
                        <KitItem item={it} n={i + 1} onValue={(v) => setValues((x) => ({ ...x, [it.id]: v }))} />
                    </div>
                ),
            )}
            <div className="flex flex-wrap items-center gap-2">
                {checked ? (
                    <>
                        <b className="text-sm">
                            Score: {Math.round(score * 100) / 100} / {max}
                        </b>
                        <button
                            type="button"
                            className={btn}
                            onClick={() => {
                                setValues({});
                                setChecked(false);
                            }}
                        >
                            <RotateCcw className="h-4 w-4" /> Try again
                        </button>
                    </>
                ) : (
                    <button type="button" className={primary} onClick={() => setChecked(true)}>
                        Check our answers
                    </button>
                )}
            </div>
        </div>
    );
}

function Results({ r, game }: { r: GameResults; game: GroupActivity }) {
    const groups = r.groups.slice().sort((a, b) => b.score - a.score);
    return (
        <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm">
            <b>Results from Classroom Quiz</b>
            <span className="text-stone-500"> · {new Date(r.at).toLocaleString()}</span>
            <ul className="mt-1">
                {groups.map((g, i) => (
                    <li key={i}>
                        {['🥇', '🥈', '🥉'][i] || '·'} <b>{g.name}</b> {g.score}/{g.max} <span className="text-stone-500">({g.members.join(', ')})</span>
                    </li>
                ))}
            </ul>
            <p className="mt-2 font-semibold">Tasks</p>
            <ul>
                {game.items.map((it, i) => {
                    const x = r.items.find((y) => y.id === it.id);
                    const p = x ? x.percentCorrect : null;
                    return (
                        <li key={it.id} className={p !== null && p < 50 ? 'text-red-700' : ''}>
                            {i + 1}. {it.text.slice(0, 70)}
                            {it.text.length > 70 ? '…' : ''}: <b>{p === null ? '—' : p + '% correct'}</b>
                            {p !== null && p < 50 ? ' · reteach' : ''}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/** "3 photos, 1 video" for an activity. */
function mediaCount(g: GroupActivity): string {
    const photos = g.items.filter((it) => (it.media && it.media.kind === 'image') || !!(it.scene && (it.scene as { image?: string }).image)).length;
    const videos = g.items.filter((it) => it.media && it.media.kind === 'video').length;
    return [photos ? photos + ' picture' + (photos === 1 ? '' : 's') : '', videos ? videos + ' video' + (videos === 1 ? '' : 's') : ''].filter(Boolean).join(', ');
}

export default function GamePanel(props: Props) {
    const [open, setOpen] = useState<Record<number, 'try' | 'key' | ''>>({});
    const [paper, setPaper] = useState<GroupActivity | null>(null);
    const [msg, setMsg] = useState('');
    const [sending, setSending] = useState('');
    // The activities with their stored photos and clips put back in, for the previews and the paper version.
    const [ready, setReady] = useState<Record<string, GroupActivity>>({});
    const gamesKey = props.slots.map((sl) => (sl.game ? sl.game.id + ':' + JSON.stringify(sl.game.items).length : '')).join('|');
    useEffect(() => {
        let live = true;
        props.slots.forEach((sl) => {
            const g = sl.game;
            if (!g) return;
            resolveGame(g).then((r) => {
                if (live) setReady((x) => ({ ...x, [g.id]: r }));
            });
        });
        return () => {
            live = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gamesKey]);
    const shown = (g: GroupActivity) => ready[g.id] || g;
    useEffect(addCss, []);
    useEffect(() => {
        document.body.classList.toggle('gp-printing', !!paper);
        return () => document.body.classList.remove('gp-printing');
    }, [paper]);
    const toggle = (k: number, v: 'try' | 'key') => setOpen((o) => ({ ...o, [k]: o[k] === v ? '' : v }));

    const send = async (g: GroupActivity) => {
        setSending(g.id);
        try {
            const direct = await sendToQuiz(g, props.lessonTitle);
            props.notify(
                direct
                    ? 'Sent to Classroom Quiz. Check it there, then tap Import.'
                    : 'Saved the activity file. In Classroom Quiz, open Activities, tap Import, and choose this file.',
            );
        } catch {
            props.notify('Could not prepare the activity. Please try again.');
        } finally {
            setSending('');
        }
    };

    const readFile = (file: File | undefined) => {
        if (!file) return;
        const rd = new FileReader();
        rd.onload = () => setMsg(props.onResults(String(rd.result)));
        rd.readAsText(file);
    };

    return (
        <div className="space-y-3">
            <Notice>
                Each group activity runs on <b>Classroom Quiz</b>: 4-6 groups share one phone each, the TV shows the groups, timer and leaderboard, and you can
                see each group's work with feedback afterwards. Send it from here, then in Classroom Quiz open <b>Groups</b> and tap <b>Make groups</b>.
            </Notice>
            {props.slots.map((sl) => {
                const g = sl.game;
                return (
                    <div key={sl.k} className="rounded-xl border border-stone-200 bg-white p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                            Session {sl.k}
                            {sl.focus ? ' · ' + sl.focus : ''}
                        </p>
                        {sl.status === 'making' && (
                            <p className="mt-1 flex items-center gap-2 text-sm text-stone-600">
                                <Spinner className="!h-4 !w-4" /> Designing the group activity…
                            </p>
                        )}
                        {sl.status === 'failed' && (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-red-700">
                                It could not be made.
                                <button type="button" className={btn} disabled={props.building} onClick={() => props.onRemake(sl.k)}>
                                    <RotateCcw className="h-4 w-4" /> Try again
                                </button>
                            </div>
                        )}
                        {g && (
                            <>
                                <h3 className="mt-1 text-base font-bold text-stone-900">👥 {g.title}</h3>
                                <p className="text-xs text-stone-500">
                                    {g.use === 'main' ? 'Main activity' : 'Formative check (team game)'} · {g.items.length} tasks · {g.minutes} minutes ·{' '}
                                    {g.items.map((it) => (AK.TYPES[it.type] || { icon: '' }).icon).join(' ')}
                                    {mediaCount(g) ? ' · ' + mediaCount(g) : ''}
                                </p>
                                {g.goal && <p className="mt-1 text-sm text-stone-700">{g.goal}</p>}
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <button type="button" className={primary} disabled={sending === g.id} onClick={() => send(g)}>
                                        {sending === g.id ? <Spinner className="!h-4 !w-4" /> : <Send className="h-4 w-4" />} Send to Classroom Quiz
                                    </button>
                                    <button type="button" className={btn + (open[sl.k] === 'try' ? ' !border-amber-500 !bg-amber-50' : '')} onClick={() => toggle(sl.k, 'try')}>
                                        <Eye className="h-4 w-4" /> Try it
                                    </button>
                                    <button type="button" className={btn + (open[sl.k] === 'key' ? ' !border-amber-500 !bg-amber-50' : '')} onClick={() => toggle(sl.k, 'key')}>
                                        Answers
                                    </button>
                                    <button type="button" className={btn} onClick={() => setPaper(shown(g))}>
                                        <Printer className="h-4 w-4" /> Paper version &amp; role cards
                                    </button>
                                    {!props.alone && (
                                        <button type="button" className={btn} disabled={props.building} onClick={() => props.onRemake(sl.k)}>
                                            <RotateCcw className="h-4 w-4" /> New one
                                        </button>
                                    )}
                                </div>
                                {open[sl.k] === 'try' && <TryIt game={shown(g)} />}
                                {open[sl.k] === 'key' && (
                                    <div className="mt-3 space-y-3">
                                        {g.intro && (
                                            <p className="rounded-lg bg-amber-50 p-2 text-sm">
                                                <b>Say:</b> {g.intro}
                                            </p>
                                        )}
                                        {shown(g).items.map((it, i) => (
                                            <div key={it.id} className="rounded-xl border border-stone-200 bg-white p-3">
                                                <Html html={AK.answerHtml(it, { number: i + 1, showType: true })} />
                                            </div>
                                        ))}
                                        {g.reportOut.length > 0 && (
                                            <div className="text-sm">
                                                <b>Report-out questions</b>
                                                <ol className="ml-5 list-decimal">
                                                    {g.reportOut.slice(0, 2).map((q, i) => (
                                                        <li key={i}>
                                                            {q}
                                                            {g.reportAnswers && g.reportAnswers[i] ? <div className="text-gray-500">Expected answer: {g.reportAnswers[i]}</div> : null}
                                                        </li>
                                                    ))}
                                                </ol>
                                            </div>
                                        )}
                                    </div>
                                )}
                                {sl.results && <Results r={sl.results} game={g} />}
                            </>
                        )}
                    </div>
                );
            })}
            <div className="rounded-xl border border-dashed border-stone-300 p-3 text-sm">
                <b>Scores from Classroom Quiz</b>
                <p className="text-stone-600">
                    In Classroom Quiz, tap <b>Results to ILAW</b> on the activity. On the same phone they come here by themselves; otherwise choose the results file here.
                    {props.alone ? 'They are shown with the activity above.' : "They go into the plan's Reflections."}
                </p>
                <label className={btn + ' mt-2 cursor-pointer'}>
                    <Upload className="h-4 w-4" /> Choose results file
                    <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => readFile(e.target.files ? e.target.files[0] : undefined)} />
                </label>
                {msg && <p className="mt-2 font-medium text-stone-800">{msg}</p>}
            </div>
            {paper &&
                createPortal(
                    <div className="gp-overlay">
                        <div className="gp-bar">
                            <button type="button" className={primary} onClick={() => window.print()}>
                                <Printer className="h-4 w-4" /> Print
                            </button>
                            <button type="button" className={btn} onClick={() => setPaper(null)}>
                                <X className="h-4 w-4" /> Close
                            </button>
                        </div>
                        <div className="gp-print">
                            <Html html={paperHtml(paper, props.lessonTitle)} />
                        </div>
                    </div>,
                    document.body,
                )}
        </div>
    );
}
