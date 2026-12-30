// The Store: the teacher's credits, what things cost, buying more with GCash (the ILAW admin checks each payment), and
// where every credit went. Shown only while credits are on.
import { useEffect, useState } from 'react';
import { ChevronLeft, Clock, Coins, Copy } from 'lucide-react';
import { Notice, Spinner, inputCls } from './components/ui';
import { cachedAccount, mayMake } from './lib/account';
import { type CreditState, type Pack, cancelTopup, credits, refreshCredits, reportTopup, returnCredits, tellAdmin, useCredits } from './lib/credits';

const when = (t: string) => {
    try {
        return new Date(t).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch {
        return t.slice(0, 16).replace('T', ' ');
    }
};
const peso = (n: number) => '₱' + n.toLocaleString('en-PH');
const STATUS: Record<string, [string, string]> = {
    pending: ['Being checked', 'bg-amber-100 text-amber-900'],
    approved: ['Added', 'bg-emerald-100 text-emerald-900'],
    rejected: ['Not accepted', 'bg-red-100 text-red-800'],
    cancelled: ['Cancelled', 'bg-stone-200 text-stone-700'],
};

function Section(props: { title: string; children: React.ReactNode }) {
    return (
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="text-lg font-semibold text-navy">{props.title}</h2>
            {props.children}
        </section>
    );
}

/** What a number of credits can make, in the teacher's words: "3 lesson plans". Only things that have a price and fit. */
function canMake(n: number, p: CreditState['prices']): { all: number; list: string[] } {
    const of = (price: number, one: string, many: string) => {
        const k = price > 0 ? Math.floor(n / price) : 0;
        return k ? k + ' ' + (k === 1 ? one : many) : '';
    };
    const whole = mayMake(cachedAccount(), 'plan') ? p.plan + p.ims + p.ppt : 0;
    return { all: whole > 0 ? Math.floor(n / whole) : 0, list: [of(p.plan, 'lesson plan', 'lesson plans'), of(p.ims, 'set of IMs', 'sets of IMs'), of(p.ppt, 'PowerPoint', 'PowerPoints'), of(p.act ?? 2, 'group activity', 'group activities')].filter((_, i) => mayMake(cachedAccount(), ['plan', 'ims', 'ppt', 'act'][i])).filter(Boolean) };
}

/** Choose a pack, pay with GCash, type the reference number. */
function Buy({ s }: { s: CreditState }) {
    const [pack, setPack] = useState<Pack | null>(null);
    const [ref, setRef] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
    const open = !!(s.gcash_number || s.gcash_qr);
    const bonusOf = (p: Pack) => (s.bonuses ? p.bonus || 0 : 0);
    const totalOf = (p: Pack) => p.credits + bonusOf(p);
    const send = async () => {
        if (!pack) return;
        setBusy(true);
        setMsg(null);
        try {
            await reportTopup(pack.pesos, ref);
            setMsg({ tone: 'info', text: 'Thank you! Your payment is being checked. Your ' + credits(totalOf(pack)) + (bonusOf(pack) ? ' (with the bonus)' : '') + ' will be added when it is approved.' });
            setPack(null);
            setRef('');
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy(false);
        }
    };
    if (!open) return <p className="text-sm text-stone-600">The store opens soon. Please ask your ILAW admin.</p>;
    return (
        <div className="space-y-4">
            {s.packs.some(bonusOf) && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
                    <b>First-time bonus:</b> each pack gives its bonus once. Use one, and the others are still waiting for you.
                </p>
            )}
            <div className={'grid gap-2 ' + (s.packs.length === 2 || s.packs.length === 4 ? 'grid-cols-2' : 'grid-cols-3')} role="radiogroup" aria-label="Packs">
                {s.packs.map((p) => {
                    const on = !!pack && pack.pesos === p.pesos;
                    return (
                        <button
                            key={p.pesos}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => {
                                setPack(p);
                                setMsg(null);
                            }}
                            className={'rounded-xl border-2 px-2 py-3 text-center ' + (on ? 'border-navy bg-amber-50' : 'border-stone-200 bg-white')}
                        >
                            <span className="block text-2xl font-bold leading-none text-navy">{p.credits}</span>
                            <span className="mt-1 block text-xs text-stone-600">credits</span>
                            {bonusOf(p) > 0 && <span className="mx-auto mt-1.5 block w-fit rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-bold text-white">+{bonusOf(p)} bonus</span>}
                            <span className="mt-1.5 block text-sm font-semibold text-stone-900">{peso(p.pesos)}</span>
                            {canMake(totalOf(p), s.prices).all > 0 && (
                                <span className="mt-1.5 block border-t border-stone-200 pt-1.5 text-[11px] leading-tight text-stone-600">
                                    {canMake(totalOf(p), s.prices).all} full {canMake(totalOf(p), s.prices).all === 1 ? 'session' : 'sessions'}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            {canMake(1000, s.prices).all > 0 && <p className="text-xs text-stone-600">A full session is its lesson plan, IMs and PowerPoint.</p>}
            {pack && canMake(totalOf(pack), s.prices).list.length > 0 && (
                <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-stone-800">
                    With {credits(totalOf(pack))}{bonusOf(pack) ? ' (' + pack.credits + ' + ' + bonusOf(pack) + ' bonus)' : ''} you can make{' '}
                    <b>{[...(canMake(totalOf(pack), s.prices).all ? [canMake(totalOf(pack), s.prices).all + (canMake(totalOf(pack), s.prices).all === 1 ? ' full session' : ' full sessions')] : []), ...canMake(totalOf(pack), s.prices).list].join(', or ')}</b>. You can also mix
                    them.
                </p>
            )}
            {pack && (
                <ol className="space-y-4 text-sm text-stone-800">
                    <li>
                        <p className="font-semibold text-navy">1. Send exactly {peso(pack.pesos)} with GCash</p>
                        {s.gcash_qr && <img src={s.gcash_qr} alt="GCash QR code" className="mx-auto mt-2 w-56 max-w-full rounded-xl border border-stone-200" />}
                        {(s.gcash_number || s.gcash_name) && (
                            <div className="mt-2 flex items-center gap-3 rounded-xl bg-stone-50 px-3 py-2.5">
                                <span className="min-w-0 flex-1">
                                    <span className="block text-lg font-bold tracking-wide text-navy">{s.gcash_number}</span>
                                    <span className="block text-xs text-stone-600">{s.gcash_name}</span>
                                </span>
                                {s.gcash_number && navigator.clipboard && (
                                    <button type="button" onClick={() => void navigator.clipboard.writeText(s.gcash_number.replace(/\s/g, '')).then(() => setMsg({ tone: 'info', text: 'Number copied.' }))} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800">
                                        <Copy className="h-4 w-4" /> Copy
                                    </button>
                                )}
                            </div>
                        )}
                        <p className="mt-1.5 text-xs text-stone-600">Check that GCash shows this name before you send.</p>
                    </li>
                    <li>
                        <label htmlFor="gcash-ref" className="font-semibold text-navy">
                            2. Type the reference number from the GCash receipt
                        </label>
                        <input id="gcash-ref" className={inputCls + ' mt-2 text-lg tracking-wider'} inputMode="numeric" autoComplete="off" value={ref} maxLength={24} placeholder="e.g. 1234 567 890123" onChange={(e) => setRef(e.target.value)} />
                        <p className="mt-1.5 text-xs text-stone-600">Keep the receipt until your credits are added.</p>
                    </li>
                    <li>
                        <button type="button" disabled={busy || ref.replace(/\W/g, '').length < 8} onClick={send} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-base font-bold text-white disabled:opacity-50">
                            {busy && <Spinner />} I have paid {peso(pack.pesos)}
                        </button>
                    </li>
                </ol>
            )}
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            {s.note && <p className="whitespace-pre-line text-sm text-stone-700">{s.note}</p>}
        </div>
    );
}

export default function Store({ onBack, backLabel = 'Back' }: { onBack: () => void; backLabel?: string }) {
    const s = useCredits();
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [all, setAll] = useState(false);
    useEffect(() => {
        // A message to the admin that did not go out (no signal) is tried again.
        void refreshCredits().then((c) => c && c.topups.some((t) => t.status === 'pending' && !t.told) && tellAdmin());
        // While a payment is being checked, the page looks again by itself.
        const t = window.setInterval(() => document.visibilityState === 'visible' && void refreshCredits(), 60000);
        return () => window.clearInterval(t);
    }, []);
    const run = async (id: string, fn: () => Promise<unknown>) => {
        setBusy(id);
        setError('');
        try {
            await fn();
            await refreshCredits();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy('');
        }
    };
    const p = s && s.prices;
    const shownTopups = s ? s.topups.filter((t, i) => t.status === 'pending' || i < 3) : [];
    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button type="button" onClick={onBack} aria-label={backLabel} className="flex h-10 shrink-0 items-center rounded-lg pl-1 pr-1.5 text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/store.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Credits</h1>
                        <p className="truncate text-[11px] text-amber-200/90">For lesson plans, PowerPoints and IMs</p>
                    </div>
                </div>
            </header>
            <main className="mx-auto max-w-xl space-y-4 px-4 pb-16 pt-5">
                {!s || !p ? (
                    <p className="text-sm text-stone-600">Credits are not used on this account.</p>
                ) : (
                    <>
                        <section className="flex items-center gap-4 rounded-2xl bg-navy p-5 text-white shadow-sm">
                            <Coins className="h-9 w-9 shrink-0 text-amber-300" />
                            <div>
                                <p className="text-4xl font-bold leading-none">{s.credits}</p>
                                <p className="mt-1 text-sm text-white/80">{s.credits === 1 ? 'credit left' : 'credits left'}</p>
                            </div>
                        </section>
                        {error && <Notice tone="error">{error}</Notice>}

                        <Section title="Buy credits">
                            <Buy s={s} />
                        </Section>

                        {shownTopups.length > 0 && (
                            <Section title="My payments">
                                <ul className="divide-y divide-stone-100">
                                    {shownTopups.map((t) => (
                                        <li key={t.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                                            <span className="min-w-0 flex-1 text-sm">
                                                <span className="block font-semibold text-stone-900">
                                                    {peso(t.pesos)} for {credits(t.credits)}{t.bonus ? ' + ' + t.bonus + ' bonus' : ''}
                                                </span>
                                                <span className="block text-xs text-stone-600">
                                                    Ref. {t.reference} · {when(t.created_at)}
                                                </span>
                                                {t.reason && <span className="mt-0.5 block text-xs text-red-800">{t.reason}</span>}
                                                {t.status === 'pending' && (
                                                    <button type="button" disabled={!!busy} onClick={() => run('t' + t.id, () => cancelTopup(t.id))} className="mt-1 text-xs font-semibold text-stone-600 underline">
                                                        Cancel (wrong number)
                                                    </button>
                                                )}
                                            </span>
                                            <span className={'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ' + STATUS[t.status][1]}>{STATUS[t.status][0]}</span>
                                        </li>
                                    ))}
                                </ul>
                            </Section>
                        )}

                        {s.open.length > 0 && (
                            <Section title="Paid for, not made yet">
                                <ul className="space-y-2">
                                    {s.open.map((o) => (
                                        <li key={o.lesson + o.created_at} className="flex items-center gap-3 rounded-xl bg-stone-50 px-3 py-2.5">
                                            <Clock className="h-5 w-5 shrink-0 text-amber-600" />
                                            <span className="min-w-0 flex-1 text-sm">
                                                <span className="block truncate font-semibold text-stone-900">{o.label || 'A lesson'}</span>
                                                <span className="block text-xs text-stone-600">
                                                    {credits(o.credits)}. Given back by itself after {when(o.expires_at)}.
                                                </span>
                                            </span>
                                            <button type="button" disabled={!!busy} onClick={() => run('o' + o.lesson, () => returnCredits(o.lesson))} className="shrink-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800">
                                                {busy === 'o' + o.lesson ? <Spinner /> : 'Give back now'}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </Section>
                        )}

                        <Section title="What things cost">
                            <table className="w-full text-sm">
                                <tbody>
                                    {(
                                        [
                                            ['Lesson plan', p.plan],
                                            ['Learning materials (IMs)', p.ims],
                                            ['PowerPoint', p.ppt],
                                            ['Group activity (Classroom Quiz)', p.act ?? 2],
                                        ] as [string, number][]
                                    ).filter((_, i) => mayMake(cachedAccount(), ['plan', 'ims', 'ppt', 'act'][i])).map(([k, v]) => (
                                        <tr key={k} className="border-b border-stone-100 last:border-0">
                                            <th scope="row" className="py-2 text-left font-normal text-stone-800">
                                                {k}
                                            </th>
                                            <td className="py-2 text-right font-semibold text-navy">{credits(v)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
                                <li>The price is for one session.</li>
                                <li>You see the price before anything is used.</li>
                                <li>What the AI cannot make is given back.</li>
                                <li>For 24 hours you may make a part again at no cost, a few times.</li>
                                <li>Reading your Budget of Work and uploaded plans is free, with a daily limit.</li>
                            </ul>
                        </Section>

                        {s.log.length > 0 && (
                            <Section title="History">
                                <ul className="divide-y divide-stone-100">
                                    {(all ? s.log : s.log.slice(0, 8)).map((x) => (
                                        <li key={x.id} className="flex items-start gap-3 py-2 text-sm first:pt-0">
                                            <span className="min-w-0 flex-1">
                                                <span className="block break-words text-stone-900">{x.note || (x.kind === 'topup' ? 'Credits bought' : 'Credits')}</span>
                                                <span className="block text-xs text-stone-500">{when(x.at)}</span>
                                            </span>
                                            <span className="shrink-0 text-right">
                                                <span className={'block font-semibold ' + (x.change > 0 ? 'text-emerald-700' : 'text-stone-900')}>{x.change > 0 ? '+' + x.change : '−' + -x.change}</span>
                                                <span className="block text-xs text-stone-500">{x.balance} left</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                {!all && s.log.length > 8 && (
                                    <button type="button" onClick={() => setAll(true)} className="text-sm font-semibold text-navy underline">
                                        Show more
                                    </button>
                                )}
                            </Section>
                        )}
                    </>
                )}
            </main>
        </div>
    );
}
