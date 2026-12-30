-- Tests for credits.sql, after test-stub.sql, setup.sql and test.sql on a plain PostgreSQL. Each check prints PASS or FAIL.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(sub text, mail text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', sub, 'email', mail)::text, false); end $$;
create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, label; end $$;
create or replace function pg_temp.fails(label text, q text) returns void language plpgsql as $$
begin
    execute q;
    raise notice 'FAIL %', label;
exception when others then raise notice 'PASS % (%)', label, sqlerrm; end $$;
grant execute on all functions in schema pg_temp to public;
\set ana '\'11111111-1111-1111-1111-111111111111\''
\set kim '\'22222222-2222-2222-2222-222222222222\''
update public.teachers set ai_enabled = true, daily_plan_limit = null where id = :ana;
delete from public.usage;

set role authenticated;
select pg_temp.as_user(:ana, 'ana.cruz@deped.gov.ph');
select pg_temp.check('off at first: nothing changes for teachers', (public.ilaw_credit_state() ->> 'active')::boolean = false);
select pg_temp.fails('cannot buy while off', $q$select public.ilaw_buy('p:abc', 'x', '[{"kind":"plan","session":1}]', 3)$q$);
select pg_temp.fails('teacher cannot open the store settings', $q$select public.ilaw_admin_store()$q$);
select pg_temp.fails('teacher cannot turn credits on', $q$select public.ilaw_admin_store_save('{"mode":"on"}')$q$);
select pg_temp.fails('teacher cannot add credits', $q$select public.ilaw_admin_credits('11111111-1111-1111-1111-111111111111', 100, 'x')$q$);
select pg_temp.fails('teacher cannot call the inside function', $q$select public.ilaw_credit_change('11111111-1111-1111-1111-111111111111', 100, 'admin', 'x', '')$q$);
select pg_temp.fails('teacher cannot act as the server (begin)', $q$select public.ilaw_ai_begin('11111111-1111-1111-1111-111111111111', '/api/ocr', '', 0)$q$);
select pg_temp.fails('teacher cannot act as the server (end)', $q$select public.ilaw_ai_end(1, true, 0, 0, 0, true)$q$);
select pg_temp.fails('teacher cannot read the tables', $q$select * from public.credit_log$q$);
select pg_temp.fails('teacher cannot change the balance', $q$update public.teachers set credits = 999$q$);

select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select pg_temp.check('admin tries it alone first', (public.ilaw_admin_store_save('{"mode":"admin","gcash_name":"KIM A.","gcash_number":"0917"}') #>> '{settings,mode}') = 'admin');
select pg_temp.check('admin has credits on', (public.ilaw_credit_state() ->> 'active')::boolean);
select pg_temp.as_user(:ana, 'ana.cruz@deped.gov.ph');
select pg_temp.check('teachers still off while the admin tests', (public.ilaw_credit_state() ->> 'active')::boolean = false);
select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select public.ilaw_admin_store_save('{"mode":"on"}');

select pg_temp.as_user(:ana, 'ana.cruz@deped.gov.ph');
select pg_temp.check('welcome credits', (public.ilaw_credit_state() ->> 'credits')::int = 7);
select pg_temp.check('welcome only once', (public.ilaw_credit_state() ->> 'credits')::int = 7);
select pg_temp.check('price: plan 3', (public.ilaw_quote('p:one', '[{"kind":"plan","session":1}]') ->> 'price')::int = 3);
select pg_temp.check('price: all three 7', (public.ilaw_quote('p:one', '[{"kind":"plan","session":1},{"kind":"ims","session":1},{"kind":"ppt","session":1}]') ->> 'price')::int = 7);
select pg_temp.check('price: plan and PowerPoint 6', (public.ilaw_quote('p:one', '[{"kind":"plan","session":1},{"kind":"ppt","session":1}]') ->> 'price')::int = 6);
select pg_temp.check('the same unit twice is priced once', (public.ilaw_quote('p:one', '[{"kind":"plan","session":1},{"kind":"plan","session":1}]') ->> 'price')::int = 3);
select pg_temp.check('not enough credits is refused', public.ilaw_buy('p:one', 'Two', '[{"kind":"plan","session":1},{"kind":"plan","session":2},{"kind":"plan","session":3}]', 9) ->> 'reason' = 'credits');
select pg_temp.check('a price other than the one shown is refused', public.ilaw_buy('p:one', 'One', '[{"kind":"plan","session":1}]', 1) ->> 'reason' = 'price');
select pg_temp.fails('unknown things are refused', $q$select public.ilaw_buy('p:one', 'x', '[{"kind":"car","session":1}]', 0)$q$);
select pg_temp.check('buys the set', (select (r ->> 'ok')::boolean and (r ->> 'credits')::int = 0 from (select public.ilaw_buy('p:one', 'Typhoons', '[{"kind":"plan","session":1},{"kind":"ims","session":1},{"kind":"ppt","session":1}]', 7) r) x));
select pg_temp.check('buying the same again is free', (select (r ->> 'ok')::boolean and (r ->> 'price')::int = 0 from (select public.ilaw_buy('p:one', 'Typhoons', '[{"kind":"plan","session":1}]', 0) r) x));
select pg_temp.check('counted as one plan today', (public.ilaw_my_account() ->> 'plans_today')::int = 1);
reset role;

set role service_role;
select pg_temp.check('server: paid part allowed', (public.ilaw_ai_begin(:ana, '/api/plan/session', 'p:one', 1) ->> 'ok')::boolean);
select pg_temp.check('server: another session is not', public.ilaw_ai_begin(:ana, '/api/plan/session', 'p:one', 2) ->> 'reason' = 'buy');
select pg_temp.check('server: another lesson is not', public.ilaw_ai_begin(:ana, '/api/plan/session', 'p:two', 1) ->> 'reason' = 'buy');
select pg_temp.check('server: someone without a purchase is not', public.ilaw_ai_begin(:kim, '/api/plan/session', 'p:one', 1) ->> 'reason' = 'buy');
select pg_temp.check('server: unknown route is not', public.ilaw_ai_begin(:ana, '/api/anything', 'p:one', 1) ->> 'reason' = 'route');
select pg_temp.check('server: reading a BoW is free', (public.ilaw_ai_begin(:kim, '/api/bow/parse', '', null) ->> 'ok')::boolean);
reset role;
select set_config('t.call', (select max(id)::text from public.ai_calls where teacher_id = :ana), false);
set role authenticated;
select pg_temp.fails('no return while the AI is working', $q$select public.ilaw_return('p:one')$q$);
reset role;
set role service_role;
select public.ilaw_ai_end(current_setting('t.call')::bigint, true, 9000, 3000, 0.036, true);
reset role;
set role authenticated;
select pg_temp.check('returns only what was not delivered (IMs 2 + PowerPoint 2)', (select (r ->> 'returned')::int = 4 and (r ->> 'credits')::int = 4 from (select public.ilaw_return('p:one') r) x));
select pg_temp.check('no second return', (public.ilaw_return('p:one') ->> 'returned')::int = 0);
reset role; set role service_role;
select pg_temp.check('a closed purchase makes nothing more', public.ilaw_ai_begin(:ana, '/api/plan/slides', 'p:one', 1) ->> 'reason' = 'buy');
reset role; set role authenticated;

select pg_temp.check('what was made keeps its free changes', (public.ilaw_quote('p:one', '[{"kind":"plan","session":1},{"kind":"plan","session":0}]') ->> 'price')::int = 0);
select pg_temp.check('what was returned costs again', (public.ilaw_quote('p:one', '[{"kind":"ims","session":1}]') ->> 'price')::int = 2);
reset role;
insert into public.ai_calls (teacher_id, job_id, route, kind, session, ok) select :ana, id, '/api/plan/session', 'plan', 1, true from public.credit_jobs, generate_series(1, 11) where lesson = 'p:one' and status = 'open';
set role authenticated;
select pg_temp.check('after many remakes a session has to be bought again', (public.ilaw_quote('p:one', '[{"kind":"plan","session":1}]') ->> 'price')::int = 3);
reset role; set role service_role;
select pg_temp.check('and the server agrees', public.ilaw_ai_begin(:ana, '/api/plan/session', 'p:one', 1) ->> 'reason' = 'buy');
select pg_temp.check('the final check still comes with it', (public.ilaw_ai_begin(:ana, '/api/plan/review', 'p:one', 1) ->> 'ok')::boolean);
select pg_temp.check('no AI pictures without a PowerPoint', public.ilaw_ai_begin(:ana, '/api/deck/art', '', null) ->> 'reason' = 'buy');
reset role; set role authenticated;

-- 24 hours later
select public.ilaw_buy('t:deck', 'Deck', '[{"kind":"ppt","session":0}]', 3);
reset role; set role service_role;
select pg_temp.check('one AI picture for one PowerPoint', (public.ilaw_ai_begin(:ana, '/api/deck/art', '', null) ->> 'ok')::boolean);
select pg_temp.check('not a second one', public.ilaw_ai_begin(:ana, '/api/deck/art', '', null) ->> 'reason' = 'buy');
reset role; set role authenticated;
select pg_temp.check('parts not made yet are listed', (public.ilaw_credit_state() #>> '{open,0,credits}')::int = 3);
reset role;
update public.credit_jobs set expires_at = now() - interval '1 hour' where lesson = 't:deck';
set role service_role;
select pg_temp.check('an old purchase makes nothing more', public.ilaw_ai_begin(:ana, '/api/deck/free', 't:deck', 0) ->> 'reason' = 'buy');
reset role; set role authenticated;
select pg_temp.check('its unused credits come back by themselves', (public.ilaw_credit_state() ->> 'credits')::int = 4);

-- drafting without making
select public.ilaw_buy('p:draft', 'Draft', '[{"kind":"plan","session":1}]', 3);
reset role;
insert into public.ai_calls (teacher_id, job_id, route, kind, ok) select :ana, id, '/api/plan/frame', 'plan', true from public.credit_jobs, generate_series(1, 4) where lesson = 'p:draft';
insert into public.ai_calls (teacher_id, job_id, route, kind, ok) select :ana, null, '/api/plan/frame', 'plan', true from generate_series(1, 6);
set role service_role;
select pg_temp.check('ten drafts a day without a plan, then no more', public.ilaw_ai_begin(:ana, '/api/plan/frame', 'p:draft', null) ->> 'reason' = 'unfinished');
reset role; set role authenticated;
select pg_temp.check('a draft alone gives all its credits back', (public.ilaw_return('p:draft') ->> 'returned')::int = 3);

-- top-ups
select pg_temp.check('payment reported', public.ilaw_topup(100, '1234 567 890 123') #>> '{topups,0,status}' = 'pending');
select pg_temp.fails('the same reference again is refused', $q$select public.ilaw_topup(100, '1234567890123')$q$);
select pg_temp.fails('a made-up pack is refused', $q$select public.ilaw_topup(1, '9999999999999')$q$);
select pg_temp.fails('a short reference is refused', $q$select public.ilaw_topup(100, '123')$q$);
select pg_temp.check('nothing added before approval', (public.ilaw_credit_state() ->> 'credits')::int = 4);
select pg_temp.fails('teacher cannot see whom to tell', $q$select public.ilaw_tell_claim()$q$);
select pg_temp.fails('teacher cannot redirect the messages', $q$select public.ilaw_telegram_set('999')$q$);
reset role; set role service_role;
select pg_temp.check('no Telegram yet: nothing is marked as told', jsonb_array_length(public.ilaw_tell_claim() -> 'payments') = 0);
select public.ilaw_telegram_set('555');
select pg_temp.check('the payment is told', public.ilaw_tell_claim() #>> '{payments,0,reference}' = '1234567890123');
select pg_temp.check('only once', jsonb_array_length(public.ilaw_tell_claim() -> 'payments') = 0);
select pg_temp.check('who is admin', public.ilaw_server_admin(:kim) and not public.ilaw_server_admin(:ana));
reset role; set role authenticated;
select pg_temp.fails('teacher cannot approve', $q$select public.ilaw_admin_topup(1, true, '')$q$);
select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select pg_temp.fails('the reference is used up for everyone', $q$select public.ilaw_topup(100, '1234567890123')$q$);
select set_config('t.top', public.ilaw_admin_store() #>> '{pending,0,id}', false);
select pg_temp.check('admin approves', (public.ilaw_admin_topup(current_setting('t.top')::bigint, true, '') ->> 'sold_total')::int = 100);
select pg_temp.fails('approving twice is refused', format('select public.ilaw_admin_topup(%s, true, %L)', current_setting('t.top'), ''));
select pg_temp.check('admin takes credits with a reason', public.ilaw_admin_credits(:ana, -4, 'Correction') = 10);
select pg_temp.fails('a balance never goes below zero', $q$select public.ilaw_admin_credits('11111111-1111-1111-1111-111111111111', -50, 'x')$q$);
select pg_temp.fails('a reason is needed', $q$select public.ilaw_admin_credits('11111111-1111-1111-1111-111111111111', 5, ' ')$q$);
select pg_temp.fails('only pictures as QR', $q$select public.ilaw_admin_store_save('{"gcash_qr":"javascript:alert(1)"}')$q$);
select public.ilaw_admin_update(:ana, '{"assigned_key":"AIzaSyTEST"}');
select pg_temp.check('admin takes all given keys back', public.ilaw_admin_clear_keys() = 1);
select pg_temp.check('AI cost is counted', (public.ilaw_admin_store() ->> 'ai_month_usd')::numeric = 0.036);
select public.ilaw_admin_store_save('{"monthly_usd":0.03,"free_reads":1}');
reset role; set role service_role;
select pg_temp.check('the monthly budget stops the AI', public.ilaw_ai_begin(:ana, '/api/bow/parse', '', null) ->> 'reason' = 'budget');
reset role; set role authenticated;
select public.ilaw_admin_store_save('{"monthly_usd":""}');
reset role; set role service_role;
select pg_temp.check('first free read today', (public.ilaw_ai_begin(:ana, '/api/bow/parse', '', null) ->> 'ok')::boolean);
select pg_temp.check('then the daily free limit', public.ilaw_ai_begin(:ana, '/api/bow/parse', '', null) ->> 'reason' = 'free_limit');
reset role;
select pg_temp.check('every balance equals its history', not exists (select 1 from public.teachers t where t.credits <> coalesce((select sum(change) from public.credit_log l where l.teacher_id = t.id), 0)));
set role authenticated;
select public.ilaw_admin_store_save('{"free_reads":60}');
select public.ilaw_admin_update(:ana, '{"ai_enabled":false}');
select pg_temp.as_user(:ana, 'ana.cruz@deped.gov.ph');
select pg_temp.check('a paused teacher cannot buy', public.ilaw_buy('p:z', 'x', '[{"kind":"plan","session":1}]', 3) ->> 'reason' = 'paused');
reset role;
set role anon;
select pg_temp.fails('not signed in: refused', $q$select public.ilaw_credit_state()$q$);
reset role;

-- other emails and account types
insert into auth.users values ('33333333-3333-3333-3333-333333333333', 'stu@gmail.com'), ('44444444-4444-4444-4444-444444444444', 'st@gmail.com') on conflict do nothing;
select pg_temp.check('closed at first: other emails get no code', public.ilaw_deped_only('{"user":{"email":"stu@gmail.com"}}') -> 'error' is not null);
set role authenticated;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333', 'stu@gmail.com');
select pg_temp.fails('closed: no account with another email', $q$select public.ilaw_save_profile('{"full_name":"Stu","role":"student","adult":true}')$q$);
select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select public.ilaw_admin_store_save('{"open_signup":true}');
reset role; set role supabase_auth_admin;
select pg_temp.check('open: other emails get a code', public.ilaw_deped_only('{"user":{"email":"stu@gmail.com"}}') = '{}'::jsonb);
reset role; set role anon;
select pg_temp.check('the sign-up screen may ask if it is open', public.ilaw_signup_open());
reset role; set role authenticated;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333', 'stu@gmail.com');
select pg_temp.fails('18 or older must be confirmed', $q$select public.ilaw_save_profile('{"full_name":"Stu","role":"student"}')$q$);
select pg_temp.check('a student account', public.ilaw_save_profile('{"full_name":"Stu","role":"student","adult":true,"consent":true}') -> 'kinds' = '["ppt"]');
select pg_temp.check('a student cannot turn into a teacher', public.ilaw_save_profile('{"full_name":"Stu","role":"teacher"}') ->> 'role' = 'student');
select pg_temp.fails('nor with the admin function', $q$select public.ilaw_admin_role('33333333-3333-3333-3333-333333333333', 'teacher')$q$);
select pg_temp.check('no free credits for other emails', (public.ilaw_credit_state() ->> 'credits')::int = 0);
select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select public.ilaw_admin_credits('33333333-3333-3333-3333-333333333333', 10, 'Paid');
select pg_temp.as_user('33333333-3333-3333-3333-333333333333', 'stu@gmail.com');
select pg_temp.check('a student cannot buy a lesson plan', public.ilaw_buy('p:s', 'x', '[{"kind":"plan","session":1}]', 3) ->> 'reason' = 'role');
select pg_temp.check('a student can buy a PowerPoint', (public.ilaw_buy('t:s', 'x', '[{"kind":"ppt","session":0}]', 3) ->> 'ok')::boolean);
select pg_temp.as_user('44444444-4444-4444-4444-444444444444', 'st@gmail.com');
select pg_temp.check('a student teacher may use everything', public.ilaw_save_profile('{"full_name":"St","role":"student_teacher","adult":true}') -> 'kinds' = 'null'::jsonb);
select pg_temp.as_user(:kim, 'kim.amor@deped.gov.ph');
select public.ilaw_admin_credits('44444444-4444-4444-4444-444444444444', 10, 'Paid');
select pg_temp.as_user('44444444-4444-4444-4444-444444444444', 'st@gmail.com');
select pg_temp.check('a group activity costs 2', (public.ilaw_buy('g:a', 'x', '[{"kind":"act","session":1}]', 2) ->> 'credits')::int = 8);
reset role; set role service_role;
select pg_temp.check('and can be made', (public.ilaw_ai_begin('44444444-4444-4444-4444-444444444444', '/api/plan/activity', 'g:a', 1) ->> 'ok')::boolean);
select pg_temp.check('only the session bought', public.ilaw_ai_begin('44444444-4444-4444-4444-444444444444', '/api/plan/activity', 'g:a', 2) ->> 'reason' = 'buy');
reset role; set role authenticated;
select pg_temp.as_user(:ana, 'ana.cruz@deped.gov.ph');
select pg_temp.check('DepEd accounts are teachers, and saving the old way still works', public.ilaw_save_profile('{"full_name":"Ana Cruz","school":"X"}') ->> 'role' = 'teacher');
reset role;
