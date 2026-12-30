-- First-time top-up bonuses, for a database that already has credits.sql (the same code is in credits.sql).
-- Adds one column and replaces six functions; no balance, payment or setting is changed. Safe to run again.
begin;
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
commit;
select 'Bonuses are ready' as result;
