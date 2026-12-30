-- Tests for the first-time bonuses, run after test-money.sql in the same database.
\set kim '''22222222-2222-2222-2222-222222222222'''
create or replace function pg_temp.as_user(sub text, mail text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('sub', sub, 'email', mail)::text, false); end $$;
create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, label; end $$;
create or replace function pg_temp.ana() returns void language sql as $$ select pg_temp.as_user('11111111-1111-1111-1111-111111111111', 'ana.cruz@deped.gov.ph') $$;
create or replace function pg_temp.kim() returns void language sql as $$ select pg_temp.as_user('22222222-2222-2222-2222-222222222222', 'kim.amor@deped.gov.ph') $$;
create or replace function pg_temp.b(p integer) returns integer language sql as $$ select (x ->> 'bonus')::int from jsonb_array_elements(public.ilaw_credit_state() -> 'packs') x where (x ->> 'pesos')::int = p $$;
delete from public.topups; update public.ilaw_settings set mode = 'on';
set role authenticated;
select pg_temp.kim();
select public.ilaw_admin_store_save('{"packs":[{"pesos":50,"credits":5,"bonus":5},{"pesos":100,"credits":12,"bonus":7},{"pesos":200,"credits":35,"bonus":10},{"pesos":500,"credits":90,"bonus":20}]}') is null as x \gset
select public.ilaw_admin_store_save('{"packs":[{"pesos":50,"credits":5},{"pesos":100,"credits":12},{"pesos":200,"credits":35},{"pesos":500,"credits":90}]}') is null as x \gset
select pg_temp.check('an older app does not erase the bonuses', (select string_agg(x ->> 'bonus', ',') from jsonb_array_elements(public.ilaw_admin_store() -> 'settings' -> 'packs') x) = '5,7,10,20');
do $$ begin perform public.ilaw_admin_store_save('{"packs":[{"pesos":50,"credits":5,"bonus":"-3"}]}'); raise notice 'FAIL a wrong bonus is refused'; exception when others then raise notice 'PASS a wrong bonus is refused'; end $$;
select pg_temp.ana();
select pg_temp.check('all four are offered', pg_temp.b(50) = 5 and pg_temp.b(100) = 7 and pg_temp.b(200) = 10 and pg_temp.b(500) = 20);
select (public.ilaw_credit_state() ->> 'credits')::int as c0 \gset
select public.ilaw_topup(50, '5000000000001') is null as x \gset
select pg_temp.check('reported: only that one is gone', pg_temp.b(50) = 0 and pg_temp.b(100) = 7 and pg_temp.b(200) = 10 and pg_temp.b(500) = 20);
select public.ilaw_topup(50, '5000000000002') is null as x \gset
select pg_temp.check('nothing is added before approval', (public.ilaw_credit_state() ->> 'credits')::int = :c0);
select pg_temp.kim();
select public.ilaw_admin_store_save('{"packs":[{"pesos":50,"credits":5,"bonus":1},{"pesos":100,"credits":12,"bonus":7},{"pesos":200,"credits":35,"bonus":10},{"pesos":500,"credits":90,"bonus":20}]}') is null as x \gset
select pg_temp.check('the admin sees the bonus', (public.ilaw_admin_store() -> 'pending' -> 0 ->> 'bonus')::int = 5 and (public.ilaw_admin_store() -> 'pending' -> 1 ->> 'bonus')::int = 0);
select public.ilaw_admin_topup((x ->> 'id')::bigint, true, '') is null as x from jsonb_array_elements(public.ilaw_admin_store() -> 'pending') x;
select pg_temp.ana();
select pg_temp.check('5 + the promised 5, then 5 without', (public.ilaw_credit_state() ->> 'credits')::int = :c0 + 15);
select pg_temp.check('the history says why', (select count(*) from jsonb_array_elements(public.ilaw_credit_state() -> 'log') l where l ->> 'note' = 'Bonus: your first ₱50 top-up' and (l ->> 'change')::int = 5) = 1);
select public.ilaw_topup(100, '5000000000003') is null as x \gset
select pg_temp.kim();
select public.ilaw_admin_topup((public.ilaw_admin_store() -> 'pending' -> 0 ->> 'id')::bigint, false, 'Not found') is null as x \gset
select pg_temp.ana();
select pg_temp.check('a rejected payment frees the bonus', pg_temp.b(100) = 7 and (public.ilaw_credit_state() ->> 'credits')::int = :c0 + 15);
select public.ilaw_topup(100, '5000000000003') is null as x \gset
select public.ilaw_topup_cancel((public.ilaw_credit_state() -> 'topups' -> 0 ->> 'id')::bigint) is null as x \gset
select pg_temp.check('so does a cancelled one', pg_temp.b(100) = 7);
do $$ begin perform public.ilaw_bonus('11111111-1111-1111-1111-111111111111', '{"pesos":1,"bonus":9}'); raise notice 'FAIL teachers cannot call the inner function'; exception when others then raise notice 'PASS teachers cannot call the inner function'; end $$;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444', 'st@gmail.com');
select pg_temp.check('other emails: no bonus', pg_temp.b(50) = 0 and pg_temp.b(500) = 0);
select public.ilaw_topup(500, '5000000000004') is null as x \gset
select pg_temp.kim();
select pg_temp.check('and none on the payment', (public.ilaw_admin_store() -> 'pending' -> 0 ->> 'bonus')::int = 0);
reset role;
