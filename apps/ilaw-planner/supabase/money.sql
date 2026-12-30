-- ILAW: profit and capital, for the admin page. Run after setup.sql and credits.sql (safe to run again; it changes no account, credit or payment).
create table if not exists public.gemini_money (
    id bigint generated always as identity primary key,
    at timestamptz not null default now(),
    -- reload = money added to Google; balance = what Google shows now (ILAW counts on from there)
    kind text not null check (kind in ('reload', 'balance')),
    usd numeric not null check (usd >= 0 and usd <= 100000),
    pesos numeric check (pesos is null or (pesos >= 0 and pesos <= 10000000))
);
alter table public.gemini_money enable row level security;
revoke all on public.gemini_money from public, anon, authenticated;
alter table public.ilaw_settings add column if not exists low_told_at timestamptz;
-- Sales, costs and credits before this moment were tests: they stay in the database but are not counted.
alter table public.ilaw_settings add column if not exists money_from timestamptz not null default '2000-01-01';

-- About how much is left at Google (null until a reload or a balance is recorded).
create or replace function public.ilaw_gemini_left() returns numeric
language sql stable security definer set search_path = public as $$
    with b as (select id, at, usd from public.gemini_money where kind = 'balance' order by id desc limit 1),
    f as (select coalesce((select at from b), (select min(at) from public.gemini_money)) as at)
    select case when (select at from f) is null then null else
        coalesce((select usd from b), 0)
        + (select coalesce(sum(usd), 0) from public.gemini_money where kind = 'reload' and id > coalesce((select id from b), 0))
        - (select coalesce(sum(usd), 0) from public.ai_calls where at >= (select at from f)) end
$$;

create or replace function public.ilaw_admin_money() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
    -- Google's price doubles on this day, so older costs count double when the next ones are estimated.
    doubles timestamptz := '2027-01-01 00:00+00';
    from_at timestamptz := (select money_from from public.ilaw_settings where id = 1);
    recent_usd numeric;
    recent_credits numeric;
begin
    perform public.ilaw_need_admin();
    month_start := greatest(month_start, from_at);
    select coalesce(sum(case when at < doubles then usd * 2 else usd end), 0) into recent_usd from public.ai_calls where at >= greatest(now() - interval '30 days', from_at);
    select coalesce(-sum(change), 0) into recent_credits from public.credit_log where kind in ('spend', 'return') and at >= greatest(now() - interval '30 days', from_at);
    return jsonb_build_object(
        'sold_month', (select coalesce(sum(pesos), 0) from public.topups where status = 'approved' and decided_at >= month_start),
        'sold_total', (select coalesce(sum(pesos), 0) from public.topups where status = 'approved' and decided_at >= from_at),
        'usd_month', (select coalesce(sum(usd), 0) from public.ai_calls where at >= month_start),
        'usd_total', (select coalesce(sum(usd), 0) from public.ai_calls where at >= from_at),
        'unused', (select coalesce(sum(credits), 0) from public.teachers),
        'recent_usd', recent_usd, 'recent_credits', recent_credits,
        'left_usd', public.ilaw_gemini_left(),
        'rate', (select sum(pesos) / nullif(sum(usd), 0) from public.gemini_money where kind = 'reload' and pesos > 0),
        'reloads', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.id desc) from (select id, at, kind, usd, pesos from public.gemini_money order by id desc limit 20) x), '[]'::jsonb),
        'teachers', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.paid desc, x.usd desc) from (
            select t.id, t.full_name, t.email, t.credits,
                (select coalesce(sum(p.pesos), 0) from public.topups p where p.teacher_id = t.id and p.status = 'approved' and p.decided_at >= from_at) as paid,
                (select coalesce(sum(c.usd), 0) from public.ai_calls c where c.teacher_id = t.id and c.at >= from_at) as usd
            from public.teachers t) x where x.paid > 0 or x.usd > 0), '[]'::jsonb));
end
$$;

create or replace function public.ilaw_admin_money_add(p_kind text, p_usd numeric, p_pesos numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    perform public.ilaw_need_admin();
    if p_kind is null or p_kind not in ('reload', 'balance') or p_usd is null or p_usd < 0 or (p_kind = 'reload' and p_usd = 0) then raise exception 'Type the amount in US dollars.'; end if;
    insert into public.gemini_money (kind, usd, pesos) values (p_kind, p_usd, case when p_kind = 'reload' then nullif(p_pesos, 0) end);
    update public.ilaw_settings set low_told_at = null where id = 1;
    return public.ilaw_admin_money();
end
$$;

create or replace function public.ilaw_admin_money_remove(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    perform public.ilaw_need_admin();
    delete from public.gemini_money where id = p_id;
    return public.ilaw_admin_money();
end
$$;

-- For the server: the low-balance message, once after each reload.
create or replace function public.ilaw_low_claim() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    left_usd numeric := public.ilaw_gemini_left();
    chat text;
begin
    if left_usd is null or left_usd >= 2 then return '{}'::jsonb; end if;
    update public.ilaw_settings set low_told_at = now() where id = 1 and low_told_at is null and telegram_chat <> '' returning telegram_chat into chat;
    return case when chat is null then '{}'::jsonb else jsonb_build_object('chat', chat, 'left', round(greatest(left_usd, 0), 2)) end;
end
$$;

revoke execute on function public.ilaw_gemini_left(), public.ilaw_admin_money(), public.ilaw_admin_money_add(text, numeric, numeric), public.ilaw_admin_money_remove(bigint), public.ilaw_low_claim() from public, anon, authenticated;
grant execute on function public.ilaw_admin_money(), public.ilaw_admin_money_add(text, numeric, numeric), public.ilaw_admin_money_remove(bigint) to authenticated;
grant execute on function public.ilaw_low_claim() to service_role;
