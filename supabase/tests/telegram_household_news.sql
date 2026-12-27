-- Run after the migrations on a disposable database.
begin;

create function pg_temp.sign_in(p_user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user_id::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

create function pg_temp.shares(variadic p_values text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', p_values[i], 'share_cents', p_values[i + 1]::bigint))
  from generate_series(1, array_length(p_values, 1), 2) i;
$$;

-- Returns the only waiting message of a kind and removes it.
create function pg_temp.take(p_kind text) returns jsonb language plpgsql security definer as $$
declare
  v_details jsonb;
begin
  delete from public.telegram_outbox where event_kind = p_kind returning expense_details into strict v_details;
  return v_details;
end;
$$;

do $$
declare
  ada_user uuid := gen_random_uuid();
  berk_user uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  other_id uuid;
  code text;
  a uuid;
  b uuid;
  binding uuid;
  area uuid;
  area_name text;
  today date := public.istanbul_today();
  sunday date := date '2027-01-03';
  expense uuid;
  rent uuid := gen_random_uuid();
  milk uuid := gen_random_uuid();
  message jsonb;
  state jsonb;
  job record;
begin
  insert into auth.users (id, raw_app_meta_data) values
    (ada_user, '{"providers":["google"]}'), (berk_user, '{"providers":["google"]}');
  select cleaning_area.id, cleaning_area.name into area, area_name
  from public.cleaning_areas cleaning_area where cleaning_area.household_id is null order by cleaning_area.name limit 1;
  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  other_id := (public.create_household('Bağsız ev', 'Ada') ->> 'household_id')::uuid;
  perform public.add_shopping_item(gen_random_uuid(), other_id, 'Gizli');
  home := public.create_household('Haberli ev', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  reset role;
  assert not exists (select from public.telegram_outbox), 'A household without a group queued a message';
  insert into public.telegram_groups (household_id, owner_id, chat_id, active)
  values (home_id, ada_user, '-100555', true) returning id into binding;

  -- Someone joins, and joins again after leaving.
  set local role authenticated;
  perform pg_temp.sign_in(berk_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  assert pg_temp.take('members') @> '{"name":"Berk"}';
  perform public.leave_household(home_id);
  reset role;
  assert not exists (select from public.telegram_outbox), 'Leaving was announced as joining';
  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(berk_user);
  perform public.accept_household_invite(code, 'Berk');
  assert pg_temp.take('members') @> '{"name":"Berk"}';

  -- A cleaning names the next turn, which has already moved on. Without a rota there is none.
  perform public.save_cleaning_rota(gen_random_uuid(), home_id, area, 7, today, true, array[b, a]);
  perform public.record_cleaning(gen_random_uuid(), home_id, b, today, area, null, false);
  set constraints all immediate;
  set constraints all deferred;
  message := pg_temp.take('cleaning_logs');
  assert message @> jsonb_build_object('actor', 'Berk', 'cleaner', 'Berk', 'area', area_name, 'today', true,
    'next', jsonb_build_object('name', 'Ada', 'date', today + 7)), message::text;
  perform public.record_cleaning(gen_random_uuid(), home_id, a, today - 1, null, 'Balkon köşesi', false);
  set constraints all immediate;
  set constraints all deferred;
  message := pg_temp.take('cleaning_logs');
  assert message @> '{"actor":"Berk","cleaner":"Ada","area":"Balkon köşesi","today":false,"next":null}', message::text;

  -- Items added together share one message. One that is being sent is left alone.
  perform public.add_shopping_item(milk, home_id, 'Süt');
  perform public.add_shopping_item(milk, home_id, 'Süt');
  perform pg_temp.sign_in(ada_user);
  perform public.add_shopping_item(gen_random_uuid(), home_id, 'Ekmek');
  reset role;
  assert not exists (select from public.claim_telegram_message()), 'The shopping message did not wait';
  update public.telegram_outbox set available_at = now();
  select * into strict job from public.claim_telegram_message();
  assert job.kind = 'shopping_items'
    and job.details = '{"items":[{"name":"Süt","by":"Berk"},{"name":"Ekmek","by":"Ada"}]}', job.details::text;
  set local role authenticated;
  perform public.add_shopping_item(gen_random_uuid(), home_id, 'Peynir');
  reset role;
  assert (select count(*) = 2 from public.telegram_outbox where group_id = binding);
  delete from public.telegram_outbox where id = job.job_id;
  assert pg_temp.take('shopping_items') = '{"items":[{"name":"Peynir","by":"Ada"}]}';
  set local role authenticated;

  -- A new recurring expense is news; editing it is not.
  perform public.save_recurring_expense(rent, home_id, extract(day from today)::integer, a, 9000, 'Kira', 'Ev',
    pg_temp.shares(a::text, '4500', b::text, '4500'), true);
  perform public.save_recurring_expense(rent, home_id, extract(day from today)::integer, a, 9500, 'Kira', 'Ev',
    pg_temp.shares(a::text, '4750', b::text, '4750'), true);
  assert pg_temp.take('recurring_expenses') @> '{"actor":"Ada","description":"Kira","amount":9000,"payer":"Ada"}';

  -- Payments and a closed period carry who pays whom.
  expense := public.create_expense_with_shares_atomic(home_id, a, 1000, 'Market', 'Gıda', today, pg_temp.shares(b::text, '1000'));
  perform public.record_debt_payment_atomic(home_id, b, a, 300, today, 'Elden');
  assert pg_temp.take('debt_payments') @> '{"from":"Berk","to":"Ada","amount":300,"description":"Elden"}';

  reset role;
  state := public.telegram_household_state(home_id);
  assert (state ->> 'today')::date = today;
  assert state -> 'balances' = jsonb_build_array(
    jsonb_build_object('id', a, 'name', 'Ada', 'amount', 700), jsonb_build_object('id', b, 'name', 'Berk', 'amount', -700)), state::text;
  assert jsonb_array_length(state -> 'shopping') = 3 and state -> 'shopping' ?& array['Süt', 'Ekmek', 'Peynir'], state::text;
  assert state #> '{cleaning,0}' = jsonb_build_object('area', area_name, 'name', 'Ada', 'date', today + 7), state::text;
  assert state #> '{recurring,0}' @> '{"description":"Kira","amount":9500,"waiting":true,"due_today":true}', state::text;
  assert state -> 'week' = '{"expense_total":1000,"expense_count":1,"cleaning_count":2}', state::text;
  -- A week that ended yesterday leaves today out.
  assert public.telegram_household_state(home_id, today - 1) -> 'week'
    = '{"expense_total":0,"expense_count":0,"cleaning_count":1}';
  assert public.telegram_household_state(other_id) -> 'shopping' = '["Gizli"]', 'Households were mixed';

  -- Bought items leave the reminder. A pending payment is listed apart from the balances.
  set local role authenticated;
  perform public.set_shopping_item_checked(home_id, milk, true);
  perform public.set_payment_confirmation(home_id, true);
  perform pg_temp.sign_in(berk_user);
  perform public.record_debt_payment_atomic(home_id, b, a, 200, today, '');
  reset role;
  state := public.telegram_household_state(home_id);
  assert not state -> 'shopping' ? 'Süt' and state #>> '{balances,0,amount}' = '700';
  assert state #> '{pending,0}' = jsonb_build_object('from_id', b, 'to_id', a, 'from', 'Berk', 'to', 'Ada', 'amount', 200);
  delete from public.debt_payments where status = 'pending';
  delete from public.telegram_outbox;
  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  perform public.close_settlement_atomic(home_id, array[expense]);
  message := pg_temp.take('settlement_runs');
  assert message = jsonb_build_object('actor', 'Ada', 'balances', state -> 'balances'), message::text;

  -- One morning message per linked household and day. Sunday's is the weekly one.
  reset role;
  assert public.queue_daily_telegram(sunday - 1) = 1 and public.queue_daily_telegram(sunday - 1) = 0;
  assert public.queue_daily_telegram(sunday) = 1;
  assert pg_temp.take('daily_digest') = jsonb_build_object('day', sunday, 'weekly', true), 'An old morning message stayed';
  assert public.queue_daily_telegram(sunday + 1) = 1;
  assert pg_temp.take('daily_digest') = jsonb_build_object('day', sunday + 1, 'weekly', false);
  update public.telegram_groups set active = false where id = binding;
  assert public.queue_daily_telegram(sunday + 2) = 0;

  assert has_function_privilege('service_role', 'public.telegram_household_state(uuid,date)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.telegram_household_state(uuid,date)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.telegram_household_state(uuid,date)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.telegram_open_balances(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.queue_daily_telegram(date)', 'EXECUTE')
    and not has_table_privilege('authenticated', 'public.telegram_daily_runs', 'SELECT');
end;
$$;
rollback;
