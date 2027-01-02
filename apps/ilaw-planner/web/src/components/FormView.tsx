import { depedAreas } from '../lib/depedBow';
import SessionChoice from './SessionChoice';
import { useState } from 'react';
import { BookOpen, Check, Presentation, Sparkles } from 'lucide-react';
import type { BowState, FormState, PlanMode, RefDoc, StdStatus } from '../types';
import {
    ACTIVITY_STYLES,
    APPROACHES,
    GRADE_LEVELS,
    ITEM_COUNTS,
    ITEM_TYPES,
    LEARNER_PROFILES,
    LEARNING_AREAS,
    MATERIALS,
    STRATEGIES,
    TERMS,
} from '../options';
import type { StrategyId } from '../types';
import type { BowSaveResult } from '../lib/storage';
import { weekLabel } from '../lib/bowWeek';
import type { WeekMatch } from '../lib/bowWeek';
import type { PacingView } from '../lib/bowPacing';
import type { BowLibraryView, Planner, PlannerActions } from './BowPanel';
import BowPanel from './BowPanel';
import DesignGallery from './DesignGallery';
import RefsPanel from './RefsPanel';
import BuiltInRefs from './BuiltInRefs';
import type { RefLibrary } from '../lib/builtInRefs';
import AiPanel from './AiPanel';
import { credits, priceOf, unitsOfPlan, useCredits } from '../lib/credits';
import PhotoKeysPanel from './PhotoKeysPanel';
import ComboBox from './ComboBox';

/** Sections typed before on this phone, newest first, offered as choices in the Section box. */
const SECTIONS_KEY = 'ilaw.sections';
function loadSections(): string[] {
    try {
        const list = JSON.parse(localStorage.getItem(SECTIONS_KEY) || '[]');
        return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
    } catch {
        return [];
    }
}
function rememberSection(name: string): string[] {
    const clean = name.trim();
    const list = loadSections();
    if (!clean) return list;
    const next = [clean, ...list.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 20);
    try {
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
    } catch {
        // storage full or blocked: the box still works for typing
    }
    return next;
}

/** Common DepEd titles of the person who checks the plan; any other title can be typed. */
const HEAD_POSITIONS = [
    'Principal I',
    'Principal II',
    'Principal III',
    'Principal IV',
    'Assistant School Principal II',
    'Head Teacher I',
    'Head Teacher II',
    'Head Teacher III',
    'Head Teacher IV',
    'Head Teacher V',
    'Head Teacher VI',
    'Teacher-in-Charge',
    'Master Teacher I',
    'Master Teacher II',
];
import { Card, Chips, Field, inputCls, Notice, Segmented, Spinner } from './ui';

interface Props {
    form: FormState;
    setForm: (updater: (f: FormState) => FormState) => void;
    bow: BowState;
    bowSaved: BowSaveResult;
    setBow: (updater: (b: BowState) => BowState) => void;
    onBowSelect: (ids: string[]) => void;
    weekMatch: WeekMatch | null;
    onApplyWeekMatch: () => void;
    bowFocus: number;
    pacing: PacingView[];
    onPaceDays: (key: string, index: number, days: number) => void;
    onReestimate: (key: string) => void;
    onDaysPerWeek: (days: number) => void;
    forWeek: boolean;
    planner: Planner;
    plannerActions: PlannerActions;
    /** Set when the sessions come from the BoW pacing of the chosen competency (or week): shown, not chosen. */
    sessionLock: { days: number; detail: string; canAdjust: boolean } | null;
    bowLibrary: BowLibraryView;
    stdStatus: StdStatus;
    allottedDays: number;
    sessionCount: number;
    /** The sessions to make now. */
    pick: number[];
    onPick: (sessions: number[]) => void;
    testMinutes: number;
    onGenerate: () => void;
    busy: boolean;
    error: string;
    hasPlan: boolean;
    onViewPlan: () => void;
    /** References the teacher uploaded (photos, PDF, Word). */
    references: {
        list: RefDoc[];
        status: string;
        error: string;
        onAdd: (files: File[]) => void;
        onUpdate: (id: string, patch: Partial<Pick<RefDoc, 'title' | 'use'>>) => void;
        onRemove: (id: string) => void;
        /** The free references that are built in for this class (null: none yet). */
        library: RefLibrary | null;
    };
}

/** Under the Term and Week fields: whether that week's competency was found in the saved BoW. */
function WeekNote(props: { match: WeekMatch | null; term: string; selectedIds: string[]; onApply: () => void }) {
    const m = props.match;
    if (!m) return null;
    const where = [props.term, weekLabel(m.weeks)].filter(Boolean).join(', ');
    const terms = m.terms.map((t) => m.termWord + ' ' + t).join(' and ');
    if (m.status === 'found') {
        const n = m.ids.length;
        const what = n + (n > 1 ? ' competencies' : ' competency');
        const selected = n === props.selectedIds.length && m.ids.every((id) => props.selectedIds.includes(id));
        if (selected) {
            return (
                <p className="flex items-start gap-1.5 text-xs text-emerald-800" role="status">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                        Found in your BoW: {what} for {where}. {n > 1 ? 'They are' : 'It is'} selected below.
                    </span>
                </p>
            );
        }
        return (
            <p className="text-xs text-stone-700" role="status">
                Your BoW lists {what} for {where}.{' '}
                <button type="button" onClick={props.onApply} className="font-semibold text-navy underline underline-offset-2">
                    Select {n > 1 ? 'them' : 'it'}
                </button>
            </p>
        );
    }
    if (m.status === 'none') {
        return (
            <p className="text-xs text-amber-800" role="status">
                No competency for {where} was found in your BoW.
                {terms ? ' ' + weekLabel(m.weeks) + ' is listed under ' + terms + '.' : ''} You can pick it from the list below.
            </p>
        );
    }
    if (m.status === 'pacing') {
        return (
            <p className="flex items-center gap-1.5 text-xs text-stone-700" role="status">
                <Spinner className="text-amber-600" /> Several competencies share {weekLabel(m.weeks)} in your BoW. Working out how many days each one needs...
            </p>
        );
    }
    if (m.status === 'free') {
        return (
            <p className="text-xs text-amber-800" role="status">
                In the pacing of your BoW, no competency falls in {where}: the days run out earlier. Use it for review or assessment, or change the days in the pacing below.
            </p>
        );
    }
    if (m.status === 'ambiguous') {
        return (
            <p className="text-xs text-amber-800" role="status">
                {weekLabel(m.weeks)} appears in {terms} of your BoW. Choose the {m.termWord.toLowerCase()} in step 1.
            </p>
        );
    }
    return (
        <p className="text-xs text-stone-600" role="status">
            Your BoW list has no week numbers. Plan by competency instead, or pick the competency from the list below.
        </p>
    );
}

export default function FormView(props: Props) {
    // With credits on: prices are shown, and there is no AI service or key to set up.
    const credit = useCredits();
    const { form, setForm, sessionCount } = props;
    const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
    // Teaching strategies (step 5): the inductive and deductive approaches exclude each other.
    const strategies: StrategyId[] = form.strategies || [];
    const toggleStrategy = (id: StrategyId, on: boolean) =>
        setForm((f) => {
            const cur = (f.strategies || []).filter((x) => x !== id && !(on && ((id === 'inductive' && x === 'deductive') || (id === 'deductive' && x === 'inductive'))));
            const next = on ? [...cur, id] : cur;
            return { ...f, strategies: STRATEGIES.map((x) => x.id).filter((x) => next.includes(x)) };
        });
    const strategyNote =
        strategies.includes('inductive') && /explicit/i.test(form.approach)
            ? 'Explicit Instruction usually starts with the rule. ILAW will follow the inductive approach: learners find the rule first, then you model it and they practice.'
            : strategies.includes('deductive') && /5Es|4As|inquiry|experiential|problem-based/i.test(form.approach)
              ? 'This approach usually lets learners discover the idea first. ILAW will follow the deductive approach: you state the rule first, then learners explore and apply it.'
              : '';
    // The saved section (from earlier plans) is offered too, even before any new one is typed.
    const [sections, setSections] = useState(() => {
        const list = loadSections();
        return form.section && !list.includes(form.section) ? [form.section, ...list] : list;
    });

    const matchDays = () => {
        const d = Math.min(10, Math.max(1, props.allottedDays));
        setForm((f) => {
            if (d === 1) return { ...f, planMode: 'daily' };
            if (d >= 3 && d <= 5 && f.planMode === 'weekly') return { ...f, weeklySessions: d };
            return { ...f, planMode: 'custom', customSessions: d };
        });
    };

    const setManual = (i: number, v: string) =>
        setForm((f) => {
            const arr = f.manualPerSession.slice();
            while (arr.length < sessionCount) arr.push('');
            arr[i] = v;
            return { ...f, manualPerSession: arr };
        });

    return (
        <div className="space-y-5">
            {props.hasPlan && (
                <div className="flex justify-end">
                    <button type="button" onClick={props.onViewPlan} className="text-sm font-semibold text-navy underline underline-offset-2">
                        Back to the current plan &rarr;
                    </button>
                </div>
            )}

            <Card step="1" title="Class and teacher" subtitle="Saved on this device so you type it only once.">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="School">
                        <input className={inputCls} value={form.school} onChange={(e) => set('school', e.target.value)} placeholder="e.g., Sto. Niño Elementary School" />
                    </Field>
                    <Field label="Schools division">
                        <input className={inputCls} value={form.division || ''} onChange={(e) => set('division', e.target.value)} placeholder="e.g., Bayawan City" />
                    </Field>
                    <Field label="Region">
                        <input className={inputCls} value={form.region || ''} onChange={(e) => set('region', e.target.value)} placeholder="e.g., Region VII (Central Visayas)" />
                    </Field>
                    <label className="flex items-center gap-2 self-end pb-2 text-sm">
                        <input type="checkbox" checked={!form.hideSeal} onChange={(e) => set('hideSeal', !e.target.checked)} />
                        DepEd seal at the top of the plan (for DepEd schools)
                    </label>
                    <Field label="Name of teacher">
                        <input className={inputCls} value={form.teacher} onChange={(e) => set('teacher', e.target.value)} placeholder="e.g., Maria Santos" />
                    </Field>
                    <Field label="Name of school head" htmlFor="school-head" hint={'Printed under "Checked / Reviewed by" in the plan.'}>
                        <input
                            id="school-head"
                            className={inputCls}
                            value={form.schoolHead || ''}
                            onChange={(e) => set('schoolHead', e.target.value)}
                            placeholder="e.g., Jose Reyes"
                        />
                    </Field>
                    <Field label="Position of school head" htmlFor="school-head-position" hint="Pick from the list or type it.">
                        <ComboBox
                            id="school-head-position"
                            value={form.schoolHeadPosition || ''}
                            onChange={(v) => set('schoolHeadPosition', v)}
                            options={HEAD_POSITIONS}
                            placeholder="e.g., Principal I, Head Teacher III, Teacher-in-Charge"
                        />
                    </Field>
                    <Field label="Grade level" required htmlFor="grade">
                        <select id="grade" className={inputCls} value={form.gradeLevel} onChange={(e) => set('gradeLevel', e.target.value)}>
                            <option value="">Select grade level</option>
                            {GRADE_LEVELS.map((g) => (
                                <option key={g}>{g}</option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Section" htmlFor="section" hint="Pick a section you used before, or type a new one.">
                        <ComboBox
                            id="section"
                            value={form.section}
                            onChange={(v) => set('section', v)}
                            onCommit={(v) => setSections(rememberSection(v))}
                            options={sections}
                            emptyNote="Sections you type are remembered here for next time."
                            placeholder="e.g., Sampaguita"
                        />
                    </Field>
                    <Field label="Learning area" required htmlFor="area" hint="Pick from the list or type it.">
                        <ComboBox id="area" value={form.learningArea} onChange={(v) => set('learningArea', v)} options={/Grade 1[12]/.test(form.gradeLevel) ? depedAreas(form.gradeLevel) : LEARNING_AREAS} placeholder="e.g., Science" />
                    </Field>
                    <Field label="Language of the plan">
                        <select className={inputCls} value={form.language} onChange={(e) => set('language', e.target.value as FormState['language'])}>
                            <option>English</option>
                            <option>Filipino</option>
                        </select>
                    </Field>
                    <Field label="Term / Quarter">
                        <select className={inputCls} value={form.term} onChange={(e) => set('term', e.target.value)} aria-label="Term / Quarter">
                            <option value="">—</option>
                            {TERMS.map((t) => (
                                <option key={t}>{t}</option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Date(s)">
                        <input className={inputCls} value={form.dates} onChange={(e) => set('dates', e.target.value)} placeholder="e.g., Dec 1-5, 2026" />
                    </Field>
                </div>
            </Card>

            <Card title="Also make with this plan" subtitle="Check the box if you want ILAW to make the PowerPoint or learning materials together with your lesson plan (LP). Leave it unchecked if you need the LP only. You can still make them later.">
                <div className="grid gap-3 sm:grid-cols-2">
                    {(
                        [
                            ['withSlides', Presentation, 'PowerPoint', 'One for each session, with the answers and solutions', 'ppt'],
                            ['withIms', BookOpen, 'Learning materials (IMs)', 'Activity sheets, reading and visual aid for each session', 'ims'],
                        ] as const
                    ).map(([key, Icon, name, about, kind]) => {
                        const on = !!form[key];
                        return (
                            <label key={key} className={'flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 transition ' + (on ? 'border-navy bg-amber-50' : 'border-stone-200 bg-white hover:border-stone-400')}>
                                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-amber-600" checked={on} onChange={(e) => set(key, e.target.checked)} />
                                <span className="min-w-0">
                                    <span className="flex items-center gap-1.5 text-sm font-bold text-navy">
                                        <Icon className="h-4 w-4 shrink-0" /> {name}
                                    </span>
                                    <span className="mt-0.5 block text-xs leading-snug text-stone-600">{about}</span>
                                    {credit && <span className="mt-1 block text-xs font-semibold text-amber-800">+ {credits(credit.prices[kind])} for each session</span>}
                                </span>
                            </label>
                        );
                    })}
                </div>
                {form.withSlides && (
                    <div className="mt-4">
                        <p className="mb-2 text-sm font-semibold text-stone-800">PowerPoint design</p>
                        <DesignGallery compact value={form.slidesDesign || 'editorial'} onChange={(id) => set('slidesDesign', id)} />
                    </div>
                )}
            </Card>

            <Card
                step="2"
                title="Budget of Work and competency"
                subtitle="Your lesson plan will cover only the competency you choose here."
            >
                <BowPanel
                    bow={props.bow}
                    saved={props.bowSaved}
                    setBow={props.setBow}
                    gradeLevel={form.gradeLevel}
                    learningArea={form.learningArea}
                    onSelect={props.onBowSelect}
                    focusKey={props.bowFocus}
                    pacing={props.pacing}
                    onPaceDays={props.onPaceDays}
                    onReestimate={props.onReestimate}
                    onDaysPerWeek={props.onDaysPerWeek}
                    forWeek={props.forWeek}
                    planner={props.planner}
                    plannerActions={props.plannerActions}
                    sessionsFromBow={!!props.sessionLock}
                    bowLibrary={props.bowLibrary}
                    weekBox={
                        // Only for "Plan by: Week": the week to plan, and whether its competencies were found.
                        <div className="space-y-1.5">
                            <label className="flex items-center gap-2 text-sm text-stone-700">
                                Week of {form.term || 'the term'}:
                                <input
                                    className={inputCls + ' !w-24'}
                                    value={form.week}
                                    onChange={(e) => set('week', e.target.value)}
                                    placeholder="e.g., 7"
                                    aria-label="Week"
                                />
                            </label>
                            <WeekNote match={props.weekMatch} term={form.term} selectedIds={props.bow.selectedIds} onApply={props.onApplyWeekMatch} />
                        </div>
                    }
                    allottedDays={props.allottedDays}
                    sessionCount={sessionCount}
                    onMatchDays={matchDays}
                />
                <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
                    <Field label="Learning competency" required className="sm:col-span-2" htmlFor="competency" hint="Filled in when you pick from the BoW. You can also type or paste it.">
                        <textarea
                            id="competency"
                            className={inputCls + ' min-h-[72px]'}
                            value={form.competency}
                            onChange={(e) => set('competency', e.target.value)}
                            placeholder="e.g., Describe the parts of the human digestive system and their functions"
                        />
                    </Field>
                    <Field label="Competency code">
                        <input className={inputCls} value={form.competencyCode} onChange={(e) => set('competencyCode', e.target.value)} placeholder="Leave blank if none" />
                    </Field>
                    <Field label="Topic / content">
                        <input className={inputCls} value={form.topic} onChange={(e) => set('topic', e.target.value)} placeholder="e.g., Digestive System" />
                    </Field>
                    {props.stdStatus && (
                        <p className={'flex items-center gap-2 text-sm sm:col-span-2 ' + (props.stdStatus === 'found' ? 'text-emerald-800' : 'text-stone-600')} role="status">
                            {props.stdStatus === 'loading' && <Spinner className="text-amber-600" />}
                            {props.stdStatus === 'loading' && 'Looking up the content and performance standards in your BoW...'}
                            {props.stdStatus === 'found' && 'Standards copied from your BoW. Please check them.'}
                            {props.stdStatus === 'none' && 'No standards were found in the BoW for this competency. Type them in, or leave them blank to have them drafted.'}
                            {props.stdStatus === 'error' && 'The standards could not be looked up. Type them in, or leave them blank to have them drafted.'}
                        </p>
                    )}
                    <Field label="Content standard" hint="Optional. Leave blank to draft it (marked 'verify with CG').">
                        <textarea className={inputCls + ' min-h-[60px]'} value={form.contentStandard} onChange={(e) => set('contentStandard', e.target.value)} />
                    </Field>
                    <Field label="Performance standard" hint="Optional.">
                        <textarea className={inputCls + ' min-h-[60px]'} value={form.performanceStandard} onChange={(e) => set('performanceStandard', e.target.value)} />
                    </Field>
                    <Field label="Lesson title" className="sm:col-span-2" hint="Optional. A title will be suggested if blank.">
                        <input className={inputCls} value={form.lessonTitle} onChange={(e) => set('lessonTitle', e.target.value)} />
                    </Field>
                </div>
            </Card>

            <Card title="References for this competency" subtitle="Where the facts in your plan come from. They are acknowledged in the plan.">
                {props.references.library && <BuiltInRefs library={props.references.library} ids={props.bow.selectedIds} on={!form.noLibrary} onChange={(on) => set('noLibrary', !on)} />}
                <RefsPanel
                    refs={props.references.list}
                    status={props.references.status}
                    error={props.references.error}
                    grade={form.gradeLevel}
                    area={form.learningArea}
                    onAdd={props.references.onAdd}
                    onUpdate={props.references.onUpdate}
                    onRemove={props.references.onRemove}
                />
                <Field
                    label={props.references.list.length ? 'Other references (typed)' : 'References (typed)'}
                    hint="Optional: a textbook, LM, or toolkit you will use but did not upload. If none, the generated learning materials are the source. Titles are never invented."
                >
                    <textarea className={inputCls + ' min-h-[56px]'} value={form.references} onChange={(e) => set('references', e.target.value)} />
                </Field>
            </Card>

            <Card
                step="3"
                title="Number of sessions"
                subtitle={props.sessionLock ? 'From the competency you chose in step 2. One session is one class day.' : 'Daily, a full week, or any number of days.'}
            >
                {props.sessionLock ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-950" role="status" aria-label="Sessions from the BoW">
                        <p>
                            <b className="text-base">
                                {props.sessionLock.days} session{props.sessionLock.days > 1 ? 's' : ''}
                            </b>{' '}
                            for this competency.
                        </p>
                        {props.sessionLock.detail && <p className="mt-0.5 text-xs text-emerald-900">{props.sessionLock.detail}</p>}
                        <p className="mt-1 text-xs text-emerald-900">
                            {props.sessionLock.canAdjust
                                ? 'To change it, tap − or + under the competency in step 2.'
                                : 'The number of sessions comes from your BoW.'}
                        </p>
                    </div>
                ) : (
                    <>
                        {props.bow.entries.length > 0 && (
                            <p className="text-xs text-stone-500">Choose a competency in step 2 first. ILAW then fills in the number of sessions.</p>
                        )}
                        <Segmented<PlanMode>
                            label="Plan length"
                            value={form.planMode}
                            onChange={(v) => set('planMode', v)}
                            options={[
                                { value: 'daily', label: 'Daily', hint: '1 session' },
                                { value: 'weekly', label: 'Weekly', hint: '3-5 sessions' },
                                { value: 'custom', label: 'Custom days', hint: '1-10 sessions' },
                            ]}
                        />
                    </>
                )}
                <div className="grid gap-4 sm:grid-cols-3">
                    {!props.sessionLock && form.planMode === 'weekly' && (
                        <Field label="Sessions this week">
                            <select className={inputCls} value={form.weeklySessions} onChange={(e) => set('weeklySessions', Number(e.target.value))}>
                                {[3, 4, 5].map((n) => (
                                    <option key={n} value={n}>
                                        {n} sessions
                                    </option>
                                ))}
                            </select>
                        </Field>
                    )}
                    {!props.sessionLock && form.planMode === 'custom' && (
                        <Field label="Number of days" htmlFor="days">
                            <input
                                id="days"
                                type="number"
                                min={1}
                                max={10}
                                className={inputCls}
                                value={form.customSessions}
                                onChange={(e) => set('customSessions', Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                            />
                        </Field>
                    )}
                    <Field label="Minutes per session" htmlFor="minutes">
                        <input
                            id="minutes"
                            type="number"
                            min={20}
                            max={240}
                            className={inputCls}
                            value={form.minutes}
                            onChange={(e) => set('minutes', Number(e.target.value) || 0)}
                        />
                    </Field>
                    <div className="flex items-end">
                        <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700">
                            Planning <b>{sessionCount}</b> session{sessionCount > 1 ? 's' : ''} &times; {form.minutes || 0} min
                        </p>
                    </div>
                </div>
            </Card>

            <Card step="4" title="Class profile and available materials" subtitle="Activities use only what you tick here, plus free local materials.">
                <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Class size">
                        <input type="number" min={1} max={120} className={inputCls} value={form.classSize} onChange={(e) => set('classSize', Number(e.target.value) || 0)} />
                    </Field>
                    <Field label="Notes about the class" className="sm:col-span-2">
                        <input className={inputCls} value={form.classNotes} onChange={(e) => set('classNotes', e.target.value)} placeholder="e.g., Most learners are children of fisherfolk; 6 are frustration-level readers" />
                    </Field>
                </div>
                <Field label="Learner profile">
                    <Chips label="Learner profile" options={LEARNER_PROFILES} value={form.learnerProfile} onChange={(v) => set('learnerProfile', v)} />
                </Field>
                <Field label="Materials available in your classroom">
                    <Chips label="Available materials" options={MATERIALS} value={form.materials} onChange={(v) => set('materials', v)} />
                </Field>
                <Field label="Other available materials">
                    <input className={inputCls} value={form.otherMaterials} onChange={(e) => set('otherMaterials', e.target.value)} placeholder="e.g., weighing scale, globe, seeds from the school garden" />
                </Field>
            </Card>

            <Card step="5" title="Learning activities" subtitle="Let the generator design them, or describe how you want them done.">
                <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-stone-800">
                    MugnAi makes the <b>lesson plan</b>. When it is ready, make its PowerPoint in <b>PanindutAi</b> and its learning materials in <b>Materials</b>, for the sessions you choose. For an interactive activity on phones, use <b>Group Activities</b>.
                </p>
                <Segmented
                    label="Activity design"
                    value={form.activityMode}
                    onChange={(v) => set('activityMode', v)}
                    options={[
                        { value: 'auto', label: 'Auto-design activities', hint: 'Practical, low-cost, fits your time' },
                        { value: 'manual', label: 'I will describe them', hint: 'The plan follows your design' },
                    ]}
                />
                <Field label="Instructional approach">
                    <select className={inputCls} value={form.approach} onChange={(e) => set('approach', e.target.value)}>
                        {APPROACHES.map((a) => (
                            <option key={a}>{a}</option>
                        ))}
                    </select>
                </Field>
                <Field
                    label="Teaching strategies the plan must use"
                    hint="Pick any. The experiment and the learning stations go in the session(s) where they fit best (at least once in the plan); the others are used in every session. Inductive and deductive: pick one."
                >
                    <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Teaching strategies">
                        {STRATEGIES.map((st) => {
                            const on = strategies.includes(st.id);
                            return (
                                <label
                                    key={st.id}
                                    className={
                                        'flex items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition ' +
                                        (on ? 'border-navy bg-sky-50 text-stone-900' : 'border-stone-200 bg-white text-stone-800')
                                    }
                                >
                                    <input
                                        type="checkbox"
                                        className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                                        checked={on}
                                        onChange={(e) => toggleStrategy(st.id, e.target.checked)}
                                    />
                                    <span>
                                        <b>{st.label}</b>
                                        <span className="mt-0.5 block text-xs leading-snug text-stone-600">{st.hint}</span>
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </Field>
                {strategyNote && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-snug text-amber-900">{strategyNote}</p>}
                {strategies.includes('localized') && (
                    <Field label="Your learners' community (for the local materials)" htmlFor="local-context" hint="Where they live and what families do there. ILAW picks materials and examples from it.">
                        <input
                            id="local-context"
                            className={inputCls}
                            value={form.localContext || ''}
                            onChange={(e) => set('localContext', e.target.value)}
                            placeholder="e.g., farming and fishing barangay; coconut, sugarcane, tilapia ponds, a public market"
                        />
                    </Field>
                )}
                {form.activityMode === 'auto' ? (
                    <Field label="Preferred activity styles (optional)">
                        <Chips label="Activity styles" options={ACTIVITY_STYLES} value={form.activityStyles} onChange={(v) => set('activityStyles', v)} />
                    </Field>
                ) : (
                    <div className="space-y-3">
                        <Field label="How should the activities be designed?" htmlFor="manual-general" hint="Applies to all sessions. Describe the activity type, grouping, materials, and output.">
                            <textarea
                                id="manual-general"
                                className={inputCls + ' min-h-[80px]'}
                                value={form.manualGeneral}
                                onChange={(e) => set('manualGeneral', e.target.value)}
                                placeholder="e.g., Groups of 5 use bottle caps as counters, then present answers on manila paper."
                            />
                        </Field>
                        {Array.from({ length: sessionCount }, (_, i) => (
                            <Field key={i} label={'Session ' + (i + 1) + ' activity (optional)'}>
                                <textarea
                                    className={inputCls + ' min-h-[56px]'}
                                    value={form.manualPerSession[i] || ''}
                                    onChange={(e) => setManual(i, e.target.value)}
                                    placeholder="Leave blank to follow the general design"
                                />
                            </Field>
                        ))}
                    </div>
                )}
            </Card>

            <Card
                step="6"
                title="Assessment"
                subtitle="Formative checks are always included. Add an end-of-lesson test if you need one."
                aside={
                    <label className="flex shrink-0 items-center gap-2 text-sm font-medium text-stone-700">
                        <input type="checkbox" className="h-4 w-4 accent-amber-600" checked={form.includeTest} onChange={(e) => set('includeTest', e.target.checked)} />
                        Include test
                    </label>
                }
            >
                {form.includeTest ? (
                    <>
                        <Segmented
                            label="Test style"
                            value={form.testStyle}
                            onChange={(v) => set('testStyle', v)}
                            options={[
                                { value: 'regular', label: 'Regular test', hint: 'Multiple choice, T/F, matching...' },
                                { value: 'pisa', label: 'PISA-style test', hint: 'Real-life scenarios, higher-order' },
                            ]}
                        />
                        {form.testStyle === 'regular' ? (
                            <div className="grid gap-4 sm:grid-cols-3">
                                <Field label="Item types" className="sm:col-span-2">
                                    <Chips label="Item types" options={ITEM_TYPES} value={form.itemTypes} onChange={(v) => set('itemTypes', v)} />
                                </Field>
                                <Field label="Number of items">
                                    <select className={inputCls} value={form.itemCount} onChange={(e) => set('itemCount', Number(e.target.value))}>
                                        {ITEM_COUNTS.map((n) => (
                                            <option key={n} value={n}>
                                                {n} items
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                            </div>
                        ) : (
                            <div className="grid gap-4 sm:grid-cols-3">
                                <Field label="Number of units">
                                    <select className={inputCls} value={form.pisaUnits} onChange={(e) => set('pisaUnits', Number(e.target.value))}>
                                        {[1, 2, 3].map((n) => (
                                            <option key={n} value={n}>
                                                {n} unit{n > 1 ? 's' : ''} (about {n * 3}-{n * 4} items)
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                                <p className="text-sm text-stone-600 sm:col-span-2">
                                    Each unit has a short real-life Philippine scenario followed by mixed items (simple and complex multiple choice, short and open responses) with full/partial/no-credit scoring.
                                </p>
                            </div>
                        )}
                        <p className="text-sm text-stone-600">
                            The test takes about <b>{props.testMinutes} minutes</b> at the end of the last session.
                        </p>
                    </>
                ) : (
                    <p className="text-sm text-stone-600">No end-of-lesson test. Each session still gets a formative check and exit ticket.</p>
                )}
            </Card>

            <Card step="7" title="Declaration of AI use">
                <Field label="Declaration of AI use" hint="Required in ILAW plans (DO 003, s. 2026). Edit to match how you used AI.">
                    <textarea className={inputCls + ' min-h-[80px]'} value={form.aiDeclaration} onChange={(e) => set('aiDeclaration', e.target.value)} />
                </Field>
                {!credit && <AiPanel />}
                {!credit && <PhotoKeysPanel />}
                <label className="flex items-start gap-2 text-sm text-stone-700">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-amber-600" checked={form.reviewFirst} onChange={(e) => set('reviewFirst', e.target.checked)} />
                    <span>
                        Let me review and edit the <b>Intentions</b> (objectives per session) before the full plan is built. Recommended — objectives are the teacher's call.
                    </span>
                </label>
            </Card>

            {sessionCount > 1 && <SessionChoice count={sessionCount} pick={props.pick} onPick={props.onPick} price={(ks) => (credit ? priceOf(unitsOfPlan(ks, !!form.withSlides, !!form.withIms), credit.prices) : null)} test={form.includeTest} />}

            {props.error && <Notice tone="error">{props.error}</Notice>}

            <div className="sticky bottom-3 z-10">
                <button
                    type="button"
                    onClick={props.onGenerate}
                    disabled={props.busy}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-navy px-6 py-4 text-base font-bold text-white shadow-lg shadow-navy/20 transition hover:bg-amber-900 disabled:opacity-70"
                >
                    {props.busy ? <Spinner /> : <Sparkles className="h-5 w-5 text-amber-100" />}
                    {props.busy ? 'Drafting the Intentions...' : 'Generate ' + (props.pick.length < sessionCount ? 'Session ' + props.pick.join(', ') + ': ' : '') + [credit ? 'lesson plan' : 'ILAW Lesson Plan', form.withSlides && 'PowerPoint', form.withIms && 'IMs'].filter(Boolean).join(' + ') + (credit ? ' · ' + credits(priceOf(unitsOfPlan(props.pick, !!form.withSlides, !!form.withIms), credit.prices)) : '')}
                </button>
            </div>
        </div>
    );
}
