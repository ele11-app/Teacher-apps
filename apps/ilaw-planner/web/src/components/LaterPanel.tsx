// On a plan made in parts: the sessions not written yet, to make now.
import { CalendarPlus } from 'lucide-react';
import { type Unit, credits, priceOf, useCredits } from '../lib/credits';

export default function LaterPanel({ sessions, units, onMake }: { sessions: { session: number; focus: string }[]; units: (sessions: number[]) => Unit[]; onMake: (sessions: number[]) => void }) {
    const credit = useCredits();
    const cost = (ks: number[]) => (credit ? ' · ' + credits(priceOf(units(ks), credit.prices)) : '');
    const all = sessions.map((x) => x.session);
    const btn = 'inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white hover:bg-amber-900';
    return (
        <section aria-label="Sessions not made yet" className="mt-3 rounded-xl border border-stone-300 bg-white/70 p-3">
            <p className="text-sm font-semibold text-navy">{sessions.length === 1 ? 'One session is not made yet' : sessions.length + ' sessions are not made yet'}</p>
            <ul className="mt-2 space-y-1.5">
                {sessions.map((x) => (
                    <li key={x.session} className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-2">
                        <CalendarPlus className="h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-navy">Session {x.session}</span>
                            <span className="line-clamp-2 block text-xs text-stone-600">{x.focus}</span>
                        </span>
                        <button type="button" className={btn} onClick={() => onMake([x.session])}>
                            Make{cost([x.session])}
                        </button>
                    </li>
                ))}
            </ul>
            {sessions.length > 1 && (
                <button type="button" className={btn + ' mt-2 w-full'} onClick={() => onMake(all)}>
                    Make all {sessions.length}
                    {cost(all)}
                </button>
            )}
            <p className="mt-2 text-xs text-stone-600">They are added to this same plan. If you typed changes in the plan, download it first: the page is written again.</p>
        </section>
    );
}
