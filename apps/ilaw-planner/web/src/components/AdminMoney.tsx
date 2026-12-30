// Admin: profit and capital. Sales, Gemini cost, profit, the balance at Google and how much to reload.
import { useEffect, useState } from 'react';
import { type Money, MIN_RELOAD, adminMoney, adminMoneyAdd, adminMoneyRemove, moneyPlan } from '../lib/money';
import { Notice, inputCls } from './ui';

const peso = (n: number) => (n < 0 ? '−' : '') + '₱' + Math.abs(Math.round(n)).toLocaleString('en-PH');
const usd = (n: number) => '$' + Number(n).toFixed(2);

export function AdminMoney({ version }: { version: number }) {
    const [m, setM] = useState<Money | null>(null);
    const [error, setError] = useState('');
    const [kind, setKind] = useState<'reload' | 'balance'>('reload');
    const [amount, setAmount] = useState('');
    const [paid, setPaid] = useState('');
    const [busy, setBusy] = useState(false);
    const [all, setAll] = useState(false);
    const [ask, setAsk] = useState(0);
    const run = (p: Promise<Money>, after?: () => void) => {
        setBusy(true);
        setError('');
        p.then((r) => {
            setM(r);
            after?.();
        })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    useEffect(() => run(adminMoney()), [version]);
    if (!m) return error ? <Notice tone="error">Profit and capital: {error}</Notice> : null;
    const p = moneyPlan(m);
    const box = (k: string, v: string, n: string, bad = false) => (
        <div key={k} className="rounded-xl bg-stone-50 px-3 py-2">
            <dt className="text-xs text-stone-600">{k}</dt>
            <dd className={'text-base font-bold ' + (bad ? 'text-red-700' : 'text-navy')}>{v}</dd>
            <dd className="text-xs text-stone-600">{n}</dd>
        </div>
    );
    const rows = all ? m.teachers : m.teachers.slice(0, 5);
    return (
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm" aria-label="Profit and capital">
            <h2 className="text-lg font-semibold text-navy">Profit and capital</h2>
            {error && <Notice tone="error">{error}</Notice>}
            <div className={'rounded-xl border p-3 text-sm text-stone-900 ' + (p.reloadUsd ? 'border-amber-300 bg-amber-50' : 'border-stone-200 bg-stone-50')}>
                {p.reloadUsd === null ? (
                    <>
                        <b>Start here:</b> open Google AI Studio, see your balance, then type it below under &quot;Balance now&quot;. ILAW will count from there.
                    </>
                ) : p.reloadUsd > 0 ? (
                    <>
                        <b>
                            Reload ${p.reloadUsd} (about {peso(p.reloadUsd * p.rate)})
                        </b>
                        <br />
                        About {usd(p.left || 0)} is left at Google. The {m.unused} unused credits need about {usd(p.keepUsd)}. Google&apos;s smallest reload is ${MIN_RELOAD}.
                    </>
                ) : (
                    <>
                        <b>No need to reload yet.</b>
                        <br />
                        About {usd(p.left || 0)} is left at Google. The {m.unused} unused credits need about {usd(p.keepUsd)}.
                    </>
                )}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
                {box('Sales this month', peso(m.sold_month), peso(m.sold_total) + ' in all')}
                {box('Gemini cost this month', peso(m.usd_month * p.rate), peso(m.usd_total * p.rate) + ' in all')}
                {box('Profit this month', peso(p.profitMonth), peso(p.profitTotal) + ' in all', p.profitMonth < 0)}
                {box('Keep for Gemini', peso(p.keep), m.unused + ' unused credits × ' + '₱' + p.perCredit.toFixed(1) + ' + 15%')}
                <div className="col-span-2 rounded-xl border border-stone-200 px-3 py-2">
                    <dt className="text-xs text-stone-600">Profit safe to spend</dt>
                    <dd className={'text-xl font-bold ' + (p.safe < 0 ? 'text-red-700' : 'text-navy')}>{peso(Math.max(0, p.safe))}</dd>
                    <dd className="text-xs text-stone-600">{p.safe < 0 ? 'None yet: you still need ' + peso(-p.safe) + ' more in sales to cover the cost and the unused credits.' : 'All sales − all Gemini cost − keep for Gemini.'}</dd>
                </div>
            </dl>

            <form
                className="space-y-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (!amount.trim() || Number.isNaN(Number(amount))) return setError('Type the amount in US dollars.');
                    run(adminMoneyAdd(kind, Number(amount), kind === 'reload' && paid ? Number(paid) : null), () => {
                        setAmount('');
                        setPaid('');
                    });
                }}
            >
                <h3 className="text-sm font-semibold text-navy">Record money at Google</h3>
                <div className="flex gap-2">
                    {(['reload', 'balance'] as const).map((k) => (
                        <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={'flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ' + (kind === k ? 'border-navy bg-navy text-white' : 'border-stone-300 bg-white text-stone-800')}>
                            {k === 'reload' ? 'I reloaded' : 'Balance now'}
                        </button>
                    ))}
                </div>
                <div className="flex gap-2">
                    <input className={inputCls} inputMode="decimal" aria-label="US dollars" placeholder="US$, e.g. 5" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').slice(0, 9))} />
                    {kind === 'reload' && <input className={inputCls} inputMode="decimal" aria-label="Pesos charged" placeholder="₱ charged (optional)" value={paid} onChange={(e) => setPaid(e.target.value.replace(/[^\d.]/g, '').slice(0, 10))} />}
                    <button type="submit" disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                        Save
                    </button>
                </div>
                {m.reloads.length > 0 && (
                    <ul className="divide-y divide-stone-100 text-sm">
                        {m.reloads.slice(0, 6).map((r) => (
                            <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                                <span>
                                    {new Date(r.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })} · {r.kind === 'reload' ? 'Reloaded' : 'Balance'} {usd(r.usd)}
                                    {r.pesos ? ' (' + peso(r.pesos) + ')' : ''}
                                </span>
                                <button type="button" disabled={busy} className="px-2 py-1 text-xs font-semibold text-red-700 underline" onClick={() => (ask === r.id ? run(adminMoneyRemove(r.id), () => setAsk(0)) : setAsk(r.id))}>
                                    {ask === r.id ? 'Tap again to remove' : 'Remove'}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </form>

            {m.teachers.length > 0 && (
                <div>
                    <h3 className="mb-1 text-sm font-semibold text-navy">Per teacher</h3>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-right text-xs text-stone-600">
                                    <th className="py-1 text-left font-medium">Teacher</th>
                                    <th className="px-2 font-medium">Paid</th>
                                    <th className="px-2 font-medium">Cost</th>
                                    <th className="px-2 font-medium">Profit</th>
                                    <th className="pl-2 font-medium">Credits left</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((t) => {
                                    const gain = t.paid - t.usd * p.rate;
                                    return (
                                        <tr key={t.id} className="border-t border-stone-100 text-right">
                                            <td className="max-w-[9rem] truncate py-1.5 text-left" title={t.email}>
                                                {t.full_name || t.email}
                                            </td>
                                            <td className="px-2">{peso(t.paid)}</td>
                                            <td className="px-2">{peso(t.usd * p.rate)}</td>
                                            <td className={'px-2 font-semibold ' + (gain < 0 ? 'text-red-700' : 'text-navy')}>{peso(gain)}</td>
                                            <td className="pl-2">{t.credits}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {m.teachers.length > 5 && (
                        <button type="button" className="mt-1 text-sm font-semibold text-navy underline" onClick={() => setAll(!all)}>
                            {all ? 'Show fewer' : 'Show all ' + m.teachers.length}
                        </button>
                    )}
                </div>
            )}
            <p className="text-xs text-stone-600">
                Sales are exact. Gemini cost is ILAW&apos;s own count, ₱{p.rate.toFixed(1)} per US$. {p.known ? 'The cost of a credit comes from the last 30 days, at the 2027 price.' : 'The cost of a credit is an estimate until 20 credits are used.'} Taxes and other expenses are not counted. Compare with Google AI Studio now and then; if it differs, save &quot;Balance now&quot;.
            </p>
        </section>
    );
}
