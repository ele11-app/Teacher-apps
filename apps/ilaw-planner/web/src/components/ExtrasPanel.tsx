// On a finished plan: the PowerPoints and learning materials asked for together with it, as they are made.
import { BookOpen, Check, Download, Presentation, RotateCcw } from 'lucide-react';
import { Spinner } from './ui';

export interface ExtraSlot {
    /** "ppt1", "ims2": what, and of which session. */
    key: string;
    kind: 'ppt' | 'ims';
    session: number;
    focus: string;
    /** blocked: its session is not written yet. */
    status: 'waiting' | 'making' | 'ready' | 'failed' | 'none' | 'blocked';
    note: string;
}

export default function ExtrasPanel(props: { slots: ExtraSlot[]; building: boolean; imSet: string; onOpen: (key: string) => void; onMake: (keys: string[]) => void }) {
    const { slots } = props;
    const busy = slots.some((s) => s.status === 'making' || s.status === 'waiting');
    const left = slots.filter((s) => s.status === 'failed' || s.status === 'none');
    const blocked = slots.some((s) => s.status === 'blocked');
    const ready = slots.filter((s) => s.status === 'ready').length;
    const btn = 'inline-flex shrink-0 items-center gap-1 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50';
    return (
        <section aria-label="Made with this plan" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
            <p className="text-sm font-semibold text-navy" role="status">
                {props.building
                    ? 'After the lesson plan, these are made too:'
                    : busy
                      ? 'Your lesson plan is ready. Now making the rest: ' + ready + ' of ' + slots.length + ' done'
                      : left.length || blocked
                        ? 'Made with this plan: ' + ready + ' of ' + slots.length
                        : 'Everything is ready'}
            </p>
            {!props.building && busy && <p className="mt-0.5 text-xs text-stone-600">Keep ILAW open until they are done. You can already read or download the plan.</p>}
            <ul className="mt-2 space-y-1.5">
                {slots.map((s) => {
                    const Icon = s.kind === 'ppt' ? Presentation : BookOpen;
                    const name = (s.kind === 'ppt' ? 'PowerPoint' : 'IMs') + ' · Session ' + s.session;
                    return (
                        <li key={s.key} className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-2">
                            {s.status === 'making' ? <Spinner className="!h-5 !w-5 shrink-0 text-amber-500" /> : s.status === 'ready' ? <Check className="h-5 w-5 shrink-0 text-emerald-700" /> : <Icon className="h-5 w-5 shrink-0 text-navy" />}
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-navy">{name}</span>
                                <span className={'block text-xs ' + (s.status === 'failed' ? 'text-red-800' : 'truncate text-stone-600')}>
                                    {s.status === 'failed' || s.status === 'making' ? s.note || 'Making it…' : s.status === 'waiting' ? 'Waiting' : s.status === 'blocked' ? 'Waits for Session ' + s.session + ': tap "Retry failed parts" first' : s.status === 'none' ? 'Not made yet' : s.focus || 'Ready'}
                                </span>
                            </span>
                            {s.status === 'ready' &&
                                (s.kind === 'ppt' ? (
                                    <button type="button" className={btn} onClick={() => props.onOpen(s.key)} aria-label={'Open ' + name}>
                                        <Download className="h-4 w-4" /> Open
                                    </button>
                                ) : (
                                    <a className={btn} href={'#/ims/' + props.imSet} aria-label={'Open ' + name}>
                                        <BookOpen className="h-4 w-4" /> Open
                                    </a>
                                ))}
                        </li>
                    );
                })}
            </ul>
            {!props.building && !busy && left.length > 0 && (
                <button type="button" className={btn + ' mt-2 !text-sm'} onClick={() => props.onMake(left.map((s) => s.key))}>
                    <RotateCcw className="h-4 w-4" /> {left.some((s) => s.status === 'failed') ? 'Try again' : 'Make them now'}
                </button>
            )}
        </section>
    );
}
