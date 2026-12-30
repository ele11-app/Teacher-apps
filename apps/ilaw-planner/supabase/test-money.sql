-- Tests for money.sql, run after test-credits.sql in the same database.
\set kim '''22222222-2222-2222-2222-222222222222'''
create or replace function pg_temp.as_user(sub text, mail text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('sub', sub, 'email', mail)::text, false); end $$;
create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, label; end $$;
update public.ai_calls set usd = 0; delete from public.gemini_money; update public.ilaw_settings set telegram_chat = '9', low_told_at = null;
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph');
do $$ begin perform public.ilaw_admin_money(); raise notice 'FAIL a teacher cannot see the money'; exception when others then raise notice 'PASS a teacher cannot see the money'; end $$;
do $$ begin perform public.ilaw_gemini_left(); raise notice 'FAIL a teacher cannot see the balance'; exception when others then raise notice 'PASS a teacher cannot see the balance'; end $$;
do $$ begin perform 1 from public.gemini_money; raise notice 'FAIL a teacher cannot read the table'; exception when others then raise notice 'PASS a teacher cannot read the table'; end $$;
select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select pg_temp.check('unknown before the first record', public.ilaw_admin_money() -> 'left_usd' = 'null'::jsonb);
select pg_temp.check('a reload is added', (public.ilaw_admin_money_add('reload', 5, 300) ->> 'left_usd')::numeric = 5);
select pg_temp.check('the real peso rate', (public.ilaw_admin_money() ->> 'rate')::numeric = 60);
reset role;
insert into public.ai_calls (teacher_id, route, ok, usd, at) values ('11111111-1111-1111-1111-111111111111', '/x', true, 3.5, now() + interval '1 second');
set role authenticated;
select pg_temp.check('use is taken off', (public.ilaw_admin_money() ->> 'left_usd')::numeric = 1.5);
select pg_temp.check('sales are the approved payments', (public.ilaw_admin_money() ->> 'sold_total')::int = (public.ilaw_admin_store() ->> 'sold_total')::int);
reset role; set role service_role;
select pg_temp.check('the low message goes once', public.ilaw_low_claim() ->> 'chat' = '9');
select pg_temp.check('and not twice', public.ilaw_low_claim() = '{}'::jsonb);
reset role;
update public.ai_calls set at = now() - interval '1 minute' where route = '/x';
set role authenticated;
select pg_temp.check('a balance starts the count again', (public.ilaw_admin_money_add('balance', 8.2, null) ->> 'left_usd')::numeric = 8.2);
select pg_temp.check('a reload after it is added', (public.ilaw_admin_money_add('reload', 5, 0) ->> 'left_usd')::numeric = 13.2);
reset role;
