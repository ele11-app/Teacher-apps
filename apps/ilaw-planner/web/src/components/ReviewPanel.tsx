import { useState } from 'react';
import { ChevronLeft, RotateCcw, Sparkles } from 'lucide-react';
import type { Frame, GameUse, StrategyId } from '../types';
import { EVERY_SESSION, PLACED, STRATEGY_IDS, STRATEGY_NAME } from '../server/strategies';
import { Card, Field, inputCls, Notice } from './ui';

interface Props {
    frame: Frame;
    /** The sessions that will be written now; the others stay planned, for later. */
    picked: number[];
    onBuild: (f: Frame) => void;
    onRegenerate: () => void;
    onBack: () => void;
}

const DOMAINS = [
    { key: 'K', label: 'Knowledge', hint: 'What learners will know or understand (e.g., identify, describe, explain).' },
    { key: 'S', label: 'Skills', hint: 'What learners will be able to do (e.g., classify, measure, construct, solve).' },
    { key: 'A', label: 'Affective', hint: 'The attitude or value learners will show (e.g., appreciate, value, show concern for).' },
] as const;

const toLines = (arr: string[]) => arr.join('\n');
const fromLines = (s: string) =>
    s
        .split('\n')
        .map((x) => x.replace(/^\s*[-•*\d.)]+\s*/, '').trim())
        .filter(Boolean);

export default function ReviewPanel(props: Props) {
    const [f, setF] = useState<Frame>(props.frame);
    const [objText, setObjText] = useState<string[]>(props.frame.sessions.map((s) => toLines(s.objectives)));
    // Knowledge, skills, affective objective of each session.
    const [ksa, setKsa] = useState<string[][]>(props.frame.sessions.map((s) => [0, 1, 2].map((j) => s.objectives[j] || '')));
    const setKsaAt = (i: number, j: number, v: string) =>
        setKsa((all) => all.map((row, a) => (a === i ? row.map((x, b) => (b === j ? v : x)) : row)));
    // The BoW suggested activity each session is built on (editable).
    const [bowAct, setBowAct] = useState<string[]>(props.frame.sessions.map((s) => s.bowActivity || ''));
    const showBowAct = props.frame.sessions.some((s) => s.bowActivity);
    // Which sessions get an interactive group activity on phones (Classroom Quiz).
    const [games, setGames] = useState<GameUse[]>(props.frame.sessions.map((s) => s.groupGame || ''));
    const showGames = props.frame.sessions.some((s) => s.groupGame);
    // The teacher's strategies per session: the experiment and the stations can be moved; the others are in every session.
    const [strat, setStrat] = useState<StrategyId[][]>(props.frame.sessions.map((s) => s.strategies || []));
    const placedChosen = PLACED.filter((id) => props.frame.sessions.some((s) => (s.strategies || []).includes(id)));
    const everyChosen = EVERY_SESSION.filter((id) => props.frame.sessions.some((s) => (s.strategies || []).includes(id)));
    const toggleStrat = (i: number, id: StrategyId, on: boolean) => {
        setStrat((all) => all.map((l, j) => (j === i ? (on ? [...l.filter((x) => x !== id), id] : l.filter((x) => x !== id)) : l)));
        // An experiment or learning stations is the main activity, so a phone game there becomes the check.
        if (on && games[i] === 'main') setGames((arr) => arr.map((t, j) => (j === i ? 'assessment' : t)));
    };
    const missing = f.sessions.filter((s, i) => props.picked.includes(s.session) && s.domains && ksa[i].some((x) => !x.trim())).map((s) => s.session);
    const unplaced = placedChosen.filter((id) => !strat.some((l) => l.includes(id)));
    const [scopeIn, setScopeIn] = useState(toLines(props.frame.scopeIn));
    const [scopeOut, setScopeOut] = useState(toLines(props.frame.scopeOut));

    const set = <K extends keyof Frame>(k: K, v: Frame[K]) => setF((x) => ({ ...x, [k]: v }));
    const setLc = (k: keyof Frame['learnerContext'], v: string) => setF((x) => ({ ...x, learnerContext: { ...x.learnerContext, [k]: v } }));
    const setFocus = (i: number, v: string) =>
        setF((x) => ({ ...x, sessions: x.sessions.map((s, j) => (j === i ? { ...s, focus: v } : s)) }));

    const build = () => {
        props.onBuild({
            ...f,
            scopeIn: fromLines(scopeIn),
            scopeOut: fromLines(scopeOut),
            sessions: f.sessions.map((s, i) => ({
                ...(s.domains
                    ? { ...s, objectives: ksa[i].map((x) => x.replace(/\s+/g, ' ').trim()) }
                    : { ...s, objectives: fromLines(objText[i] || '') }),
                bowActivity: (bowAct[i] || '').trim(),
                groupGame: games[i] || '',
                ...(s.strategies ? { strategies: STRATEGY_IDS.filter((id) => everyChosen.includes(id) || (placedChosen.includes(id) && (strat[i] || []).includes(id))) } : {}),
            })),
        });
    };

    return (
        <div className="space-y-5">
            <Notice>
                <b>Review the Intentions.</b> These objectives drive every activity and test item. Edit anything that does not fit your learners, then build the full plan.
            </Notice>

            <Card title="Intentions" subtitle="Lesson goal, competency, and standards">
                <Field label="Lesson title">
                    <input className={inputCls} value={f.lessonTitle} onChange={(e) => set('lessonTitle', e.target.value)} />
                </Field>
                <Field label="Intention (what learners should master)">
                    <textarea className={inputCls + ' min-h-[60px]'} value={f.intention} onChange={(e) => set('intention', e.target.value)} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
                    <Field label="Learning competency">
                        <textarea className={inputCls + ' min-h-[60px]'} value={f.learningCompetency} onChange={(e) => set('learningCompetency', e.target.value)} />
                    </Field>
                    <Field label="Code">
                        <input className={inputCls} value={f.competencyCode} onChange={(e) => set('competencyCode', e.target.value)} />
                    </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Content standard">
                        <textarea className={inputCls + ' min-h-[70px]'} value={f.contentStandard} onChange={(e) => set('contentStandard', e.target.value)} />
                    </Field>
                    <Field label="Performance standard">
                        <textarea className={inputCls + ' min-h-[70px]'} value={f.performanceStandard} onChange={(e) => set('performanceStandard', e.target.value)} />
                    </Field>
                    <Field label="Covered in this plan (one per line)">
                        <textarea className={inputCls + ' min-h-[90px]'} value={scopeIn} onChange={(e) => setScopeIn(e.target.value)} />
                    </Field>
                    <Field label="Not yet — later competencies (one per line)">
                        <textarea className={inputCls + ' min-h-[90px]'} value={scopeOut} onChange={(e) => setScopeOut(e.target.value)} />
                    </Field>
                </div>
            </Card>

            <Card
                title="Objectives per session"
                subtitle={
                    f.sessions.length +
                    ' session(s). ' +
                    (f.sessions.some((s) => s.domains) ? 'Three objectives each: knowledge, skills, and affective.' : 'One objective per line.')
                }
            >
                {unplaced.length > 0 && (
                    <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        {unplaced.map((id) => STRATEGY_NAME[id]).join(' and ')} {unplaced.length > 1 ? 'are' : 'is'} not in any session, so the plan will not have {unplaced.length > 1 ? 'them' : 'it'}. Tick it in a session below to keep it.
                    </p>
                )}
                {f.sessions.map((s, i) => (
                    <div key={s.session} className="rounded-xl border border-stone-200 p-3">
                        <Field label={'Session ' + s.session + ' focus' + (props.picked.includes(s.session) ? '' : ' (planned only, not made now)')}>
                            <input className={inputCls} value={s.focus} onChange={(e) => setFocus(i, e.target.value)} />
                        </Field>
                        {showBowAct && (
                            <Field label="BoW suggested activity for this session" className="mt-3" hint="The main activity and activity sheet are built on this. Leave blank for none.">
                                <textarea
                                    aria-label={'Session ' + s.session + ' BoW activity'}
                                    className={inputCls + ' min-h-[48px]'}
                                    value={bowAct[i] || ''}
                                    onChange={(e) => setBowAct((arr) => arr.map((t, j) => (j === i ? e.target.value : t)))}
                                />
                            </Field>
                        )}
                        {placedChosen.length > 0 && (
                            <Field
                                label="Your chosen activities in this session"
                                className="mt-3"
                                hint={everyChosen.length ? 'Every session also uses: ' + everyChosen.map((id) => STRATEGY_NAME[id]).join(', ') + '.' : undefined}
                            >
                                <div className="flex flex-wrap gap-3">
                                    {placedChosen.map((id) => (
                                        <label key={id} className="flex items-center gap-2 text-sm text-stone-800">
                                            <input
                                                type="checkbox"
                                                className="h-4 w-4 accent-amber-600"
                                                aria-label={'Session ' + s.session + ' ' + STRATEGY_NAME[id]}
                                                checked={(strat[i] || []).includes(id)}
                                                onChange={(e) => toggleStrat(i, id, e.target.checked)}
                                            />
                                            {STRATEGY_NAME[id]}
                                        </label>
                                    ))}
                                </div>
                            </Field>
                        )}
                        {showGames && (
                            <Field label="Group activity on phones (Classroom Quiz)" className="mt-3" hint="4-6 groups share one phone each. Every competency should have at least one.">
                                <select
                                    aria-label={'Session ' + s.session + ' group activity'}
                                    className={inputCls}
                                    value={games[i] || ''}
                                    onChange={(e) => setGames((arr) => arr.map((t, j) => (j === i ? (e.target.value as GameUse) : t)))}
                                >
                                    <option value="main">As the main activity</option>
                                    <option value="assessment">As the formative check (team game)</option>
                                    <option value="">None in this session</option>
                                </select>
                            </Field>
                        )}
                        {s.domains ? (
                            <div className="mt-3 space-y-3">
                                {DOMAINS.map((d, j) => (
                                    <Field key={d.key} label={j + 1 + '. ' + d.label} hint={d.hint}>
                                        <textarea
                                            aria-label={'Session ' + s.session + ' ' + d.label.toLowerCase() + ' objective'}
                                            className={inputCls + ' min-h-[56px]' + (ksa[i][j].trim() ? '' : ' border-amber-400')}
                                            value={ksa[i][j]}
                                            onChange={(e) => setKsaAt(i, j, e.target.value)}
                                        />
                                    </Field>
                                ))}
                            </div>
                        ) : (
                            <Field label="Objectives" className="mt-3">
                                <textarea
                                    aria-label={'Session ' + s.session + ' objectives'}
                                    className={inputCls + ' min-h-[80px]'}
                                    value={objText[i] || ''}
                                    onChange={(e) => setObjText((arr) => arr.map((t, j) => (j === i ? e.target.value : t)))}
                                />
                            </Field>
                        )}
                    </div>
                ))}
                {missing.length > 0 && (
                    <Notice tone="warn">
                        Session {missing.join(', ')}: fill in all three objectives (knowledge, skills, affective). An empty one is left out of the plan.
                    </Notice>
                )}
            </Card>

            <Card title="Learner context" subtitle="You know your learners best — adjust these.">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Strengths and prior knowledge">
                        <textarea className={inputCls + ' min-h-[70px]'} value={f.learnerContext.strengths} onChange={(e) => setLc('strengths', e.target.value)} />
                    </Field>
                    <Field label="Interests and engagement hooks">
                        <textarea className={inputCls + ' min-h-[70px]'} value={f.learnerContext.interests} onChange={(e) => setLc('interests', e.target.value)} />
                    </Field>
                    <Field label="Possible barriers to learning">
                        <textarea className={inputCls + ' min-h-[70px]'} value={f.learnerContext.barriers} onChange={(e) => setLc('barriers', e.target.value)} />
                    </Field>
                    <Field label="Accommodations and support">
                        <textarea className={inputCls + ' min-h-[70px]'} value={f.learnerContext.accommodations} onChange={(e) => setLc('accommodations', e.target.value)} />
                    </Field>
                </div>
            </Card>

            <div className="sticky bottom-3 z-10 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={props.onBack} className="flex items-center justify-center gap-1 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 shadow">
                    <ChevronLeft className="h-4 w-4" /> Settings
                </button>
                <button type="button" onClick={props.onRegenerate} className="flex items-center justify-center gap-1 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 shadow">
                    <RotateCcw className="h-4 w-4" /> Redo intentions
                </button>
                <button type="button" onClick={build} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-navy px-6 py-3 text-base font-bold text-white shadow-lg">
                    <Sparkles className="h-5 w-5 text-amber-100" /> {props.picked.length < f.sessions.length ? 'Build Session ' + props.picked.join(', ') : 'Build full lesson plan'}
                </button>
            </div>
        </div>
    );
}
