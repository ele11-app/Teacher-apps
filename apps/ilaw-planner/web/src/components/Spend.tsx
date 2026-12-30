// Before anything is made with credits: shows what it costs and what is left, and buys it when the teacher agrees.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Coins } from 'lucide-react';
import Store from '../Store';
import { type Unit, buy, credits, creditState, creditsReady, priceLines, quote, refreshCredits, useCredits } from '../lib/credits';
import { Notice, Spinner } from './ui';

const NAMES: Record<Unit['kind'], string> = { plan: 'Lesson plan', ims: 'Learning materials (IMs)', ppt: 'PowerPoint', act: 'Group activity' };

interface Asked {
    lesson: string;
    label: string;
    units: Unit[];
}
interface Shown extends Asked {
    need: Unit[];
    price: number;
    has: number;
    resolve: (ok: boolean) => void;
}

/**
 * ask(): true when it may be made: credits are off, it is already paid for (a retry or a change within 24 hours), or the
 * teacher agreed and it was bought. Put `dialog` on the page.
 */
export function useSpend(): { ask: (a: Asked) => Promise<boolean>; dialog: React.ReactNode } {
    const [shown, setShown] = useState<Shown | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [store, setStore] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const s = useCredits();

    const ask = useCallback(async (a: Asked): Promise<boolean> => {
        if (!(await creditsReady())) return true;
        // The newest prices, so the lines add up to the total.
        await refreshCredits();
        const q = await quote(a.lesson, a.units);
        if (!q.need.length) return true;
        return new Promise<boolean>((resolve) => {
            setError('');
            setShown({ ...a, need: q.need, price: q.price, has: q.credits, resolve });
        });
    }, []);

    const end = (ok: boolean) => {
        if (shown) shown.resolve(ok);
        setShown(null);
        setStore(false);
    };
    useEffect(() => {
        if (shown && box.current) box.current.focus();
    }, [shown]);

    // Not enough credits: looks again by itself, so a payment that was just approved counts at once.
    const waiting = !!shown && !!s && s.credits < shown.price;
    useEffect(() => {
        if (!waiting) return;
        const t = window.setInterval(() => document.visibilityState === 'visible' && void refreshCredits(), 15000);
        return () => window.clearInterval(t);
    }, [waiting]);

    const agree = async () => {
        if (!shown) return;
        setBusy(true);
        setError('');
        try {
            const r = await buy(shown.lesson, shown.label, shown.need, shown.price);
            if (r.ok) return end(true);
            if (r.reason === 'price' || r.reason === 'credits') {
                setShown({ ...shown, price: r.price ?? shown.price, has: r.credits ?? shown.has });
                if (r.reason === 'price') {
                    await refreshCredits();
                    setError('The price has changed. Please check it again.');
                }
            } else
                setError(
                    r.reason === 'role'
                        ? 'Your type of account cannot make this. Please contact your ILAW admin.'
                        : r.reason === 'paused'
                        ? 'Your admin has paused the AI for your account. Please contact your ILAW admin.'
                        : r.reason === 'limit'
                          ? 'You have made ' + r.plans_today + ' lesson plan' + (r.plans_today === 1 ? '' : 's') + ' today, the daily limit your admin set. You can make more tomorrow.'
                          : 'Finish your account details first (Home → Account).',
                );
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    if (!shown) return { ask, dialog: null };
    // Credits bought in the store meanwhile count at once.
    const has = s ? s.credits : shown.has;
    const prices = (creditState() || s)?.prices;
    const lines = prices ? priceLines(shown.need, prices) : [];
    const short = shown.price - has;
    const dialog = (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={(e) => e.target === e.currentTarget && !busy && end(false)}>
            {store ? (
                <div className="h-full w-full overflow-y-auto bg-paper sm:max-w-xl sm:rounded-2xl">
                    <Store onBack={() => setStore(false)} backLabel="Back to what you were making" />
                </div>
            ) : (
                <div
                    ref={box}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="spend-title"
                    tabIndex={-1}
                    onKeyDown={(e) => e.key === 'Escape' && !busy && end(false)}
                    className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 outline-none sm:max-w-md sm:rounded-2xl"
                    style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
                >
                    <h2 id="spend-title" className="flex items-center gap-2 text-lg font-bold text-navy">
                        <Coins className="h-5 w-5 text-amber-500" /> Use {credits(shown.price)}?
                    </h2>
                    {shown.label && <p className="mt-0.5 truncate text-sm text-stone-600">{shown.label}</p>}
                    <table className="mt-3 w-full text-sm">
                        <tbody>
                            {lines.map((x) => (
                                <tr key={x.kind} className="border-b border-stone-100">
                                    <th scope="row" className="py-2 text-left font-normal text-stone-800">
                                        {NAMES[x.kind]}
                                        {x.count > 1 && <span className="text-stone-500"> × {x.count}</span>}
                                    </th>
                                    <td className="py-2 text-right font-semibold text-stone-900">{x.credits}</td>
                                </tr>
                            ))}
                            <tr>
                                <th scope="row" className="py-2 text-left font-normal text-stone-600">
                                    You have {has}; after this
                                </th>
                                <td className={'py-2 text-right font-semibold ' + (short > 0 ? 'text-red-700' : 'text-stone-900')}>{short > 0 ? short + ' more needed' : has - shown.price}</td>
                            </tr>
                        </tbody>
                    </table>
                    {short <= 0 && <p className="mt-1 text-xs text-stone-600">What the AI cannot make is given back. For 24 hours you may make a part again at no cost, a few times.</p>}
                    {error && (
                        <div className="mt-3">
                            <Notice tone="error">{error}</Notice>
                        </div>
                    )}
                    <div className="mt-4 flex gap-2">
                        <button type="button" disabled={busy} onClick={() => end(false)} className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-800">
                            Not now
                        </button>
                        {short > 0 ? (
                            <button type="button" onClick={() => setStore(true)} className="flex-1 rounded-xl bg-amber-500 px-4 py-3 text-base font-bold text-navy">
                                Buy credits
                            </button>
                        ) : (
                            <button type="button" disabled={busy} onClick={agree} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy px-4 py-3 text-base font-bold text-white disabled:opacity-60">
                                {busy && <Spinner />} Use {credits(shown.price)}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
    return { ask, dialog };
}
