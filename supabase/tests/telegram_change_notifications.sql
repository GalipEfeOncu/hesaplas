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

do $$
declare
  owner_user uuid := gen_random_uuid();
  member_user uuid := gen_random_uuid();
  home jsonb;
  code text;
  home_id uuid;
  a uuid;
  b uuid;
  expense uuid;
  payment uuid;
  binding uuid;
  job record;
  message jsonb;
  again uuid;
begin
  insert into auth.users (id, raw_app_meta_data) values
    (owner_user, '{"providers":["google"]}'), (member_user, '{"providers":["google"]}');
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Bildirim evi', 'Ada');
  code := public.create_household_invite((home ->> 'household_id')::uuid) ->> 'code';
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  perform pg_temp.sign_in(member_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  reset role;
  insert into public.telegram_groups (household_id, owner_id, chat_id, active)
  values (home_id, owner_user, '-100902', true) returning id into binding;
  set local role authenticated;

  expense := public.create_expense_with_shares_atomic(home_id, a, 1000, 'Market', 'Gıda', date '2026-12-20', pg_temp.shares(a::text, '500', b::text, '500'));
  set constraints all immediate;
  set constraints all deferred;
  reset role;
  delete from public.telegram_outbox where group_id = binding;
  set local role authenticated;

  -- Saving the same values is not an edit.
  perform public.update_expense_with_shares_atomic(home_id, expense, a, 1000, ' Market ', 'Gıda', date '2026-12-20', pg_temp.shares(b::text, '500', a::text, '500'));
  reset role;
  assert not exists (select from public.telegram_outbox where group_id = binding), 'An unchanged save was announced';
  set local role authenticated;

  -- One edit is one message, even when it touches several rows. A second edit gets its own.
  perform public.update_expense_with_shares_atomic(home_id, expense, b, 1200, 'Pazar', 'Gıda', date '2026-12-20', pg_temp.shares(a::text, '700', b::text, '500'));
  perform public.update_expense_with_shares_atomic(home_id, expense, b, 1200, 'Pazar', 'Gıda', date '2026-12-20', pg_temp.shares(a::text, '600', b::text, '600'));
  reset role;
  assert (select count(*) = 2 from public.telegram_outbox where group_id = binding and event_kind = 'expense_updated');
  select expense_details into message from public.telegram_outbox where group_id = binding order by id limit 1;
  assert message @> '{"actor":"Berk","amount":1200,"description":"Pazar","payer":"Berk","date":"2026-12-20",
    "shares":[{"name":"Ada","amount":700},{"name":"Berk","amount":500}],
    "previous":{"amount":1000,"description":"Market","payer":"Ada","shares":[{"name":"Ada","amount":500}]}}', message::text;

  -- A deleted expense can be saved and deleted again with its ID while the queue still holds the first messages.
  set local role authenticated;
  again := gen_random_uuid();
  for round in 1..2 loop
    perform public.create_expense_with_shares_atomic(again, home_id, a, 100, 'Tekrar', 'Genel', date '2026-12-20', pg_temp.shares(a::text, '100'));
    perform public.delete_expense_atomic(home_id, again);
  end loop;
  set constraints all immediate;
  set constraints all deferred;
  reset role;
  assert (select count(*) = 2 from public.telegram_outbox where event_id = again and event_kind = 'expense_deleted');
  delete from public.telegram_outbox where event_id = again;

  -- The deployed worker never receives a kind it cannot word.
  assert not exists (select from public.claim_telegram_delivery());
  select * into strict job from public.claim_telegram_message();
  assert job.kind = 'expense_updated' and job.chat_id = '-100902' and job.details = message;
  delete from public.telegram_outbox where group_id = binding;
  set local role authenticated;

  payment := public.record_debt_payment_atomic(home_id, a, b, 100, date '2026-12-21', 'Elden');
  perform public.delete_debt_payment_atomic(home_id, payment);
  reset role;
  select expense_details into strict message from public.telegram_outbox where group_id = binding and event_kind = 'payment_deleted' and event_id = payment;
  assert message = '{"actor":"Berk","amount":100,"date":"2026-12-21","description":"Elden","from":"Ada","to":"Berk"}', message::text;
  delete from public.telegram_outbox where group_id = binding;
  set local role authenticated;

  -- Closing a period announces the period, not its records.
  perform public.close_settlement_atomic(home_id, array[expense]);
  reset role;
  assert (select array_agg(event_kind) = array['settlement_runs'] from public.telegram_outbox where group_id = binding);
  delete from public.telegram_outbox where group_id = binding;
  set local role authenticated;

  expense := public.create_expense_with_shares_atomic(home_id, a, 300, 'Fırın', 'Gıda', date '2026-12-22', pg_temp.shares(a::text, '100', b::text, '200'));
  set constraints all immediate;
  set constraints all deferred;
  delete from public.expenses where id = expense;
  reset role;
  select expense_details into strict message from public.telegram_outbox where group_id = binding and event_kind = 'expense_deleted' and event_id = expense;
  assert message @> '{"actor":"Berk","amount":300,"description":"Fırın","payer":"Ada","shares":[{"name":"Ada"},{"name":"Berk"}]}', message::text;

  -- Rows queued before this migration keep their format and reach both workers.
  delete from public.telegram_outbox where group_id = binding;
  insert into public.telegram_outbox (group_id, event_kind, event_id, expense_details)
  values (binding, 'expenses', gen_random_uuid(), '{"creator":"Ada","payer":null,"amount":100,"description":"Eski","category":"Genel"}'),
         (binding, 'debt_payments', gen_random_uuid(), null);
  select * into strict job from public.claim_telegram_delivery();
  assert job.kind = 'expenses' and job.details ->> 'description' = 'Eski';
  select * into strict job from public.claim_telegram_message();
  assert job.kind = 'debt_payments' and job.details is null;

  -- Nothing is queued without an active link, or while an administrator deletes the household.
  delete from public.telegram_outbox where group_id = binding;
  update public.telegram_groups set active = false where id = binding;
  set local role authenticated;
  expense := public.create_expense_with_shares_atomic(home_id, a, 300, 'Sessiz', 'Gıda', current_date, pg_temp.shares(a::text, '300'));
  perform public.update_expense_with_shares_atomic(home_id, expense, a, 400, 'Sessiz', 'Gıda', current_date, pg_temp.shares(a::text, '400'));
  set constraints all immediate;
  set constraints all deferred;
  reset role;
  assert not exists (select from public.telegram_outbox where group_id = binding);
  update public.telegram_groups set active = true where id = binding;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  delete from public.expenses where id = expense;
  assert not exists (select from public.telegram_outbox where group_id = binding);

  assert not has_function_privilege('authenticated', 'public.claim_telegram_message()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.claim_telegram_message()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.queue_telegram_change(uuid,text,uuid,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.telegram_expense_snapshot(uuid)', 'EXECUTE')
    and has_function_privilege('service_role', 'public.claim_telegram_message()', 'EXECUTE');
end;
$$;
rollback;
