// The ILAW admin page (only for the emails in the admins table): how many teachers use ILAW,
// who they are, how much they generate, and per teacher: AI on/off, lesson plans per day,
// an AI key the admin gives, and whether they may use their own key.
import { AdminMoney } from './components/AdminMoney';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChartColumn, ChevronDown, ChevronLeft, ChevronRight, Download, KeyRound, RefreshCw, Search } from 'lucide-react';
import { Notice, Spinner, inputCls } from './components/ui';
import { type Day, type Overview, type TeacherRow, adminDaily, adminOverview, adminTeachers, adminUpdate, ROLES } from './lib/account';
import type { Role } from './lib/account';
import { AI_MODELS, DEFAULT_ALLOWED, readAllowed } from './lib/models';
import AdminStorePanel, { TeacherCredits } from './components/AdminStore';
import { adminRole } from './lib/credits';
import type { AdminStore } from './lib/credits';

/**
 * Which AI models a teacher (or every teacher) may choose. Saved as "id,id,…" (empty = ILAW's default list).
 * At least one Gemini model stays allowed, so plans can always be made.
 */
function ModelPicker(props: { value: string[]; busy?: boolean; onSave: (ids: string[]) => void; saveLabel: string }) {
    const [sel, setSel] = useState<string[]>(props.value);
    useEffect(() => setSel(props.value), [props.value.join(',')]);
    const changed = sel.slice().sort().join(',') !== props.value.slice().sort().join(',');
    const noGemini = !sel.some((x) => x.startsWith('gemini-'));
    return (
        <div className="space-y-1.5">
            {AI_MODELS.map((m) => (
                <label key={m.id} className="flex items-start gap-2 text-sm text-stone-700">
                    <input
                        type="checkbox"
                        className="mt-1"
                        checked={sel.includes(m.id)}
                        onChange={(e) => setSel((prev) => (e.target.checked ? AI_MODELS.map((x) => x.id).filter((x) => prev.includes(x) || x === m.id) : prev.filter((x) => x !== m.id)))}
                    />
                    <span>
                        <b>{m.name}</b> <span className="text-xs text-stone-500">{m.note}</span>
                    </span>
                </label>
            ))}
            {noGemini && <p className="text-xs text-red-700">Allow at least one Gemini model.</p>}
            <button
                type="button"
                disabled={!changed || noGemini || props.busy}
                className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => props.onSave(sel)}
            >
                {props.busy ? 'Saving...' : props.saveLabel}
            </button>
        </div>
    );
}

function ago(t: string | null): string {
    if (!t) return 'never';
    const s = (Date.now() - new Date(t).getTime()) / 1000;
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    const d = Math.round(s / 86400);
    return d === 1 ? 'yesterday' : d + ' days ago';
}
function dateOf(t: string | null): string {
    if (!t) return '—';
    try {
        return new Date(t).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
        return t.slice(0, 10);
    }
}

function Stat({ label, value, note }: { label: string; value: number | string; note?: string }) {
    return (
        <div className="rounded-2xl border border-stone-200 bg-white px-3 py-2.5 shadow-sm">
            <p className="text-[12px] font-medium uppercase tracking-wide text-stone-500">{label}</p>
            <p className="text-2xl font-bold text-navy">{value}</p>
            {note && <p className="text-[12px] text-stone-500">{note}</p>}
        </div>
    );
}

/** Lesson plans per day as bars. */
function Bars({ days, label }: { days: Day[]; label: string }) {
    const max = Math.max(1, ...days.map((d) => d.plans));
    return (
        <figure aria-label={label}>
            <div className="flex h-28 items-end gap-1">
                {days.map((d) => (
                    <div key={d.day} className="flex flex-1 flex-col items-center justify-end" title={d.day + ': ' + d.plans + ' lesson plans, ' + d.requests + ' AI requests'}>
                        <span className="text-[10px] font-semibold text-stone-600">{d.plans || ''}</span>
                        <div className="w-full rounded-t bg-amber-500" style={{ height: Math.max(2, (d.plans / max) * 88) + 'px', opacity: d.plans ? 1 : 0.25 }} />
                    </div>
                ))}
            </div>
            <figcaption className="mt-1 flex justify-between text-[11px] text-stone-500">
                <span>{days.length ? dateOf(days[0].day) : ''}</span>
                <span>{label}</span>
                <span>today</span>
            </figcaption>
        </figure>
    );
}

function Toggle({ on, label, onChange, busy }: { on: boolean; label: string; onChange: (v: boolean) => void; busy?: boolean }) {
    return (
        <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-left text-sm">
            <span className="font-medium text-stone-800">{label}</span>
            <span className={'relative h-6 w-11 shrink-0 rounded-full transition ' + (on ? 'bg-emerald-600' : 'bg-stone-300')}>
                <span className={'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ' + (on ? 'left-[22px]' : 'left-0.5')} />
            </span>
        </button>
    );
}

/** One teacher, opened: details, counts, the last 14 days, and the controls. */
function TeacherDetail({ t, onChanged, store, onBalance, onRole }: { t: TeacherRow; onChanged: (row: TeacherRow) => void; store: AdminStore | null; onBalance: (n: number) => void; onRole: (r: Role) => void }) {
    // With credits on for everyone, teachers have no AI keys or models of their own to set.
    const keys = !store || store.settings.mode !== 'on';
    const [days, setDays] = useState<Day[] | null>(null);
    const [limit, setLimit] = useState(t.daily_plan_limit == null ? '' : String(t.daily_plan_limit));
    const [note, setNote] = useState(t.note || '');
    const [key, setKey] = useState('');
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

    useEffect(() => {
        adminDaily(t.id, 14)
            .then(setDays)
            .catch(() => setDays([]));
    }, [t.id]);

    const change = async (what: string, patch: Record<string, unknown>, done: string) => {
        setBusy(what);
        setMsg(null);
        try {
            onChanged(await adminUpdate(t.id, patch));
            setMsg({ tone: 'info', text: done });
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy('');
        }
    };

    const rows: [string, string][] = [
        ['Email', t.email],
        ['School', t.school],
        ['Division', t.division],
        ['Region', t.region],
        ['Position', t.position],
        ['Grade levels', t.grades],
        ['Subjects', t.subjects],
        ['Account made', dateOf(t.created_at)],
        ['Last active', ago(t.last_seen)],
        ['Agreed to the privacy notice', t.consent_at ? dateOf(t.consent_at) : 'not yet'],
    ];

    return (
        <div className="space-y-4 border-t border-stone-200 px-3 pb-4 pt-3">
            <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
                {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                        <dt className="text-stone-500">{k}</dt>
                        <dd className="min-w-0 break-words text-stone-900">{v || '—'}</dd>
                    </div>
                ))}
            </dl>
            <div className="grid grid-cols-4 gap-2 text-center">
                {(
                    [
                        ['Lesson plans', t.plans],
                        ['Sessions', t.sessions],
                        ['Activities', t.activities],
                        ['AI requests', t.requests],
                    ] as [string, number][]
                ).map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-stone-50 px-1 py-2">
                        <p className="text-lg font-bold text-navy">{v}</p>
                        <p className="text-[11px] text-stone-500">{k}</p>
                    </div>
                ))}
            </div>
            {days ? days.length ? <Bars days={days} label="Lesson plans, last 14 days" /> : null : <Spinner className="text-amber-600" />}

            <div className="space-y-2">
                <h4 className="text-sm font-semibold text-navy">What this teacher may do</h4>
                <Toggle
                    on={t.ai_enabled}
                    busy={busy === 'ai'}
                    label={t.ai_enabled ? 'AI is on' : 'AI is paused'}
                    onChange={(v) => change('ai', { ai_enabled: v }, v ? 'AI is on again for ' + t.full_name + '.' : 'AI is paused for ' + t.full_name + '.')}
                />
                {store && store.roles && (
                    <label className="block rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm font-medium text-stone-800">
                        Type of account
                        <select
                            className={inputCls + ' mt-1.5'}
                            value={store.roles[t.id] || 'teacher'}
                            onChange={(e) => {
                                const r = e.target.value as Role;
                                adminRole(t.id, r).then(
                                    () => onRole(r),
                                    (x) => setMsg({ tone: 'error', text: (x as Error).message }),
                                );
                            }}
                        >
                            {ROLES.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.name}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                {store && store.settings.mode !== 'off' && <TeacherCredits id={t.id} name={t.full_name || t.email} balance={store.balances[t.id] || 0} onBalance={onBalance} />}
                {keys && (
                <Toggle
                    on={t.own_key_allowed}
                    busy={busy === 'own'}
                    label="May use their own Gemini key"
                    onChange={(v) => change('own', { own_key_allowed: v }, v ? 'They may use their own key.' : 'They can use only the key you give them.')}
                />
                )}
                {keys && (
                <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
                    <p className="mb-1.5 text-sm font-medium text-stone-800">AI models they may choose</p>
                    {t.allowed_models === undefined ? (
                        <p className="text-xs text-amber-800">To control models, run the updated setup.sql in Supabase (SQL Editor) first.</p>
                    ) : (
                        <ModelPicker
                            value={readAllowed(t.allowed_models)}
                            busy={busy === 'models'}
                            saveLabel="Save models"
                            onSave={(ids) =>
                                change(
                                    'models',
                                    { allowed_models: ids.slice().sort().join(',') === DEFAULT_ALLOWED.slice().sort().join(',') ? '' : ids.join(',') },
                                    t.full_name + ' may now choose: ' + AI_MODELS.filter((m) => ids.includes(m.id)).map((m) => m.name).join(', ') + '.',
                                )
                            }
                        />
                    )}
                </div>
                )}
                <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
                    <label htmlFor={'lim-' + t.id} className="text-sm font-medium text-stone-800">
                        Lesson plans per day
                    </label>
                    <div className="mt-1.5 flex gap-2">
                        <input
                            id={'lim-' + t.id}
                            className={inputCls + ' w-28'}
                            inputMode="numeric"
                            value={limit}
                            placeholder="No limit"
                            onChange={(e) => setLimit(e.target.value.replace(/\D/g, '').slice(0, 3))}
                        />
                        <button
                            type="button"
                            disabled={busy === 'limit'}
                            className="rounded-lg bg-navy px-3 text-sm font-semibold text-white disabled:opacity-60"
                            onClick={() => change('limit', { daily_plan_limit: limit === '' ? null : Number(limit) }, limit === '' ? 'No daily limit now.' : 'Up to ' + limit + ' lesson plans a day now.')}
                        >
                            {busy === 'limit' ? <Spinner /> : 'Save'}
                        </button>
                    </div>
                    <p className="mt-1 text-[12px] text-stone-500">Leave it empty for no limit. Today: {t.plans_today}.</p>
                </div>
                {keys && (
                <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-stone-800">
                        <KeyRound className="h-4 w-4 text-amber-600" /> AI key from you
                    </p>
                    <p className="mt-0.5 text-[13px] text-stone-600">
                        {t.key_hint ? 'Given: the key ending in ' + t.key_hint.replace('…', '') + '. It is used instead of their own.' : 'None given. They use their own key' + (t.own_key_allowed ? '.' : ' — which is turned off, so they cannot make plans yet.')}
                    </p>
                    <div className="mt-1.5 flex gap-2">
                        <input
                            className={inputCls}
                            type="password"
                            autoComplete="off"
                            value={key}
                            placeholder={t.key_hint ? 'Paste a new key to replace it' : 'Paste a Gemini API key'}
                            aria-label="Gemini API key to give"
                            onChange={(e) => setKey(e.target.value.trim())}
                        />
                        <button
                            type="button"
                            disabled={!key || busy === 'key'}
                            className="shrink-0 rounded-lg bg-navy px-3 text-sm font-semibold text-white disabled:opacity-50"
                            onClick={async () => {
                                await change('key', { assigned_key: key }, 'Key given. ' + t.full_name + "'s app uses it from their next request.");
                                setKey('');
                            }}
                        >
                            {busy === 'key' ? <Spinner /> : 'Give'}
                        </button>
                    </div>
                    {t.key_hint && (
                        <button type="button" disabled={busy === 'rmkey'} className="mt-2 text-sm font-semibold text-red-700 underline underline-offset-2" onClick={() => change('rmkey', { assigned_key: '' }, 'The key was taken back.')}>
                            Take the key back
                        </button>
                    )}
                </div>
                )}
                <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
                    <label htmlFor={'note-' + t.id} className="text-sm font-medium text-stone-800">
                        Note (only you see it)
                    </label>
                    <textarea id={'note-' + t.id} className={inputCls + ' mt-1.5'} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                    <button type="button" disabled={busy === 'note' || note === (t.note || '')} className="mt-1.5 rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50" onClick={() => change('note', { note }, 'Note saved.')}>
                        Save note
                    </button>
                </div>
            </div>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        </div>
    );
}

function csvOf(list: TeacherRow[]): string {
    const head = ['Name', 'DepEd email', 'School', 'Division', 'Region', 'Position', 'Grade levels', 'Subjects', 'Account made', 'Last active', 'Lesson plans', 'Sessions', 'Activities', 'AI requests', 'AI', 'Plans per day', 'Key from admin', 'Own key allowed'];
    const q = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    return [head, ...list.map((t) => [t.full_name, t.email, t.school, t.division, t.region, t.position, t.grades, t.subjects, dateOf(t.created_at), t.last_seen ? t.last_seen.slice(0, 16).replace('T', ' ') : '', t.plans, t.sessions, t.activities, t.requests, t.ai_enabled ? 'on' : 'paused', t.daily_plan_limit ?? 'no limit', t.key_hint ? 'yes' : 'no', t.own_key_allowed ? 'yes' : 'no'])]
        .map((r) => r.map(q).join(','))
        .join('\r\n');
}

export default function AdminPage({ onBack }: { onBack: () => void }) {
    const [over, setOver] = useState<Overview | null>(null);
    const [list, setList] = useState<TeacherRow[] | null>(null);
    const [days, setDays] = useState<Day[] | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<'all' | 'today' | 'paused' | 'key'>('all');
    const [open, setOpen] = useState('');
    const [store, setStore] = useState<AdminStore | null>(null);
    const [version, setVersion] = useState(0);
    const creditsAll = !!store && store.settings.mode === 'on';

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [o, l, d] = await Promise.all([adminOverview(), adminTeachers(), adminDaily(null, 14)]);
            setOver(o);
            setList(l);
            setDays(d);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => {
        void load();
    }, [load]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const today = new Date().toDateString();
        return (list || []).filter((t) => {
            if (filter === 'today' && !(t.last_seen && new Date(t.last_seen).toDateString() === today)) return false;
            if (filter === 'paused' && t.ai_enabled) return false;
            if (filter === 'key' && !t.key_hint) return false;
            if (!q) return true;
            return [t.full_name, t.email, t.school, t.division, t.region, t.position, t.subjects, t.grades].join(' ').toLowerCase().includes(q);
        });
    }, [list, query, filter]);

    const download = () => {
        if (!list) return;
        const blob = new Blob(['﻿', csvOf(list)], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'ILAW-teachers-' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button type="button" onClick={onBack} aria-label="Back" className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg pl-1 pr-1.5 text-sm font-medium text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/admin.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0 flex-1">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Admin</h1>
                        <p className="truncate text-[11px] text-amber-200/90">ILAW teachers, use{creditsAll ? ', credits and payments' : ' and AI keys'}</p>
                    </div>
                    <button type="button" onClick={() => {
                            setVersion((v) => v + 1);
                            void load();
                        }}
                        aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10">
                        {loading ? <Spinner /> : <RefreshCw className="h-5 w-5" />}
                    </button>
                </div>
            </header>
            <main className="mx-auto max-w-3xl space-y-4 px-4 pb-16 pt-5">
                {error && <Notice tone="error">{error}</Notice>}
                <a href="#/admin/generations" className="flex items-center gap-3 rounded-2xl bg-navy p-4 text-white shadow-sm">
                    <ChartColumn className="h-6 w-6 shrink-0 text-amber-300" />
                    <span className="min-w-0 flex-1">
                        <span className="block font-semibold">Generations</span>
                        <span className="block text-xs text-white/80">Beside each name: plans, PowerPoints, IMs, credits, cost and profit</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0" />
                </a>
                <AdminStorePanel version={version} onStore={setStore} />
                <AdminMoney version={version} />
                {over && (
                    <section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Totals">
                        <Stat label="Teachers" value={over.teachers} note={over.new_7d + ' new this week'} />
                        <Stat label="Active" value={over.active_today} note={'today · ' + over.active_7d + ' this week'} />
                        <Stat label="Lesson plans" value={over.plans_total} note={over.plans_today + ' today · ' + over.plans_7d + ' this week'} />
                        <Stat label="AI requests" value={over.requests_total} note={over.requests_today + ' today'} />
                        <Stat label="Sessions" value={over.sessions_total} />
                        <Stat label="Group activities" value={over.activities_total} />
                        <Stat label="AI paused" value={over.paused} note="teachers" />
                    </section>
                )}
                {days && (
                    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                        <Bars days={days} label="Lesson plans per day, all teachers" />
                    </section>
                )}
                {!creditsAll && list && list.length > 0 && <AllModels list={list} onDone={() => void load()} />}
                <section className="space-y-3" aria-label="Teachers">
                    <div className="flex items-center gap-2">
                        <h2 className="flex-1 text-lg font-semibold text-navy">Teachers {list ? '(' + list.length + ')' : ''}</h2>
                        <button type="button" disabled={!list || !list.length} onClick={download} className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 disabled:opacity-50">
                            <Download className="h-4 w-4" /> List (CSV)
                        </button>
                    </div>
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-5 w-5 text-stone-400" />
                        <input className={inputCls + ' pl-10'} value={query} placeholder="Search name, email, school, division…" aria-label="Search teachers" onChange={(e) => setQuery(e.target.value)} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {(
                            [
                                ['all', 'All'],
                                ['today', 'Active today'],
                                ['paused', 'AI paused'],
                                ['key', 'Has your key'],
                            ] as const
                        ).filter(([k]) => k !== 'key' || !creditsAll).map(([k, label]) => (
                            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={'rounded-full border px-3 py-1.5 text-sm ' + (filter === k ? 'border-navy bg-navy text-white' : 'border-stone-300 bg-white text-stone-700')}>
                                {label}
                            </button>
                        ))}
                    </div>
                    {list && !shown.length && <p className="text-sm text-stone-500">{list.length ? 'No teacher matches.' : 'No teacher has made an account yet.'}</p>}
                    {shown.map((t) => (
                        <article key={t.id} className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
                            <button type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? '' : t.id)} className="flex w-full items-start gap-3 px-3 py-3 text-left">
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-stone-900">{t.full_name || t.email}</p>
                                    <p className="truncate text-[13px] text-stone-600">{[t.position, t.school].filter(Boolean).join(' · ')}</p>
                                    <p className="truncate text-[12px] text-stone-500">{[t.division, t.region].filter(Boolean).join(' · ')}</p>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-700">{t.plans} plans</span>
                                        {store && store.roles && store.roles[t.id] !== 'teacher' && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900">{(ROLES.find((r) => r.id === store.roles![t.id]) || ROLES[0]).name}</span>}
                                        {store && store.settings.mode !== 'off' && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">{store.balances[t.id] || 0} credits</span>}
                                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-700">active {ago(t.last_seen)}</span>
                                        {!t.ai_enabled && <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-800">AI paused</span>}
                                        {t.daily_plan_limit != null && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{t.daily_plan_limit}/day</span>}
                                        {!creditsAll && t.key_hint && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">your key</span>}
                                        {!creditsAll && !t.own_key_allowed && <span className="rounded-full bg-stone-200 px-2 py-0.5 text-stone-700">own key off</span>}
                                    </div>
                                </div>
                                <ChevronDown className={'mt-1 h-5 w-5 shrink-0 text-stone-400 transition ' + (open === t.id ? 'rotate-180' : '')} />
                            </button>
                            {open === t.id && <TeacherDetail t={t} store={store} onRole={(r) => setStore((d) => (d ? { ...d, roles: { ...(d.roles || {}), [t.id]: r } } : d))} onBalance={(n) => setStore((d) => (d ? { ...d, balances: { ...d.balances, [t.id]: n } } : d))} onChanged={(row) => setList((l) => (l ? l.map((x) => (x.id === row.id ? row : x)) : l))} />}
                        </article>
                    ))}
                </section>
            </main>
        </div>
    );
}

/** The same AI models for every teacher at once (each teacher can still be changed one by one below). */
function AllModels({ list, onDone }: { list: TeacherRow[]; onDone: () => void }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
    const ready = list.every((t) => t.allowed_models !== undefined);
    return (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <button type="button" className="flex w-full items-center justify-between text-left" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
                <span className="text-sm font-semibold text-navy">AI models for all teachers</span>
                <ChevronDown className={'h-5 w-5 text-stone-500 transition ' + (open ? 'rotate-180' : '')} />
            </button>
            {open && (
                <div className="mt-3 space-y-2">
                    {!ready ? (
                        <p className="text-xs text-amber-800">To control models, run the updated setup.sql in Supabase (SQL Editor) first.</p>
                    ) : (
                        <>
                            <p className="text-xs text-stone-600">Choose the models every teacher may use. Teachers see only these in step 7 (AI service).</p>
                            <ModelPicker
                                value={DEFAULT_ALLOWED}
                                busy={busy}
                                saveLabel={'Apply to all ' + list.length + ' teachers'}
                                onSave={async (ids) => {
                                    setBusy(true);
                                    setMsg(null);
                                    try {
                                        const v = ids.slice().sort().join(',') === DEFAULT_ALLOWED.slice().sort().join(',') ? '' : ids.join(',');
                                        for (const t of list) await adminUpdate(t.id, { allowed_models: v });
                                        setMsg({ tone: 'info', text: 'All ' + list.length + ' teachers may now choose: ' + AI_MODELS.filter((m) => ids.includes(m.id)).map((m) => m.name).join(', ') + '.' });
                                        onDone();
                                    } catch (e) {
                                        setMsg({ tone: 'error', text: (e as Error).message });
                                    } finally {
                                        setBusy(false);
                                    }
                                }}
                            />
                        </>
                    )}
                    {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
                </div>
            )}
        </section>
    );
}
