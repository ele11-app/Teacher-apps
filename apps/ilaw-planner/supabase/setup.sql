-- ILAW Planner accounts: run this once in Supabase (SQL Editor -> New query -> paste -> Run).
-- Running it again is safe: it updates the functions and keeps every account and count.
--
-- What it makes:
--   teachers  one row per teacher: their details, and what the admin allows them (AI on/off,
--             lesson plans per day, a Gemini key the admin gives, whether they may use their own key,
--             which AI models they may choose)
--   usage     counts per teacher per day (Philippine time): lesson plans, sessions, activities, AI requests
--   admins    the emails that see the admin page
-- Nobody reads these tables directly: the app only calls the functions below, and each function
-- checks who is asking (a teacher sees only their own account; only admins see everyone).

-- ---------- tables ----------
create table if not exists public.teachers (
    id uuid primary key references auth.users (id) on delete cascade,
    email text not null,
    full_name text not null default '',
    school text not null default '',
    division text not null default '',
    region text not null default '',
    position text not null default '',
    grades text not null default '',
    subjects text not null default '',
    consent_at timestamptz,
    created_at timestamptz not null default now(),
    last_seen timestamptz,
    ai_enabled boolean not null default true,
    daily_plan_limit integer check (daily_plan_limit is null or daily_plan_limit >= 0),
    own_key_allowed boolean not null default true,
    assigned_key text,
    note text not null default ''
);

-- Which AI models the teacher may choose (comma-separated ids, e.g. 'gemini-3.8-flash,gemini-4-hydrogen');
-- empty = the app's default. Added after the first version, so it is added here when missing.
alter table public.teachers add column if not exists allowed_models text;

create table if not exists public.usage (
    teacher_id uuid not null references public.teachers (id) on delete cascade,
    day date not null,
    plans integer not null default 0,
    sessions integer not null default 0,
    activities integer not null default 0,
    requests integer not null default 0,
    primary key (teacher_id, day)
);

create table if not exists public.admins (
    email text primary key
);
insert into public.admins (email) values ('kim.amor@deped.gov.ph') on conflict do nothing;

-- Only the functions below touch the tables.
alter table public.teachers enable row level security;
alter table public.usage enable row level security;
alter table public.admins enable row level security;
revoke all on public.teachers, public.usage, public.admins from anon, authenticated;

-- ---------- helpers ----------
create or replace function public.ilaw_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Manila')::date $$;

create or replace function public.ilaw_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.ilaw_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.admins a where lower(a.email) = public.ilaw_email())
$$;

-- Supabase calls this before it creates any account (Authentication -> Hooks -> Before User Created):
-- only DepEd emails can have an account, so codes are never sent to other addresses.
create or replace function public.ilaw_deped_only(event jsonb) returns jsonb
language plpgsql as $$
declare
    mail text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
    if mail like '%@deped.gov.ph' then
        return '{}'::jsonb;
    end if;
    return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403,
        'message', 'Use your DepEd email (ending in @deped.gov.ph).'));
end
$$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.ilaw_deped_only(jsonb) to supabase_auth_admin;
revoke execute on function public.ilaw_deped_only(jsonb) from public, anon, authenticated;

-- ---------- for teachers ----------

-- Saves the teacher's details (after their first code, and whenever they edit them).
create or replace function public.ilaw_save_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    mail text := public.ilaw_email();
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    if mail not like '%@deped.gov.ph' then raise exception 'Use your DepEd email (ending in @deped.gov.ph).' using errcode = '28000'; end if;
    insert into public.teachers as t (id, email, full_name, school, division, region, position, grades, subjects, consent_at, last_seen)
    values (uid, mail,
        left(coalesce(p ->> 'full_name', ''), 120), left(coalesce(p ->> 'school', ''), 160),
        left(coalesce(p ->> 'division', ''), 120), left(coalesce(p ->> 'region', ''), 80),
        left(coalesce(p ->> 'position', ''), 80), left(coalesce(p ->> 'grades', ''), 200),
        left(coalesce(p ->> 'subjects', ''), 300),
        case when (p ->> 'consent')::boolean then now() end, now())
    on conflict (id) do update set
        email = excluded.email,
        full_name = coalesce(nullif(excluded.full_name, ''), t.full_name),
        school = excluded.school, division = excluded.division, region = excluded.region,
        position = excluded.position, grades = excluded.grades, subjects = excluded.subjects,
        consent_at = coalesce(t.consent_at, excluded.consent_at),
        last_seen = now();
    return public.ilaw_my_account();
end
$$;

-- The teacher's own account: details, what they are allowed, today's counts. Also marks them as active.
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
        'plans_today', coalesce(u.plans, 0), 'is_admin', public.ilaw_is_admin());
end
$$;

-- Called when a teacher starts a new lesson plan: checks that AI is on and today's limit is not reached,
-- then counts the plan. Returns the key the admin gave (if any) and whether the teacher's own key may be used.
create or replace function public.ilaw_start_plan() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
    t public.teachers;
    done integer;
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    select * into t from public.teachers where id = uid for update;
    if t.id is null then return jsonb_build_object('allowed', false, 'reason', 'no_account'); end if;
    if not t.ai_enabled then return jsonb_build_object('allowed', false, 'reason', 'paused'); end if;
    select coalesce(plans, 0) into done from public.usage where teacher_id = uid and day = public.ilaw_today();
    done := coalesce(done, 0);
    if t.daily_plan_limit is not null and done >= t.daily_plan_limit then
        return jsonb_build_object('allowed', false, 'reason', 'limit', 'plans_today', done, 'daily_plan_limit', t.daily_plan_limit);
    end if;
    insert into public.usage (teacher_id, day, plans) values (uid, public.ilaw_today(), 1)
    on conflict (teacher_id, day) do update set plans = public.usage.plans + 1;
    update public.teachers set last_seen = now() where id = uid;
    return jsonb_build_object('allowed', true, 'plans_today', done + 1, 'daily_plan_limit', t.daily_plan_limit,
        'assigned_key', t.assigned_key, 'own_key_allowed', t.own_key_allowed, 'allowed_models', t.allowed_models);
end
$$;

-- Adds the other counts (sessions, activities, AI requests) the app made since it last reported.
create or replace function public.ilaw_log_usage(sessions integer, activities integer, requests integer) returns void
language plpgsql security definer set search_path = public as $$
declare
    uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    if not exists (select 1 from public.teachers where id = uid) then return; end if;
    insert into public.usage as u (teacher_id, day, sessions, activities, requests)
    values (uid, public.ilaw_today(), least(greatest(coalesce(sessions, 0), 0), 500),
        least(greatest(coalesce(activities, 0), 0), 500), least(greatest(coalesce(requests, 0), 0), 2000))
    on conflict (teacher_id, day) do update set
        sessions = u.sessions + excluded.sessions,
        activities = u.activities + excluded.activities,
        requests = u.requests + excluded.requests;
    update public.teachers set last_seen = now() where id = uid;
end
$$;

-- ---------- for the admin ----------
create or replace function public.ilaw_need_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
    if auth.uid() is null or not public.ilaw_is_admin() then
        raise exception 'Only the admin can open this.' using errcode = '42501';
    end if;
end
$$;

-- Numbers for the top of the admin page.
create or replace function public.ilaw_admin_overview() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    today date := public.ilaw_today();
begin
    perform public.ilaw_need_admin();
    return jsonb_build_object(
        'teachers', (select count(*) from public.teachers),
        'new_7d', (select count(*) from public.teachers where created_at > now() - interval '7 days'),
        'active_today', (select count(*) from public.teachers where (last_seen at time zone 'Asia/Manila')::date = today),
        'active_7d', (select count(*) from public.teachers where last_seen > now() - interval '7 days'),
        'paused', (select count(*) from public.teachers where not ai_enabled),
        'plans_today', (select coalesce(sum(plans), 0) from public.usage where day = today),
        'plans_7d', (select coalesce(sum(plans), 0) from public.usage where day > today - 7),
        'plans_total', (select coalesce(sum(plans), 0) from public.usage),
        'sessions_total', (select coalesce(sum(sessions), 0) from public.usage),
        'activities_total', (select coalesce(sum(activities), 0) from public.usage),
        'requests_today', (select coalesce(sum(requests), 0) from public.usage where day = today),
        'requests_total', (select coalesce(sum(requests), 0) from public.usage));
end
$$;

-- Every teacher with their details, counts and settings. The key the admin gave shows only its last 4 characters.
create or replace function public.ilaw_admin_teachers() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    today date := public.ilaw_today();
begin
    perform public.ilaw_need_admin();
    return coalesce((
        select jsonb_agg(row_to_json(x)::jsonb order by x.last_seen desc nulls last, x.created_at desc)
        from (
            select t.id, t.email, t.full_name, t.school, t.division, t.region, t.position, t.grades, t.subjects,
                t.created_at, t.last_seen, t.consent_at, t.ai_enabled, t.daily_plan_limit, t.own_key_allowed, t.note, t.allowed_models,
                case when t.assigned_key is null or t.assigned_key = '' then null else '…' || right(t.assigned_key, 4) end as key_hint,
                coalesce(sum(u.plans), 0) as plans, coalesce(sum(u.sessions), 0) as sessions,
                coalesce(sum(u.activities), 0) as activities, coalesce(sum(u.requests), 0) as requests,
                coalesce(sum(u.plans) filter (where u.day = today), 0) as plans_today,
                coalesce(sum(u.plans) filter (where u.day > today - 7), 0) as plans_7d,
                coalesce(sum(u.requests) filter (where u.day = today), 0) as requests_today
            from public.teachers t left join public.usage u on u.teacher_id = t.id
            group by t.id
        ) x), '[]'::jsonb);
end
$$;

-- Changes what a teacher is allowed. Only the fields given are changed:
-- ai_enabled, daily_plan_limit (null = no limit), own_key_allowed, assigned_key ('' removes it), note,
-- allowed_models (comma-separated model ids; '' = the app's default).
create or replace function public.ilaw_admin_update(teacher uuid, patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    perform public.ilaw_need_admin();
    update public.teachers set
        ai_enabled = case when patch ? 'ai_enabled' then (patch ->> 'ai_enabled')::boolean else ai_enabled end,
        daily_plan_limit = case when patch ? 'daily_plan_limit' then nullif(patch ->> 'daily_plan_limit', '')::integer else daily_plan_limit end,
        own_key_allowed = case when patch ? 'own_key_allowed' then (patch ->> 'own_key_allowed')::boolean else own_key_allowed end,
        assigned_key = case when patch ? 'assigned_key' then nullif(trim(patch ->> 'assigned_key'), '') else assigned_key end,
        note = case when patch ? 'note' then left(patch ->> 'note', 500) else note end,
        allowed_models = case when patch ? 'allowed_models' then nullif(left(trim(patch ->> 'allowed_models'), 300), '') else allowed_models end
    where id = teacher;
    if not found then raise exception 'That teacher was not found.' using errcode = 'P0002'; end if;
    return (select x from jsonb_array_elements(public.ilaw_admin_teachers()) x where x ->> 'id' = teacher::text);
end
$$;

-- Lesson plans per day for the last few weeks, for one teacher or (teacher null) everyone.
create or replace function public.ilaw_admin_daily(teacher uuid, days integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    today date := public.ilaw_today();
begin
    perform public.ilaw_need_admin();
    return (select jsonb_agg(jsonb_build_object('day', d::date, 'plans', coalesce(s.plans, 0), 'requests', coalesce(s.requests, 0)) order by d)
        from generate_series(today - (least(greatest(coalesce(days, 14), 1), 90) - 1), today, interval '1 day') d
        left join (select day, sum(plans) as plans, sum(requests) as requests from public.usage
            where teacher is null or teacher_id = teacher group by day) s on s.day = d::date);
end
$$;

-- Who may call what: teachers (signed in) call their own functions; the admin functions check the email inside.
revoke execute on all functions in schema public from public, anon;
grant execute on function
    public.ilaw_save_profile(jsonb), public.ilaw_my_account(), public.ilaw_start_plan(),
    public.ilaw_log_usage(integer, integer, integer),
    public.ilaw_admin_overview(), public.ilaw_admin_teachers(), public.ilaw_admin_update(uuid, jsonb),
    public.ilaw_admin_daily(uuid, integer)
    to authenticated;
grant execute on function public.ilaw_deped_only(jsonb) to supabase_auth_admin;
