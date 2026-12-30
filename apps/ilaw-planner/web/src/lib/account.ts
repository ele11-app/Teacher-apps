// ILAW accounts: teachers sign in with their DepEd email and a 6-digit code (Supabase Auth),
// and the admin decides who may use the AI, how many lesson plans a day, and with which key.
// Talks to Supabase with plain requests (its auth and its database functions), no library.
import { ACCOUNT_KEY, ACCOUNT_URL } from './accountConfig';

/** True when this copy of ILAW uses accounts (the admin's project is set in accountConfig.ts). */
export function accountsOn(): boolean {
    return !!(ACCOUNT_URL && ACCOUNT_KEY);
}

export const DEPED = '@deped.gov.ph';
export function isDepEd(email: string): boolean {
    return /^[^\s@]+@deped\.gov\.ph$/i.test(email.trim());
}

/** Any email address (when the admin has opened ILAW to everyone). */
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

export type Role = 'teacher' | 'student_teacher' | 'student';
export const ROLES: { id: Role; name: string; note: string }[] = [
    { id: 'teacher', name: 'Teacher', note: 'Lesson plans, PowerPoints, IMs and group activities' },
    { id: 'student_teacher', name: 'Student teacher', note: 'The same as a teacher, for your practice teaching' },
    { id: 'student', name: 'College student', note: 'PowerPoints for your reports' },
];

/** What a teacher fills in when creating an account. */
export interface Profile {
    full_name: string;
    school: string;
    division: string;
    region: string;
    position: string;
    grades: string;
    subjects: string;
    consent?: boolean;
    role?: Role;
    /** 18 or older. */
    adult?: boolean;
}

/** The teacher's account, as the database gives it. */
export interface Account extends Profile {
    exists: boolean;
    email: string;
    ai_enabled: boolean;
    daily_plan_limit: number | null;
    own_key_allowed: boolean;
    assigned_key: string | null;
    /** The AI models the admin allows ("id,id,…"; empty or missing = ILAW's default). */
    allowed_models?: string | null;
    plans_today: number;
    is_admin: boolean;
    /** What this account may make; null or missing = everything. */
    kinds?: string[] | null;
}

/** Whether this account may make this kind of thing (plan, ppt, ims, act). */
export const mayMake = (a: Account | null, kind: string) => !a || !a.kinds || a.kinds.includes(kind);

interface Session {
    access_token: string;
    refresh_token: string;
    /** Seconds since 1970. */
    expires_at: number;
    email: string;
}

const SESSION_KEY = 'ilaw.account.session';
const ACCOUNT_KEY_STORE = 'ilaw.account.me';
const PENDING_KEY = 'ilaw.account.pending';

function read<T>(key: string): T | null {
    try {
        const s = localStorage.getItem(key);
        return s ? (JSON.parse(s) as T) : null;
    } catch {
        return null;
    }
}
function write(key: string, v: unknown): void {
    try {
        if (v == null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(v));
    } catch {
        // storage blocked
    }
}

/** An error the teacher can read. */
export class AccountError extends Error {
    status: number;
    offline: boolean;
    constructor(message: string, status = 0, offline = false) {
        super(message);
        this.status = status;
        this.offline = offline;
    }
}

const OFFLINE = 'Cannot reach ILAW accounts. Check your internet (Wi-Fi or mobile data) and try again.';

/** Turns Supabase's answers into words a teacher understands. */
function friendly(status: number, data: Record<string, unknown>): string {
    const raw = String(data.msg || data.message || data.error_description || data.error || '').trim();
    const code = String(data.error_code || data.code || '');
    if (/signups? not allowed|otp_disabled|user not found/i.test(raw + ' ' + code)) return 'There is no ILAW account with this email yet. Tap “Create account”.';
    if (/expired|invalid/i.test(raw) && /token|otp|code/i.test(raw + ' ' + code)) return 'That code is wrong or has expired. Check the newest email from ILAW, or send a new code.';
    if (status === 429 || /rate limit|security purposes|too many/i.test(raw)) {
        const m = raw.match(/after (\d+) seconds?/i);
        return m ? 'Please wait ' + m[1] + ' seconds before asking for another code.' : 'Too many tries. Please wait a minute, then try again.';
    }
    if (/deped/i.test(raw)) return raw;
    if (/error sending|smtp|email/i.test(raw) && status >= 500) return 'The code email could not be sent right now. Please try again in a few minutes, or tell your admin.';
    return raw || 'Something went wrong (' + status + '). Please try again.';
}

async function call(path: string, body: unknown, token?: string): Promise<unknown> {
    let res: Response;
    try {
        res = await fetch(ACCOUNT_URL + path, {
            method: 'POST',
            // Supabase's public key goes in apikey; Authorization carries only a signed-in teacher's token
            // (the newer sb_publishable_ keys are refused there).
            headers: token ? { apikey: ACCOUNT_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } : { apikey: ACCOUNT_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify(body ?? {}),
        });
    } catch {
        throw new AccountError(OFFLINE, 0, true);
    }
    const text = await res.text();
    let data: unknown = null;
    try {
        data = text ? JSON.parse(text) : null;
    } catch {
        data = { message: text.slice(0, 200) };
    }
    if (!res.ok) throw new AccountError(friendly(res.status, (data && typeof data === 'object' ? data : {}) as Record<string, unknown>), res.status);
    return data;
}

// ---------- signing in ----------

/** Sends a 6-digit code to the email. create: a new account (with its details); else an existing one. */
export async function sendCode(email: string, create: boolean, profile?: Profile): Promise<void> {
    const mail = email.trim().toLowerCase();
    if (!isEmail(mail)) throw new AccountError('Please check your email address.');
    await call('/auth/v1/otp', { email: mail, create_user: create, data: create && profile ? { full_name: profile.full_name } : undefined });
    write(PENDING_KEY, { email: mail, create, profile: profile || null, at: Date.now() });
}

/** The code step that was started (the app may have been closed while the teacher checked the email). */
export function pendingCode(): { email: string; create: boolean; profile: Profile | null; at: number } | null {
    const p = read<{ email: string; create: boolean; profile: Profile | null; at: number }>(PENDING_KEY);
    return p && Date.now() - p.at < 60 * 60 * 1000 ? p : null;
}
export function clearPending(): void {
    write(PENDING_KEY, null);
}

/** May people without a DepEd email create an account? (No, when the database does not know yet.) */
export async function signupOpen(): Promise<boolean> {
    try {
        return (await call('/rest/v1/rpc/ilaw_signup_open', {})) === true;
    } catch {
        return false;
    }
}

function keepSession(d: Record<string, unknown>, email: string): Session {
    const s: Session = {
        access_token: String(d.access_token || ''),
        refresh_token: String(d.refresh_token || ''),
        expires_at: Number(d.expires_at) || Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600),
        email,
    };
    write(SESSION_KEY, s);
    return s;
}

/** Checks the code. Then the teacher is signed in on this phone until they sign out. */
export async function verifyCode(email: string, code: string): Promise<void> {
    const mail = email.trim().toLowerCase();
    const token = code.replace(/\D/g, '');
    if (token.length < 6) throw new AccountError('Type the 6-digit code from the email.');
    const d = (await call('/auth/v1/verify', { type: 'email', email: mail, token })) as Record<string, unknown>;
    if (!d || !d.access_token) throw new AccountError('That code is wrong or has expired. Check the newest email from ILAW, or send a new code.');
    keepSession(d, mail);
}

export function signedIn(): boolean {
    const s = read<Session>(SESSION_KEY);
    return !!(s && s.refresh_token);
}
export function signedInEmail(): string {
    const s = read<Session>(SESSION_KEY);
    return s ? s.email : '';
}

let refreshing: Promise<Session> | null = null;
/** A token that is good for at least another minute (renewed with the refresh token when needed). */
async function token(force = false): Promise<string> {
    const s = read<Session>(SESSION_KEY);
    if (!s || !s.refresh_token) throw new AccountError('Please sign in to ILAW again.', 401);
    if (!force && s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    if (!refreshing) {
        refreshing = (async () => {
            try {
                const d = (await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token })) as Record<string, unknown>;
                return keepSession(d, s.email);
            } catch (e) {
                const err = e as AccountError;
                // The sign-in was ended (signed out elsewhere, or removed by the admin): sign in again.
                if (err.status === 400 || err.status === 401 || err.status === 403) {
                    write(SESSION_KEY, null);
                    throw new AccountError('Please sign in to ILAW again.', 401);
                }
                throw err;
            } finally {
                refreshing = null;
            }
        })();
    }
    return (await refreshing).access_token;
}

/** Calls one of the database functions in setup.sql as the signed-in teacher. */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    try {
        return (await call('/rest/v1/rpc/' + fn, args, await token())) as T;
    } catch (e) {
        if ((e as AccountError).status === 401) return (await call('/rest/v1/rpc/' + fn, args, await token(true))) as T;
        throw e;
    }
}

/** How long ILAW's server may be silent (it sends an empty line every 8 seconds while the AI writes). */
const SILENT_MS = 40000;

/** One AI request on ILAW's server (supabase/functions/ilaw-ai), which has ILAW's key and checks what was bought. */
export async function callServer(route: string, lesson: string, body: unknown): Promise<{ status: number; data: unknown; calls?: unknown[] }> {
    const once = async (tok: string): Promise<{ status: number; data: unknown; calls?: unknown[] }> => {
        const ctl = new AbortController();
        let timer = window.setTimeout(() => ctl.abort(), SILENT_MS);
        const lost = { status: 504, data: { error: 'The connection was lost while the AI was working. Check your internet; ILAW will try again.' } };
        let http = 0;
        let text = '';
        try {
            const res = await fetch(ACCOUNT_URL + '/functions/v1/ilaw-ai', {
                method: 'POST',
                signal: ctl.signal,
                headers: { apikey: ACCOUNT_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
                body: JSON.stringify({ route, lesson, body }),
            });
            http = res.status;
            if (res.body && res.body.getReader) {
                const reader = res.body.getReader();
                const dec = new TextDecoder();
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    window.clearTimeout(timer);
                    timer = window.setTimeout(() => ctl.abort(), SILENT_MS);
                    text += dec.decode(value, { stream: true });
                }
                text += dec.decode();
            } else text = await res.text();
        } catch {
            return lost;
        } finally {
            window.clearTimeout(timer);
        }
        let d: unknown = null;
        try {
            d = JSON.parse(text.trim());
        } catch {
            // The server was stopped in the middle (too long), or did not answer at all.
            return http >= 200 && http < 300 ? lost : { status: http || 503, data: { error: 'ILAW\'s server did not answer (' + http + '). Please try again in a minute.', retryAfter: 8 } };
        }
        if (http >= 200 && http < 300 && d && typeof d === 'object' && typeof (d as { status?: unknown }).status === 'number') return d as { status: number; data: unknown };
        // Refused before the AI was asked (ILAW's own words), or an answer of Supabase itself.
        const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
        if (typeof o.error === 'string') return { status: http, data: o };
        if (http === 404) return { status: 404, data: { error: 'ILAW\'s server is not set up yet. Please tell your ILAW admin.', setup: true } };
        return { status: http, data: { error: 'ILAW\'s server had a problem (' + http + '). Please try again in a minute.', retryAfter: 8 } };
    };
    const r = await once(await token());
    return r.status === 401 ? once(await token(true)) : r;
}

/** Something other than an AI request on ILAW's server: telling the admin about a payment, connecting Telegram. */
export async function serverAction(action: string, code = ''): Promise<Record<string, unknown>> {
    let res: Response;
    try {
        res = await fetch(ACCOUNT_URL + '/functions/v1/ilaw-ai', { method: 'POST', headers: { apikey: ACCOUNT_KEY, Authorization: 'Bearer ' + (await token()), 'Content-Type': 'application/json' }, body: JSON.stringify({ action, code }) });
    } catch {
        throw new AccountError(OFFLINE, 0, true);
    }
    const d = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new AccountError(String(d.error || "ILAW's server had a problem. Please try again."), res.status);
    return d;
}

/** Is ILAW's server there, and does it have its key? For the admin page. */
export async function serverReady(): Promise<'ready' | 'nokey' | 'locked' | 'missing' | 'offline'> {
    try {
        const res = await fetch(ACCOUNT_URL + '/functions/v1/ilaw-ai', { headers: { apikey: ACCOUNT_KEY } });
        const d = (await res.json().catch(() => ({}))) as { server?: string; ready?: boolean };
        // Supabase's own sign-in check is still on for the function, and it turns everyone away.
        if (res.status === 401) return 'locked';
        if (d.server !== 'ilaw-ai') return 'missing';
        return d.ready ? 'ready' : 'nokey';
    } catch {
        return 'offline';
    }
}

export async function signOut(): Promise<void> {
    try {
        const s = read<Session>(SESSION_KEY);
        if (s) await call('/auth/v1/logout', {}, s.access_token).catch(() => undefined);
    } finally {
        write(SESSION_KEY, null);
        write(ACCOUNT_KEY_STORE, null);
        clearPending();
        usage = { sessions: 0, activities: 0, requests: 0 };
    }
}

// ---------- the teacher's account ----------

interface Cached {
    account: Account;
    at: number;
}

/** The account as last read (kept, so a moment without internet does not stop the teacher). */
export function cachedAccount(): Account | null {
    const c = read<Cached>(ACCOUNT_KEY_STORE);
    return c && c.account && c.account.email === signedInEmail() ? c.account : null;
}

export async function myAccount(): Promise<Account> {
    const a = await rpc<Account>('ilaw_my_account');
    write(ACCOUNT_KEY_STORE, { account: a, at: Date.now() });
    return a;
}

export async function saveProfile(p: Profile): Promise<Account> {
    const a = await rpc<Account>('ilaw_save_profile', { p });
    write(ACCOUNT_KEY_STORE, { account: a, at: Date.now() });
    return a;
}

// ---------- using the AI ----------

/** Fresh enough to decide without asking again. */
const FRESH_MS = 5 * 60 * 1000;
/** Without internet to the accounts, the last answer is used for up to a day. */
const STALE_MS = 24 * 60 * 60 * 1000;

function blocked(message: string): Error {
    const e = new Error(message) as Error & { setup?: boolean };
    e.setup = true;
    return e;
}

const PAUSED = 'Your admin has paused the AI for your account. Please contact your ILAW admin.';

/** Called once when the teacher starts a new lesson plan: counts it, or says why it cannot be made today. */
export async function startPlan(): Promise<void> {
    if (!accountsOn()) return;
    if (!signedIn()) throw blocked('Please sign in to ILAW first.');
    let r: Record<string, unknown>;
    try {
        r = await rpc<Record<string, unknown>>('ilaw_start_plan');
    } catch (e) {
        throw blocked((e as Error).message);
    }
    if (!r.allowed) {
        if (r.reason === 'paused') throw blocked(PAUSED);
        if (r.reason === 'limit')
            throw blocked('You have made ' + r.plans_today + ' lesson plan' + (r.plans_today === 1 ? '' : 's') + ' today, the daily limit your admin set. You can make more tomorrow.');
        if (r.reason === 'no_account') throw blocked('Finish your account details first (Home → Account).');
        throw blocked('The lesson plan cannot be made right now. Please contact your ILAW admin.');
    }
    const prev = cachedAccount();
    if (prev)
        write(ACCOUNT_KEY_STORE, {
            account: {
                ...prev,
                ai_enabled: true,
                assigned_key: (r.assigned_key as string) || null,
                own_key_allowed: r.own_key_allowed !== false,
                allowed_models: typeof r.allowed_models === 'string' ? r.allowed_models : null,
                plans_today: Number(r.plans_today) || prev.plans_today,
            },
            at: Date.now(),
        });
}

/**
 * Before each AI request: is the AI on for this teacher, and which key to use
 * (the one the admin gave, else the teacher's own if the admin allows it). '' = no key.
 */
export async function aiKey(own: string): Promise<string> {
    if (!accountsOn()) return own;
    if (!signedIn()) throw blocked('Please sign in to ILAW first.');
    const c = read<Cached>(ACCOUNT_KEY_STORE);
    let a: Account | null = c && c.account && c.account.email === signedInEmail() ? c.account : null;
    if (!a || Date.now() - (c ? c.at : 0) > FRESH_MS) {
        try {
            a = await myAccount();
        } catch (e) {
            const err = e as AccountError;
            if (!(err.offline && a && Date.now() - (c ? c.at : 0) < STALE_MS)) throw blocked(err.message);
        }
    }
    if (!a) throw blocked('Please sign in to ILAW again.');
    if (!a.exists) throw blocked('Finish your account details first (Home → Account).');
    if (!a.ai_enabled) throw blocked(PAUSED);
    if (a.assigned_key) return a.assigned_key;
    if (a.own_key_allowed) {
        if (!own) throw blocked('No AI key yet. Add your own free Gemini key in step 7 (AI service), or ask your ILAW admin to give you one.');
        return own;
    }
    throw blocked('Your ILAW admin has not given you an AI key yet. Please contact your admin.');
}

// ---------- counting ----------

let usage = { sessions: 0, activities: 0, requests: 0 };
let flushTimer = 0;

/** Counts one AI request (and a finished session or group activity); sent to the database every little while. */
export function countUse(kind: 'request' | 'session' | 'activity'): void {
    if (!accountsOn() || !signedIn()) return;
    if (kind === 'request') usage.requests += 1;
    if (kind === 'session') usage.sessions += 1;
    if (kind === 'activity') usage.activities += 1;
    if (!flushTimer) flushTimer = window.setTimeout(() => void flushUse(), 20000);
}

export async function flushUse(): Promise<void> {
    if (flushTimer) window.clearTimeout(flushTimer);
    flushTimer = 0;
    const u = usage;
    if (!u.sessions && !u.activities && !u.requests) return;
    usage = { sessions: 0, activities: 0, requests: 0 };
    try {
        await rpc('ilaw_log_usage', u);
    } catch {
        // kept for the next time
        usage = { sessions: usage.sessions + u.sessions, activities: usage.activities + u.activities, requests: usage.requests + u.requests };
        if (!flushTimer) flushTimer = window.setTimeout(() => void flushUse(), 60000);
    }
}
if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') void flushUse();
    });

// ---------- the admin ----------

export interface Overview {
    teachers: number;
    new_7d: number;
    active_today: number;
    active_7d: number;
    paused: number;
    plans_today: number;
    plans_7d: number;
    plans_total: number;
    sessions_total: number;
    activities_total: number;
    requests_today: number;
    requests_total: number;
}

export interface TeacherRow extends Profile {
    id: string;
    email: string;
    created_at: string;
    last_seen: string | null;
    consent_at: string | null;
    ai_enabled: boolean;
    daily_plan_limit: number | null;
    own_key_allowed: boolean;
    note: string;
    /** Missing until the updated setup.sql has been run in Supabase. */
    allowed_models?: string | null;
    key_hint: string | null;
    plans: number;
    sessions: number;
    activities: number;
    requests: number;
    plans_today: number;
    plans_7d: number;
    requests_today: number;
}

export interface Day {
    day: string;
    plans: number;
    requests: number;
}

export const adminOverview = () => rpc<Overview>('ilaw_admin_overview');
export const adminTeachers = () => rpc<TeacherRow[]>('ilaw_admin_teachers');
export const adminDaily = (teacher: string | null, days = 14) => rpc<Day[]>('ilaw_admin_daily', { teacher, days });
export const adminUpdate = (teacher: string, patch: Record<string, unknown>) => rpc<TeacherRow>('ilaw_admin_update', { teacher, patch });
