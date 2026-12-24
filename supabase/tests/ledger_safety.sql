-- Inactive members in open records, repeated saves and payment deletion.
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
  third_user uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  home jsonb;
  code text;
  other jsonb;
  third_expense uuid;
  home_id uuid;
  a uuid;
  b uuid;
  c uuid;
  first_expense uuid := gen_random_uuid();
  second_expense uuid;
  payment uuid := gen_random_uuid();
  run_id uuid;
  audit_rows bigint;
  create_sql text := 'select public.create_expense_with_shares_atomic(%L, %L, %L, %s, %L, %L, current_date, %L)';
  update_sql text := 'select public.update_expense_with_shares_atomic(%L, %L, %L, 100, %L, %L, current_date, %L)';
  payment_sql text := 'select public.record_debt_payment_atomic(%L, %L, %L, %L, %s, current_date, null)';
  delete_sql text := 'select public.delete_debt_payment_atomic(%L, %L)';
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select id, '{"providers":["google"]}', '{}' from unnest(array[owner_user, member_user, third_user, stranger]) as account(id);
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Defter evi', 'Ada');
  code := public.create_household_invite((home ->> 'household_id')::uuid) ->> 'code';
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  perform pg_temp.sign_in(member_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(third_user);
  c := (public.accept_household_invite(code, 'Cem') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(stranger);
  other := public.create_household('Başka ev', 'Mert');
  reset role;
  insert into public.telegram_groups (household_id, owner_id, chat_id, active) values (home_id, owner_user, '-100901', true);
  set local role authenticated;

  -- A repeated save returns the first record without new audit entries or messages.
  perform pg_temp.sign_in(owner_user);
  assert first_expense = public.create_expense_with_shares_atomic(first_expense, home_id, a, 1000, 'Market', 'Market', current_date,
    pg_temp.shares(a::text, '400', b::text, '300', c::text, '300'));
  set constraints all immediate;
  set constraints all deferred;
  select count(*) into audit_rows from public.household_audit_log;
  assert first_expense = public.create_expense_with_shares_atomic(first_expense, home_id, a, 1000, 'Market', 'Market', current_date,
    pg_temp.shares(a::text, '400', b::text, '300', c::text, '300'));
  set constraints all immediate;
  set constraints all deferred;
  assert (select count(*) = audit_rows from public.household_audit_log), 'A repeated expense was logged twice';
  assert (select count(*) = 1 from public.expenses where household_id = home_id);

  -- The same ID gives another member or household an error that reveals nothing.
  perform pg_temp.sign_in(member_user);
  perform pg_temp.expect_error('Expense could not be saved', format(create_sql, first_expense, home_id, b, 100, 'Kopya', 'Genel', pg_temp.shares(b::text, '100')));
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('Expense could not be saved', format(create_sql, first_expense, other ->> 'household_id', other ->> 'member_id', 100,
    'Kopya', 'Genel', pg_temp.shares(other ->> 'member_id', '100')));
  perform pg_temp.expect_error('ousehold membership', format(create_sql, first_expense, home_id, a, 100, 'Kopya', 'Genel', pg_temp.shares(a::text, '100')));
  perform pg_temp.expect_error('ousehold membership', format(update_sql, home_id, first_expense, a, 'Kopya', 'Genel', pg_temp.shares(a::text, '100')));
  perform pg_temp.expect_error('Expense not found', format(update_sql, other ->> 'household_id', first_expense, other ->> 'member_id',
    'Kopya', 'Genel', pg_temp.shares(other ->> 'member_id', '100')));
  perform pg_temp.expect_error('Every participant must be an active member', format(create_sql, gen_random_uuid(), other ->> 'household_id', other ->> 'member_id', 100,
    'Yabancı', 'Genel', pg_temp.shares(a::text, '100')));

  -- Validation
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('Expense ID is required', format(create_sql, null, home_id, a, 100, 'Deneme', 'Genel', pg_temp.shares(a::text, '100')));
  perform pg_temp.expect_error('must add up', format(create_sql, gen_random_uuid(), home_id, a, 100, 'Deneme', 'Genel', pg_temp.shares(a::text, '99')));
  perform pg_temp.expect_error('duplicates', format(create_sql, gen_random_uuid(), home_id, a, 100, 'Deneme', 'Genel', pg_temp.shares(a::text, '50', a::text, '50')));
  perform pg_temp.expect_error('negative', format(create_sql, gen_random_uuid(), home_id, a, 100, 'Deneme', 'Genel', pg_temp.shares(a::text, '150', b::text, '-50')));
  perform pg_temp.expect_error('greater than zero', format(create_sql, gen_random_uuid(), home_id, a, 0, 'Deneme', 'Genel', pg_temp.shares(a::text, '0')));
  perform pg_temp.expect_error('description', format(create_sql, gen_random_uuid(), home_id, a, 100, ' x ', 'Genel', pg_temp.shares(a::text, '100')));
  perform pg_temp.expect_error('JSON array', format(create_sql, gen_random_uuid(), home_id, a, 100, 'Deneme', 'Genel', null));

  -- A repeated payment is accepted even though it already closed the debt.
  assert payment = public.record_debt_payment_atomic(payment, home_id, c, a, 300, current_date, '');
  select count(*) into audit_rows from public.household_audit_log;
  assert payment = public.record_debt_payment_atomic(payment, home_id, c, a, 300, current_date, '');
  assert (select count(*) = 1 from public.debt_payments where household_id = home_id);
  assert (select count(*) = audit_rows from public.household_audit_log), 'A repeated payment was logged twice';
  perform pg_temp.sign_in(member_user);
  perform pg_temp.expect_error('Payment could not be saved', format(payment_sql, payment, home_id, b, a, 100));
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('Payment could not be saved', format(payment_sql, payment, other ->> 'household_id', b, a, 100));
  perform pg_temp.expect_error('members of this household', format(payment_sql, gen_random_uuid(), other ->> 'household_id', b, a, 100));
  reset role;
  assert (select count(*) = 1 from public.telegram_outbox where event_id = first_expense)
    and (select count(*) = 1 from public.telegram_outbox where event_id = payment), 'A repeated save queued two messages';
  set local role authenticated;

  -- Payment deletion
  perform pg_temp.expect_error('ousehold membership', format(delete_sql, home_id, payment));
  perform pg_temp.expect_error('Payment not found', format(delete_sql, other ->> 'household_id', payment));
  perform pg_temp.sign_in(member_user);
  perform pg_temp.expect_error('permission denied', format('delete from public.debt_payments where id = %L', payment));
  perform public.delete_debt_payment_atomic(home_id, payment);
  assert not exists (select from public.debt_payments where id = payment);
  assert exists (select from public.household_audit_log where record_id = payment and action = 'delete' and actor_name = 'Berk');
  perform pg_temp.expect_error('Payment not found', format(delete_sql, home_id, payment));

  -- Cem settles and leaves. Deleting the payment then reopens his debt.
  perform pg_temp.sign_in(third_user);
  payment := public.record_debt_payment_atomic(gen_random_uuid(), home_id, c, a, 300, current_date, '');
  perform public.leave_household(home_id);
  perform pg_temp.sign_in(owner_user);
  perform public.delete_debt_payment_atomic(home_id, payment);
  payment := public.record_debt_payment_atomic(home_id, c, a, 100, current_date, 'Eski üye ödedi');
  perform pg_temp.expect_error('exceeds the open debt', format(payment_sql, gen_random_uuid(), home_id, c, a, 201));

  -- He can stay on his own expense but cannot be added to another one.
  perform public.update_expense_with_shares_atomic(home_id, first_expense, a, 1200, 'Market', 'Market', current_date,
    pg_temp.shares(a::text, '400', b::text, '400', c::text, '400'));
  perform pg_temp.expect_error('Every participant must be an active member', format(create_sql, gen_random_uuid(), home_id, a, 100,
    'Yeni harcama', 'Genel', pg_temp.shares(a::text, '50', c::text, '50')));
  perform pg_temp.expect_error('Payer must be an active member', format(create_sql, gen_random_uuid(), home_id, c, 100,
    'Yeni harcama', 'Genel', pg_temp.shares(a::text, '100')));
  second_expense := public.create_expense_with_shares_atomic(home_id, a, 100, 'Yeni harcama', 'Genel', current_date, pg_temp.shares(a::text, '50', b::text, '50'));
  perform pg_temp.expect_error('Every participant must be an active member', format(update_sql, home_id, second_expense, a,
    'Yeni harcama', 'Genel', pg_temp.shares(a::text, '50', c::text, '50')));
  perform pg_temp.expect_error('Payer must be an active member', format(update_sql, home_id, second_expense, c,
    'Yeni harcama', 'Genel', pg_temp.shares(a::text, '100')));
  perform pg_temp.expect_error('permission denied', format('insert into public.expense_participants values (%L, %L, 0)', second_expense, c));

  -- Only the checked functions write expenses and shares.
  perform pg_temp.expect_error('permission denied', format('insert into public.expenses (household_id, payer_member_id, amount_cents, description, created_by_user_id) values (%L, %L, 100, ''Paysız'', %L)', home_id, a, owner_user));
  perform pg_temp.expect_error('permission denied', format('update public.expenses set amount_cents = 1 where id = %L', second_expense));
  perform pg_temp.expect_error('permission denied', format('update public.expense_participants set share_cents = 0 where expense_id = %L', second_expense));
  perform pg_temp.expect_error('permission denied', format('delete from public.expense_participants where expense_id = %L', second_expense));
  perform pg_temp.expect_error('Date is out of range', format('select public.create_expense_with_shares_atomic(%L, %L, 100, ''Yanlış yıl'', ''Genel'', ''20226-01-01'', %L)', home_id, a, pg_temp.shares(a::text, '100')));
  perform pg_temp.expect_error('Date is out of range', format('select public.record_debt_payment_atomic(%L, %L, %L, 1, ''infinity'', '''')', home_id, b, a));
  perform pg_temp.expect_error('too large', format('select public.create_expense_with_shares_atomic(%L, %L, 9007199254740992, ''Çok büyük'', ''Genel'', current_date, %L)', home_id, a, pg_temp.shares(a::text, '9007199254740992')));

  -- An expense is deleted once, by an active member of its own household.
  third_expense := public.create_expense_with_shares_atomic(home_id, a, 100, 'Silinecek', 'Genel', current_date, pg_temp.shares(a::text, '100'));
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('Open expense not found', format('select public.delete_expense_atomic(%L, %L)', other ->> 'household_id', third_expense));
  perform pg_temp.expect_error('ousehold membership', format('select public.delete_expense_atomic(%L, %L)', home_id, third_expense));
  perform pg_temp.sign_in(owner_user);
  perform public.delete_expense_atomic(home_id, third_expense);
  perform pg_temp.expect_error('Open expense not found', format('select public.delete_expense_atomic(%L, %L)', home_id, third_expense));

  -- The period closes with his remaining debt: a 400 share less the 100 he paid.
  run_id := public.close_settlement_atomic(home_id, array[first_expense, second_expense]);
  assert (select amount_cents = 300 from public.settlements where settlement_run_id = run_id and from_member_id = c and to_member_id = a);
  assert (select amount_cents = 450 from public.settlements where settlement_run_id = run_id and from_member_id = b and to_member_id = a);
  assert (select count(*) = 2 from public.settlements where settlement_run_id = run_id);
  perform pg_temp.expect_error('Payment not found or already settled', format(delete_sql, home_id, payment));
  perform pg_temp.expect_error('Open expense not found', format('select public.delete_expense_atomic(%L, %L)', home_id, first_expense));
  perform pg_temp.expect_error('settled expense', format(update_sql, home_id, first_expense, a, 'Market', 'Genel', pg_temp.shares(a::text, '100')));
  perform pg_temp.sign_in(third_user);
  perform pg_temp.expect_error('ousehold membership', format('select public.close_settlement_atomic(%L, %L)', home_id, '{}'));
  perform pg_temp.expect_error('ousehold membership', format(create_sql, gen_random_uuid(), home_id, a, 100, 'Eski üye', 'Genel', pg_temp.shares(a::text, '100')));

  assert not has_function_privilege('anon', 'public.create_expense_with_shares_atomic(uuid,uuid,uuid,bigint,text,text,date,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.create_expense_with_shares_atomic(uuid,uuid,bigint,text,text,date,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.update_expense_with_shares_atomic(uuid,uuid,uuid,bigint,text,text,date,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.record_debt_payment_atomic(uuid,uuid,uuid,uuid,bigint,date,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.record_debt_payment_atomic(uuid,uuid,uuid,bigint,date,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.delete_debt_payment_atomic(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.delete_expense_atomic(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.close_settlement_atomic(uuid,uuid[])', 'EXECUTE');
end;
$$;
rollback;
