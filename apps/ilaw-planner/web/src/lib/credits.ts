// ILAW credits: the teacher's balance, what things cost, buying and getting credits back. The database decides
// (supabase/credits.sql); this file only asks it. While credits are off (or credits.sql is not installed yet),
// creditsOn() is false and ILAW works as before, with the teacher's own or given key.
import { useSyncExternalStore } from 'react';
import { type AccountError, type Role, accountsOn, rpc, serverAction, signedIn, signedInEmail } from './account';

export type UnitKind = 'plan' | 'ppt' | 'ims' | 'act';
/** One thing to buy: a session's plan, PowerPoint or learning materials. Session 0: a PowerPoint made from a request. */
export interface Unit {
    kind: UnitKind;
    session: number;
}
export interface Prices {
    plan: number;
    ppt: number;
    ims: number;
    /** A group activity on phones (missing until the updated credits.sql is installed). */
    act?: number;
    /** A session's three parts bought together. */
    all: number;
}
export interface Pack {
    pesos: number;
    credits: number;
    /** Extra credits the first time this pack is bought (for the teacher: 0 once it was used). */
    bonus?: number;
}
export interface Topup {
    id: number;
    pesos: number;
    credits: number;
    bonus?: number;
    reference: string;
    status: 'pending' | 'approved' | 'rejected' | 'cancelled';
    reason: string;
    created_at: string;
    /** The admin got a message about it. */
    told?: boolean;
}
export interface CreditLine {
    id: number;
    at: string;
    change: number;
    balance: number;
    kind: 'welcome' | 'topup' | 'spend' | 'return' | 'admin';
    note: string;
}
export interface CreditState {
    active: boolean;
    mode?: 'off' | 'admin' | 'on';
    credits: number;
    prices: Prices;
    packs: Pack[];
    /** The database gives first-time bonuses (bonus.sql is installed). */
    bonuses?: boolean;
    /** Pictures the AI draws for each PowerPoint (0, 1: cover, 2: cover and background). */
    art: number;
    gcash_name: string;
    gcash_number: string;
    gcash_qr: string;
    note: string;
    topups: Topup[];
    log: CreditLine[];
    /** Parts paid for but not made yet. */
    open: { lesson: string; label: string; created_at: string; expires_at: string; credits: number }[];
}

const STORE = 'ilaw.credits.v1';
interface Kept {
    email: string;
    at: number;
    state: CreditState;
}
let kept: Kept | null = null;
try {
    kept = JSON.parse(localStorage.getItem(STORE) || 'null') as Kept | null;
} catch {
    kept = null;
}
const listeners = new Set<() => void>();
function keep(state: CreditState): CreditState {
    kept = { email: signedInEmail(), at: Date.now(), state };
    try {
        // The QR picture is large and always read again: it is not kept.
        localStorage.setItem(STORE, JSON.stringify({ ...kept, state: { ...state, gcash_qr: '' } }));
    } catch {
        // storage full: only this visit remembers
    }
    listeners.forEach((f) => f());
    return state;
}

/** The credits as last read, or null (not signed in, credits off). */
export function creditState(): CreditState | null {
    if (!accountsOn() || !signedIn() || !kept || kept.email !== signedInEmail() || !kept.state.active) return null;
    return kept.state;
}
/** Credits are used by this teacher now: the AI runs on ILAW's server, and there is no AI key on the device. */
export const creditsOn = () => !!creditState();

export function useCredits(): CreditState | null {
    return useSyncExternalStore((f) => {
        listeners.add(f);
        return () => listeners.delete(f);
    }, creditState);
}

let reading: Promise<CreditState | null> | null = null;
/** Reads the balance and prices again. Without internet the last ones stay. */
export function refreshCredits(): Promise<CreditState | null> {
    if (!accountsOn() || !signedIn()) return Promise.resolve(null);
    if (!reading)
        reading = rpc<CreditState>('ilaw_credit_state')
            .then((s) => {
                // An empty answer must never blank the app.
                keep(s || ({ active: false } as CreditState));
                return creditState();
            })
            .catch((e) => {
                // credits.sql is not installed: ILAW works without credits.
                if ((e as AccountError).status === 404) keep({ active: false } as CreditState);
                return creditState();
            })
            .finally(() => {
                reading = null;
            });
    return reading;
}

/** Whether credits are used now, asked again when the last answer is older than five minutes. */
export async function creditsReady(): Promise<boolean> {
    if (!accountsOn() || !signedIn()) return false;
    if (!kept || kept.email !== signedInEmail() || Date.now() - kept.at > 5 * 60 * 1000) await refreshCredits();
    return creditsOn();
}

/** The new balance after a purchase, before everything is read again. */
function setBalance(credits: number): void {
    if (kept && kept.state.active) keep({ ...kept.state, credits });
}

/** What these units cost, line by line (as the database counts it): a whole session is cheaper together. */
export function priceLines(units: Unit[], p: Prices): { kind: UnitKind; count: number; credits: number }[] {
    const by: Record<number, Set<UnitKind>> = {};
    units.forEach((u) => (by[u.session] = by[u.session] || new Set()).add(u.kind));
    const out: Record<UnitKind, { count: number; credits: number }> = { plan: { count: 0, credits: 0 }, ims: { count: 0, credits: 0 }, ppt: { count: 0, credits: 0 }, act: { count: 0, credits: 0 } };
    Object.values(by).forEach((kinds) =>
        kinds.forEach((k) => {
            out[k].count += 1;
            out[k].credits += k === 'ppt' && kinds.has('plan') && kinds.has('ims') ? Math.max(0, p.all - p.plan - p.ims) : p[k] ?? 2;
        }),
    );
    return (['plan', 'ims', 'ppt', 'act'] as UnitKind[]).filter((k) => out[k].count).map((k) => ({ kind: k, ...out[k] }));
}
export const priceOf = (units: Unit[], p: Prices) => priceLines(units, p).reduce((a, x) => a + x.credits, 0);
export const credits = (n: number) => n + (n === 1 ? ' credit' : ' credits');

/** What a new plan buys: each session's lesson plan, with its PowerPoint and materials when the teacher asks for them too. */
export const unitsOfPlan = (sessions: number | number[], slides = false, ims = false): Unit[] =>
    (Array.isArray(sessions) ? sessions : Array.from({ length: sessions }, (_, i) => i + 1)).flatMap((session) => [
        { kind: 'plan' as const, session },
        ...(slides ? [{ kind: 'ppt' as const, session }] : []),
        ...(ims ? [{ kind: 'ims' as const, session }] : []),
    ]);

/** What must still be bought of these units (the rest is covered by a purchase of the last 24 hours), and its price. */
export const quote = (lesson: string, units: Unit[]) => rpc<{ need: Unit[]; price: number; credits: number }>('ilaw_quote', { p_lesson: lesson, p_units: units });

export async function buy(lesson: string, label: string, units: Unit[], expect: number): Promise<{ ok: boolean; reason?: string; price?: number; credits?: number; plans_today?: number }> {
    const r = await rpc<{ ok: boolean; reason?: string; price?: number; credits?: number; plans_today?: number }>('ilaw_buy', { p_lesson: lesson, p_label: label, p_units: units, p_expect: expect });
    if (typeof r.credits === 'number') setBalance(r.credits);
    return r;
}

/** Gives back the credits of what was not made of a lesson. */
export async function returnCredits(lesson: string): Promise<number> {
    const r = await rpc<{ returned: number; credits: number }>('ilaw_return', { p_lesson: lesson });
    setBalance(r.credits);
    return r.returned;
}

export async function reportTopup(pesos: number, reference: string): Promise<CreditState> {
    const s = keep(await rpc<CreditState>('ilaw_topup', { p_pesos: pesos, p_reference: reference }));
    tellAdmin();
    return s;
}
/** Asks the server to message the admin about payments not told yet. The payment is on the admin page either way. */
export function tellAdmin(): void {
    void serverAction('tell').catch(() => undefined);
}
export const cancelTopup = async (id: number) => keep(await rpc<CreditState>('ilaw_topup_cancel', { p_id: id }));

// ---------- which purchase a lesson belongs to ----------

const CURRENT = 'ilaw.credits.current';
interface Current {
    print: string;
    lesson: string;
    at: number;
    done?: boolean;
}
function currents(): Record<string, Current> {
    try {
        return JSON.parse(localStorage.getItem(CURRENT) || '{}') as Record<string, Current>;
    } catch {
        return {};
    }
}
function saveCurrent(kind: string, c: Current): void {
    try {
        localStorage.setItem(CURRENT, JSON.stringify({ ...currents(), [kind]: c }));
    } catch {
        // only means that trying the same lesson again after closing the app is a new purchase
    }
}

/** A short fingerprint of what was asked for. */
function printOf(v: unknown): string {
    const s = JSON.stringify(v) || '';
    let a = 5381;
    let b = 52711;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        a = (a * 33) ^ c;
        b = (b * 31) ^ c;
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}

export const newLesson = (kind: string) => kind + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/** What was bought today and made: the same plan may be made again for free (the server counts how often). */
const PAID = 'ilaw.credits.paid';
const DAY = 23 * 60 * 60 * 1000;
interface Paid {
    kind: string;
    print: string;
    lesson: string;
    at: number;
    sessions: number[];
}
function paidList(): Paid[] {
    try {
        const v = JSON.parse(localStorage.getItem(PAID) || '[]') as Paid[];
        return Array.isArray(v) ? v.filter((x) => x && x.lesson && Array.isArray(x.sessions) && Date.now() - x.at < DAY) : [];
    } catch {
        return [];
    }
}
const paidFor = (kind: string, print: string) => paidList().find((x) => x.kind === kind && x.print === print);

/**
 * The purchase to use for what is asked now. The same plan again belongs to the purchase already made: after it failed
 * or the app was closed, so it is not paid twice, and within the day to make it again. For something new, what was not
 * made of the last one is given back. `asked` is the plan (or the topic) only, not the wishes typed with it.
 */
export async function lessonFor(kind: 'p' | 't' | 'm' | 'g', asked: unknown): Promise<{ lesson: string; start: () => void; finish: (made?: number[], all?: boolean) => void }> {
    const print = printOf(asked);
    const c = currents()[kind];
    // A lesson plan made again from the same form is a new plan; its parts are remade in the plan itself.
    const again = kind === 'p' ? undefined : paidFor(kind, print);
    let lesson = again ? again.lesson : '';
    if (c && c.print === print && !c.done && Date.now() - c.at < DAY) lesson = c.lesson;
    else if (c && !c.done && c.lesson !== lesson) await returnCredits(c.lesson).catch(() => 0);
    if (!lesson) lesson = newLesson(kind);
    const at = c && c.lesson === lesson ? c.at : again ? again.at : Date.now();
    return {
        lesson,
        start: () => saveCurrent(kind, { print, lesson, at }),
        // `made`: the sessions that were made; `all`: nothing is left to try again.
        finish: (made = [], all = true) => {
            if (all) saveCurrent(kind, { print, lesson, at, done: true });
            if (!made.length) return;
            const old = paidFor(kind, print);
            const entry: Paid = { kind, print, lesson, at, sessions: Array.from(new Set([...(old && old.lesson === lesson ? old.sessions : []), ...made])) };
            try {
                localStorage.setItem(PAID, JSON.stringify([entry, ...paidList().filter((x) => x.lesson !== lesson || x.kind !== kind)].slice(0, 12)));
            } catch {
                // only means that making it again is a new purchase
            }
        },
    };
}

/** Made with a plan: the same PowerPoint or materials made again today, in their own app, belong to the plan's purchase. */
export function notePaid(kind: 't' | 'm', asked: unknown, lesson: string, session: number): void {
    const print = printOf(asked);
    const old = paidFor(kind, print);
    const entry: Paid = { kind, print, lesson, at: old ? old.at : Date.now(), sessions: Array.from(new Set([...(old && old.lesson === lesson ? old.sessions : []), session])) };
    try {
        localStorage.setItem(PAID, JSON.stringify([entry, ...paidList().filter((x) => x.lesson !== lesson || x.kind !== kind)].slice(0, 12)));
    } catch {
        // only means that making it again is a new purchase
    }
}

/** What the button says it costs: sessions already paid for today are made again for free. */
export function costNote(kind: 't' | 'm' | 'g', asked: unknown, units: Unit[], prices: Prices): string {
    const paid = paidFor(kind, printOf(asked));
    const rest = paid ? units.filter((u) => !paid.sessions.includes(u.session)) : units;
    return rest.length ? credits(priceOf(rest, prices)) : 'free, already paid today';
}

// ---------- the admin ----------

export interface StoreSettings {
    mode: 'off' | 'admin' | 'on';
    price_plan: number;
    price_ppt: number;
    price_ims: number;
    price_all: number;
    welcome: number;
    packs: Pack[];
    gcash_name: string;
    gcash_number: string;
    gcash_qr: string;
    store_note: string;
    ai_model: string;
    free_reads: number;
    art_per_ppt: number;
    monthly_usd: number | null;
    telegram_chat?: string;
    price_act?: number;
    open_signup?: boolean;
    student_kinds?: UnitKind[];
}
interface Payment {
    id: number;
    pesos: number;
    credits: number;
    bonus?: number;
    reference: string;
    full_name: string;
    email: string;
}
export interface AdminStore {
    settings: StoreSettings;
    bonuses?: boolean;
    pending: (Payment & { created_at: string; school: string })[];
    recent: (Payment & { status: string; reason: string; decided_at: string })[];
    sold_month: number;
    sold_total: number;
    unused: number;
    ai_month_usd: number;
    ai_total_usd: number;
    made_month: Record<UnitKind, number>;
    keys_given: number;
    balances: Record<string, number>;
    roles?: Record<string, Role>;
}
export const adminStore = () => rpc<AdminStore>('ilaw_admin_store');
export const adminStoreSave = (patch: Record<string, unknown>) => rpc<AdminStore>('ilaw_admin_store_save', { patch });
export const adminTopup = (id: number, approve: boolean, reason = '') => rpc<AdminStore>('ilaw_admin_topup', { p_id: id, p_approve: approve, p_reason: reason });
export const adminCredits = (teacher: string, by: number, note: string) => rpc<number>('ilaw_admin_credits', { teacher, by_amount: by, note });
export const adminCreditLog = (teacher: string) => rpc<(CreditLine & { by_email: string })[]>('ilaw_admin_credit_log', { teacher });
export const adminRole = (teacher: string, role: Role) => rpc<Role>('ilaw_admin_role', { teacher, new_role: role });
export const adminClearKeys = () => rpc<number>('ilaw_admin_clear_keys');
