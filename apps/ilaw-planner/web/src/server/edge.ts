// ILAW's server (a Supabase Edge Function named "ilaw-ai"). It holds ILAW's Gemini key, so the key is never on a
// teacher's device: it checks who is asking and what they bought (the database decides, see supabase/credits.sql),
// makes the AI request with the same code the app uses, and notes what it cost.
//
// Built into one file by scripts/build-edge.mjs: supabase/functions/ilaw-ai/index.ts. Do not edit that file.
// Secret to add in Supabase (Edge Functions > Secrets): GEMINI_API_KEY.
import { takeCallsOf } from './llm';
import { costOf } from './prices';
import { route } from './router';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): unknown };
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const env = (name: string) => (Deno.env.get(name) || '').trim();

/** Supabase gives its keys as a list by name, or in the older single form. */
function supabaseKey(list: string, older: string): string {
    try {
        const o = JSON.parse(env(list) || '{}') as Record<string, unknown>;
        const v = o.default || Object.values(o)[0];
        if (typeof v === 'string' && v) return v;
    } catch {
        // the older form below
    }
    return env(older);
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
};
const answer = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** The largest request: three photographed pages, or the candidate photos of a few slides. */
const MAX_BYTES = 12 * 1024 * 1024;
/** Supabase stops a function after 150 seconds on its free plan (400 on a paid one: set ILAW_MAX_SECONDS to 390). */
const maxMs = () => Math.min(390, Math.max(30, Number(env('ILAW_MAX_SECONDS')) || 140)) * 1000;

/** Who is signed in with this token (asked from Supabase; remembered for a minute). */
const known = new Map<string, { id: string; at: number }>();
async function whoIs(token: string): Promise<string> {
    const hit = known.get(token);
    if (hit && Date.now() - hit.at < 60000) return hit.id;
    const res = await fetch(env('SUPABASE_URL') + '/auth/v1/user', {
        headers: { apikey: supabaseKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), Authorization: 'Bearer ' + token },
    });
    if (!res.ok) {
        await res.body?.cancel();
        return '';
    }
    const u = (await res.json()) as { id?: unknown };
    const id = typeof u.id === 'string' ? u.id : '';
    if (known.size > 500) known.clear();
    if (id) known.set(token, { id, at: Date.now() });
    return id;
}

/** One of the database functions only this server may call. */
async function db(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const key = supabaseKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    const res = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        // The newer secret keys go in apikey only; the older one is also a token.
        headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }), 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(fn + ' ' + res.status + ': ' + text.slice(0, 300));
    return text ? JSON.parse(text) : null;
}

/** Which session a request is about (0 = the whole request, e.g. a PowerPoint made from a prompt). */
function sessionOf(body: Record<string, unknown>): number | null {
    const src = body.source && typeof body.source === 'object' ? (body.source as Record<string, unknown>) : null;
    const ses = body.session && typeof body.session === 'object' ? (body.session as Record<string, unknown>).number : body.session;
    const n = Math.round(Number(ses ?? (src ? src.session : undefined)));
    return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
}

/** Why a request may not be made, in the teacher's words. */
function refusal(r: Record<string, unknown>): Response {
    const say = (error: string, status = 403) => answer({ error, setup: true, reason: r.reason }, status);
    switch (r.reason) {
        case 'no_account':
            return say('Finish your account details first (Home → Account).');
        case 'paused':
            return say('Your admin has paused the AI for your account. Please contact your ILAW admin.');
        case 'off':
            return say('Credits are not used on this account now. Close ILAW and open it again.', 409);
        case 'budget':
            return say('ILAW has reached its AI budget for this month. Your credits are safe. Please tell your ILAW admin.');
        case 'free_limit':
            return say('You have used today\'s ' + r.free_reads + ' free readings (Budget of Work, uploaded plans, photos). You can read more tomorrow.', 429);
        case 'unfinished':
            return say('You drafted the intentions of 10 lessons today without making their plans. Finish one of them, or draft more tomorrow.', 429);
        case 'buy':
            return say('This part is not paid for, or its free changes are used up. Tap Generate again to see its price.', 402);
        default:
            return say('This is not available in this version of ILAW. Please update the app.', 404);
    }
}

/** An AI problem in words that fit ILAW's own key (the usual ones speak of the teacher's key). The admin sees the real reason. */
function forTeacher(data: unknown, admin: boolean, key: string): unknown {
    if (!data || typeof data !== 'object' || typeof (data as { error?: unknown }).error !== 'string') return data;
    const d = { ...(data as Record<string, unknown>) };
    const real = String(d.error).split(key).join('…');
    if (d.setup === true) d.error = 'ILAW\'s AI is not ready right now. Your credits are safe: what is not made is given back. Please tell your ILAW admin.';
    else if (d.daily === true) d.error = 'ILAW\'s AI has reached its limit for today. Your credits are safe. Please try again after 4:00 PM, or tell your ILAW admin.';
    else if (typeof d.retryAfter === 'number') d.error = 'The AI is very busy right now. Please wait a minute, then try again.';
    else d.error = real;
    if (admin && d.error !== real) d.error = String(d.error) + ' [For the admin: ' + real + ']';
    return d;
}

// ---------- Telegram messages to the admin (secret TELEGRAM_BOT_TOKEN) ----------

async function telegram(method: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    try {
        const res = await fetch('https://api.telegram.org/bot' + env('TELEGRAM_BOT_TOKEN') + '/' + method, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
        return (await res.json()) as Record<string, unknown>;
    } catch {
        // Never the address: it holds the token.
        return { ok: false, description: 'Telegram did not answer.' };
    } finally {
        clearTimeout(t);
    }
}

/** The admin page of the ILAW the request came from (the live site, or its test link). */
function adminPage(req: Request): string {
    const o = req.headers.get('origin') || '';
    return (/^https:\/\/([a-z0-9-]+\.)?ilaw-planner\.pages\.dev$/.test(o) ? o : 'https://ilaw-planner.pages.dev') + '/#/admin';
}

async function tellAdmin(req: Request): Promise<Response> {
    if (!env('TELEGRAM_BOT_TOKEN')) return answer({ told: 0 });
    const d = (await db('ilaw_tell_claim', {})) as { chat: string; payments: { id: number; pesos: number; credits: number; reference: string; name: string; email: string; school: string }[] };
    let told = 0;
    for (const p of d.payments) {
        const r = await telegram('sendMessage', {
            chat_id: d.chat,
            text: ['New payment to check', p.name || p.email, p.school, '₱' + p.pesos + ' for ' + p.credits + ' credits', 'Ref. ' + p.reference, '', 'Check it in your GCash first, then approve it in ILAW.'].filter((x, i) => x || i === 5).join('\n'),
            reply_markup: { inline_keyboard: [[{ text: 'Open ILAW Admin', url: adminPage(req) }]] },
        });
        if (r.ok) told += 1;
        else await db('ilaw_tell_undo', { p_id: p.id });
    }
    return answer({ told });
}

/** Gemini money is nearly used up: one message after each reload. Never in the way of a lesson. */
async function tellLow(req: Request): Promise<void> {
    if (!env('TELEGRAM_BOT_TOKEN')) return;
    try {
        const d = (await db('ilaw_low_claim', {})) as { chat?: string; left?: number };
        if (d && d.chat)
            await telegram('sendMessage', {
                chat_id: d.chat,
                text: 'Time to reload Gemini\nAbout $' + Number(d.left).toFixed(2) + ' is left. Open ILAW Admin to see how much to reload.',
                reply_markup: { inline_keyboard: [[{ text: 'Open ILAW Admin', url: adminPage(req) }]] },
            });
    } catch (e) {
        console.error((e as Error).message);
    }
}

/** Connecting: the admin opens the bot with a one-time code; the chat that sent this code is the admin's. */
async function telegramSetup(action: string, code: string): Promise<Response> {
    if (action === 'telegram-off') {
        await db('ilaw_telegram_set', { p_chat: '' });
        return answer({ ok: true });
    }
    if (!env('TELEGRAM_BOT_TOKEN')) return answer({ error: 'Add the secret TELEGRAM_BOT_TOKEN in Supabase first (Edge Functions → Secrets).' }, 400);
    if (action === 'telegram-start') {
        const me = await telegram('getMe', {});
        const name = me.ok ? (me.result as { username?: string }).username : '';
        return name ? answer({ bot: name }) : answer({ error: 'Telegram does not know this bot code. Copy it again from BotFather into Supabase.' }, 400);
    }
    if (!/^[a-z0-9]{12,40}$/.test(code)) return answer({ error: 'Please start again.' }, 400);
    const u = await telegram('getUpdates', { limit: 100, allowed_updates: ['message'] });
    const hit = ((u.result as { message?: { text?: string; chat?: { id?: number; type?: string } } }[]) || []).find((x) => x.message?.text === '/start ' + code && x.message.chat?.type === 'private');
    if (!hit) return answer({ error: 'Your message has not arrived yet. In Telegram, tap Start in the bot, then try again.' }, 400);
    const chat = String(hit.message!.chat!.id);
    const r = await telegram('sendMessage', { chat_id: chat, text: 'ILAW is connected. New payments will be sent here.' });
    if (!r.ok) return answer({ error: 'Telegram could not send to you. Please try again.' }, 400);
    await db('ilaw_telegram_set', { p_chat: chat });
    return answer({ ok: true });
}

export async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const key = env('GEMINI_API_KEY');
    // To see that the server is up and has its key (never the key itself).
    if (req.method === 'GET') return answer({ server: 'ilaw-ai', ready: !!key });
    if (req.method !== 'POST') return answer({ error: 'Not found.' }, 404);
    try {
        const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
        const teacher = token.split('.').length === 3 ? await whoIs(token) : '';
        if (!teacher) return answer({ error: 'Please sign in to ILAW again.', signin: true }, 401);
        if (Number(req.headers.get('content-length') || 0) > MAX_BYTES) return answer({ error: 'The pages are too large to read at once. Upload fewer pages.' }, 413);
        const text = await req.text();
        if (text.length > MAX_BYTES) return answer({ error: 'The pages are too large to read at once. Upload fewer pages.' }, 413);
        let sent: { action?: unknown; code?: unknown; route?: unknown; lesson?: unknown; body?: unknown };
        try {
            sent = JSON.parse(text);
        } catch {
            return answer({ error: 'The request could not be read. Please try again.' }, 400);
        }
        if (sent.action === 'tell') return await tellAdmin(req);
        if (typeof sent.action === 'string') {
            if (!(await db('ilaw_server_admin', { p_teacher: teacher }))) return answer({ error: 'Only the ILAW admin can do this.' }, 403);
            return await telegramSetup(sent.action, String(sent.code || ''));
        }
        const url = typeof sent.route === 'string' ? sent.route.slice(0, 60) : '';
        const body: Record<string, unknown> = {};
        // The key, the model and the rest of the AI's settings are the server's to choose.
        if (sent.body && typeof sent.body === 'object') Object.entries(sent.body as Record<string, unknown>).forEach(([k, v]) => !/^ai[A-Z]/.test(k) && (body[k] = v));
        const may = (await db('ilaw_ai_begin', {
            p_teacher: teacher,
            p_route: url,
            p_lesson: typeof sent.lesson === 'string' ? sent.lesson.slice(0, 80) : '',
            p_session: sessionOf(body),
        })) as Record<string, unknown>;
        if (!may || may.ok !== true) return refusal(may || {});
        const admin = may.is_admin === true;
        const run = crypto.randomUUID();
        const until = Date.now() + maxMs();
        let gone = false;
        const work = async (): Promise<Record<string, unknown>> => {
            let res: { status: number; data: unknown };
            try {
                res = key
                    ? await route(url, { ...body, aiKey: key, aiModel: may.model, aiPaid: true, aiRun: run, aiUntil: until })
                    : { status: 400, data: { error: 'GEMINI_API_KEY is not set in Supabase (Edge Functions > Secrets).', setup: true } };
            } catch (e) {
                console.error(url, (e as Error).message);
                res = { status: 502, data: { error: 'The AI request failed. Please try again.' } };
            }
            const calls = takeCallsOf(run);
            const cost = costOf(calls);
            // An answer that could not reach the teacher (the connection was lost) does not count as delivered.
            const ok = res.status >= 200 && res.status < 300 && !gone;
            for (let i = 0; i < 3; i++) {
                try {
                    await db('ilaw_ai_end', { p_call: may.call, p_ok: ok, p_in: cost.inTok, p_out: cost.outTok, p_usd: cost.usd, p_delivers: true });
                    break;
                } catch (e) {
                    console.error((e as Error).message);
                    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
                }
            }
            if (url.startsWith('/api/plan/frame')) await tellLow(req);
            return {
                status: res.status,
                data: res.status >= 200 && res.status < 300 ? res.data : forTeacher(res.data, admin, key || '\u0000'),
                ...(admin ? { calls: calls.map(({ run: _run, ...c }) => c) } : {}),
            };
        };
        // The answer comes as one last line; empty lines before it keep the connection open while the AI writes.
        const enc = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
            start(c) {
                const put = (s: string) => {
                    try {
                        c.enqueue(enc.encode(s));
                    } catch {
                        gone = true;
                    }
                };
                put('\n');
                const beat = setInterval(() => put('\n'), 8000);
                const job = work()
                    .catch((e) => {
                        console.error((e as Error).message);
                        return { status: 502, data: { error: 'The AI request failed. Please try again.' } };
                    })
                    .then((r) => {
                        clearInterval(beat);
                        put(JSON.stringify(r) + '\n');
                        try {
                            c.close();
                        } catch {
                            // the teacher left
                        }
                    });
                if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(job);
            },
            cancel() {
                gone = true;
            },
        });
        return new Response(stream, { headers: { ...CORS, 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
    } catch (e) {
        console.error((e as Error).message);
        return answer({ error: 'ILAW\'s server had a problem. Please try again in a minute.' }, 503);
    }
}

Deno.serve(handle);
