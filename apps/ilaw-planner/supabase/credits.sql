-- ILAW Planner credits and store. Run after setup.sql: paste it in Supabase's SQL Editor and tap Run.
-- Running it again is safe: it updates the functions and keeps every balance, purchase and setting.
--
-- What it makes:
--   teachers.credits   each teacher's balance (never below zero)
--   ilaw_settings      one row: credits off / only the admin / on for everyone, prices, packs, GCash details, AI model, AI budget
--   credit_log         every change of a balance, with its reason (nothing is ever changed without a line here)
--   credit_jobs        a purchase for one lesson, open for 24 hours; credit_units: what was bought (a session's plan,
--                      PowerPoint or IMs) and whether it was delivered. What was not delivered is given back.
--   ai_calls           each AI request made with ILAW's own key: for which purchase, and what it cost
--   topups             GCash payments teachers report; the admin approves them
-- Nobody reads or changes these tables directly. Teachers and the admin use the functions; the two ilaw_ai_ functions
-- can be called only by ILAW's server (service_role), so credits cannot be skipped from a phone or browser.

alter table public.teachers add column if not exists credits integer not null default 0;
alter table public.teachers add column if not exists welcome_given boolean not null default false;
do $$ begin
    alter table public.teachers add constraint teachers_credits_not_negative check (credits >= 0);
exception when duplicate_object then null; end $$;

create table if not exists public.ilaw_settings (
    id integer primary key default 1 check (id = 1),
    mode text not null default 'off' check (mode in ('off', 'admin', 'on')),
    price_plan integer not null default 3 check (price_plan between 0 and 1000),
    price_ppt integer not null default 3 check (price_ppt between 0 and 1000),
    price_ims integer not null default 2 check (price_ims between 0 and 1000),
    -- a session's plan, PowerPoint and IMs bought together
    price_all integer not null default 7 check (price_all between 0 and 3000),
    welcome integer not null default 7 check (welcome between 0 and 1000),
    packs jsonb not null default '[{"pesos":100,"credits":10},{"pesos":200,"credits":20},{"pesos":500,"credits":50}]',
    gcash_name text not null default '',
    gcash_number text not null default '',
    gcash_qr text not null default '',
    store_note text not null default '',
    ai_model text not null default 'gemini-3.8-flash',
    -- free AI requests a day per teacher: reading a BoW or an uploaded plan, checking pictures
    free_reads integer not null default 60 check (free_reads between 0 and 1000),
    -- pictures drawn by the AI for each PowerPoint (they cost much more than text): 0 = free photos only, 1 = cover, 2 = cover and background
    art_per_ppt integer not null default 1 check (art_per_ppt between 0 and 2),
    -- ILAW's AI stops for the month when this is reached (null = no limit)
    monthly_usd numeric check (monthly_usd is null or monthly_usd >= 0)
);
insert into public.ilaw_settings (id) values (1) on conflict do nothing;

create table if not exists public.credit_log (
    id bigint generated always as identity primary key,
    teacher_id uuid not null references public.teachers (id) on delete cascade,
    at timestamptz not null default now(),
    change integer not null,
    balance integer not null,
    kind text not null check (kind in ('welcome', 'topup', 'spend', 'return', 'admin')),
    note text not null default '',
    by_email text not null default ''
);
create index if not exists credit_log_teacher on public.credit_log (teacher_id, id desc);

create table if not exists public.credit_jobs (
    id uuid primary key default gen_random_uuid(),
    teacher_id uuid not null references public.teachers (id) on delete cascade,
    lesson text not null,
    label text not null default '',
    status text not null default 'open' check (status in ('open', 'closed')),
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists credit_jobs_open on public.credit_jobs (teacher_id, status, expires_at);

create table if not exists public.credit_units (
    job_id uuid not null references public.credit_jobs (id) on delete cascade,
    kind text not null check (kind in ('plan', 'ppt', 'ims')),
    session integer not null check (session between 0 and 10),
    credits integer not null check (credits >= 0),
    done boolean not null default false,
    primary key (job_id, kind, session)
);

create table if not exists public.ai_calls (
    id bigint generated always as identity primary key,
    teacher_id uuid not null references public.teachers (id) on delete cascade,
    job_id uuid references public.credit_jobs (id) on delete set null,
    route text not null,
    kind text,
    session integer,
    at timestamptz not null default now(),
    -- null while the request is running
    ok boolean,
    in_tok integer not null default 0,
    out_tok integer not null default 0,
    usd numeric not null default 0
);
create index if not exists ai_calls_teacher on public.ai_calls (teacher_id, at);
create index if not exists ai_calls_job on public.ai_calls (job_id, route);
create index if not exists ai_calls_at on public.ai_calls (at);

create table if not exists public.topups (
    id bigint generated always as identity primary key,
    teacher_id uuid not null references public.teachers (id) on delete cascade,
    pesos integer not null check (pesos > 0),
    credits integer not null check (credits > 0),
    reference text not null,
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
    reason text not null default '',
    created_at timestamptz not null default now(),
    decided_at timestamptz,
    decided_by text not null default ''
);
-- a GCash reference number is good for one top-up only
create unique index if not exists topups_reference on public.topups (reference) where status in ('pending', 'approved');

-- Telegram messages to the admin: where they go (set with Connect on the admin page), and which payments were told.
alter table public.ilaw_settings add column if not exists telegram_chat text not null default '';
alter table public.topups add column if not exists told_at timestamptz;

-- First-time bonuses: each pack may give extra credits ("bonus" in ilaw_settings.packs), once per teacher for each pack.
-- The bonus is written on the payment when it is reported, so the teacher gets what the store showed.
alter table public.topups add column if not exists bonus integer not null default 0;
do $$ begin
    alter table public.topups add constraint topups_bonus_not_negative check (bonus >= 0);
exception when duplicate_object then null; end $$;

-- The bonus this teacher can still get with a pack: DepEd emails only (anyone can make many accounts with other emails),
-- and not when a payment for the same pack already has it. A rejected or cancelled payment frees it again.
create or replace function public.ilaw_bonus(teacher uuid, pack jsonb) returns integer
language sql stable security definer set search_path = public as $$
    select case when coalesce(pack ->> 'bonus', '') ~ '^[1-9]\d{0,5}$'
            and exists (select 1 from public.teachers t where t.id = teacher and t.email like '%@deped.gov.ph')
            and not exists (select 1 from public.topups p where p.teacher_id = teacher and p.pesos = (pack ->> 'pesos')::integer and p.bonus > 0 and p.status in ('pending', 'approved'))
        then (pack ->> 'bonus')::integer else 0 end
$$;
revoke execute on function public.ilaw_bonus(uuid, jsonb) from public, anon, authenticated;

-- Group activities on phones (Classroom Quiz), bought on their own.
alter table public.ilaw_settings add column if not exists price_act integer not null default 2 check (price_act between 0 and 1000);
alter table public.credit_units drop constraint if exists credit_units_kind_check;
alter table public.credit_units add constraint credit_units_kind_check check (kind in ('plan', 'ppt', 'ims', 'act'));

-- Who may have an account: DepEd emails only, or any email. And what college students may make (teachers and student teachers: everything).
alter table public.ilaw_settings add column if not exists open_signup boolean not null default false;
alter table public.ilaw_settings add column if not exists student_kinds jsonb not null default '["ppt"]';
alter table public.teachers add column if not exists role text not null default 'teacher';
alter table public.teachers add column if not exists adult_at timestamptz;
do $$ begin
    alter table public.teachers add constraint teachers_role_check check (role in ('teacher', 'student_teacher', 'student'));
exception when duplicate_object then null; end $$;

alter table public.ilaw_settings enable row level security;
alter table public.credit_log enable row level security;
alter table public.credit_jobs enable row level security;
alter table public.credit_units enable row level security;
alter table public.ai_calls enable row level security;
alter table public.topups enable row level security;
revoke all on public.ilaw_settings, public.credit_log, public.credit_jobs, public.credit_units, public.ai_calls, public.topups from anon, authenticated;

-- ---------- accounts (these replace the ones in setup.sql: run this file again after setup.sql) ----------

create or replace function public.ilaw_signup_open() returns boolean
language sql stable security definer set search_path = public as $$ select open_signup from public.ilaw_settings where id = 1 $$;

create or replace function public.ilaw_deped_only(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    mail text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
    if mail like '%@deped.gov.ph' or public.ilaw_signup_open() then return '{}'::jsonb; end if;
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Use your DepEd email (ending in @deped.gov.ph).'));
end
$$;
revoke execute on function public.ilaw_deped_only(jsonb) from public, anon, authenticated;
grant execute on function public.ilaw_deped_only(jsonb) to supabase_auth_admin;

create or replace function public.ilaw_save_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    mail text := public.ilaw_email();
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    if mail not like '%@deped.gov.ph' then
        if not public.ilaw_signup_open() and not exists (select 1 from public.teachers where id = uid) then raise exception 'Use your DepEd email (ending in @deped.gov.ph).' using errcode = '28000'; end if;
        if coalesce(p ->> 'adult', '') <> 'true' and not exists (select 1 from public.teachers where id = uid and adult_at is not null) then
            raise exception 'ILAW is only for people who are 18 years old or older. Please confirm your age.'; end if;
    end if;
    insert into public.teachers as t (id, email, full_name, school, division, region, position, grades, subjects, consent_at, last_seen, role, adult_at)
    values (uid, mail,
        left(coalesce(p ->> 'full_name', ''), 120), left(coalesce(p ->> 'school', ''), 160),
        left(coalesce(p ->> 'division', ''), 120), left(coalesce(p ->> 'region', ''), 80),
        left(coalesce(p ->> 'position', ''), 80), left(coalesce(p ->> 'grades', ''), 200),
        left(coalesce(p ->> 'subjects', ''), 300),
        case when (p ->> 'consent')::boolean then now() end, now(),
        -- chosen once, when the account is made; after that only the admin changes it
        case when p ->> 'role' in ('teacher', 'student_teacher', 'student') then p ->> 'role' else 'teacher' end,
        case when p ->> 'adult' = 'true' then now() end)
    on conflict (id) do update set
        email = excluded.email,
        full_name = coalesce(nullif(excluded.full_name, ''), t.full_name),
        school = excluded.school, division = excluded.division, region = excluded.region,
        position = excluded.position, grades = excluded.grades, subjects = excluded.subjects,
        consent_at = coalesce(t.consent_at, excluded.consent_at),
        adult_at = coalesce(t.adult_at, excluded.adult_at),
        last_seen = now();
    return public.ilaw_my_account();
end
$$;

create or replace function public.ilaw_my_account() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    t public.teachers;
    u public.usage;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    update public.teachers set last_seen = now() where id = uid returning * into t;
    if t.id is null then
        return jsonb_build_object('exists', false, 'email', public.ilaw_email(), 'is_admin', public.ilaw_is_admin());
    end if;
    select * into u from public.usage where teacher_id = uid and day = public.ilaw_today();
    return jsonb_build_object(
        'exists', true, 'email', t.email, 'full_name', t.full_name, 'school', t.school,
        'division', t.division, 'region', t.region, 'position', t.position,
        'grades', t.grades, 'subjects', t.subjects, 'consent', t.consent_at is not null,
        'ai_enabled', t.ai_enabled, 'daily_plan_limit', t.daily_plan_limit,
        'own_key_allowed', t.own_key_allowed, 'assigned_key', t.assigned_key, 'allowed_models', t.allowed_models,
        'plans_today', coalesce(u.plans, 0), 'is_admin', public.ilaw_is_admin(), 'role', t.role,
        'kinds', case when t.role = 'student' then (select student_kinds from public.ilaw_settings where id = 1) end);
end
$$;

-- ---------- inside use only ----------

-- Changes a balance and writes why. Every change of credits goes through here.
create or replace function public.ilaw_credit_change(teacher uuid, by_amount integer, why text, what text, who text) returns integer
language plpgsql security definer set search_path = public as $$
declare
    now_has integer;
begin
    update public.teachers set credits = credits + by_amount where id = teacher returning credits into now_has;
    if not found then raise exception 'That teacher was not found.' using errcode = 'P0002'; end if;
    insert into public.credit_log (teacher_id, change, balance, kind, note, by_email)
    values (teacher, by_amount, now_has, why, left(coalesce(what, ''), 300), coalesce(who, ''));
    return now_has;
end
$$;

-- Are credits used by this teacher now?
create or replace function public.ilaw_credits_active() returns boolean
language sql stable security definer set search_path = public as $$
    select mode = 'on' or (mode = 'admin' and public.ilaw_is_admin()) from public.ilaw_settings where id = 1
$$;

-- What the units of a purchase cost: a session bought whole has the lower price (taken off its PowerPoint).
create or replace function public.ilaw_price_units(units jsonb) returns table (kind text, session integer, credits integer)
language sql stable security definer set search_path = public as $$
    with s as (select * from public.ilaw_settings where id = 1),
    u as (select distinct x ->> 'kind' as kind, (x ->> 'session')::integer as session from jsonb_array_elements(units) x),
    n as (select session, count(*) filter (where kind <> 'act') as c from u group by session)
    select u.kind, u.session,
        case u.kind when 'plan' then s.price_plan when 'ims' then s.price_ims when 'act' then s.price_act
            else case when n.c = 3 then greatest(0, s.price_all - s.price_plan - s.price_ims) else s.price_ppt end end
    from u join n using (session) cross join s
$$;

-- Which AI request belongs to which kind of unit, and how many finished answers of it one unit includes: the first try,
-- retries and changes. "per_session": counted for its own session; else for the whole purchase.
create or replace function public.ilaw_route_rules() returns table (route text, kind text, per_session boolean, most integer)
language sql immutable as $$
    values ('/api/plan/session', 'plan', true, 12),
        ('/api/plan/frame', 'plan', false, 5),
        ('/api/plan/frame-extras', 'plan', false, 5),
        ('/api/plan/game', 'plan', false, 40),
        ('/api/plan/review', 'plan', false, 40),
        ('/api/plan/assessment', 'plan', false, 40),
        ('/api/plan/ptask', 'plan', false, 40),
        ('/api/plan/materials', 'ims', true, 6),
        ('/api/plan/differentiate', 'ims', true, 6),
        ('/api/plan/activity', 'act', true, 6),
        ('/api/plan/slides', 'ppt', true, 16),
        ('/api/deck/free', 'ppt', true, 3)
$$;

-- Can this unit still be made (again)? False once its included answers are used up; then it has to be bought again.
create or replace function public.ilaw_unit_left(p_job uuid, p_kind text, p_session integer) returns boolean
language sql stable security definer set search_path = public as $$
    select not exists (
        select 1 from public.ilaw_route_rules() r
        where r.kind = p_kind and r.route not like '/api/plan/frame%' and (r.per_session or p_session = 0)
            -- a full remake needs a few answers (flow and support; the slides in parts)
            and (select count(*) from public.ai_calls c where c.job_id = p_job and c.route = r.route and c.ok and (not r.per_session or c.session = p_session))
                > r.most - case r.route when '/api/plan/session' then 3 when '/api/plan/slides' then 5 else 1 end)
$$;

-- The units of a list that no open purchase of this lesson covers. Session 0 of a plan stands for its other parts (test,
-- performance task, group activity, final check): any session of the plan covers them.
create or replace function public.ilaw_uncovered(teacher uuid, p_lesson text, units jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
    select coalesce(jsonb_agg(distinct jsonb_build_object('kind', x ->> 'kind', 'session', (x ->> 'session')::integer)), '[]'::jsonb)
    from jsonb_array_elements(units) x
    where not exists (
        select 1 from public.credit_jobs j join public.credit_units k on k.job_id = j.id
        where j.teacher_id = teacher and j.status = 'open' and j.expires_at > now() and j.lesson = p_lesson
            and k.kind = x ->> 'kind' and (k.session = (x ->> 'session')::integer or (k.kind = 'plan' and x ->> 'session' = '0'))
            and public.ilaw_unit_left(j.id, k.kind, k.session))
$$;

create or replace function public.ilaw_check_units(p_lesson text, units jsonb) returns void
language plpgsql immutable as $$
begin
    if coalesce(length(p_lesson), 0) not between 3 and 80 then raise exception 'The lesson is missing.'; end if;
    if jsonb_typeof(units) is distinct from 'array' or jsonb_array_length(units) not between 1 and 30 then raise exception 'Nothing to make was chosen.'; end if;
    if exists (select 1 from jsonb_array_elements(units) x
        where coalesce(x ->> 'kind', '') not in ('plan', 'ppt', 'ims', 'act') or coalesce(x ->> 'session', '') !~ '^(\d|10)$') then
        raise exception 'Something chosen cannot be made.';
    end if;
end
$$;

-- Gives back the credits of what was never delivered. What was delivered stays bought (free changes until the 24 hours
-- are over); a purchase with nothing delivered, or p_close, is closed.
create or replace function public.ilaw_give_back(p_job uuid, p_close boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare
    j public.credit_jobs;
    back integer;
    list text;
begin
    select * into j from public.credit_jobs where id = p_job and status = 'open' for update;
    if j.id is null then return 0; end if;
    select coalesce(sum(credits), 0), string_agg(case kind when 'plan' then 'plan' when 'ppt' then 'PowerPoint' when 'act' then 'group activity' else 'IMs' end || case when session > 0 then ' S' || session else '' end, ', ' order by session, kind)
        into back, list from public.credit_units where job_id = p_job and not done;
    delete from public.credit_units where job_id = p_job and not done;
    if p_close or not exists (select 1 from public.credit_units where job_id = p_job) then
        update public.credit_jobs set status = 'closed' where id = p_job;
    end if;
    if back > 0 then perform public.ilaw_credit_change(j.teacher_id, back, 'return', 'Not made: ' || list || ' (' || j.label || ')', ''); end if;
    return back;
end
$$;

-- Purchases older than 24 hours are closed (a request still running is given 10 more minutes).
create or replace function public.ilaw_close_old(teacher uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
    r record;
begin
    for r in select id from public.credit_jobs where teacher_id = teacher and status = 'open' and expires_at < now() - interval '10 minutes' loop
        perform public.ilaw_give_back(r.id, true);
    end loop;
end
$$;

-- ---------- for teachers ----------

-- The teacher's balance, prices, store details, top-ups and history. Gives the welcome credits once.
create or replace function public.ilaw_credit_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    s public.ilaw_settings;
    t public.teachers;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    select * into s from public.ilaw_settings where id = 1;
    if not public.ilaw_credits_active() then return jsonb_build_object('active', false, 'mode', s.mode); end if;
    select * into t from public.teachers where id = uid for update;
    if t.id is null then return jsonb_build_object('active', false, 'mode', s.mode); end if;
    if not t.welcome_given then
        update public.teachers set welcome_given = true where id = uid;
        -- DepEd emails only: anyone can make many accounts with other emails.
        if s.welcome > 0 and t.email like '%@deped.gov.ph' then perform public.ilaw_credit_change(uid, s.welcome, 'welcome', 'Free credits to start', ''); end if;
    end if;
    perform public.ilaw_close_old(uid);
    return jsonb_build_object(
        'active', true, 'mode', s.mode,
        'credits', (select credits from public.teachers where id = uid),
        'prices', jsonb_build_object('plan', s.price_plan, 'ppt', s.price_ppt, 'ims', s.price_ims, 'act', s.price_act, 'all', s.price_all),
        'art', s.art_per_ppt,
        -- parts paid for but not made yet
        'open', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc) from (
            select j.lesson, j.label, j.created_at, j.expires_at, sum(u.credits) as credits from public.credit_jobs j join public.credit_units u on u.job_id = j.id
            where j.teacher_id = uid and j.status = 'open' and not u.done group by j.id having sum(u.credits) > 0) x), '[]'::jsonb),
        -- each pack with the bonus this teacher can still get
        'packs', (select jsonb_agg(x || jsonb_build_object('bonus', public.ilaw_bonus(uid, x)) order by n) from jsonb_array_elements(s.packs) with ordinality as l(x, n)),
        'bonuses', true, 'gcash_name', s.gcash_name, 'gcash_number', s.gcash_number, 'gcash_qr', s.gcash_qr, 'note', s.store_note,
        'topups', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.id desc) from (
            select id, pesos, credits, bonus, reference, status, reason, created_at, told_at is not null as told from public.topups where teacher_id = uid order by id desc limit 10) x), '[]'::jsonb),
        'log', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.id desc) from (
            select id, at, change, balance, kind, note from public.credit_log where teacher_id = uid order by id desc limit 40) x), '[]'::jsonb));
end
$$;

-- What a purchase would cost now (what an open purchase of the same lesson covers is free: tries again and changes within 24 hours).
create or replace function public.ilaw_quote(p_lesson text, p_units jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    need jsonb;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    perform public.ilaw_check_units(p_lesson, p_units);
    need := public.ilaw_uncovered(uid, p_lesson, p_units);
    return jsonb_build_object('need', need, 'price', (select coalesce(sum(credits), 0) from public.ilaw_price_units(need)),
        'credits', (select credits from public.teachers where id = uid));
end
$$;

-- Buys: takes the credits and opens the purchase, both or neither. p_expect: the price the teacher was shown.
create or replace function public.ilaw_buy(p_lesson text, p_label text, p_units jsonb, p_expect integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    t public.teachers;
    need jsonb;
    price integer;
    job uuid;
    made integer;
    left_now integer;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    if not public.ilaw_credits_active() then raise exception 'Credits are not used yet.'; end if;
    perform public.ilaw_check_units(p_lesson, p_units);
    -- one purchase at a time per teacher
    select * into t from public.teachers where id = uid for update;
    if t.id is null then return jsonb_build_object('ok', false, 'reason', 'no_account'); end if;
    if not t.ai_enabled then return jsonb_build_object('ok', false, 'reason', 'paused'); end if;
    if t.role = 'student' and exists (select 1 from jsonb_array_elements(p_units) x where not (select student_kinds from public.ilaw_settings where id = 1) ? (x ->> 'kind')) then
        return jsonb_build_object('ok', false, 'reason', 'role');
    end if;
    need := public.ilaw_uncovered(uid, p_lesson, p_units);
    if jsonb_array_length(need) = 0 then return jsonb_build_object('ok', true, 'credits', t.credits, 'price', 0); end if;
    select coalesce(sum(credits), 0) into price from public.ilaw_price_units(need);
    if price is distinct from p_expect then return jsonb_build_object('ok', false, 'reason', 'price', 'price', price, 'credits', t.credits); end if;
    if t.credits < price then return jsonb_build_object('ok', false, 'reason', 'credits', 'price', price, 'credits', t.credits); end if;
    if need @> '[{"kind":"plan"}]' then
        select coalesce(sum(plans), 0) into made from public.usage where teacher_id = uid and day = public.ilaw_today();
        if t.daily_plan_limit is not null and made >= t.daily_plan_limit then
            return jsonb_build_object('ok', false, 'reason', 'limit', 'plans_today', made);
        end if;
        insert into public.usage (teacher_id, day, plans) values (uid, public.ilaw_today(), 1)
        on conflict (teacher_id, day) do update set plans = public.usage.plans + 1;
    end if;
    insert into public.credit_jobs (teacher_id, lesson, label) values (uid, p_lesson, left(coalesce(p_label, ''), 120)) returning id into job;
    insert into public.credit_units (job_id, kind, session, credits) select job, u.kind, u.session, u.credits from public.ilaw_price_units(need) u;
    left_now := public.ilaw_credit_change(uid, -price, 'spend', p_label, '');
    return jsonb_build_object('ok', true, 'credits', left_now, 'price', price);
end
$$;

-- "Return my credits": gives back what was not delivered of this lesson.
create or replace function public.ilaw_return(p_lesson text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    r record;
    back integer := 0;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    perform 1 from public.teachers where id = uid for update;
    for r in select id from public.credit_jobs where teacher_id = uid and lesson = p_lesson and status = 'open' loop
        if exists (select 1 from public.ai_calls where job_id = r.id and ok is null and at > now() - interval '6 minutes') then
            raise exception 'The AI is still working on this lesson. Please wait a few minutes, then try again.';
        end if;
        back := back + public.ilaw_give_back(r.id, false);
    end loop;
    return jsonb_build_object('returned', back, 'credits', (select credits from public.teachers where id = uid));
end
$$;

-- Reports a GCash payment for one of the packs.
create or replace function public.ilaw_topup(p_pesos integer, p_reference text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    ref text := upper(regexp_replace(coalesce(p_reference, ''), '[^0-9A-Za-z]', '', 'g'));
    pack jsonb;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    if not public.ilaw_credits_active() then raise exception 'The store is not open yet.'; end if;
    perform 1 from public.teachers where id = uid for update;
    select x into pack from public.ilaw_settings s, jsonb_array_elements(s.packs) x where s.id = 1 and (x ->> 'pesos')::integer = p_pesos limit 1;
    if pack is null then raise exception 'Choose one of the packs.'; end if;
    if ref !~ '^[0-9A-Z]{8,20}$' then raise exception 'Type the reference number exactly as GCash shows it (usually 13 digits).'; end if;
    if (select count(*) from public.topups where teacher_id = uid and status = 'pending') >= 3 then raise exception 'You already have 3 payments waiting to be checked.'; end if;
    if (select count(*) from public.topups where teacher_id = uid and created_at > now() - interval '24 hours') >= 10 then raise exception 'You reported many payments today. Please try again tomorrow, or tell your ILAW admin.'; end if;
    if exists (select 1 from public.topups where reference = ref and status in ('pending', 'approved')) then raise exception 'That reference number was already used.'; end if;
    insert into public.topups (teacher_id, pesos, credits, bonus, reference) values (uid, p_pesos, (pack ->> 'credits')::integer, public.ilaw_bonus(uid, pack), ref);
    return public.ilaw_credit_state();
exception when unique_violation then raise exception 'That reference number was already used.';
end
$$;

create or replace function public.ilaw_topup_cancel(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    if auth.uid() is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    update public.topups set status = 'cancelled', decided_at = now() where id = p_id and teacher_id = auth.uid() and status = 'pending';
    return public.ilaw_credit_state();
end
$$;

-- ---------- for ILAW's server only (service_role) ----------

-- Before an AI request: may this teacher make it? Notes it as running and says which AI model to use.
create or replace function public.ilaw_ai_begin(p_teacher uuid, p_route text, p_lesson text, p_session integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    s public.ilaw_settings;
    t public.teachers;
    rule record;
    light boolean := false;
    job uuid;
    unit_session integer;
    call bigint;
    is_admin boolean;
begin
    select * into s from public.ilaw_settings where id = 1;
    select * into t from public.teachers where id = p_teacher for update;
    if t.id is null then return jsonb_build_object('ok', false, 'reason', 'no_account'); end if;
    is_admin := exists (select 1 from public.admins a where lower(a.email) = lower(t.email));
    if not (s.mode = 'on' or (s.mode = 'admin' and is_admin)) then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
    if not t.ai_enabled then return jsonb_build_object('ok', false, 'reason', 'paused'); end if;
    if s.monthly_usd is not null and (select coalesce(sum(usd), 0) from public.ai_calls where at >= date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila') >= s.monthly_usd then
        return jsonb_build_object('ok', false, 'reason', 'budget');
    end if;

    select * into rule from public.ilaw_route_rules() r where r.route = p_route;
    if rule.route is null then
        if p_route in ('/api/bow/parse', '/api/bow/standards', '/api/bow/pace', '/api/ocr', '/api/plan/scan', '/api/pictures/choose', '/api/plan/locate', '/api/plan/report-answers') then light := true;
        elsif p_route <> '/api/deck/art' then return jsonb_build_object('ok', false, 'reason', 'route');
        end if;
    end if;

    if light then
        -- free; what an open purchase needs (its pictures) does not count toward the day's free requests
        select j.id into job from public.credit_jobs j where j.teacher_id = p_teacher and j.status = 'open' and j.expires_at > now()
            and p_route in ('/api/pictures/choose', '/api/plan/locate', '/api/plan/report-answers')
            and (select count(*) from public.ai_calls c where c.job_id = j.id and c.kind is null) < 150
            order by j.created_at desc limit 1;
        if job is null and (select count(*) from public.ai_calls c where c.teacher_id = p_teacher and c.job_id is null and c.kind is null and c.at >= public.ilaw_today()::timestamp at time zone 'Asia/Manila') >= s.free_reads then
            return jsonb_build_object('ok', false, 'reason', 'free_limit', 'free_reads', s.free_reads);
        end if;
    elsif p_route = '/api/deck/art' then
        -- the pictures of a PowerPoint being made (the request does not say its lesson)
        select j.id into job from public.credit_jobs j where j.teacher_id = p_teacher and j.status = 'open' and j.expires_at > now()
            and (select count(*) from public.ai_calls c where c.job_id = j.id and c.route = p_route and (c.ok or c.ok is null))
                < s.art_per_ppt * (select count(*) from public.credit_units u where u.job_id = j.id and u.kind = 'ppt')
            order by j.created_at desc limit 1;
        if job is null then return jsonb_build_object('ok', false, 'reason', 'buy'); end if;
    else
        -- drafting the intentions again and again without making the plan (the credits come back each time)
        if p_route = '/api/plan/frame' and (select count(*) from public.ai_calls c where c.teacher_id = p_teacher and c.route = p_route and c.ok and c.at >= public.ilaw_today()::timestamp at time zone 'Asia/Manila'
            and not exists (select 1 from public.credit_units u where u.job_id = c.job_id and u.done)) >= 10 then
            return jsonb_build_object('ok', false, 'reason', 'unfinished');
        end if;
        unit_session := case when rule.per_session then coalesce(p_session, 0) end;
        select j.id into job from public.credit_jobs j join public.credit_units u on u.job_id = j.id
            where j.teacher_id = p_teacher and j.status = 'open' and j.expires_at > now() and j.lesson = p_lesson
                -- the final check comes with whatever was bought
                and (u.kind = rule.kind or p_route = '/api/plan/review') and (unit_session is null or u.session = unit_session)
                and (select count(*) from public.ai_calls c where c.job_id = j.id and c.route = p_route and c.ok and (unit_session is null or c.session = unit_session)) < rule.most
                and (select count(*) from public.ai_calls c where c.job_id = j.id and c.kind is not null) < 60 + 40 * (select count(*) from public.credit_units k where k.job_id = j.id)
            order by j.created_at desc limit 1;
        if job is null then return jsonb_build_object('ok', false, 'reason', 'buy'); end if;
    end if;

    insert into public.ai_calls (teacher_id, job_id, route, kind, session) values (p_teacher, job, p_route, rule.kind, unit_session) returning id into call;
    return jsonb_build_object('ok', true, 'call', call, 'model', s.ai_model, 'is_admin', is_admin);
end
$$;

-- After an AI request: what it cost, and (when it worked) that its unit was delivered.
create or replace function public.ilaw_ai_end(p_call bigint, p_ok boolean, p_in integer, p_out integer, p_usd numeric, p_delivers boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
    c public.ai_calls;
begin
    update public.ai_calls set ok = p_ok, in_tok = greatest(0, coalesce(p_in, 0)), out_tok = greatest(0, coalesce(p_out, 0)), usd = greatest(0, coalesce(p_usd, 0))
        where id = p_call and ok is null returning * into c;
    if c.id is not null and p_ok and p_delivers and c.job_id is not null and c.kind is not null and c.route not like '/api/plan/frame%' then
        update public.credit_units set done = true where job_id = c.job_id and kind = c.kind and session = coalesce(c.session, 0);
    end if;
end
$$;

-- Payments the admin was not told about yet; they are marked as told (ilaw_tell_undo when the message could not be sent).
create or replace function public.ilaw_tell_claim() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    chat text := (select telegram_chat from public.ilaw_settings where id = 1);
    list jsonb;
begin
    if chat = '' then return jsonb_build_object('chat', '', 'payments', '[]'::jsonb); end if;
    with c as (update public.topups set told_at = now() where id in (
        select id from public.topups where status = 'pending' and told_at is null order by id limit 10 for update skip locked) returning *)
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'pesos', c.pesos, 'credits', c.credits + c.bonus, 'reference', c.reference, 'name', t.full_name, 'email', t.email, 'school', t.school) order by c.id), '[]'::jsonb)
        into list from c join public.teachers t on t.id = c.teacher_id;
    return jsonb_build_object('chat', chat, 'payments', list);
end
$$;
create or replace function public.ilaw_tell_undo(p_id bigint) returns void
language sql security definer set search_path = public as $$ update public.topups set told_at = null where id = p_id $$;
create or replace function public.ilaw_server_admin(p_teacher uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.teachers t join public.admins a on lower(a.email) = lower(t.email) where t.id = p_teacher)
$$;
create or replace function public.ilaw_telegram_set(p_chat text) returns void
language sql security definer set search_path = public as $$ update public.ilaw_settings set telegram_chat = left(coalesce(p_chat, ''), 40) where id = 1 $$;

-- ---------- for the admin ----------

-- The store's settings, the payments to check, and the totals.
create or replace function public.ilaw_admin_store() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
begin
    perform public.ilaw_need_admin();
    return jsonb_build_object(
        'settings', (select to_jsonb(s) - 'id' from public.ilaw_settings s where id = 1), 'bonuses', true,
        'pending', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.id) from (
            select p.id, p.pesos, p.credits, p.bonus, p.reference, p.created_at, t.full_name, t.email, t.school from public.topups p join public.teachers t on t.id = p.teacher_id where p.status = 'pending') x), '[]'::jsonb),
        'recent', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.decided_at desc) from (
            select p.id, p.pesos, p.credits, p.bonus, p.reference, p.status, p.reason, p.decided_at, t.full_name, t.email from public.topups p join public.teachers t on t.id = p.teacher_id
            where p.status in ('approved', 'rejected') order by p.decided_at desc limit 15) x), '[]'::jsonb),
        'sold_month', (select coalesce(sum(pesos), 0) from public.topups where status = 'approved' and decided_at >= month_start),
        'sold_total', (select coalesce(sum(pesos), 0) from public.topups where status = 'approved'),
        'unused', (select coalesce(sum(credits), 0) from public.teachers),
        'ai_month_usd', (select coalesce(sum(usd), 0) from public.ai_calls where at >= month_start),
        'ai_total_usd', (select coalesce(sum(usd), 0) from public.ai_calls),
        'made_month', (select jsonb_build_object('plan', count(*) filter (where kind = 'plan'), 'ppt', count(*) filter (where kind = 'ppt'), 'ims', count(*) filter (where kind = 'ims'), 'act', count(*) filter (where kind = 'act'))
            from public.credit_units u join public.credit_jobs j on j.id = u.job_id where u.done and j.created_at >= month_start),
        'keys_given', (select count(*) from public.teachers where coalesce(assigned_key, '') <> ''),
        'roles', (select coalesce(jsonb_object_agg(id, role), '{}'::jsonb) from public.teachers),
        'balances', (select coalesce(jsonb_object_agg(id, credits), '{}'::jsonb) from public.teachers));
end
$$;

-- Changes the settings given in the patch; the others stay.
create or replace function public.ilaw_admin_store_save(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    perform public.ilaw_need_admin();
    if patch ? 'packs' and (jsonb_typeof(patch -> 'packs') <> 'array' or jsonb_array_length(patch -> 'packs') not between 1 and 8 or exists (
        select 1 from jsonb_array_elements(patch -> 'packs') x where coalesce(x ->> 'pesos', '') !~ '^[1-9]\d{0,5}$' or coalesce(x ->> 'credits', '') !~ '^[1-9]\d{0,5}$')) then
        raise exception 'Each pack needs a price in pesos and a number of credits.';
    end if;
    if patch ? 'packs' then
        if exists (select 1 from jsonb_array_elements(patch -> 'packs') x where coalesce(x ->> 'bonus', '') !~ '^\d{0,6}$') then raise exception 'A bonus is a number of credits (0: none).'; end if;
        -- An older app does not know the bonuses: it must not erase them.
        patch := jsonb_set(patch, '{packs}', (select jsonb_agg(case when x ? 'bonus' then x else x || jsonb_build_object('bonus', coalesce(
            (select o -> 'bonus' from public.ilaw_settings s, jsonb_array_elements(s.packs) o where s.id = 1 and o ->> 'pesos' = x ->> 'pesos' limit 1), '0'::jsonb)) end order by n)
            from jsonb_array_elements(patch -> 'packs') with ordinality as l(x, n)));
    end if;
    if length(coalesce(patch ->> 'gcash_qr', '')) > 700000 then raise exception 'The QR picture is too large.'; end if;
    if coalesce(patch ->> 'gcash_qr', '') <> '' and patch ->> 'gcash_qr' !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'The QR code must be a picture.'; end if;
    if coalesce(patch ->> 'ai_model', 'gemini-') !~ '^gemini-[a-z0-9.-]*$' then raise exception 'Choose a Gemini model.'; end if;
    if patch ? 'student_kinds' and (jsonb_typeof(patch -> 'student_kinds') <> 'array' or exists (select 1 from jsonb_array_elements_text(patch -> 'student_kinds') k where k not in ('plan', 'ppt', 'ims', 'act'))) then
        raise exception 'Unknown feature.'; end if;
    update public.ilaw_settings set
        open_signup = coalesce((patch ->> 'open_signup')::boolean, open_signup),
        student_kinds = coalesce(patch -> 'student_kinds', student_kinds),
        price_act = coalesce((patch ->> 'price_act')::integer, price_act),
        mode = coalesce(patch ->> 'mode', mode),
        price_plan = coalesce((patch ->> 'price_plan')::integer, price_plan),
        price_ppt = coalesce((patch ->> 'price_ppt')::integer, price_ppt),
        price_ims = coalesce((patch ->> 'price_ims')::integer, price_ims),
        price_all = coalesce((patch ->> 'price_all')::integer, price_all),
        welcome = coalesce((patch ->> 'welcome')::integer, welcome),
        packs = coalesce(patch -> 'packs', packs),
        gcash_name = left(coalesce(patch ->> 'gcash_name', gcash_name), 80),
        gcash_number = left(coalesce(patch ->> 'gcash_number', gcash_number), 30),
        gcash_qr = coalesce(patch ->> 'gcash_qr', gcash_qr),
        store_note = left(coalesce(patch ->> 'store_note', store_note), 500),
        ai_model = coalesce(patch ->> 'ai_model', ai_model),
        free_reads = coalesce((patch ->> 'free_reads')::integer, free_reads),
        art_per_ppt = coalesce((patch ->> 'art_per_ppt')::integer, art_per_ppt),
        monthly_usd = case when patch ? 'monthly_usd' then nullif(patch ->> 'monthly_usd', '')::numeric else monthly_usd end
    where id = 1;
    return public.ilaw_admin_store();
end
$$;

-- Approves a payment (its credits are added at once) or rejects it with a reason.
create or replace function public.ilaw_admin_topup(p_id bigint, p_approve boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    p public.topups;
begin
    perform public.ilaw_need_admin();
    update public.topups set status = case when p_approve then 'approved' else 'rejected' end, reason = left(coalesce(p_reason, ''), 200), decided_at = now(), decided_by = public.ilaw_email()
        where id = p_id and status = 'pending' returning * into p;
    if p.id is null then raise exception 'That payment was already checked.'; end if;
    if p_approve then perform public.ilaw_credit_change(p.teacher_id, p.credits, 'topup', 'GCash ₱' || p.pesos || ', ref. ' || p.reference, public.ilaw_email()); end if;
    if p_approve and p.bonus > 0 then perform public.ilaw_credit_change(p.teacher_id, p.bonus, 'topup', 'Bonus: your first ₱' || p.pesos || ' top-up', public.ilaw_email()); end if;
    return public.ilaw_admin_store();
end
$$;

-- Adds or takes credits by hand, with a reason the teacher sees.
create or replace function public.ilaw_admin_credits(teacher uuid, by_amount integer, note text) returns integer
language plpgsql security definer set search_path = public as $$
declare
    has integer;
begin
    perform public.ilaw_need_admin();
    if by_amount is null or by_amount = 0 or abs(by_amount) > 100000 then raise exception 'Type how many credits to add or take.'; end if;
    if trim(coalesce(note, '')) = '' then raise exception 'Write the reason (the teacher sees it).'; end if;
    select credits into has from public.teachers where id = teacher for update;
    if has is null then raise exception 'That teacher was not found.' using errcode = 'P0002'; end if;
    if has + by_amount < 0 then raise exception 'This teacher has only % credits.', has; end if;
    return public.ilaw_credit_change(teacher, by_amount, 'admin', note, public.ilaw_email());
end
$$;

-- Teacher, student teacher or college student.
create or replace function public.ilaw_admin_role(teacher uuid, new_role text) returns text
language plpgsql security definer set search_path = public as $$
begin
    perform public.ilaw_need_admin();
    update public.teachers set role = new_role where id = teacher;
    if not found then raise exception 'That teacher was not found.' using errcode = 'P0002'; end if;
    return new_role;
end
$$;

-- One teacher's history of credits.
create or replace function public.ilaw_admin_credit_log(teacher uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    perform public.ilaw_need_admin();
    return coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.id desc) from (
        select id, at, change, balance, kind, note, by_email from public.credit_log where teacher_id = teacher order by id desc limit 60) x), '[]'::jsonb);
end
$$;

-- With ILAW's own key on the server, the keys given to teachers are no longer needed: takes all of them back.
create or replace function public.ilaw_admin_clear_keys() returns integer
language plpgsql security definer set search_path = public as $$
declare
    n integer;
begin
    perform public.ilaw_need_admin();
    update public.teachers set assigned_key = null where coalesce(assigned_key, '') <> '';
    get diagnostics n = row_count;
    return n;
end
$$;

-- ---------- who may call what ----------
revoke execute on function
    public.ilaw_credit_change(uuid, integer, text, text, text), public.ilaw_credits_active(), public.ilaw_price_units(jsonb), public.ilaw_uncovered(uuid, text, jsonb),
    public.ilaw_check_units(text, jsonb), public.ilaw_give_back(uuid, boolean), public.ilaw_route_rules(), public.ilaw_unit_left(uuid, text, integer), public.ilaw_close_old(uuid),
    public.ilaw_ai_begin(uuid, text, text, integer), public.ilaw_ai_end(bigint, boolean, integer, integer, numeric, boolean),
    public.ilaw_signup_open(), public.ilaw_save_profile(jsonb), public.ilaw_my_account(), public.ilaw_admin_role(uuid, text),
    public.ilaw_tell_claim(), public.ilaw_tell_undo(bigint), public.ilaw_server_admin(uuid), public.ilaw_telegram_set(text),
    public.ilaw_credit_state(), public.ilaw_quote(text, jsonb), public.ilaw_buy(text, text, jsonb, integer), public.ilaw_return(text),
    public.ilaw_topup(integer, text), public.ilaw_topup_cancel(bigint),
    public.ilaw_admin_store(), public.ilaw_admin_store_save(jsonb), public.ilaw_admin_topup(bigint, boolean, text), public.ilaw_admin_credits(uuid, integer, text),
    public.ilaw_admin_credit_log(uuid), public.ilaw_admin_clear_keys()
    from public, anon, authenticated;
grant execute on function public.ilaw_signup_open() to anon, authenticated;
grant execute on function
    public.ilaw_save_profile(jsonb), public.ilaw_my_account(), public.ilaw_admin_role(uuid, text),
    public.ilaw_credit_state(), public.ilaw_quote(text, jsonb), public.ilaw_buy(text, text, jsonb, integer), public.ilaw_return(text),
    public.ilaw_topup(integer, text), public.ilaw_topup_cancel(bigint),
    public.ilaw_admin_store(), public.ilaw_admin_store_save(jsonb), public.ilaw_admin_topup(bigint, boolean, text), public.ilaw_admin_credits(uuid, integer, text),
    public.ilaw_admin_credit_log(uuid), public.ilaw_admin_clear_keys()
    to authenticated;
grant execute on function public.ilaw_tell_claim(), public.ilaw_tell_undo(bigint), public.ilaw_server_admin(uuid), public.ilaw_telegram_set(text) to service_role;
grant execute on function public.ilaw_ai_begin(uuid, text, text, integer), public.ilaw_ai_end(bigint, boolean, integer, integer, numeric, boolean) to service_role;
