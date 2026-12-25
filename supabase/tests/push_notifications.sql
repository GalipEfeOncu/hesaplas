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

create function pg_temp.endpoint(p_device text) returns text language sql as $$
  select 'https://fcm.googleapis.com/fcm/send/' || p_device;
$$;

-- Keys are not used here, only their shape is checked.
create function pg_temp.add_device(p_device text) returns void language sql as $$
  select public.save_push_subscription(pg_temp.endpoint(p_device), 'B' || repeat('a', 86), repeat('a', 22));
$$;

-- Empties the queue and returns it as "kind > device (actor)".
create function pg_temp.sent() returns text[] language plpgsql security definer as $$
declare
  v_jobs text[];
begin
  set constraints all immediate;
  set constraints all deferred;
  with gone as (delete from public.push_outbox returning *)
  select coalesce(array_agg(format('%s > %s (%s)', gone.kind, split_part(device.endpoint, '/send/', 2), coalesce(actor.name, '-'))
    order by gone.kind, device.endpoint), '{}') into v_jobs
  from gone join public.push_subscriptions device on device.id = gone.subscription_id
  left join public.members actor on actor.id = gone.actor_member_id;
  return v_jobs;
end;
$$;

create function pg_temp.expect_sent(variadic p_expected text[]) returns void language plpgsql as $$
declare
  v_sent text[] := pg_temp.sent();
begin
  if v_sent <> p_expected then
    raise exception 'Expected %, got %', p_expected, v_sent;
  end if;
end;
$$;

do $$
declare
  ada_user uuid := gen_random_uuid();
  berk_user uuid := gen_random_uuid();
  cem_user uuid := gen_random_uuid();
  dev_user uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  other_home uuid;
  other_member uuid;
  code text;
  a uuid;
  b uuid;
  c uuid;
  d uuid;
  payment uuid := gen_random_uuid();
  payment_sql text := 'select public.record_debt_payment_atomic(%L, %L, %L, %L, %s, current_date, null)';
  remind_sql text := 'select public.send_payment_reminder(%L, %L)';
  area uuid;
  second_area uuid;
  today date := public.istanbul_today();
  accepted text;
  rejected text;
  claimed record;
  again record;
  none text[] := '{}';
begin
  insert into auth.users (id, raw_app_meta_data)
  select id, '{"providers":["google"]}' from unnest(array[ada_user, berk_user, cem_user, dev_user, outsider]) as account(id);
  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  home := public.create_household('Bildirim evi', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(berk_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(cem_user);
  c := (public.accept_household_invite(code, 'Cem') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(dev_user);
  d := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(outsider);
  home := public.create_household('Başka ev', 'Mert');
  other_home := (home ->> 'household_id')::uuid;
  other_member := (home ->> 'member_id')::uuid;
  perform pg_temp.add_device('mert');

  -- Everything works before anyone in the home has a device.
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 90000, 'Kira', 'Kira', today,
    pg_temp.shares(a::text, '30000', b::text, '30000', c::text, '30000'));
  perform pg_temp.expect_sent(variadic none);

  -- Only the known push services are accepted, over HTTPS and without tricks in the address.
  reset role;
  foreach accepted in array array['https://fcm.googleapis.com/fcm/send/a:b_c-d', 'https://fcm.googleapis.com/wp/a',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA=', 'https://web.push.apple.com/QF-a_b',
      'https://wns2-par02p.notify.windows.com/w/?token=BQY%3d%3d'] loop
    assert public.is_push_endpoint(accepted), accepted;
  end loop;
  foreach rejected in array array['', 'http://fcm.googleapis.com/fcm/send/a', 'https://fcm.googleapis.com', 'https://fcm.googleapis.com/',
      'https://fcm.googleapis.com:8443/a', 'https://fcm.googleapis.com@example.com/a', 'https://a:b@fcm.googleapis.com/a',
      'https://fcm.googleapis.com.example.com/a', 'https://example.com/fcm.googleapis.com/a', 'https://xfcm.googleapis.com/a',
      'https://evilnotify.windows.com/a', 'https://push.apple.com.example.com/a', 'https://example.com#.push.apple.com/a',
      'https://localhost/a', 'https://169.254.169.254/a', 'https://fcm.googleapis.com\@example.com/a',
      E'https://fcm.googleapis.com/a\nb', 'https://fcm.googleapis.com/a b', ' https://fcm.googleapis.com/a',
      'https://fcm.googleapis.com/' || repeat('a', 2048)] loop
    assert not public.is_push_endpoint(rejected), rejected;
  end loop;
  set local role authenticated;
  perform pg_temp.expect_error('Push endpoint is not supported',
    format('select public.save_push_subscription(%L, %L, %L)', 'https://example.com/a', 'B' || repeat('a', 86), repeat('a', 22)));
  perform pg_temp.expect_error('Push endpoint is not supported', 'select public.save_push_subscription(null, null, null)');
  perform pg_temp.expect_error('push_subscriptions_p256dh_check',
    format('select public.save_push_subscription(%L, %L, %L)', pg_temp.endpoint('x'), 'short', repeat('a', 22)));
  perform pg_temp.sign_in(null);
  perform pg_temp.expect_error('Authentication is required', 'select pg_temp.add_device(''x'')');

  -- Nobody reads devices, keys or the queue, not even their own.
  perform pg_temp.sign_in(ada_user);
  perform pg_temp.add_device('ada');
  foreach rejected in array array['push_subscriptions', 'push_outbox', 'push_daily_runs', 'payment_reminders'] loop
    perform pg_temp.expect_error('permission denied', format('select * from public.%I', rejected));
    perform pg_temp.expect_error('permission denied', format('delete from public.%I', rejected));
  end loop;
  foreach rejected in array array['claim_push_messages()', 'wake_push_dispatch()', 'queue_daily_push(date)', 'queue_push(text, uuid[])',
      'push_wanted(uuid, uuid, text)'] loop
    assert not has_function_privilege('authenticated', 'public.' || rejected, 'EXECUTE'), rejected;
    assert not has_function_privilege('anon', 'public.' || rejected, 'EXECUTE'), rejected;
  end loop;
  assert not has_function_privilege('anon', 'public.save_push_subscription(text, text, text)', 'EXECUTE');
  assert has_function_privilege('service_role', 'public.claim_push_messages()', 'EXECUTE');
  assert has_column_privilege('service_role', 'public.push_subscriptions', 'p256dh', 'SELECT');

  -- An expense reaches its payer and participants on all their devices, never the person who
  -- entered it, someone it does not concern, or another home.
  perform pg_temp.sign_in(berk_user);
  perform pg_temp.add_device('berk1');
  perform pg_temp.add_device('berk2');
  perform pg_temp.sign_in(cem_user);
  perform pg_temp.add_device('cem');
  perform pg_temp.sign_in(dev_user);
  perform pg_temp.add_device('deniz');
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 200, 'Çay', 'Market', today, pg_temp.shares(a::text, '100', b::text, '100'));
  perform pg_temp.expect_sent('expense_added > berk1 (Ada)', 'expense_added > berk2 (Ada)');
  perform public.create_expense_with_shares_atomic(home_id, c, 200, 'Süt', 'Market', today, pg_temp.shares(a::text, '200'));
  perform pg_temp.expect_sent('expense_added > cem (Ada)');

  -- A choice belongs to the person and covers all devices. Others can neither read nor change it.
  perform pg_temp.sign_in(berk_user);
  perform pg_temp.expect_error('row-level security',
    format('insert into public.push_preferences (user_id, reminders) values (%L, false)', ada_user));
  insert into public.push_preferences (household_activity) values (false);
  assert (select user_id = berk_user and waiting and reminders and not household_activity from public.push_preferences);
  perform pg_temp.sign_in(ada_user);
  assert not exists (select from public.push_preferences);
  update public.push_preferences set waiting = false;
  perform public.create_expense_with_shares_atomic(home_id, a, 200, 'Çay', 'Market', today, pg_temp.shares(b::text, '100', c::text, '100'));
  perform pg_temp.expect_sent('expense_added > cem (Ada)');

  -- A payment that counts at once reaches its recipient, unless the recipient entered it.
  perform pg_temp.sign_in(berk_user);
  perform public.record_debt_payment_atomic(home_id, b, a, 100, today, null);
  perform pg_temp.expect_sent('payment_received > ada (Berk)');
  perform pg_temp.sign_in(ada_user);
  perform public.record_debt_payment_atomic(home_id, b, a, 100, today, null);
  perform pg_temp.expect_sent(variadic none);

  -- With confirmation, the recipient is asked and the sender hears the answer once.
  perform public.set_payment_confirmation(home_id, true);
  perform pg_temp.sign_in(berk_user);
  execute format(payment_sql, payment, home_id, b, a, 100);
  execute format(payment_sql, payment, home_id, b, a, 100);
  perform pg_temp.expect_sent('payment_pending > ada (Berk)');
  perform pg_temp.sign_in(ada_user);
  perform public.confirm_debt_payment(home_id, payment);
  perform public.confirm_debt_payment(home_id, payment);
  perform pg_temp.expect_sent('payment_confirmed > berk1 (Ada)', 'payment_confirmed > berk2 (Ada)');

  -- Reminders: only from someone owed money to someone who owes, within one home.
  perform pg_temp.expect_error('A reminder needs an open debt', format(remind_sql, home_id, a));
  perform pg_temp.expect_error('A reminder needs an open debt', format(remind_sql, home_id, d));
  perform pg_temp.expect_error('Member not found', format(remind_sql, home_id, other_member));
  perform pg_temp.expect_error('Household membership is required', format(remind_sql, other_home, other_member));
  perform pg_temp.sign_in(berk_user);
  perform pg_temp.expect_error('A reminder needs an open debt', format(remind_sql, home_id, c));
  perform pg_temp.expect_error('A reminder needs an open debt', format(remind_sql, home_id, a));

  -- Reminders turned off and no device look the same, and neither uses up the limit.
  update public.push_preferences set reminders = false;
  perform pg_temp.sign_in(ada_user);
  assert not public.send_payment_reminder(home_id, b), 'Reminders are off';
  perform pg_temp.sign_in(cem_user);
  perform public.delete_push_subscription(pg_temp.endpoint('cem'));
  perform pg_temp.sign_in(ada_user);
  assert not public.send_payment_reminder(home_id, c), 'No device';
  perform pg_temp.expect_sent(variadic none);
  perform pg_temp.sign_in(berk_user);
  update public.push_preferences set reminders = true, household_activity = true;
  perform pg_temp.sign_in(ada_user);
  assert public.send_payment_reminder(home_id, b), 'The failed attempts must not count';
  perform pg_temp.expect_sent('payment_reminder > berk1 (Ada)', 'payment_reminder > berk2 (Ada)');

  -- One reminder in three days, whoever sends it.
  perform pg_temp.expect_error('A reminder was sent recently', format(remind_sql, home_id, b));
  perform public.create_expense_with_shares_atomic(home_id, d, 50000, 'Fatura', 'Fatura', today, pg_temp.shares(b::text, '50000'));
  perform pg_temp.sent();
  perform pg_temp.sign_in(dev_user);
  perform pg_temp.expect_error('A reminder was sent recently', format(remind_sql, home_id, b));
  reset role;
  update public.payment_reminders set reminded_at = now() - interval '3 days';
  set local role authenticated;
  assert public.send_payment_reminder(home_id, b);
  perform pg_temp.sent();
  perform pg_temp.expect_error('A reminder was sent recently', format(remind_sql, home_id, b));

  -- A debt that pending payments already cover gets no reminder, from either side of it.
  reset role;
  delete from public.payment_reminders;
  set local role authenticated;
  perform pg_temp.sign_in(cem_user);
  perform pg_temp.add_device('cem');
  execute format(payment_sql, gen_random_uuid(), home_id, c, a,
    (select -amount_cents from (select sum(case when payer_member_id = c then amount_cents else 0 end) - (
      select sum(share_cents) from public.expense_participants where member_id = c) as amount_cents
      from public.expenses where household_id = home_id) balance));
  perform pg_temp.sent();
  perform pg_temp.sign_in(ada_user);
  perform pg_temp.expect_error('A reminder needs an open debt', format(remind_sql, home_id, c));
  perform pg_temp.sign_in(dev_user);
  perform pg_temp.expect_error('A reminder needs an open debt', format(remind_sql, home_id, c));
  assert public.send_payment_reminder(home_id, b);
  perform pg_temp.sent();
  perform pg_temp.sign_in(ada_user);
  perform public.confirm_debt_payment(home_id, (select id from public.debt_payments where household_id = home_id and status = 'pending'));
  perform pg_temp.expect_sent('payment_confirmed > cem (Ada)');

  -- The morning run: the payer and participants of a period due today, and whoever is on turn today.
  perform public.save_recurring_expense(gen_random_uuid(), home_id, extract(day from today)::integer, a, 200, 'Kira', 'Kira',
    pg_temp.shares(a::text, '100', b::text, '100'), true);
  perform public.save_recurring_expense(gen_random_uuid(), home_id, extract(day from today)::integer, a, 300, 'İnternet', 'Fatura',
    pg_temp.shares(a::text, '300'), true);
  perform public.save_recurring_expense(gen_random_uuid(), home_id, extract(day from today)::integer, d, 300, 'Su', 'Fatura',
    pg_temp.shares(d::text, '300'), false);
  select min(id::text)::uuid, max(id::text)::uuid into area, second_area from public.cleaning_areas where household_id is null;
  perform public.save_cleaning_rota(gen_random_uuid(), home_id, area, 7, today, true, array[c, d]);
  perform public.save_cleaning_rota(gen_random_uuid(), home_id, second_area, 7, today + 1, true, array[d, c]);
  perform pg_temp.sent();
  reset role;
  perform pg_temp.sign_in(null);
  assert public.queue_daily_push(today) = 4;
  perform pg_temp.expect_sent('cleaning_turn > cem (-)', 'recurring_due > ada (-)', 'recurring_due > berk1 (-)', 'recurring_due > berk2 (-)');
  assert public.queue_daily_push(today) = 0, 'A second run on the same day must send nothing';
  assert public.queue_daily_push(today + 1) = 1, 'A period is announced only on its day';
  perform pg_temp.expect_sent('cleaning_turn > deniz (-)');
  update public.cleaning_rotas set active = false;
  assert public.queue_daily_push(today + 7) = 0;
  perform pg_temp.expect_sent(variadic none);

  -- Claiming: one worker per job, a new lease for each attempt, and the names for the text.
  set local role authenticated;
  perform pg_temp.sign_in(berk_user);
  update public.push_preferences set household_activity = false;
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 200, 'Gizli açıklama', 'Market', today, pg_temp.shares(c::text, '200'));
  set constraints all immediate;
  set constraints all deferred;
  set local role service_role;
  select * into strict claimed from public.claim_push_messages();
  assert claimed.kind = 'expense_added' and claimed.attempt = 1 and claimed.endpoint = pg_temp.endpoint('cem')
    and claimed.household_name = 'Bildirim evi' and claimed.actor_name = 'Ada' and claimed.household_id = home_id;
  assert to_jsonb(claimed)::text !~ 'Gizli|200', 'A job must not carry the record';
  assert not exists (select from public.claim_push_messages()), 'A leased job must not be claimed again';
  update public.push_outbox set available_at = now();
  select * into strict again from public.claim_push_messages();
  assert again.job_id = claimed.job_id and again.lease_id <> claimed.lease_id and again.attempt = 2;

  -- A choice turned off after queueing, and a job older than a day, drop at the next claim.
  update public.push_outbox set available_at = now();
  set local role authenticated;
  perform pg_temp.sign_in(cem_user);
  insert into public.push_preferences (household_activity) values (false);
  set local role service_role;
  assert not exists (select from public.claim_push_messages());
  assert not exists (select from public.push_outbox);
  set local role authenticated;
  update public.push_preferences set household_activity = true;
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 200, 'Çay', 'Market', today, pg_temp.shares(c::text, '200'));
  set constraints all immediate;
  set constraints all deferred;
  set local role service_role;
  update public.push_outbox set queued_at = now() - interval '1 day';
  assert not exists (select from public.claim_push_messages());
  assert not exists (select from public.push_outbox);

  -- A device the push service no longer knows takes its waiting jobs along.
  set local role authenticated;
  perform public.create_expense_with_shares_atomic(home_id, a, 200, 'Çay', 'Market', today, pg_temp.shares(c::text, '200'));
  set constraints all immediate;
  set constraints all deferred;
  set local role service_role;
  delete from public.push_subscriptions where endpoint = pg_temp.endpoint('cem');
  assert not exists (select from public.push_outbox);

  -- A person removes only their own device. A second account on the same device takes it over
  -- without the messages meant for the first one.
  set local role authenticated;
  perform pg_temp.sign_in(cem_user);
  perform pg_temp.add_device('ortak');
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 200, 'Çay', 'Market', today, pg_temp.shares(c::text, '200'));
  set constraints all immediate;
  set constraints all deferred;
  perform public.delete_push_subscription(pg_temp.endpoint('ortak'));
  reset role;
  assert exists (select from public.push_subscriptions where endpoint = pg_temp.endpoint('ortak'));
  assert exists (select from public.push_outbox);
  set local role authenticated;
  perform pg_temp.sign_in(dev_user);
  perform pg_temp.add_device('ortak');
  reset role;
  assert not exists (select from public.push_outbox);
  assert (select user_id = dev_user from public.push_subscriptions where endpoint = pg_temp.endpoint('ortak'));
  set local role authenticated;
  perform public.delete_push_subscription(pg_temp.endpoint('ortak'));

  -- Ten devices per person. Saving again renews one instead of adding it.
  for i in 1..11 loop
    perform pg_temp.add_device('yeni' || i);
    perform pg_temp.add_device('yeni1');
  end loop;
  reset role;
  assert (select count(*) = 10 from public.push_subscriptions where user_id = dev_user);
  assert exists (select from public.push_subscriptions where endpoint = pg_temp.endpoint('yeni1'));
  assert not exists (select from public.push_subscriptions where endpoint in (pg_temp.endpoint('deniz'), pg_temp.endpoint('yeni2')));
  delete from public.push_subscriptions where user_id = dev_user;
  set local role authenticated;

  -- Closing a period reaches everyone else in the home.
  perform pg_temp.sign_in(berk_user);
  update public.push_preferences set household_activity = true;
  perform pg_temp.sign_in(cem_user);
  perform pg_temp.add_device('cem');
  perform pg_temp.sign_in(dev_user);
  perform pg_temp.add_device('deniz');
  perform public.close_settlement_atomic(home_id, array(
    select id from public.expenses where household_id = home_id and settlement_run_id is null));
  perform pg_temp.expect_sent('period_closed > ada (Deniz)', 'period_closed > berk1 (Deniz)', 'period_closed > berk2 (Deniz)',
    'period_closed > cem (Deniz)');

  -- Someone who left gets nothing more, not even what was already waiting. The reminder time goes too.
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 100, 'Çay', 'Market', today, pg_temp.shares(a::text, '50', b::text, '50'));
  set constraints all immediate;
  set constraints all deferred;
  perform public.record_debt_payment_atomic(home_id, b, a, 50, today, null);
  reset role;
  insert into public.payment_reminders (member_id) values (b) on conflict do nothing;
  update public.push_outbox set available_at = now() + interval '1 hour';
  assert (select count(*) = 2 from public.push_outbox);
  set local role authenticated;
  perform pg_temp.sign_in(berk_user);
  perform public.leave_household(home_id);
  reset role;
  assert not exists (select from public.push_outbox) and not exists (select from public.payment_reminders where member_id = b);
  assert (select count(*) = 2 from public.push_subscriptions where user_id = berk_user), 'Devices belong to the account';
  -- The claim checks membership by itself as well.
  insert into public.push_outbox (subscription_id, household_id, kind)
  select id, home_id, 'period_closed' from public.push_subscriptions where endpoint in (pg_temp.endpoint('berk1'), pg_temp.endpoint('mert'));
  assert not exists (select from public.claim_push_messages());
  assert not exists (select from public.push_outbox);

  -- Deleting the account removes devices and choices.
  perform public.prepare_account_deletion(berk_user);
  delete from auth.users where id = berk_user;
  assert not exists (select from public.push_subscriptions where user_id = berk_user);
  assert not exists (select from public.push_preferences where user_id = berk_user);

  -- A broken queue never stops the record itself.
  alter table public.push_outbox rename to push_outbox_away;
  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  perform public.create_expense_with_shares_atomic(home_id, a, 900, 'Kuyruksuz', 'Market', today, pg_temp.shares(c::text, '900'));
  set constraints all immediate;
  set constraints all deferred;
  payment := gen_random_uuid();
  perform pg_temp.sign_in(cem_user);
  execute format(payment_sql, payment, home_id, c, a, 100);
  perform pg_temp.sign_in(ada_user);
  perform public.confirm_debt_payment(home_id, payment);
  perform public.close_settlement_atomic(home_id, array(
    select id from public.expenses where household_id = home_id and settlement_run_id is null));
  assert (select settlement_run_id is not null from public.expenses where description = 'Kuyruksuz');
  reset role;
  alter table public.push_outbox_away rename to push_outbox;

  -- An administrator can still delete the whole home.
  set local role authenticated;
  perform public.create_expense_with_shares_atomic(home_id, a, 900, 'Son', 'Market', today, pg_temp.shares(c::text, '900'));
  assert public.send_payment_reminder(home_id, c);
  set constraints all immediate;
  reset role;
  assert (select count(*) = 2 from public.push_outbox);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.admin_delete_household(ada_user, home_id, 'Bildirim evi');
  assert not exists (select from public.push_outbox) and not exists (select from public.payment_reminders);
end;
$$;

-- The wake-up call, with a stand-in for pg_net where the extension is not installed.
do $$
declare
  user_id uuid := gen_random_uuid();
  home jsonb;
  device uuid;
begin
  if to_regnamespace('net') is not null then
    return;
  end if;
  create schema net;
  create table net.calls (url text, headers jsonb);
  create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as
    'insert into net.calls values (url, headers); select 1::bigint';

  insert into auth.users (id, raw_app_meta_data) values (user_id, '{"providers":["google"]}');
  perform pg_temp.sign_in(user_id);
  home := public.create_household('Uyandırma evi', 'Ece');
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (user_id, pg_temp.endpoint('ece'), 'B' || repeat('a', 86), repeat('a', 22)) returning id into device;

  insert into public.push_outbox (subscription_id, household_id, kind) values (device, (home ->> 'household_id')::uuid, 'cleaning_turn');
  assert not exists (select from net.calls), 'Without the secrets nothing is called';
  perform vault.create_secret('https://example.com/api/push/dispatch', 'push_dispatch_url');
  perform vault.create_secret('test', 'push_dispatch_secret');
  perform public.wake_push_dispatch();
  assert (select count(*) = 1 and min(url) = 'https://example.com/api/push/dispatch'
    and min(headers ->> 'Authorization') = 'Bearer test' from net.calls);
  insert into public.push_outbox (subscription_id, household_id, kind) select device, (home ->> 'household_id')::uuid, 'cleaning_turn' where false;
  assert (select count(*) = 1 from net.calls), 'An empty insert must not wake the worker';
  delete from public.push_outbox;
  perform public.wake_push_dispatch();
  assert (select count(*) = 1 from net.calls), 'An empty queue must not wake the worker';

  -- A failing call leaves the message in the queue.
  drop table net.calls;
  insert into public.push_outbox (subscription_id, household_id, kind) values (device, (home ->> 'household_id')::uuid, 'cleaning_turn');
  assert exists (select from public.push_outbox);
end;
$$;
rollback;
