// Admin: the store. Who uses credits, GCash payments to check, prices and packs, what the AI costs. And, for one teacher,
// adding or taking credits and their history.
import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ExternalLink, X } from 'lucide-react';
import { serverAction, serverReady } from '../lib/account';
import { type AdminStore, type CreditLine, type StoreSettings, type UnitKind, adminClearKeys, adminCreditLog, adminCredits, adminStore, adminStoreSave, adminTopup, credits, refreshCredits } from '../lib/credits';
import { AI_MODELS } from '../lib/models';
import { Notice, Spinner, inputCls } from './ui';

const peso = (n: number) => '₱' + Number(n).toLocaleString('en-PH');
const when = (t: string) => {
    try {
        return new Date(t).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch {
        return t.slice(0, 16).replace('T', ' ');
    }
};
type Msg = { tone: 'info' | 'error'; text: string } | null;
const SERVER: Record<string, [boolean, string]> = {
    ready: [true, 'The server is ready and has its AI key.'],
    nokey: [false, 'The server is there, but its AI key is missing: add the secret GEMINI_API_KEY in Supabase (Edge Functions → Secrets).'],
    locked: [false, 'The server is there, but "Verify JWT" is still on. In Supabase, open Edge Functions → ilaw-ai → Details, turn it off and save. (ILAW checks the sign-in itself.)'],
    missing: [false, 'The server (Edge Function "ilaw-ai") is not in Supabase yet.'],
    offline: [false, 'The server did not answer. Check your internet, then refresh.'],
};

/** The teacher's GCash QR code from a screenshot, small enough to keep in the database. */
async function qrPicture(file: File): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
        const im = new Image();
        await new Promise<void>((res, rej) => {
            im.onload = () => res();
            im.onerror = () => rej(new Error('That picture could not be opened. Use a JPG or PNG image.'));
            im.src = url;
        });
        const k = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k);
        c.height = Math.round(im.naturalHeight * k);
        const g = c.getContext('2d')!;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.9);
    } finally {
        URL.revokeObjectURL(url);
    }
}

function Num(props: { label: string; value: string; onChange: (v: string) => void; hint?: string; decimal?: boolean; placeholder?: string }) {
    return (
        <label className="block text-sm font-medium text-stone-800">
            {props.label}
            <input className={inputCls + ' mt-1'} inputMode={props.decimal ? 'decimal' : 'numeric'} value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value.replace(props.decimal ? /[^\d.]/g : /\D/g, '').slice(0, 6))} />
            {props.hint && <span className="mt-0.5 block text-xs font-normal text-stone-500">{props.hint}</span>}
        </label>
    );
}

function Settings({ s, bonuses, onSaved }: { s: StoreSettings; bonuses: boolean; onSaved: (d: AdminStore) => void }) {
    const blank = () => ({
        price_plan: String(s.price_plan),
        price_ims: String(s.price_ims),
        price_ppt: String(s.price_ppt),
        price_act: String(s.price_act ?? 2),
        welcome: String(s.welcome),
        free_reads: String(s.free_reads),
        monthly_usd: s.monthly_usd == null ? '' : String(s.monthly_usd),
        art_per_ppt: String(s.art_per_ppt),
        ai_model: s.ai_model,
        gcash_name: s.gcash_name,
        gcash_number: s.gcash_number,
        gcash_qr: s.gcash_qr,
        store_note: s.store_note,
    });
    const [f, setF] = useState(blank);
    const [packs, setPacks] = useState(() => s.packs.map((p) => ({ pesos: String(p.pesos), credits: String(p.credits), bonus: String(p.bonus || 0) })));
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<Msg>(null);
    const set = (k: keyof ReturnType<typeof blank>) => (v: string) => setF((x) => ({ ...x, [k]: v }));
    const save = async () => {
        setMsg(null);
        const list = packs.filter((p) => +p.pesos > 0 && +p.credits > 0).map((p) => ({ pesos: +p.pesos, credits: +p.credits, ...(bonuses ? { bonus: +p.bonus || 0 } : {}) }));
        if (!list.length) return setMsg({ tone: 'error', text: 'Keep at least one pack.' });
        if (new Set(list.map((p) => p.pesos)).size < list.length) return setMsg({ tone: 'error', text: 'Two packs have the same price.' });
        setBusy(true);
        try {
            const { monthly_usd, gcash_name, gcash_number, gcash_qr, store_note, ai_model, ...nums } = f;
            const d = await adminStoreSave({
                ...Object.fromEntries(Object.entries(nums).map(([k, v]) => [k, Number(v) || 0])),
                // Each is bought on its own: no lower price together.
                price_all: +f.price_plan + +f.price_ims + +f.price_ppt,
                monthly_usd,
                gcash_name: gcash_name.trim(),
                gcash_number: gcash_number.trim(),
                gcash_qr,
                store_note: store_note.trim(),
                ai_model,
                packs: list.sort((a, b) => a.pesos - b.pesos),
            });
            onSaved(d);
            setPacks(d.settings.packs.map((p) => ({ pesos: String(p.pesos), credits: String(p.credits), bonus: String(p.bonus || 0) })));
            setMsg({ tone: 'info', text: 'Saved. Teachers see it the next time they open ILAW, or within 5 minutes.' });
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy(false);
        }
    };
    const h = 'text-sm font-semibold text-navy';
    return (
        <div className="space-y-5">
            <div className="space-y-2">
                <h4 className={h}>Your GCash</h4>
                <label className="block text-sm font-medium text-stone-800">
                    Name shown by GCash
                    <input className={inputCls + ' mt-1'} value={f.gcash_name} maxLength={80} placeholder="e.g. JU*N D." onChange={(e) => set('gcash_name')(e.target.value)} />
                </label>
                <label className="block text-sm font-medium text-stone-800">
                    GCash number
                    <input className={inputCls + ' mt-1'} inputMode="tel" value={f.gcash_number} maxLength={30} placeholder="e.g. 0917 123 4567" onChange={(e) => set('gcash_number')(e.target.value)} />
                </label>
                <div className="flex items-center gap-3">
                    {f.gcash_qr && <img src={f.gcash_qr} alt="Your GCash QR code" className="h-24 w-24 rounded-lg border border-stone-200 object-contain" />}
                    <div className="space-y-1">
                        <label className="inline-block cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-800">
                            {f.gcash_qr ? 'Change the QR picture' : 'Add your QR code (picture)'}
                            <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={async (e) => {
                                    const file = e.target.files && e.target.files[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    try {
                                        set('gcash_qr')(await qrPicture(file));
                                    } catch (x) {
                                        setMsg({ tone: 'error', text: (x as Error).message });
                                    }
                                }}
                            />
                        </label>
                        {f.gcash_qr && (
                            <button type="button" className="block text-xs font-semibold text-red-700 underline" onClick={() => set('gcash_qr')('')}>
                                Remove
                            </button>
                        )}
                    </div>
                </div>
                <label className="block text-sm font-medium text-stone-800">
                    Note in the store <span className="font-normal text-stone-500">(optional)</span>
                    <textarea className={inputCls + ' mt-1'} rows={2} maxLength={500} value={f.store_note} placeholder="e.g. Payments are checked every day from 6 to 8 PM." onChange={(e) => set('store_note')(e.target.value)} />
                </label>
            </div>
            <div className="space-y-2">
                <h4 className={h}>Packs</h4>
                {packs.map((p, i) => {
                    const box = (key: 'pesos' | 'credits' | 'bonus') => (
                        <input
                            className={inputCls + (bonuses ? ' !px-2' : ' w-24')}
                            inputMode="numeric"
                            aria-label={'Pack ' + (i + 1) + ': ' + key}
                            value={p[key]}
                            onChange={(e) => setPacks((l) => l.map((x, j) => (j === i ? { ...x, [key]: e.target.value.replace(/\D/g, '').slice(0, 6) } : x)))}
                        />
                    );
                    const remove = (
                        <button type="button" aria-label={'Remove pack ' + (i + 1)} className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-stone-500" onClick={() => setPacks((l) => l.filter((_, j) => j !== i))}>
                            <X className="h-4 w-4" />
                        </button>
                    );
                    return bonuses ? (
                        <div key={i} className="grid grid-cols-[minmax(0,1fr),minmax(0,1fr),minmax(0,1fr),2.25rem] items-center gap-2 text-sm">
                            {i === 0 && (
                                <>
                                    <span className="text-xs text-stone-600">Price (₱)</span>
                                    <span className="text-xs text-stone-600">Credits</span>
                                    <span className="text-xs text-stone-600">First-time bonus</span>
                                    <span />
                                </>
                            )}
                            {box('pesos')}
                            {box('credits')}
                            {box('bonus')}
                            {remove}
                        </div>
                    ) : (
                        <div key={i} className="flex items-center gap-2 text-sm">
                            <span>₱</span>
                            {box('pesos')}
                            <span>=</span>
                            {box('credits')}
                            <span>credits</span>
                            {remove}
                        </div>
                    );
                })}
                {bonuses && <p className="text-xs text-stone-600">Each teacher with a DepEd email gets the bonus of a pack once, when you approve that payment. The bonuses of the other packs stay. 0 means no bonus.</p>}
                {packs.length < 8 && (
                    <button type="button" className="text-sm font-semibold text-navy underline" onClick={() => setPacks((l) => [...l, { pesos: '', credits: '', bonus: '0' }])}>
                        Add a pack
                    </button>
                )}
            </div>
            <div className="space-y-2">
                <h4 className={h}>Prices in credits, for one session</h4>
                <div className="grid grid-cols-2 gap-2">
                    <Num label="Lesson plan" value={f.price_plan} onChange={set('price_plan')} />
                    <Num label="IMs" value={f.price_ims} onChange={set('price_ims')} />
                    <Num label="PowerPoint" value={f.price_ppt} onChange={set('price_ppt')} />
                    <Num label="Group activity" value={f.price_act} onChange={set('price_act')} />
                </div>
                <Num label="Free credits for a new teacher" value={f.welcome} onChange={set('welcome')} hint="Given once to every account with a DepEd email, also to those who already have one. Others get none, because one person can have many emails." />
            </div>
            <div className="space-y-2">
                <h4 className={h}>The AI</h4>
                <label className="block text-sm font-medium text-stone-800">
                    Model for everyone
                    <select className={inputCls + ' mt-1'} value={f.ai_model} onChange={(e) => set('ai_model')(e.target.value)}>
                        {AI_MODELS.filter((m) => m.provider === 'gemini').map((m) => (
                            <option key={m.id} value={m.id}>
                                {m.name}
                            </option>
                        ))}
                    </select>
                    <span className="mt-0.5 block text-xs font-normal text-stone-500">{(AI_MODELS.find((m) => m.id === f.ai_model) || { note: '' }).note}</span>
                </label>
                <label className="block text-sm font-medium text-stone-800">
                    Pictures drawn by the AI for each PowerPoint
                    <select className={inputCls + ' mt-1'} value={f.art_per_ppt} onChange={(e) => set('art_per_ppt')(e.target.value)}>
                        <option value="0">None: free photos only</option>
                        <option value="1">1: the cover (about ₱4)</option>
                        <option value="2">2: the cover and the moving background (about ₱8)</option>
                    </select>
                </label>
                <Num label="Free readings per teacher per day" value={f.free_reads} onChange={set('free_reads')} hint="Reading a Budget of Work, an uploaded plan or a photo, and checking pictures. One long document can use several." />
                <Num label="Stop the AI for the month at (US$)" value={f.monthly_usd} onChange={set('monthly_usd')} decimal placeholder="No limit" hint="A safety stop for your Gemini bill. Teachers keep their credits." />
            </div>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            <button type="button" disabled={busy} onClick={save} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
                {busy && <Spinner />} Save the store
            </button>
        </div>
    );
}

/** One GCash payment to check. Approving and rejecting are asked twice: credits are added at once. */
function Pending({ p, busy, onDecide }: { p: AdminStore['pending'][number]; busy: boolean; onDecide: (approve: boolean, reason: string) => void }) {
    const [step, setStep] = useState<'' | 'yes' | 'no'>('');
    const [reason, setReason] = useState('');
    return (
        <li className="rounded-xl border border-amber-300 bg-amber-50 p-3">
            <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold text-stone-900">{p.full_name || p.email}</p>
                    <p className="truncate text-xs text-stone-600">{[p.email, p.school].filter(Boolean).join(' · ')}</p>
                    <p className="mt-1.5 text-stone-900">
                        Ref. <b className="tracking-wide">{p.reference}</b>
                    </p>
                    <p className="text-xs text-stone-600">Sent {when(p.created_at)}</p>
                </div>
                <div className="text-right">
                    <p className="text-lg font-bold text-navy">{peso(p.pesos)}</p>
                    <p className="text-xs text-stone-600">
                        {credits(p.credits)}
                        {p.bonus ? <b className="block text-emerald-700">+ {p.bonus} bonus</b> : null}
                    </p>
                </div>
            </div>
            {step === '' && (
                <div className="mt-3 flex gap-2">
                    <button type="button" disabled={busy} onClick={() => setStep('no')} className="rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800">
                        Reject
                    </button>
                    <button type="button" disabled={busy} onClick={() => setStep('yes')} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white">
                        <Check className="h-4 w-4" /> Approve
                    </button>
                </div>
            )}
            {step === 'yes' && (
                <div className="mt-3 rounded-lg bg-white p-3 text-sm text-stone-800">
                    Is this {peso(p.pesos)} with this reference number in your own GCash history?
                    <div className="mt-2 flex gap-2">
                        <button type="button" onClick={() => setStep('')} className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold">
                            Back
                        </button>
                        <button type="button" disabled={busy} onClick={() => onDecide(true, '')} className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white">
                            {busy ? <Spinner /> : 'Yes, add ' + credits(p.credits + (p.bonus || 0))}
                        </button>
                    </div>
                </div>
            )}
            {step === 'no' && (
                <div className="mt-3 rounded-lg bg-white p-3 text-sm text-stone-800">
                    <label>
                        Why? The teacher sees this.
                        <input className={inputCls + ' mt-1'} value={reason} maxLength={200} placeholder="e.g. No payment with this number yet. Please check it." onChange={(e) => setReason(e.target.value)} />
                    </label>
                    <div className="mt-2 flex gap-2">
                        <button type="button" onClick={() => setStep('')} className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold">
                            Back
                        </button>
                        <button type="button" disabled={busy || !reason.trim()} onClick={() => onDecide(false, reason.trim())} className="flex-1 rounded-lg bg-red-700 px-3 py-2 font-semibold text-white disabled:opacity-50">
                            {busy ? <Spinner /> : 'Reject this payment'}
                        </button>
                    </div>
                </div>
            )}
        </li>
    );
}

/** Messages on the admin's phone when a teacher reports a payment. */
function Telegram({ on, onChanged }: { on: boolean; onChanged: () => void }) {
    const [link, setLink] = useState('');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<Msg>(null);
    const run = async (fn: () => Promise<void>) => {
        setBusy(true);
        setMsg(null);
        try {
            await fn();
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy(false);
        }
    };
    const start = () =>
        run(async () => {
            const c = Array.from(crypto.getRandomValues(new Uint8Array(20)), (x) => (x % 36).toString(36)).join('');
            const d = await serverAction('telegram-start');
            setCode(c);
            setLink('https://t.me/' + String(d.bot) + '?start=' + c);
        });
    const check = () =>
        run(async () => {
            await serverAction('telegram-check', code);
            setLink('');
            setMsg({ tone: 'info', text: 'Connected. Telegram just sent you a message.' });
            onChanged();
        });
    const btn = 'rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-60 ';
    return (
        <div className="space-y-2">
            <h3 className="text-sm font-semibold text-navy">Messages on your phone (Telegram)</h3>
            <p className="text-sm text-stone-700">{on ? 'On. You get a message for every new payment.' : 'Off. Connect to get a message for every new payment.'}</p>
            {link ? (
                <div className="space-y-2 rounded-xl bg-stone-50 p-3 text-sm text-stone-800">
                    <a href={link} target="_blank" rel="noreferrer" className={btn + 'block bg-navy text-center text-white'}>
                        1. Open the bot, then tap Start
                    </a>
                    <button type="button" disabled={busy} onClick={check} className={btn + 'w-full border border-stone-300 bg-white text-stone-800'}>
                        {busy ? <Spinner /> : '2. I tapped Start'}
                    </button>
                </div>
            ) : on ? (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                        run(async () => {
                            await serverAction('telegram-off');
                            onChanged();
                        })
                    }
                    className={btn + 'border border-stone-300 bg-white text-stone-800'}
                >
                    {busy ? <Spinner /> : 'Turn off'}
                </button>
            ) : (
                <button type="button" disabled={busy} onClick={start} className={btn + 'bg-navy text-white'}>
                    {busy ? <Spinner /> : 'Connect Telegram'}
                </button>
            )}
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        </div>
    );
}

const MODES: { id: StoreSettings['mode']; name: string; note: string }[] = [
    { id: 'off', name: 'Off', note: 'ILAW works as before, with AI keys.' },
    { id: 'admin', name: 'Only me', note: 'You try credits first. Nothing changes for teachers.' },
    { id: 'on', name: 'Everyone', note: 'All teachers use credits. The AI service section is gone.' },
];

/** The whole store section of the admin page. onStore: tells the page the balances and whether credits are on. */
export default function AdminStorePanel({ version, onStore }: { version: number; onStore: (d: AdminStore | null) => void }) {
    const [d, setD] = useState<AdminStore | null | undefined>(undefined);
    const [server, setServer] = useState('');
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState<Msg>(null);
    const [open, setOpen] = useState(false);
    const [ask, setAsk] = useState<StoreSettings['mode'] | 'keys' | ''>('');
    const got = useCallback(
        (x: AdminStore | null) => {
            setD(x);
            onStore(x);
        },
        [onStore],
    );
    useEffect(() => {
        adminStore()
            .then(got)
            .catch((e) => {
                got(null);
                if ((e as { status?: number }).status !== 404) setMsg({ tone: 'error', text: (e as Error).message });
            });
        void serverReady().then(setServer);
    }, [version, got]);

    const run = async (id: string, fn: () => Promise<AdminStore>, done: string) => {
        setBusy(id);
        setMsg(null);
        try {
            got(await fn());
            setMsg({ tone: 'info', text: done });
            await refreshCredits();
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy('');
            setAsk('');
        }
    };

    if (d === undefined) return null;
    if (d === null)
        return (
            <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <h2 className="text-lg font-semibold text-navy">Credits and store</h2>
                {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : <p className="text-sm text-stone-600">Not installed yet. Run credits.sql in Supabase (SQL Editor), then refresh this page. Nothing changes for teachers until you turn credits on here.</p>}
            </section>
        );
    const s = d.settings;
    const [serverOk, serverText] = SERVER[server] || [false, 'Checking the server…'];
    const gcash = !!(s.gcash_number || s.gcash_qr);
    return (
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm" aria-label="Credits and store">
            <h2 className="text-lg font-semibold text-navy">Credits and store</h2>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

            {d.pending.length > 0 && (
                <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-navy">Payments to check ({d.pending.length})</h3>
                    <ul className="space-y-2">
                        {d.pending.map((p) => (
                            <Pending key={p.id} p={p} busy={busy === 'p' + p.id} onDecide={(yes, reason) => run('p' + p.id, () => adminTopup(p.id, yes, reason), yes ? credits(p.credits + (p.bonus || 0)) + ' added for ' + (p.full_name || p.email) + '.' : 'Payment rejected.')} />
                        ))}
                    </ul>
                </div>
            )}

            <div>
                <h3 className="mb-2 text-sm font-semibold text-navy">Who uses credits</h3>
                <div className="space-y-2" role="radiogroup" aria-label="Who uses credits">
                    {MODES.map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={s.mode === m.id}
                            disabled={!!busy || (m.id !== 'off' && !serverOk && s.mode !== m.id)}
                            onClick={() => s.mode !== m.id && (m.id === 'on' || s.mode === 'on' ? setAsk(m.id) : run('mode', () => adminStoreSave({ mode: m.id }), 'Credits: ' + m.name + '.'))}
                            className={'flex w-full items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left disabled:opacity-60 ' + (s.mode === m.id ? 'border-navy bg-amber-50' : 'border-stone-200 bg-white')}
                        >
                            <span className={'h-4 w-4 shrink-0 rounded-full border-2 ' + (s.mode === m.id ? 'border-navy bg-navy shadow-[inset_0_0_0_2px_#fff]' : 'border-stone-400')} />
                            <span className="text-sm">
                                <b className="text-stone-900">{m.name}</b> <span className="block text-xs text-stone-600">{m.note}</span>
                            </span>
                        </button>
                    ))}
                </div>
                <p className={'mt-2 text-xs ' + (serverOk ? 'text-emerald-800' : 'text-amber-800')}>{serverText}</p>
                {ask && ask !== 'keys' && (
                    <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-stone-900">
                        {ask === 'on' ? (
                            <>
                                Turn credits on for all teachers? Each gets {credits(s.welcome)} free, and can no longer use an AI key in ILAW.
                                {!gcash && <b className="mt-1 block text-red-800">Your GCash details are still empty, so teachers cannot buy yet.</b>}
                            </>
                        ) : (
                            'Turn credits off for teachers? They will need an AI key again. Their credits are kept.'
                        )}
                        <div className="mt-2 flex gap-2">
                            <button type="button" onClick={() => setAsk('')} className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold">
                                Cancel
                            </button>
                            <button type="button" disabled={!!busy} onClick={() => run('mode', () => adminStoreSave({ mode: ask }), ask === 'on' ? 'Credits are on for everyone.' : 'Credits are off for teachers.')} className="flex-1 rounded-lg bg-navy px-3 py-2 font-semibold text-white">
                                {busy ? <Spinner /> : ask === 'on' ? 'Yes, turn on for everyone' : 'Yes, turn off'}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {s.open_signup !== undefined && (
                <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-navy">Who can create an account</h3>
                    <select className={inputCls} aria-label="Who can create an account" disabled={!!busy} value={s.open_signup ? 'any' : 'deped'} onChange={(e) => run('open', () => adminStoreSave({ open_signup: e.target.value === 'any' }), e.target.value === 'any' ? 'Anyone 18 or older can now create an account.' : 'Only DepEd emails can now create an account. Accounts already made stay.')}>
                        <option value="deped">DepEd emails only</option>
                        <option value="any">Any email: teachers, student teachers, college students (18+)</option>
                    </select>
                    <fieldset className="text-sm text-stone-800">
                        <legend className="font-medium">College students may make</legend>
                        {(
                            [
                                ['ppt', 'PowerPoints'],
                                ['plan', 'Lesson plans'],
                                ['ims', 'IMs'],
                                ['act', 'Group activities'],
                            ] as [UnitKind, string][]
                        ).map(([k, name]) => (
                            <label key={k} className="mr-4 mt-1 inline-flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    className="h-4 w-4 accent-navy"
                                    disabled={!!busy}
                                    checked={(s.student_kinds || []).includes(k)}
                                    onChange={(e) => run('kinds', () => adminStoreSave({ student_kinds: e.target.checked ? [...(s.student_kinds || []), k] : (s.student_kinds || []).filter((x) => x !== k) }), 'Saved.')}
                                />
                                {name}
                            </label>
                        ))}
                    </fieldset>
                </div>
            )}

            {serverOk && <Telegram on={!!s.telegram_chat} onChanged={() => void adminStore().then(got, () => undefined)} />}

            <dl className="grid grid-cols-2 gap-2 text-sm">
                {(
                    [
                        ['Made this month', d.made_month.plan + ' plans', d.made_month.ppt + ' PowerPoints · ' + d.made_month.ims + ' IMs · ' + (d.made_month.act || 0) + ' group activities'],
                        ['Unused credits', String(d.unused), 'all teachers together'],
                    ] as [string, string, string][]
                ).map(([k, v, n]) => (
                    <div key={k} className="rounded-xl bg-stone-50 px-3 py-2">
                        <dt className="text-xs text-stone-500">{k}</dt>
                        <dd className="text-base font-bold text-navy">{v}</dd>
                        <dd className="text-xs text-stone-500">{n}</dd>
                    </div>
                ))}
            </dl>
            <p className="text-xs text-stone-600">
                Sales, AI cost and profit are under Profit and capital, below. The real bill is in{' '}
                <a className="inline-flex items-center gap-0.5 underline" href="https://aistudio.google.com/" target="_blank" rel="noreferrer">
                    Google AI Studio <ExternalLink className="h-3 w-3" />
                </a>
                .
            </p>

            {s.mode === 'on' && d.keys_given > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-stone-900">
                    {d.keys_given} {d.keys_given === 1 ? 'teacher still has' : 'teachers still have'} an AI key you gave before. ILAW no longer uses it, but it is still on their account.
                    {ask === 'keys' ? (
                        <div className="mt-2 flex gap-2">
                            <button type="button" onClick={() => setAsk('')} className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold">
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={!!busy}
                                onClick={() =>
                                    run(
                                        'keys',
                                        async () => {
                                            await adminClearKeys();
                                            return adminStore();
                                        },
                                        'The keys were taken back. If a key was yours, also make a new one in Google AI Studio and delete the old one.',
                                    )
                                }
                                className="flex-1 rounded-lg bg-navy px-3 py-2 font-semibold text-white"
                            >
                                {busy ? <Spinner /> : 'Yes, take them all back'}
                            </button>
                        </div>
                    ) : (
                        <button type="button" onClick={() => setAsk('keys')} className="mt-1 block font-semibold text-navy underline">
                            Take all keys back
                        </button>
                    )}
                </div>
            )}

            {d.recent.length > 0 && (
                <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-navy">Last payments</summary>
                    <ul className="mt-2 divide-y divide-stone-100">
                        {d.recent.map((p) => (
                            <li key={p.id} className="flex items-start gap-2 py-2">
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-stone-900">{p.full_name || p.email}</span>
                                    <span className="block text-xs text-stone-500">
                                        Ref. {p.reference} · {when(p.decided_at)}
                                    </span>
                                    {p.reason && <span className="block text-xs text-red-800">{p.reason}</span>}
                                </span>
                                <span className={'shrink-0 font-semibold ' + (p.status === 'approved' ? 'text-emerald-700' : 'text-red-700')}>{p.status === 'approved' ? peso(p.pesos) : 'Rejected'}</span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            <div className="border-t border-stone-200 pt-3">
                <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className="flex w-full items-center justify-between text-left text-sm font-semibold text-navy">
                    GCash, packs, prices and AI <ChevronDown className={'h-5 w-5 text-stone-500 transition ' + (open ? 'rotate-180' : '')} />
                </button>
                {open && (
                    <div className="mt-3">
                        <Settings
                            bonuses={!!d.bonuses}
                            s={s}
                            onSaved={(x) => {
                                got(x);
                                void refreshCredits();
                            }}
                        />
                    </div>
                )}
            </div>
        </section>
    );
}

/** One teacher's credits: the balance, adding or taking by hand (e.g. paid in cash), and the history. */
export function TeacherCredits({ id, name, balance, onBalance }: { id: string; name: string; balance: number; onBalance: (n: number) => void }) {
    const [n, setN] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<Msg>(null);
    const [log, setLog] = useState<(CreditLine & { by_email: string })[] | null>(null);
    const change = async (sign: 1 | -1) => {
        setBusy(true);
        setMsg(null);
        try {
            const left = await adminCredits(id, sign * Number(n), note.trim());
            onBalance(left);
            setMsg({ tone: 'info', text: credits(Number(n)) + (sign > 0 ? ' added. ' : ' taken. ') + name + ' now has ' + left + '.' });
            setN('');
            setNote('');
            if (log) setLog(await adminCreditLog(id));
            void refreshCredits();
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy(false);
        }
    };
    const ready = Number(n) > 0 && note.trim().length > 0 && !busy;
    return (
        <div className="space-y-2 rounded-xl border border-stone-200 bg-white px-3 py-2.5">
            <p className="flex items-baseline justify-between text-sm font-medium text-stone-800">
                Credits <b className="text-lg text-navy">{balance}</b>
            </p>
            <div className="grid grid-cols-[6.5rem,minmax(0,1fr)] gap-2">
                <input className={inputCls} inputMode="numeric" value={n} placeholder="How many" aria-label="How many credits" onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 5))} />
                <input className={inputCls} value={note} maxLength={200} placeholder="Why (they see it), e.g. Paid in cash" aria-label="Reason" onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex gap-2">
                <button type="button" disabled={!ready} onClick={() => change(1)} className="flex-1 rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {busy ? <Spinner /> : 'Add'}
                </button>
                <button type="button" disabled={!ready} onClick={() => change(-1)} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 disabled:opacity-50">
                    Take
                </button>
            </div>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            {log ? (
                <ul className="divide-y divide-stone-100 text-xs">
                    {log.map((x) => (
                        <li key={x.id} className="flex gap-2 py-1.5">
                            <span className="min-w-0 flex-1 break-words text-stone-700">
                                {x.note} <span className="text-stone-500">· {when(x.at)}</span>
                            </span>
                            <span className={'shrink-0 font-semibold ' + (x.change > 0 ? 'text-emerald-700' : 'text-stone-900')}>{x.change > 0 ? '+' + x.change : '−' + -x.change}</span>
                            <span className="w-8 shrink-0 text-right text-stone-500">{x.balance}</span>
                        </li>
                    ))}
                    {!log.length && <li className="py-1.5 text-stone-500">Nothing yet.</li>}
                </ul>
            ) : (
                <button type="button" className="text-sm font-semibold text-navy underline" onClick={() => void adminCreditLog(id).then(setLog, (e) => setMsg({ tone: 'error', text: (e as Error).message }))}>
                    See the history
                </button>
            )}
        </div>
    );
}
