// On the form, once the number of sessions is known: make all of them now, or only some.
import { Check } from 'lucide-react';
import { credits } from '../lib/credits';
import { Card } from './ui';

export default function SessionChoice({ count, pick, onPick, price, test }: { count: number; pick: number[]; onPick: (sessions: number[]) => void; price: (sessions: number[]) => number | null; test: boolean }) {
    const every = pick.length === count;
    const all = Array.from({ length: count }, (_, i) => i + 1);
    const cost = (ks: number[]) => {
        const p = price(ks);
        return p === null ? '' : credits(p);
    };
    const box = (on: boolean) => 'flex min-h-[56px] items-center gap-2.5 rounded-xl border-2 px-3.5 py-2 text-left transition ' + (on ? 'border-navy bg-amber-50' : 'border-stone-200 bg-white hover:border-stone-400');
    const mark = (on: boolean) => <span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ' + (on ? 'border-navy bg-navy text-white' : 'border-stone-400')}>{on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>;
    const words = (name: string, ks: number[]) => (
        <span className="min-w-0">
            <span className="block text-sm font-bold text-navy">{name}</span>
            {cost(ks) && <span className="block text-xs text-stone-600">{cost(ks)}</span>}
        </span>
    );
    // From "all", a tap on one session means only that one; after that each tap adds or takes away.
    const tap = (k: number) => onPick(every ? [k] : pick.includes(k) ? pick.filter((x) => x !== k) : [...pick, k]);
    return (
        <Card title="Which sessions to make now?" subtitle={'This lesson has ' + count + ' sessions. Make all of them in one go, or only some.'}>
            <div role="group" aria-label="Sessions to make now" className="space-y-2">
                <button type="button" aria-pressed={every} onClick={() => onPick([])} className={box(every) + ' w-full'}>
                    {mark(every)}
                    {words('All ' + count + ' sessions', all)}
                </button>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {all.map((k) => {
                        const on = !every && pick.includes(k);
                        return (
                            <button key={k} type="button" aria-pressed={on} onClick={() => tap(k)} className={box(on)}>
                                {mark(on)}
                                {words('Session ' + k, [k])}
                            </button>
                        );
                    })}
                </div>
            </div>
            {!every && (
                <p className="text-sm text-stone-700" role="status">
                    ILAW still plans all {count} sessions, so they follow each other. You can make the others later from the finished plan.
                    {test && !pick.includes(count) ? ' The end-of-lesson test comes with Session ' + count + '.' : ''}
                </p>
            )}
        </Card>
    );
}
