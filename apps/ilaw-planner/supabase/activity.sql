-- Admin page "Generations": what each teacher made, what it cost, what they paid. Run after credits.sql, bonus.sql and
-- money.sql. Adds one function that only reads; safe to run again.
create or replace function public.ilaw_admin_activity(p_period text, p_teacher uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
    from_at timestamptz := coalesce((select money_from from public.ilaw_settings where id = 1), '-infinity');
    day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
    month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
    since timestamptz;
begin
    perform public.ilaw_need_admin();
    since := greatest(from_at, case p_period when 'today' then day_start when 'month' then month_start else from_at end);
    return jsonb_build_object(
        'since', since,
        'rate', (select sum(pesos) / nullif(sum(usd), 0) from public.gemini_money where kind = 'reload' and pesos > 0),
        'users', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.last_at desc nulls last, x.full_name) from (
            select t.id, t.full_name, t.email, t.school, t.role, t.credits as left,
                coalesce(p.paid, 0) as paid, coalesce(c.usd, 0) as usd, coalesce(l.used, 0) as used,
                coalesce(u.plans, 0) as plans, coalesce(u.plan, 0) as plan, coalesce(u.ppt, 0) as ppt, coalesce(u.ims, 0) as ims, coalesce(u.act, 0) as act,
                c.last_at, coalesce(c.running, 0) as running,
                -- what one of this teacher's credits was sold for, bonuses included (null: never paid)
                (select sum(q.pesos)::numeric / nullif(sum(q.credits + q.bonus), 0) from public.topups q where q.teacher_id = t.id and q.status = 'approved') as credit_pesos
            from public.teachers t
            left join (select teacher_id, sum(pesos) as paid from public.topups where status = 'approved' and decided_at >= since group by 1) p on p.teacher_id = t.id
            left join (select teacher_id, sum(usd) as usd, max(at) as last_at, count(*) filter (where ok is null and at > now() - interval '10 minutes') as running from public.ai_calls where at >= since group by 1) c on c.teacher_id = t.id
            left join (select teacher_id, -sum(change) as used from public.credit_log where kind in ('spend', 'return') and at >= since group by 1) l on l.teacher_id = t.id
            left join (select j.teacher_id, count(distinct j.id) filter (where k.kind = 'plan') as plans, count(*) filter (where k.kind = 'plan') as plan, count(*) filter (where k.kind = 'ppt') as ppt,
                    count(*) filter (where k.kind = 'ims') as ims, count(*) filter (where k.kind = 'act') as act
                from public.credit_units k join public.credit_jobs j on j.id = k.job_id where k.done and j.created_at >= since group by 1) u on u.teacher_id = t.id) x), '[]'::jsonb),
        'jobs', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc) from (
            select j.id, j.teacher_id, t.full_name, t.email, j.label, j.created_at, j.status,
                (select jsonb_agg(jsonb_build_object('kind', k.kind, 'session', k.session, 'credits', k.credits, 'done', k.done) order by k.kind, k.session) from public.credit_units k where k.job_id = j.id) as parts,
                (select coalesce(jsonb_object_agg(g.what, g.usd), '{}'::jsonb) from (
                    select case when c.route = '/api/plan/review' then 'check' when c.route = '/api/deck/art' then 'ppt' else coalesce(c.kind, 'other') end as what, sum(c.usd) as usd
                    from public.ai_calls c where c.job_id = j.id group by 1) g) as costs,
                (select count(*) from public.ai_calls c where c.job_id = j.id and c.ok is null and c.at > now() - interval '10 minutes') as running,
                (select count(*) from public.ai_calls c where c.job_id = j.id and c.ok = false) as failed,
                (select max(c.at) from public.ai_calls c where c.job_id = j.id) as last_at
            from public.credit_jobs j join public.teachers t on t.id = j.teacher_id
            where j.created_at >= since and (p_teacher is null or j.teacher_id = p_teacher)
            order by j.created_at desc limit 60) x), '[]'::jsonb));
end
$$;
revoke execute on function public.ilaw_admin_activity(text, uuid) from public, anon, authenticated;
grant execute on function public.ilaw_admin_activity(text, uuid) to authenticated;
select 'Generations page is ready' as result;
