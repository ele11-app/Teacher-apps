-- Tests for setup.sql on a plain PostgreSQL (with test-stub.sql). Each check prints PASS or FAIL.
\set ON_ERROR_STOP 1
insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph'),
    ('22222222-2222-2222-2222-222222222222', 'kim.amor@deped.gov.ph') on conflict do nothing;

create or replace function pg_temp.as_user(sub text, mail text) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claims', json_build_object('sub', sub, 'email', mail)::text, false);
end $$;
create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, label; end $$;

-- the DepEd-only hook
select pg_temp.check('hook lets DepEd emails in', public.ilaw_deped_only('{"user":{"email":"Ana.Cruz@DepEd.gov.ph"}}') = '{}'::jsonb);
select pg_temp.check('hook refuses other emails', public.ilaw_deped_only('{"user":{"email":"ana@gmail.com"}}') -> 'error' ->> 'http_code' = '403');

set role authenticated;

-- a teacher signs up
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph');
select pg_temp.check('before saving: no account yet', (public.ilaw_my_account() ->> 'exists')::boolean = false);
select pg_temp.check('profile saved', (public.ilaw_save_profile('{"full_name":"Ana Cruz","school":"Bal-os NHS","division":"Negros Occidental","region":"Region VI","position":"Teacher I","grades":"Grade 8","subjects":"Science","consent":true}') ->> 'full_name') = 'Ana Cruz');
select pg_temp.check('consent kept', (public.ilaw_my_account() ->> 'consent')::boolean);
select pg_temp.check('teacher is not admin', not (public.ilaw_my_account() ->> 'is_admin')::boolean);
select pg_temp.check('teacher cannot read the table', (select count(*) from (select 1) x where has_table_privilege('authenticated', 'public.teachers', 'select')) = 0);
do $$ begin perform public.ilaw_admin_teachers(); raise notice 'FAIL teacher opened the admin list';
exception when others then raise notice 'PASS teacher cannot open the admin list (%)', sqlerrm; end $$;

-- plans and counts
select pg_temp.check('first plan allowed', (public.ilaw_start_plan() ->> 'allowed')::boolean);
select public.ilaw_log_usage(3, 1, 40);
select public.ilaw_log_usage(2, 0, 25);
select pg_temp.check('plans today = 1', (public.ilaw_my_account() ->> 'plans_today')::int = 1);

-- the admin
select pg_temp.as_user('22222222-2222-2222-2222-222222222222', 'kim.amor@deped.gov.ph');
select public.ilaw_save_profile('{"full_name":"Kim A. Amor","consent":true}');
select pg_temp.check('admin is admin', (public.ilaw_my_account() ->> 'is_admin')::boolean);
select pg_temp.check('overview counts 2 teachers, 1 plan, 65 requests',
    (select (o ->> 'teachers')::int = 2 and (o ->> 'plans_total')::int = 1 and (o ->> 'requests_total')::int = 65 and (o ->> 'sessions_total')::int = 5
     from (select public.ilaw_admin_overview() o) x));
select pg_temp.check('list has Ana with her counts',
    exists (select 1 from jsonb_array_elements(public.ilaw_admin_teachers()) t
        where t ->> 'email' = 'ana.cruz@deped.gov.ph' and (t ->> 'plans')::int = 1 and (t ->> 'sessions')::int = 5 and t ->> 'school' = 'Bal-os NHS'));
select pg_temp.check('admin sets a limit of 2 and gives a key',
    (public.ilaw_admin_update('11111111-1111-1111-1111-111111111111', '{"daily_plan_limit":2,"assigned_key":"AIzaSyTESTKEY1234"}') ->> 'key_hint') = '…1234');
select pg_temp.check('daily chart has 14 days', jsonb_array_length(public.ilaw_admin_daily(null, 14)) = 14);

-- back to the teacher: the limit and the key
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph');
select pg_temp.check('second plan allowed and gets the key', (select (r ->> 'allowed')::boolean and r ->> 'assigned_key' = 'AIzaSyTESTKEY1234' from (select public.ilaw_start_plan() r) x));
select pg_temp.check('third plan stopped by the limit', (select r ->> 'reason' = 'limit' from (select public.ilaw_start_plan() r) x));

-- AI models the admin allows
select pg_temp.as_user('22222222-2222-2222-2222-222222222222', 'kim.amor@deped.gov.ph');
select pg_temp.check('admin sets the models a teacher may choose',
    (public.ilaw_admin_update('11111111-1111-1111-1111-111111111111', '{"allowed_models":"gemini-3.8-flash,gemini-4-hydrogen"}') ->> 'allowed_models') = 'gemini-3.8-flash,gemini-4-hydrogen');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph');
select pg_temp.check('teacher sees the allowed models', public.ilaw_my_account() ->> 'allowed_models' = 'gemini-3.8-flash,gemini-4-hydrogen');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222', 'kim.amor@deped.gov.ph');
select pg_temp.check('empty allowed models = the app default',
    (public.ilaw_admin_update('11111111-1111-1111-1111-111111111111', '{"allowed_models":""}') -> 'allowed_models') = 'null'::jsonb);

-- paused
select pg_temp.as_user('22222222-2222-2222-2222-222222222222', 'kim.amor@deped.gov.ph');
select public.ilaw_admin_update('11111111-1111-1111-1111-111111111111', '{"ai_enabled":false,"daily_plan_limit":null,"assigned_key":""}');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph');
select pg_temp.check('paused teacher cannot start a plan', (select r ->> 'reason' = 'paused' from (select public.ilaw_start_plan() r) x));
select pg_temp.check('removed key is gone', (public.ilaw_my_account() -> 'assigned_key') = 'null'::jsonb);

-- someone not signed in
select set_config('request.jwt.claims', '', false);
reset role;
set role anon;
do $$ begin perform public.ilaw_my_account(); raise notice 'FAIL anon reached an account';
exception when others then raise notice 'PASS not signed in: refused (%)', sqlerrm; end $$;
reset role;
