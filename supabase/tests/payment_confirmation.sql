-- Run after the migrations on a disposable database.
begin;

create function pg_temp.sign_in(p_user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user_id::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

create function pg_temp.expect_error(p_fragment text, p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception using errcode = 'P9999', message = 'No error from: ' || p_sql;
exception
  when sqlstate 'P9999' then raise;
  when others then
    if position(p_fragment in sqlerrm) = 0 then
      raise exception 'Expected "%", got "%" from: %', p_fragment, sqlerrm, p_sql;
    end if;
end;
$$;

create function pg_temp.shares(variadic p_values text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', p_values[i], 'share_cents', p_values[i + 1]::bigint))
  from generate_series(1, array_length(p_values, 1), 2) i;
$$;

create function pg_temp.balances(p_household_id uuid) returns jsonb language sql security definer as $$
  select jsonb_object_agg(member.name, coalesce(balance.amount_cents, 0))
  from public.members member
  left join public.open_ledger_balances(p_household_id) balance on balance.member_id = member.id
  where member.household_id = p_household_id;
$$;

create function pg_temp.queued(p_household_id uuid) returns text[] language sql security definer as $$
  select coalesce(array_agg(job.event_kind order by job.id), '{}')
  from public.telegram_outbox job join public.telegram_groups binding on binding.id = job.group_id
  where binding.household_id = p_household_id;
$$;

do $$
declare
  owner_user uuid := gen_random_uuid();
  second_user uuid := gen_random_uuid();
  third_user uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  code text;
  a uuid;
  b uuid;
  c uuid;
  expense uuid;
  pending uuid := gen_random_uuid();
  other uuid;
  run_id uuid;
  -- calculations.test.ts expects the same balances for the same records.
  before_confirmation jsonb := '{"Ada": 55000, "Berk": -30000, "Cem": -25000}';
  after_confirmation jsonb := '{"Ada": 45000, "Berk": -20000, "Cem": -25000}';
  pay_sql text := 'select public.record_debt_payment_atomic(%L, %L, %L, %L, %s, current_date, null)';
  confirm_sql text := 'select public.confirm_debt_payment(%L, %L)';
  reject_sql text := 'select public.reject_debt_payment(%L, %L)';
  set_sql text := 'select public.set_payment_confirmation(%L, %L)';
begin
  insert into auth.users (id, raw_app_meta_data)
  select id, '{"providers":["google"]}' from unnest(array[owner_user, second_user, third_user, stranger]) as account(id);
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Onay evi', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(second_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(third_user);
  c := (public.accept_household_invite(code, 'Cem') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(stranger);
  perform public.create_household('Başka ev', 'Mert');
  reset role;
  insert into public.telegram_groups (household_id, owner_id, chat_id, active) values (home_id, owner_user, '-100903', true);
  set local role authenticated;

  -- The setting starts turned off, and a payment by its sender counts at once.
  perform pg_temp.sign_in(owner_user);
  assert (select not payment_confirmation from public.households where id = home_id), 'The setting must start turned off';
  expense := public.create_expense_with_shares_atomic(home_id, a, 90000, 'Kira', 'Kira', current_date,
    pg_temp.shares(a::text, '30000', b::text, '30000', c::text, '30000'));
  perform pg_temp.sign_in(second_user);
  other := public.record_debt_payment_atomic(home_id, b, a, 100, current_date, null);
  assert (select status = 'confirmed' and confirmed_at is null from public.debt_payments where id = other);
  assert pg_temp.balances(home_id) ->> 'Berk' = '-29900';
  perform public.delete_debt_payment_atomic(home_id, other);

  -- Only the owner changes the setting.
  perform pg_temp.expect_error('Only the household owner', format(set_sql, home_id, true));
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('ousehold membership', format(set_sql, home_id, true));
  perform pg_temp.expect_error('permission denied', 'update public.households set payment_confirmation = true');
  perform pg_temp.sign_in(owner_user);
  perform public.set_payment_confirmation(home_id, true);

  -- A payment entered by its recipient counts at once, by anyone else it waits.
  other := public.record_debt_payment_atomic(home_id, c, a, 5000, current_date, null);
  assert (select status = 'confirmed' and confirmed_at is null from public.debt_payments where id = other);
  reset role;
  delete from public.telegram_outbox;
  set local role authenticated;
  perform pg_temp.sign_in(second_user);
  perform public.record_debt_payment_atomic(pending, home_id, b, a, 10000, current_date, null);
  perform public.record_debt_payment_atomic(pending, home_id, b, a, 10000, current_date, null);
  assert (select status = 'pending' and confirmed_at is null from public.debt_payments where id = pending);
  assert pg_temp.balances(home_id) = before_confirmation, 'A pending payment changed a balance';
  assert (select balance_cents = -30000 from public.list_my_households() where household_id = home_id),
    'A pending payment changed the household list';
  assert pg_temp.queued(home_id) = '{}', 'A pending payment reached Telegram';

  -- A third member's entry waits as well. The older signature follows the same rule.
  perform pg_temp.sign_in(third_user);
  other := public.record_debt_payment_atomic(home_id, b, a, 15000, current_date, null);
  assert (select status = 'pending' from public.debt_payments where id = other), 'An entry by a third member must wait';

  -- Pending amounts use up the debt of the sender and the credit of the recipient.
  perform pg_temp.expect_error('Pending payments already cover this debt', format(pay_sql, gen_random_uuid(), home_id, b, a, 5001));
  perform pg_temp.expect_error('Payment exceeds the open debt', format(pay_sql, gen_random_uuid(), home_id, b, a, 30001));
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('Pending payments already cover this debt', format(pay_sql, gen_random_uuid(), home_id, b, a, 5001));

  -- Neither the period nor the setting can change around a pending payment.
  perform pg_temp.expect_error('Pending payments must be answered first',
    format('select public.close_settlement_atomic(%L, array[%L]::uuid[])', home_id, expense));
  perform pg_temp.expect_error('Pending payments must be answered first', format(set_sql, home_id, false));
  reset role;
  perform pg_temp.expect_error('debt_payments_pending_is_open',
    format('with run as (insert into public.settlement_runs (household_id, created_by_user_id) values (%L, %L) returning id)
      update public.debt_payments set settlement_run_id = run.id from run where debt_payments.id = %L', home_id, owner_user, pending));
  set local role authenticated;

  -- Only the recipient answers.
  perform pg_temp.sign_in(second_user);
  perform pg_temp.expect_error('Only the recipient can answer', format(confirm_sql, home_id, pending));
  perform pg_temp.expect_error('Only the recipient can answer', format(reject_sql, home_id, pending));
  perform pg_temp.expect_error('permission denied', 'update public.debt_payments set status = ''confirmed''');
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('ousehold membership', format(confirm_sql, home_id, pending));
  perform pg_temp.expect_error('ousehold membership', format(reject_sql, home_id, pending));
  assert (select count(*) = 0 from public.debt_payments), 'Another household sees a payment';

  -- Rejecting removes the payment, keeps its trace and tells nobody else.
  perform pg_temp.sign_in(owner_user);
  perform public.reject_debt_payment(home_id, other);
  assert not exists (select 1 from public.debt_payments where id = other);
  assert (select before_values ->> 'status' = 'pending' and actor_name = 'Ada' from public.household_audit_log
    where record_id = other and action = 'delete'), 'The history lost a rejected payment';
  perform pg_temp.expect_error('Pending payment not found', format(reject_sql, home_id, other));
  assert pg_temp.queued(home_id) = '{}', 'A rejection reached Telegram';

  -- Any member can delete a pending payment.
  perform pg_temp.sign_in(third_user);
  other := public.record_debt_payment_atomic(home_id, b, a, 100, current_date, null);
  perform public.delete_debt_payment_atomic(home_id, other);
  assert pg_temp.queued(home_id) = '{}', 'Deleting a pending payment reached Telegram';

  -- Confirming counts the payment once, and only then tells the group.
  perform pg_temp.sign_in(owner_user);
  perform public.confirm_debt_payment(home_id, pending);
  perform public.confirm_debt_payment(home_id, pending);
  assert (select status = 'confirmed' and confirmed_at is not null from public.debt_payments where id = pending);
  assert pg_temp.balances(home_id) = after_confirmation;
  assert pg_temp.queued(home_id) = '{debt_payments}', 'A confirmation must be announced once';
  assert (select count(*) = 1 from public.household_audit_log
    where record_id = pending and action = 'update' and after_values ->> 'status' = 'confirmed');
  perform pg_temp.expect_error('Pending payment not found', format(reject_sql, home_id, pending));
  perform public.delete_debt_payment_atomic(home_id, pending);
  assert pg_temp.queued(home_id) = '{debt_payments,payment_deleted}', 'Deleting a counted payment must be announced';

  -- Neither side can leave or be removed while a payment waits, even with a zero balance.
  perform pg_temp.sign_in(second_user);
  perform public.record_debt_payment_atomic(pending, home_id, b, a, 30000, current_date, null);
  perform pg_temp.expect_error('Member has a pending payment', format('select public.leave_household(%L)', home_id));
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('Member has a pending payment', format('select public.remove_household_member(%L, %L)', home_id, b));
  perform public.delete_expense_atomic(home_id, expense);
  perform public.transfer_household_ownership(home_id, c);
  perform pg_temp.expect_error('Member has a pending payment', format('select public.leave_household(%L)', home_id));

  -- The debt is gone, but the money changed hands, so it can still be confirmed.
  perform public.confirm_debt_payment(home_id, pending);
  assert pg_temp.balances(home_id) = '{"Ada": -35000, "Berk": 30000, "Cem": 5000}';
  perform pg_temp.sign_in(third_user);
  perform public.set_payment_confirmation(home_id, false);
  perform public.set_payment_confirmation(home_id, true);
  run_id := public.close_settlement_atomic(home_id, '{}');
  assert (select count(*) = 2 from public.debt_payments where settlement_run_id = run_id);

  -- Someone who left cannot answer, so a payment to them counts at once.
  perform public.create_expense_with_shares_atomic(home_id, b, 1000, 'Market', 'Market', current_date, pg_temp.shares(c::text, '1000'));
  reset role;
  update public.members set active = false where id = b;
  set local role authenticated;
  other := public.record_debt_payment_atomic(home_id, c, b, 1000, current_date, null);
  assert (select status = 'confirmed' from public.debt_payments where id = other), 'Nobody could confirm this payment';
  assert pg_temp.balances(home_id) = '{"Ada": 0, "Berk": 0, "Cem": 0}';

  reset role;
  set local role anon;
  perform pg_temp.expect_error('permission denied', format(confirm_sql, home_id, pending));
  perform pg_temp.expect_error('permission denied', format(reject_sql, home_id, pending));
  perform pg_temp.expect_error('permission denied', format(set_sql, home_id, false));
  reset role;
end;
$$;

rollback;
