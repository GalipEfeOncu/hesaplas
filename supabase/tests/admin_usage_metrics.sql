-- Run against a disposable local Supabase database after all migrations.
-- Fixtures are rolled back.
\set ON_ERROR_STOP on
begin;

create temp table usage_result (created_month date, households integer, second_member integer, three_expenses integer);
grant all on usage_result to service_role;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_friend uuid := gen_random_uuid();
  v_deleted uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data)
  select account.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'qa-usage-' || account.id || '@example.invalid', '{"providers":["google"]}'::jsonb
  from unnest(array[v_owner, v_admin, v_friend]) account(id);

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('test.usage_admin', v_admin::text, true);

  insert into public.households (id, name, owner_user_id, join_code_hash, created_at) values
    -- 31 December 22:30 UTC is already January in Istanbul.
    ('00000000-0000-4000-8000-0000000000a1', 'QA January', v_owner, 'qa-usage-1', '2019-12-31 22:30+00'),
    ('00000000-0000-4000-8000-0000000000a2', 'QA January alone', v_owner, 'qa-usage-2', '2020-01-10 12:00+00'),
    -- 31 December 20:30 UTC is still December in Istanbul.
    ('00000000-0000-4000-8000-0000000000a3', 'QA December', v_owner, 'qa-usage-3', '2019-12-31 20:30+00'),
    ('00000000-0000-4000-8000-0000000000a4', 'QA admin test', v_admin, 'qa-usage-4', '2020-01-05 12:00+00'),
    ('00000000-0000-4000-8000-0000000000a5', 'QA first week open', v_owner, 'qa-usage-5', now() - interval '7 days' + interval '1 minute'),
    ('00000000-0000-4000-8000-0000000000a6', 'QA first week over', v_owner, 'qa-usage-6', now() - interval '7 days');

  insert into public.members (household_id, user_id, name, role)
  select household.id, household.owner_user_id, 'QA Owner', 'owner'
  from public.households household where household.join_code_hash like 'qa-usage-%'
  on conflict (household_id, user_id) do nothing;

  -- The second member left later, which must not lower the ratio.
  insert into public.members (household_id, user_id, name, active)
  values ('00000000-0000-4000-8000-0000000000a1', v_friend, 'QA Friend', false),
    ('00000000-0000-4000-8000-0000000000a4', v_friend, 'QA Friend', true);

  -- The owner of a2 deleted the account, so the household has no owner.
  update public.households set owner_user_id = null where id = '00000000-0000-4000-8000-0000000000a2';

  -- a1: third expense just inside the week. a2: third exactly at its end.
  insert into public.expenses (household_id, payer_member_id, amount_cents, description, created_by_user_id, created_at)
  select member.household_id, member.id, 100, 'QA expense', v_owner, entry.created_at
  from (values
    ('00000000-0000-4000-8000-0000000000a1'::uuid, '2020-01-01 10:00+00'::timestamptz),
    ('00000000-0000-4000-8000-0000000000a1', '2020-01-02 10:00+00'),
    ('00000000-0000-4000-8000-0000000000a1', '2020-01-07 22:29:59+00'),
    ('00000000-0000-4000-8000-0000000000a2', '2020-01-10 13:00+00'),
    ('00000000-0000-4000-8000-0000000000a2', '2020-01-11 13:00+00'),
    ('00000000-0000-4000-8000-0000000000a2', '2020-01-17 12:00+00'),
    ('00000000-0000-4000-8000-0000000000a3', '2020-01-01 13:00+00'),
    ('00000000-0000-4000-8000-0000000000a3', '2020-01-02 13:00+00'),
    ('00000000-0000-4000-8000-0000000000a3', '2020-01-03 13:00+00')
  ) entry(household_id, created_at)
  join public.members member on member.household_id = entry.household_id and member.role = 'owner';

  -- The audit trigger stamps the real clock, so these fixture entries fall
  -- outside the first week. Move one deleted expense's entry into it.
  select id into v_deleted from public.expenses
  where household_id = '00000000-0000-4000-8000-0000000000a3' order by created_at limit 1;
  delete from public.expenses where id = v_deleted;
  if not exists (
    select 1 from public.household_audit_log
    where record_id = v_deleted and entity = 'expenses' and action = 'insert'
  ) then
    raise exception 'the audit log no longer records new expenses';
  end if;
  update public.household_audit_log set occurred_at = '2020-01-01 13:00+00'
  where record_id = v_deleted and entity = 'expenses' and action = 'insert';
end;
$$;

set local role anon;
do $$
begin
  perform * from public.admin_usage_metrics('{}');
  raise exception 'anon can read the usage metrics';
exception when insufficient_privilege then null;
end;
$$;

set local role authenticated;
do $$
begin
  perform * from public.admin_usage_metrics('{}');
  raise exception 'authenticated can read the usage metrics';
exception when insufficient_privilege then null;
end;
$$;

set local role service_role;
insert into usage_result
select * from public.admin_usage_metrics(array[current_setting('test.usage_admin')::uuid]);
reset role;

do $$
declare
  v_month date := date_trunc('month', (now() - interval '7 days') at time zone 'Europe/Istanbul')::date;
begin
  if (select (households, second_member, three_expenses) from usage_result where created_month = '2020-01-01')
    is distinct from (2, 1, 1) then
    raise exception 'January counts are wrong: %', (select result from usage_result result where created_month = '2020-01-01');
  end if;
  if (select (households, second_member, three_expenses) from usage_result where created_month = '2019-12-01')
    is distinct from (1, 0, 1) then
    raise exception 'December must count the deleted expense: %', (select result from usage_result result where created_month = '2019-12-01');
  end if;
  if (select (households, second_member, three_expenses) from usage_result where created_month = v_month)
    is distinct from (1, 0, 0) then
    raise exception 'only the household whose first week is over must count: %', (select result from usage_result result where created_month = v_month);
  end if;
  if (select count(*) from usage_result) <> 3 then
    raise exception 'unexpected months in the usage metrics';
  end if;

  -- Without an exclusion list every completed household counts.
  if (select household_count from public.admin_usage_metrics(null) where created_month = '2020-01-01') <> 3 then
    raise exception 'an empty exclusion list must not hide households';
  end if;
end;
$$;

rollback;
