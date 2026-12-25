-- Every newer feature in one household: balances, closing, leaving, account deletion and administrator deletion.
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

-- The caller's balance as the household list shows it.
create function pg_temp.my_balance(p_household_id uuid) returns bigint language sql as $$
  select balance_cents::bigint from public.list_my_households() where household_id = p_household_id;
$$;

-- Tables of the public schema with a row that contains the text, so a table added later is covered as well.
create function pg_temp.tables_with(p_text text) returns text[] language plpgsql security definer as $$
declare
  v_table text;
  v_found boolean;
  v_tables text[] := '{}';
begin
  for v_table in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname loop
    execute format('select exists (select from public.%I t where position(%L in t::text) > 0)', v_table, p_text) into v_found;
    if v_found then v_tables := v_tables || v_table; end if;
  end loop;
  return v_tables;
end;
$$;

do $$
declare
  ada_user uuid := gen_random_uuid();
  berk_user uuid := gen_random_uuid();
  cem_user uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  code text;
  a uuid;
  b uuid;
  c uuid;
  today date := public.istanbul_today();
  this_month date := date_trunc('month', public.istanbul_today())::date;
  area uuid;
  rent uuid := gen_random_uuid();
  internet uuid := gen_random_uuid();
  rent_expense uuid := gen_random_uuid();
  market_expense uuid := gen_random_uuid();
  milk uuid := gen_random_uuid();
  bread uuid := gen_random_uuid();
  payment uuid := gen_random_uuid();
  summary jsonb;
  berk_iban text := 'TR330006100519786457841326';
  left_tables text[];
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select id, '{"providers":["google"]}', '{}' from unnest(array[ada_user, berk_user, cem_user]) as id;
  select id into area from public.cleaning_areas where household_id is null order by name limit 1;

  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  home := public.create_household('Dolu ev', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform public.set_payment_confirmation(home_id, true);
  perform pg_temp.sign_in(cem_user);
  c := (public.accept_household_invite(code, 'Cem') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(berk_user);
  b := (public.accept_household_invite(code, 'Berkcan') ->> 'member_id')::uuid;
  reset role;
  insert into public.telegram_groups (household_id, owner_id, chat_id, active) values (home_id, ada_user, '-100777', true);
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  select id, 'https://fcm.googleapis.com/fcm/send/' || id, 'B' || repeat('a', 86), repeat('a', 22)
  from unnest(array[ada_user, berk_user, cem_user]) as id;
  set local role authenticated;

  -- Berk fills every feature.
  insert into public.push_preferences (household_activity) values (true);
  perform public.set_my_iban(home_id, berk_iban);
  perform public.save_cleaning_rota(gen_random_uuid(), home_id, area, 7, today, true, array[b, a, c]);
  perform public.record_cleaning(gen_random_uuid(), home_id, b, today, area, null, false);
  perform public.save_recurring_expense(rent, home_id, extract(day from today)::integer, b, 9000, 'Kira', 'Ev',
    pg_temp.shares(a::text, '3000', b::text, '3000', c::text, '3000'), true);
  perform public.save_recurring_expense(internet, home_id, extract(day from today)::integer, a, 600, 'İnternet', 'Fatura',
    pg_temp.shares(a::text, '300', c::text, '300'), true);
  perform public.add_shopping_item(milk, home_id, 'Süt');
  perform public.add_shopping_item(bread, home_id, 'Ekmek');
  perform public.set_shopping_item_checked(home_id, milk, true);

  -- An expense from a template and one from the shopping list count like any other.
  perform public.confirm_recurring_expense(home_id, rent, this_month, rent_expense, b, 9000, 'Kira', 'Ev', today,
    pg_temp.shares(a::text, '3000', b::text, '3000', c::text, '3000'));
  perform public.create_expense_with_shares_atomic(market_expense, home_id, a, 300, 'Süt', 'Market', today,
    pg_temp.shares(a::text, '100', b::text, '100', c::text, '100'));
  perform public.link_shopping_items(home_id, market_expense, array[milk]);
  set constraints all immediate;
  set constraints all deferred;
  assert pg_temp.my_balance(home_id) = 5900;
  assert public.send_payment_reminder(home_id, a);

  -- A pending payment changes neither the balance, the list nor the summary, but it uses up the debt.
  perform pg_temp.sign_in(ada_user);
  perform public.record_debt_payment_atomic(payment, home_id, a, b, 2800, today, '');
  assert pg_temp.my_balance(home_id) = -2800;
  perform pg_temp.expect_error('Pending payments already cover', format(
    'select public.record_debt_payment_atomic(gen_random_uuid(), %L, %L, %L, 1, current_date, %L)', home_id, a, b, ''));
  summary := public.household_month_summary(home_id, today);
  assert (summary ->> 'total_cents')::bigint = 9300 and (summary ->> 'expense_count')::integer = 2;

  -- Editing and deleting the expenses behind it leaves the payment waiting, and nothing closes over it.
  perform public.update_expense_with_shares_atomic(home_id, market_expense, a, 600, 'Süt', 'Market', today,
    pg_temp.shares(a::text, '200', b::text, '200', c::text, '200'));
  assert pg_temp.my_balance(home_id) = -2600;
  perform pg_temp.expect_error('Pending payments must be answered', format('select public.close_settlement_atomic(%L, %L)',
    home_id, array[rent_expense, market_expense]));
  perform public.delete_expense_atomic(home_id, market_expense);
  assert (select expense_id is null and checked_at is not null from public.shopping_items where id = milk);
  perform pg_temp.sign_in(berk_user);
  perform pg_temp.expect_error('pending payment', format('select public.leave_household(%L)', home_id));
  perform public.confirm_debt_payment(home_id, payment);
  assert pg_temp.my_balance(home_id) = 3200;

  -- Closing archives all of it together; the template and the list go on.
  market_expense := gen_random_uuid();
  perform public.create_expense_with_shares_atomic(market_expense, home_id, b, 200, 'Süt', 'Market', today, pg_temp.shares(b::text, '200'));
  perform public.link_shopping_items(home_id, market_expense, array[milk]);
  perform public.close_settlement_atomic(home_id, array[rent_expense, market_expense]);
  assert pg_temp.my_balance(home_id) = 0;
  perform pg_temp.expect_error('Open expense not found', format('select public.delete_expense_atomic(%L, %L)', home_id, market_expense));
  assert (select expense_id = market_expense from public.shopping_items where id = milk);
  assert (select array_agg(recurring_expense_id) = array[internet] from public.due_recurring_expenses(home_id));
  summary := public.household_month_summary(home_id, today);
  assert (summary ->> 'total_cents')::bigint = 9200;

  set constraints all immediate;
  set constraints all deferred;

  -- Leaving runs every departure trigger in one transaction.
  perform public.leave_household(home_id);
  assert not exists (select from public.shopping_items) and not exists (select from public.recurring_expenses)
    and not exists (select from public.cleaning_rotas) and not exists (select from public.member_payment_details)
    and not exists (select from public.members), 'A former member reads nothing';
  perform pg_temp.expect_error('Household membership is required', format('select public.add_shopping_item(gen_random_uuid(), %L, %L)', home_id, 'Çay'));
  perform pg_temp.expect_error('Household membership is required', format('select public.household_month_summary(%L, current_date)', home_id));
  reset role;
  assert (select status from public.recurring_expenses where id = rent) = 'member_left';
  assert (select status from public.recurring_expenses where id = internet) = 'active', 'Templates without the person go on';
  assert (select array_agg(member_id order by position) = array[a, c] from public.cleaning_rota_members);
  assert not exists (select from public.push_outbox job join public.push_subscriptions device on device.id = job.subscription_id
    where device.user_id = berk_user);
  assert not exists (select from public.household_invites where home_id = household_id);
  assert pg_temp.tables_with(berk_iban) = '{}', 'The IBAN reached another table';

  -- Account deletion leaves only the opaque author ID on money records and in the audit log.
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.prepare_account_deletion(berk_user);
  delete from auth.users where id = berk_user;
  left_tables := pg_temp.tables_with(berk_user::text);
  assert left_tables <@ array['debt_payments', 'expenses', 'household_audit_log', 'settlement_runs'], left_tables::text;
  left_tables := pg_temp.tables_with('Berkcan');
  assert left_tables <@ array['telegram_outbox'], left_tables::text;
  assert (select count(*) = 1 from public.shopping_items where added_by_member_id = b and id = bread);

  -- The rest of the home still works together.
  set local role authenticated;
  perform pg_temp.sign_in(cem_user);
  perform public.confirm_recurring_expense(home_id, internet, this_month, gen_random_uuid(), a, 600, 'İnternet', 'Fatura', today,
    pg_temp.shares(a::text, '300', c::text, '300'));
  perform public.link_shopping_items(home_id, (select id from public.expenses where description = 'İnternet'), array[bread]);
  perform public.record_debt_payment_atomic(gen_random_uuid(), home_id, c, a, 100, today, '');
  perform public.set_my_iban(home_id, berk_iban);
  set constraints all immediate;
  set constraints all deferred;
  perform pg_temp.sign_in(ada_user);
  assert public.send_payment_reminder(home_id, c);

  -- An administrator can delete the home with every table filled and a payment waiting.
  reset role;
  assert (select count(*) = 1 from public.debt_payments where status = 'pending');
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.admin_delete_household(ada_user, home_id, 'Dolu ev');
  set constraints all immediate;
  assert pg_temp.tables_with(home_id::text) = array['household_audit_log'], pg_temp.tables_with(home_id::text)::text;
  assert pg_temp.tables_with(a::text) = array['household_audit_log'], pg_temp.tables_with(a::text)::text;
end;
$$;
rollback;
