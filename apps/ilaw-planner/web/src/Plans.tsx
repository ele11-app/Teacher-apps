// The Lesson Plans app: the plans made in MugnAi, sorted by subject (notebook covers), then by term, then listed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, BookOpen, ChevronLeft, ChevronRight, FlaskConical, Globe, HeartHandshake, Languages, Music, Sigma, Trash2, Wrench, X } from 'lucide-react';
import { deletePlan, loadPlans } from './lib/storage';
import { gradeText, libraryOf, savedDate, sequence, subjectsOf, termsOf } from './lib/library';
import type { Sequenced } from './lib/library';

type Icon = typeof BookMarked;

/** Each subject's notebook cover: its colour, the paper pattern on the cover, and its icon. */
const COVERS: Record<string, { color: string; cls: string; Icon: Icon }> = {
    science: { color: '#0f766e', cls: 'cover-dots', Icon: FlaskConical },
    math: { color: '#3730a3', cls: 'cover-grid', Icon: Sigma },
    english: { color: '#9f1239', cls: 'cover-ruled', Icon: BookOpen },
    filipino: { color: '#9a3412', cls: 'cover-weave', Icon: Languages },
    ap: { color: '#3f6212', cls: 'cover-contour', Icon: Globe },
    mapeh: { color: '#6b21a8', cls: 'cover-staff', Icon: Music },
    values: { color: '#9d174d', cls: 'cover-dots', Icon: HeartHandshake },
    tle: { color: '#334155', cls: 'cover-stripes', Icon: Wrench },
    reading: { color: '#1e40af', cls: 'cover-ruled', Icon: BookOpen },
};
const OTHER_COLORS = ['#1d3557', '#115e59', '#7c2d12', '#4c1d95', '#831843'];

export function coverOf(key: string) {
    const known = COVERS[key];
    if (known) return known;
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
    return { color: OTHER_COLORS[h % OTHER_COLORS.length], cls: 'cover-dots', Icon: BookMarked };
}

const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);

/**
 * Press and hold (or right-click): calls onLong instead of the tap. Moving the finger (scrolling) cancels it.
 * Returns the handlers to spread on the card.
 */
export function useLongPress(onLong: (key: string) => void) {
    const timer = useRef(0);
    const start = useRef({ x: 0, y: 0 });
    const fired = useRef(false);
    const clear = () => {
        window.clearTimeout(timer.current);
        timer.current = 0;
    };
    const fire = (key: string) => {
        fired.current = true;
        try {
            if (navigator.vibrate) navigator.vibrate(12);
        } catch {
            // no vibration
        }
        onLong(key);
    };
    return (key: string) => ({
        onPointerDown: (e: { button: number; clientX: number; clientY: number }) => {
            if (e.button !== 0) return;
            fired.current = false;
            start.current = { x: e.clientX, y: e.clientY };
            clear();
            timer.current = window.setTimeout(() => fire(key), 480);
        },
        onPointerMove: (e: { clientX: number; clientY: number }) => {
            if (timer.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
        },
        onPointerUp: clear,
        onPointerLeave: clear,
        onPointerCancel: clear,
        onContextMenu: (e: { preventDefault(): void }) => {
            e.preventDefault();
            clear();
            if (!fired.current) fire(key);
        },
        onClickCapture: (e: { preventDefault(): void; stopPropagation(): void }) => {
            // The tap that ends a long press does not open the plan.
            if (fired.current) {
                e.preventDefault();
                e.stopPropagation();
                fired.current = false;
            }
        },
    });
}

function savedWhen(ms: number): string {
    if (!ms) return '';
    try {
        return new Date(ms).toLocaleString('en-PH', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch {
        return savedDate(ms);
    }
}

/** What a long press shows: the plan's details, Open, and Delete (asked twice). */
function PlanSheet(props: { item: Sequenced; subject: string; term: string; color: string; onOpen: () => void; onDelete: () => void; onClose: () => void }) {
    const { plan: p, when } = props.item;
    const [confirm, setConfirm] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (box.current) box.current.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') props.onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const rows: [string, string][] = [
        ['Subject', props.subject],
        ['Grade', p.grade],
        ['Term', props.term],
        ['Weeks', when],
        ['Sessions', p.sessions ? String(p.sessions) : ''],
        ['Code', p.code],
        ['Saved', savedWhen(p.savedAt)],
    ];
    return (
        <div className="sheet-backdrop" onClick={props.onClose}>
            <div
                ref={box}
                role="dialog"
                aria-modal="true"
                aria-label={'Lesson plan: ' + p.title}
                tabIndex={-1}
                className="sheet"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="sheet-grip" aria-hidden="true" />
                <div className="flex items-start gap-3">
                    <span className="mt-1 h-10 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: props.color }} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-bold leading-snug text-navy">{p.title}</h2>
                        {p.competencies.length > 0 && (
                            <ul className="mt-1 space-y-1 text-sm leading-snug text-stone-600">
                                {p.competencies.map((c, i) => (
                                    <li key={i}>{c}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <button type="button" onClick={props.onClose} aria-label="Close" className="-mr-1 -mt-1 rounded-lg p-1.5 text-stone-500 hover:bg-stone-100">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-stone-50 px-4 py-3 text-sm">
                    {rows
                        .filter(([, v]) => v)
                        .map(([k, v]) => (
                            <div key={k} className="contents">
                                <dt className="text-stone-500">{k}</dt>
                                <dd className="min-w-0 break-words font-medium text-stone-800">{v}</dd>
                            </div>
                        ))}
                </dl>
                {confirm ? (
                    <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                        <p className="text-sm text-red-900">
                            Delete <b>{p.title}</b>? It is removed from this device with its PowerPoints and learning materials. This cannot be undone.
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            <button type="button" onClick={() => setConfirm(false)} className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-stone-800">
                                Cancel
                            </button>
                            <button type="button" onClick={props.onDelete} className="rounded-lg bg-red-700 px-3 py-2.5 text-sm font-semibold text-white hover:bg-red-800">
                                Delete
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="mt-4 grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => setConfirm(true)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50"
                        >
                            <Trash2 className="h-4 w-4" /> Delete
                        </button>
                        <button type="button" onClick={props.onOpen} className="rounded-lg bg-navy px-3 py-2.5 text-sm font-semibold text-white hover:bg-navy/90">
                            Open in MugnAi
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
export const termName = (key: string) => (key === 'none' ? 'No term set' : 'Term ' + key);

export default function Plans(props: {
    /** [] = subjects; [subject] = its terms; [subject, term] = its plans. */
    path: string[];
    /** Changes when plans may have been saved (so the list is read again). */
    version: string;
    go: (hash: string) => void;
    up: (parent: string) => void;
    backLabel: string;
    openPlan: (id: string) => void;
    openMugnai: () => void;
    /** A plan was deleted here (MugnAi's list of saved plans is read again). */
    onDeleted: () => void;
}) {
    const [sheet, setSheet] = useState<Sequenced | null>(null);
    const list = useMemo(() => libraryOf(loadPlans()), [props.version]);
    const subjects = useMemo(() => subjectsOf(list), [list]);
    const [subjectKey, termKey] = props.path;
    const subject = subjectKey ? subjects.find((s) => s.key === subjectKey) : undefined;
    const terms = subject ? termsOf(subject.plans) : [];
    const term = subject && termKey ? terms.find((t) => t.key === termKey) : undefined;
    // A term's plans in the order of the competencies in the Budget of Work.
    const ordered = useMemo(() => (term ? sequence(term.plans) : []), [term]);
    const press = useLongPress((id) => setSheet(ordered.find((x) => x.plan.id === id) || null));
    const remove = (id: string) => {
        deletePlan(id);
        setSheet(null);
        props.onDeleted();
    };

    // A subject or term that no longer has plans (deleted in MugnAi) shows the level above it.
    const level = term ? 2 : subject ? 1 : 0;
    const parent = level === 2 ? '#/plans/' + encodeURIComponent(subject!.key) : level === 1 ? '#/plans' : '';
    const back = level === 2 ? subject!.name : level === 1 ? 'Lesson Plans' : props.backLabel;
    const title = level === 2 ? termName(term!.key) : level === 1 ? subject!.name : 'Lesson Plans';
    const cover = subject ? coverOf(subject.key) : null;

    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button
                        type="button"
                        onClick={() => props.up(parent)}
                        aria-label={'Back to ' + back}
                        title={'Back to ' + back}
                        className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg pl-1 pr-1.5 text-sm font-medium text-white/90 hover:bg-white/10 sm:pr-2.5"
                    >
                        <ChevronLeft className="h-5 w-5" />
                        <span className="hidden sm:inline">{back}</span>
                    </button>
                    <img src="./icons/plans.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">{title}</h1>
                        <p className="truncate text-[11px] text-amber-200/90">
                            {level === 0
                                ? plural(list.length, 'plan', 'plans') + ' made in MugnAi'
                                : level === 1
                                  ? plural(subject!.plans.length, 'plan', 'plans') + (subject!.grades.length ? ' · ' + gradeText(subject!.grades) : '')
                                  : subject!.name + ' · ' + plural(term!.plans.length, 'plan', 'plans')}
                        </p>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-5xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
                {level === 0 &&
                    (subjects.length ? (
                        <>
                            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-label="Subjects">
                                {subjects.map((s) => {
                                    const c = coverOf(s.key);
                                    return (
                                        <li key={s.key} className="min-w-0">
                                            <button
                                                type="button"
                                                onClick={() => props.go('#/plans/' + encodeURIComponent(s.key))}
                                                className={'cover ' + c.cls}
                                                style={{ backgroundColor: c.color }}
                                                aria-label={s.name + ', ' + plural(s.plans.length, 'plan', 'plans')}
                                            >
                                                <c.Icon className="cover-icon" strokeWidth={1.6} />
                                                <span className="cover-label">
                                                    <span className="cover-name">{s.name}</span>
                                                    <span className="cover-meta">
                                                        {plural(s.plans.length, 'plan', 'plans')}
                                                        {s.grades.length ? ' · ' + gradeText(s.grades) : ''}
                                                    </span>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            <p className="mt-8 text-xs text-stone-500">Saved on this device. The newest 25 plans are kept.</p>
                        </>
                    ) : (
                        <div className="mx-auto max-w-sm pt-10 text-center">
                            <img src="./icons/plans.svg" alt="" width={72} height={72} className="mx-auto h-[72px] w-[72px] opacity-90" />
                            <h2 className="mt-5 text-lg font-semibold text-navy">No lesson plans yet</h2>
                            <p className="mt-1.5 text-sm text-stone-600">Plans you make in MugnAi show up here, sorted by subject and term.</p>
                            <button
                                type="button"
                                onClick={props.openMugnai}
                                className="mt-5 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-navy/90"
                            >
                                Open MugnAi
                            </button>
                        </div>
                    ))}

                {level === 1 && cover && (
                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label={subject!.name + ' terms'}>
                        {terms.map((t) => {
                            const empty = !t.plans.length;
                            return (
                                <li key={t.key} className="min-w-0">
                                    <button
                                        type="button"
                                        disabled={empty}
                                        onClick={() => props.go('#/plans/' + encodeURIComponent(subject!.key) + '/' + t.key)}
                                        className="term-card"
                                        style={{ borderLeftColor: cover.color }}
                                    >
                                        <span className={'term-num ' + (empty ? '' : cover.cls)} style={{ backgroundColor: empty ? undefined : cover.color }} aria-hidden="true">
                                            {t.key === 'none' ? '–' : t.key}
                                        </span>
                                        <span className="min-w-0 flex-1 text-left">
                                            <span className="block text-base font-semibold text-navy">{termName(t.key)}</span>
                                            <span className="block text-sm text-stone-600">{empty ? 'No plans yet' : plural(t.plans.length, 'plan', 'plans')}</span>
                                            {!empty && <span className="mt-1 block truncate text-xs text-stone-500">Latest: {t.plans[0].title}</span>}
                                        </span>
                                        {!empty && <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}

                {level === 2 && cover && (
                    <ul className="space-y-3" aria-label={subject!.name + ' ' + termName(term!.key) + ' plans'}>
                        {ordered.map(({ plan: p, when }) => (
                            <li key={p.id} className="min-w-0">
                                <button
                                    type="button"
                                    onClick={() => props.openPlan(p.id)}
                                    {...press(p.id)}
                                    className="plan-card"
                                    style={{ borderLeftColor: cover.color }}
                                    aria-description="Press and hold for details or to delete"
                                >
                                    <span className="min-w-0 flex-1 text-left">
                                        <span className="block text-[15px] font-semibold leading-snug text-navy">{p.title}</span>
                                        {p.competency && <span className="plan-comp">{p.competency}</span>}
                                        <span className="mt-1.5 block text-xs text-stone-500">
                                            {[when, p.grade, p.sessions ? plural(p.sessions, 'session', 'sessions') : '', savedDate(p.savedAt)].filter(Boolean).join(' · ')}
                                        </span>
                                    </span>
                                    <ChevronRight className="h-5 w-5 shrink-0 text-stone-400" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {level === 2 && <p className="mt-5 text-center text-xs text-stone-500">Press and hold a plan to see its details or delete it.</p>}
            </main>

            {sheet && cover && subject && term && (
                <PlanSheet
                    key={sheet.plan.id}
                    item={sheet}
                    subject={subject.name}
                    term={termName(term.key)}
                    color={cover.color}
                    onOpen={() => {
                        const id = sheet.plan.id;
                        setSheet(null);
                        props.openPlan(id);
                    }}
                    onDelete={() => remove(sheet.plan.id)}
                    onClose={() => setSheet(null)}
                />
            )}
        </div>
    );
}
