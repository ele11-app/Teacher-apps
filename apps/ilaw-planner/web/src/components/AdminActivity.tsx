// Admin → Generations: beside each teacher's name, what they made, the credits, the cost and the profit; and every
// generation as it happens.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, RefreshCw, Search, TriangleAlert, X } from 'lucide-react';
import { type Activity, type ActivityUser, type Period, adminActivity, jobView } from '../lib/activity';
import { PESO_PER_USD } from '../lib/speed';
import { Notice, Spinner, inputCls } from './ui';

const peso = (n: number) => {
    const a = Math.abs(n);
    const t = a > 0 && a < 99.95 ? a.toFixed(1).replace(/\.0$/, '') : Math.round(a).toLocaleString('en-PH');
    return (n < 0 && t !== '0' ? '−' : '') + '₱' + t;
};
const when = (t: string | null) => {
    if (!t) return '';
    const d = new Date(t);
    const time = d.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'today ' + time : d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) + ', ' + time;
};
type Sort = 'recent' | 'cost' | 'profit' | 'paid';
const PERIODS: [Period, string][] = [
    ['today', 'Today'],
    ['month', 'This month'],
    ['all', 'All'],
];

export default function AdminActivity({ onBack }: { onBack: () => void }) {
    const [period, setPeriod] = useState<Period>('month');
    const [who, setWho] = useState('');
    const [d, setD] = useState<Activity | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<Sort>('recent');
    const load = useCallback(async () => {
        setLoading(true);
        try {
            setD(await adminActivity(period, who || null));
            setError('');
        } catch (e) {
            const x = e as Error & { status?: number };
            setError(x.status === 404 ? 'This page needs a small update in Supabase first (activity.sql).' : x.message);
        } finally {
            setLoading(false);
        }
    }, [period, who]);
    useEffect(() => {
        void load();
    }, [load]);
    // Looks again by itself: often while something is being made.
    const busy = !!d && d.users.some((u) => u.running > 0);
    useEffect(() => {
        const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), busy ? 10000 : 60000);
        return () => window.clearInterval(t);
    }, [load, busy]);

    const rate = (d && Number(d.rate)) || PESO_PER_USD;
    const users = useMemo(() => {
        const q = query.trim().toLowerCase();
        const cost = (u: ActivityUser) => Number(u.usd) * rate;
        const by: Record<Sort, (u: ActivityUser) => number> = {
            recent: (u) => (u.last_at ? new Date(u.last_at).getTime() : 0),
            cost,
            profit: (u) => Number(u.paid) - cost(u),
            paid: (u) => Number(u.paid),
        };
        return (d ? d.users : []).filter((u) => !q || [u.full_name, u.email, u.school].join(' ').toLowerCase().includes(q)).sort((a, b) => by[sort](b) - by[sort](a));
    }, [d, query, sort, rate]);
    const sum = (f: (u: ActivityUser) => number) => (d ? d.users : []).reduce((a, u) => a + Number(f(u)), 0);
    const cost = sum((u) => u.usd) * rate;
    const paid = sum((u) => u.paid);
    const chosen = who && d ? d.users.find((u) => u.id === who) : undefined;
    const priceOf = (id: string) => {
        const u = d ? d.users.find((x) => x.id === id) : undefined;
        return u && u.credit_pesos !== null ? Number(u.credit_pesos) : null;
    };
    const tile = (k: string, v: string, note = '', bad = false) => (
        <div key={k} className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 shadow-sm">
            <dt className="text-xs text-stone-600">{k}</dt>
            <dd className={'text-lg font-bold leading-tight ' + (bad ? 'text-red-700' : 'text-navy')}>{v}</dd>
            {note && <dd className="text-xs text-stone-600">{note}</dd>}
        </div>
    );
    const num = (k: string, v: string | number, cls = 'text-stone-900') => (
        <span key={k} className="min-w-0 md:text-right">
            <span className="block text-[11px] text-stone-500 md:hidden">{k}</span>
            <span className={'block font-semibold ' + cls}>{v}</span>
        </span>
    );
    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button type="button" onClick={onBack} aria-label="Back to Admin" className="flex h-10 shrink-0 items-center rounded-lg pl-1 pr-1.5 text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/admin.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0 flex-1">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Generations</h1>
                        <p className="truncate text-[11px] text-amber-200/90">Who made what, its cost and your profit</p>
                    </div>
                    <button type="button" onClick={() => void load()} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10">
                        {loading ? <Spinner /> : <RefreshCw className="h-5 w-5" />}
                    </button>
                </div>
            </header>
            <main className="mx-auto max-w-5xl space-y-5 px-4 pb-16 pt-5">
                <div className="grid grid-cols-3 gap-1 rounded-2xl bg-stone-200/70 p-1 sm:max-w-md" role="radiogroup" aria-label="Period">
                    {PERIODS.map(([id, name]) => (
                        <button key={id} type="button" role="radio" aria-checked={period === id} onClick={() => setPeriod(id)} className={'rounded-xl px-2 py-2 text-sm font-semibold ' + (period === id ? 'bg-white text-navy shadow-sm' : 'text-stone-600')}>
                            {name}
                        </button>
                    ))}
                </div>
                {error && <Notice tone="error">{error}</Notice>}
                {!d && !error && <Spinner className="mx-auto" />}
                {d && (
                    <>
                        <dl className="grid grid-cols-3 gap-2 md:grid-cols-6">
                            {tile('Paid to you', peso(paid))}
                            {tile('Gemini cost', peso(cost))}
                            {tile('Profit', peso(paid - cost), '', paid - cost < -0.05)}
                            {tile('Lesson plans', String(sum((u) => u.plans)), sum((u) => u.plan) + (sum((u) => u.plan) === 1 ? ' session' : ' sessions'))}
                            {tile('PowerPoints', String(sum((u) => u.ppt)))}
                            {tile('IMs', String(sum((u) => u.ims)), 'sets')}
                        </dl>

                        <section aria-label="Teachers">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="mr-auto text-lg font-semibold text-navy">Teachers ({d.users.length})</h2>
                                <label className="text-sm text-stone-700">
                                    <span className="sr-only">Sort by</span>
                                    <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm">
                                        <option value="recent">Latest first</option>
                                        <option value="cost">Highest cost</option>
                                        <option value="profit">Highest profit</option>
                                        <option value="paid">Paid the most</option>
                                    </select>
                                </label>
                            </div>
                            {d.users.length > 5 && (
                                <div className="relative mt-2">
                                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
                                    <input className={inputCls + ' !pl-9'} value={query} aria-label="Search teachers" placeholder="Search name, email, school…" onChange={(e) => setQuery(e.target.value)} />
                                </div>
                            )}
                            <div className="mt-2 hidden grid-cols-[minmax(0,2.4fr),repeat(9,minmax(0,1fr))] gap-2 px-4 text-xs text-stone-600 md:grid" aria-hidden="true">
                                {['Name', 'Plans', 'PPT', 'IMs', 'Activities', 'Used', 'Left', 'Paid', 'Cost', 'Profit'].map((x, i) => (
                                    <span key={x} className={i ? 'text-right' : ''}>
                                        {x}
                                    </span>
                                ))}
                            </div>
                            <ul className="mt-2 space-y-2">
                                {users.map((u) => {
                                    const c = Number(u.usd) * rate;
                                    const profit = Number(u.paid) - c;
                                    const on = who === u.id;
                                    return (
                                        <li key={u.id}>
                                            <button
                                                type="button"
                                                aria-pressed={on}
                                                onClick={() => setWho(on ? '' : u.id)}
                                                className={'w-full rounded-2xl border-2 bg-white p-3.5 text-left text-sm shadow-sm md:grid md:grid-cols-[minmax(0,2.4fr),repeat(9,minmax(0,1fr))] md:items-center md:gap-2 md:py-2.5 ' + (on ? 'border-navy' : 'border-stone-200 hover:border-stone-400')}
                                            >
                                                <span className="flex min-w-0 items-start gap-2 md:block">
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate font-bold text-navy">{u.full_name || u.email}</span>
                                                        <span className="block truncate text-xs text-stone-600">{u.school || u.email}</span>
                                                    </span>
                                                    {u.running > 0 ? (
                                                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                                                            <Spinner className="!h-3 !w-3" /> Making now
                                                        </span>
                                                    ) : (
                                                        <span className="shrink-0 text-xs text-stone-500">{u.last_at ? when(u.last_at) : 'nothing yet'}</span>
                                                    )}
                                                </span>
                                                <span className="mt-2.5 grid grid-cols-4 gap-x-2 gap-y-1.5 border-t border-stone-100 pt-2.5 md:contents">
                                                    {num('Plans', u.plans)}
                                                    {num('PowerPoint', u.ppt)}
                                                    {num('IMs', u.ims)}
                                                    {num('Activities', u.act)}
                                                    {num('Credits used', u.used)}
                                                    {num('Credits left', u.left)}
                                                    {num('Paid', peso(Number(u.paid)))}
                                                    {num('Cost', peso(c))}
                                                    <span className="col-span-4 flex items-baseline justify-between rounded-lg bg-stone-50 px-2.5 py-1.5 md:col-span-1 md:block md:bg-transparent md:p-0 md:text-right">
                                                        <span className="text-xs text-stone-600 md:hidden">Profit (paid − cost)</span>
                                                        <b className={profit < -0.05 ? 'text-red-700' : 'text-emerald-700'}>{peso(profit)}</b>
                                                    </span>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                                {!users.length && <li className="py-3 text-sm text-stone-600">No teacher found.</li>}
                            </ul>
                            <p className="mt-2 text-xs text-stone-600">Tap a name to see only that teacher&apos;s generations. Credits left were already paid for, so their Gemini cost is still coming.</p>
                        </section>

                        <section aria-label="Generations">
                            <h2 className="flex items-center gap-2 text-lg font-semibold text-navy">
                                <span className="min-w-0 truncate">{chosen ? 'Generations of ' + (chosen.full_name || chosen.email) : 'Latest generations'}</span>
                                {who && (
                                    <button type="button" onClick={() => setWho('')} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700">
                                        <X className="h-3.5 w-3.5" /> Show all
                                    </button>
                                )}
                            </h2>
                            <ul className="mt-2 grid gap-2 md:grid-cols-2">
                                {d.jobs.map((j) => {
                                    const v = jobView(j, priceOf(j.teacher_id), rate);
                                    return (
                                        <li key={j.id} className="rounded-2xl border border-stone-200 bg-white p-3.5 text-sm shadow-sm">
                                            <div className="flex items-start gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate font-bold text-navy">{j.label || 'A lesson'}</p>
                                                    <p className="truncate text-xs text-stone-600">
                                                        {j.full_name || j.email} · {when(j.created_at)}
                                                    </p>
                                                </div>
                                                <span className={'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ' + (v.state === 'making' ? 'bg-amber-100 text-amber-900' : v.state === 'done' ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-200 text-stone-700')}>
                                                    {v.state === 'making' ? <Spinner className="!h-3 !w-3" /> : v.state === 'done' ? <Check className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
                                                    {v.state === 'making' ? 'Making now' : v.state === 'done' ? 'Finished' : 'Not finished'}
                                                </span>
                                            </div>
                                            <p className="mt-2 flex flex-wrap gap-1.5">
                                                {v.made.map((m) => (
                                                    <span key={m.kind} className={'rounded-lg px-2 py-1 text-xs font-semibold ' + (m.done === m.of ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>
                                                        {m.name} {m.done === m.of ? '× ' + m.of : m.done + ' of ' + m.of}
                                                    </span>
                                                ))}
                                                {!v.made.length && <span className="text-xs text-stone-600">Nothing was made. The credits were given back.</span>}
                                            </p>
                                            {v.lines.length > 0 && (
                                                <table className="mt-2 w-full text-xs text-stone-700">
                                                    <tbody>
                                                        {v.lines.map((l) => (
                                                            <tr key={l.name}>
                                                                <th scope="row" className="py-0.5 text-left font-normal">
                                                                    {l.name}
                                                                </th>
                                                                <td className="py-0.5 text-right">{peso(l.pesos)}</td>
                                                            </tr>
                                                        ))}
                                                        <tr className="border-t border-stone-200 font-semibold text-stone-900">
                                                            <th scope="row" className="pt-1 text-left">
                                                                Gemini cost
                                                            </th>
                                                            <td className="pt-1 text-right">{peso(v.cost)}</td>
                                                        </tr>
                                                    </tbody>
                                                </table>
                                            )}
                                            <p className="mt-2 rounded-lg bg-stone-50 px-2.5 py-1.5 text-xs text-stone-700">
                                                <b>{v.credits}</b> {v.credits === 1 ? 'credit' : 'credits'} used
                                                {v.perCredit !== null && (
                                                    <>
                                                        {' '}
                                                        · <b>{peso(v.perCredit)}</b> cost per credit
                                                    </>
                                                )}
                                                {v.profit !== null ? (
                                                    <>
                                                        {' '}
                                                        · profit <b className={v.profit < -0.05 ? 'text-red-700' : 'text-emerald-700'}>{peso(v.profit)}</b>
                                                    </>
                                                ) : (
                                                    ' · free credits, no payment yet'
                                                )}
                                                {j.failed > 0 && ' · ' + j.failed + (j.failed === 1 ? ' failed try' : ' failed tries')}
                                            </p>
                                        </li>
                                    );
                                })}
                            </ul>
                            {!d.jobs.length && <p className="mt-2 text-sm text-stone-600">Nothing was made with credits in this period.</p>}
                            {d.jobs.length >= 60 && <p className="mt-2 text-xs text-stone-600">The latest 60 are shown.</p>}
                        </section>
                        <p className="text-xs text-stone-600">
                            Gemini cost is ILAW&apos;s own count at ₱{rate.toFixed(1)} per US$; the real bill is in Google AI Studio. A generation&apos;s profit uses what that teacher paid for each credit, bonuses included. Taxes and other expenses are not counted.
                        </p>
                    </>
                )}
            </main>
        </div>
    );
}
