-- Run after the migrations on a disposable database.
begin;

create function pg_temp.shares(variadic p_values text[]) returns jsonb language sql as $$
  -- member, cents, fixed; repeated
  select jsonb_agg(jsonb_build_object('member_id', p_values[i], 'share_cents', p_values[i + 1]::bigint, 'fixed', p_values[i + 2]::boolean))
  from generate_series(1, array_length(p_values, 1), 3) as i;
$$;

create function pg_temp.fails(p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    assert sqlerrm = p_message, format('%s, expected %s', sqlerrm, p_message);
    return;
  end;
  raise exception 'Accepted: %', p_sql;
end;
$$;

-- Month lengths, including a leap year.
do $$
begin
  assert public.recurring_due_date(date '2027-01-01', 31) = date '2027-01-31';
  assert public.recurring_due_date(date '2027-02-01', 31) = date '2027-02-28';
  assert public.recurring_due_date(date '2027-02-01', 29) = date '2027-02-28';
  assert public.recurring_due_date(date '2028-02-01', 30) = date '2028-02-29';
  assert public.recurring_due_date(date '2027-04-01', 31) = date '2027-04-30';
  assert public.recurring_due_date(date '2027-04-01', 1) = date '2027-04-01';
end;
$$;

do $$
declare
  owner_user uuid := gen_random_uuid();
  deniz_user uuid := gen_random_uuid();
  mert_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  home jsonb;
  other_home jsonb;
  code text;
  home_id uuid;
  other_id uuid;
  ece uuid;
  deniz uuid;
  mert uuid;
  rent uuid := gen_random_uuid();
  net uuid := gen_random_uuid();
  expense uuid := gen_random_uuid();
  rent_shares jsonb;
  today date := public.istanbul_today();
  this_month date := date_trunc('month', public.istanbul_today()::timestamp)::date;
  last_month date := (date_trunc('month', public.istanbul_today()::timestamp) - interval '1 month')::date;
  two_ago date := (date_trunc('month', public.istanbul_today()::timestamp) - interval '2 months')::date;
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{}'),
    (deniz_user, '{"providers":["google"]}', '{}'),
    (mert_user, '{"providers":["google"]}', '{}'),
    (other_user, '{"providers":["google"]}', '{}');

  set local role authenticated;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  other_home := public.create_household('Başka ev', 'Selin');
  other_id := (other_home ->> 'household_id')::uuid;
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  home := public.create_household('Kiralı ev', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  ece := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform set_config('request.jwt.claim.sub', mert_user::text, true);
  mert := (public.accept_household_invite(code, 'Mert') ->> 'member_id')::uuid;
  perform set_config('request.jwt.claim.sub', deniz_user::text, true);
  deniz := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;

  -- Any member can create a template. Its first day is today at the earliest, and nothing is added by itself.
  rent_shares := pg_temp.shares(ece::text, '500', 'true', deniz::text, '250', 'false', mert::text, '250', 'false');
  perform public.save_recurring_expense(rent, home_id, extract(day from today)::integer, ece, 1000, ' Kira ', 'Ev', rent_shares, true);
  assert (select count(*) = 1 and bool_and(due.period = this_month and due.due_on = today)
          from public.due_recurring_expenses(home_id) due);
  assert (select description = 'Kira' and due_from = today from public.recurring_expenses where id = rent);
  assert (select count(*) = 3 and count(fixed_share_cents) = 1 and sum(fixed_share_cents) = 500
          from public.recurring_expense_participants where recurring_expense_id = rent);
  assert not exists (select 1 from public.expenses);

  -- A template made after its day waits for the next month.
  if extract(day from today) > 1 then
    perform public.save_recurring_expense(net, home_id, 1, deniz, 900, 'İnternet', 'Fatura',
      pg_temp.shares(ece::text, '450', 'false', deniz::text, '450', 'false'), true);
    assert not exists (select 1 from public.due_recurring_expenses(home_id) due where due.recurring_expense_id = net);
    perform public.delete_recurring_expense(home_id, net);
  end if;

  -- Shares must add up and belong to active members of this household.
  perform pg_temp.fails(format('select public.save_recurring_expense(%L, %L, 1, %L, 1001, %L, %L, %L, true)',
    net, home_id, ece, 'Kira', 'Ev', rent_shares), 'Participant shares must add up to the expense total');
  perform pg_temp.fails(format('select public.save_recurring_expense(%L, %L, 1, %L, 1000, %L, %L, %L, true)',
    net, home_id, other_home ->> 'member_id', 'Kira', 'Ev', rent_shares), 'Payer must be an active member of this household');

  -- The template has been waiting for months: only the last three periods are due, oldest first.
  reset role;
  update public.recurring_expenses set due_from = today - 400, day_of_month = 1 where id = rent;
  set local role authenticated;
  assert (select array_agg(due.period) = array[two_ago, last_month, this_month] from public.due_recurring_expenses(home_id) due);
  -- Handling one of them does not bring back an older one.
  perform public.skip_recurring_expense(home_id, rent, two_ago);
  perform public.skip_recurring_expense(home_id, rent, two_ago);
  assert (select array_agg(due.period) = array[last_month, this_month] from public.due_recurring_expenses(home_id) due);
  assert not exists (select 1 from public.expenses);
  perform pg_temp.fails(format('select public.confirm_recurring_expense(%L, %L, %L, %L, %L, 1000, %L, %L, %L, %L)',
    home_id, rent, two_ago, gen_random_uuid(), ece, 'Kira', 'Ev', two_ago, rent_shares), 'Recurring period was skipped');
  perform pg_temp.fails(format('select public.skip_recurring_expense(%L, %L, %L)',
    home_id, rent, (this_month - interval '3 months')::date), 'Recurring period is not due');
  perform pg_temp.fails(format('select public.skip_recurring_expense(%L, %L, %L)',
    home_id, rent, (this_month + interval '1 month')::date), 'Recurring period is not due');

  -- The due day itself counts, the day before does not, and short months use their last day.
  reset role;
  update public.recurring_expenses set day_of_month = 31, due_from = date '2027-02-28' where id = rent;
  assert not exists (select 1 from public.due_recurring_expenses(home_id, date '2027-02-27'));
  assert (select array_agg(due.due_on) = array[date '2027-02-28'] from public.due_recurring_expenses(home_id, date '2027-02-28') due);
  assert (select array_agg(due.due_on) = array[date '2027-02-28', date '2027-03-31', date '2027-04-30']
          from public.due_recurring_expenses(home_id, date '2027-04-30') due);
  assert (select array_agg(due.due_on) = array[date '2027-03-31', date '2027-04-30', date '2027-05-31']
          from public.due_recurring_expenses(null, date '2027-06-29') due);
  update public.recurring_expenses set due_from = today - 400, day_of_month = 1 where id = rent;
  set local role authenticated;

  -- The amount can differ for one period. The template keeps its own.
  perform public.confirm_recurring_expense(home_id, rent, last_month, expense, ece, 1200, 'Kira', 'Ev', last_month,
    pg_temp.shares(ece::text, '500', 'true', deniz::text, '350', 'false', mert::text, '350', 'false'));
  assert (select amount_cents = 1200 and expense_date = last_month and created_by_user_id = deniz_user
          from public.expenses where id = expense);
  assert (select sum(share_cents) = 1200 from public.expense_participants where expense_id = expense);
  assert (select amount_cents = 1000 from public.recurring_expenses where id = rent);

  -- Repeating the call after a lost answer changes nothing.
  perform public.confirm_recurring_expense(home_id, rent, last_month, expense, ece, 1200, 'Kira', 'Ev', last_month,
    pg_temp.shares(ece::text, '500', 'true', deniz::text, '350', 'false', mert::text, '350', 'false'));
  assert (select count(*) = 1 from public.expenses);

  -- Another member confirming or skipping the same period is told, and no second expense appears.
  perform set_config('request.jwt.claim.sub', mert_user::text, true);
  perform pg_temp.fails(format('select public.confirm_recurring_expense(%L, %L, %L, %L, %L, 1000, %L, %L, %L, %L)',
    home_id, rent, last_month, gen_random_uuid(), ece, 'Kira', 'Ev', last_month, rent_shares), 'Recurring period was confirmed');
  perform pg_temp.fails(format('select public.skip_recurring_expense(%L, %L, %L)', home_id, rent, last_month),
    'Recurring period was confirmed');
  assert (select count(*) = 1 from public.expenses);

  -- Deleting the expense does not bring the period back.
  perform public.delete_expense_atomic(home_id, expense);
  assert not exists (select 1 from public.expenses);
  assert (select expense_id is null and not skipped from public.recurring_expense_occurrences
          where recurring_expense_id = rent and period = last_month);
  assert (select array_agg(due.period) = array[this_month] from public.due_recurring_expenses(home_id) due);

  -- A failed expense leaves the period waiting.
  perform pg_temp.fails(format('select public.confirm_recurring_expense(%L, %L, %L, %L, %L, 999, %L, %L, %L, %L)',
    home_id, rent, this_month, gen_random_uuid(), ece, 'Kira', 'Ev', this_month, rent_shares),
    'Participant shares must add up to the expense total');
  assert (select count(*) = 1 from public.due_recurring_expenses(home_id));

  -- An edit keeps the waiting period.
  perform public.save_recurring_expense(rent, home_id, 1, ece, 1000, 'Kira', 'Ev', rent_shares, true);
  assert (select count(*) = 1 from public.due_recurring_expenses(home_id));

  -- When a participant leaves, the template stops until someone edits it.
  perform public.leave_household(home_id);
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  assert (select status = 'member_left' from public.recurring_expenses where id = rent);
  assert not exists (select 1 from public.due_recurring_expenses(home_id));
  perform pg_temp.fails(format('select public.confirm_recurring_expense(%L, %L, %L, %L, %L, 1000, %L, %L, %L, %L)',
    home_id, rent, this_month, gen_random_uuid(), ece, 'Kira', 'Ev', this_month,
    pg_temp.shares(ece::text, '500', 'true', deniz::text, '500', 'false')), 'Recurring period is not due');
  perform pg_temp.fails(format('select public.save_recurring_expense(%L, %L, 1, %L, 1000, %L, %L, %L, true)',
    rent, home_id, ece, 'Kira', 'Ev', rent_shares), 'Every participant must be an active member of this household');
  perform public.save_recurring_expense(rent, home_id, 1, ece, 1000, 'Kira', 'Ev',
    pg_temp.shares(ece::text, '500', 'true', deniz::text, '500', 'false'), true);
  assert (select array_agg(due.period) = array[this_month] from public.due_recurring_expenses(home_id) due);

  -- The payer leaving stops it as well. If that person comes back, resuming starts from today.
  perform public.save_recurring_expense(rent, home_id, 1, deniz, 1000, 'Kira', 'Ev',
    pg_temp.shares(ece::text, '1000', 'false'), true);
  perform public.remove_household_member(home_id, deniz);
  assert (select status = 'member_left' from public.recurring_expenses where id = rent);
  code := public.create_household_invite(home_id) ->> 'code';
  perform set_config('request.jwt.claim.sub', deniz_user::text, true);
  perform public.accept_household_invite(code, 'Deniz');
  assert not exists (select 1 from public.due_recurring_expenses(home_id));
  perform public.save_recurring_expense(rent, home_id, 1, deniz, 1000, 'Kira', 'Ev',
    pg_temp.shares(ece::text, '1000', 'false'), true);
  assert (select status = 'active' and due_from = today from public.recurring_expenses where id = rent);

  -- A pause lets its periods lapse.
  reset role;
  update public.recurring_expenses set due_from = today - 400 where id = rent;
  set local role authenticated;
  perform public.save_recurring_expense(rent, home_id, 1, deniz, 1000, 'Kira', 'Ev',
    pg_temp.shares(ece::text, '1000', 'false'), false);
  assert not exists (select 1 from public.due_recurring_expenses(home_id));
  perform public.save_recurring_expense(rent, home_id, 1, deniz, 1000, 'Kira', 'Ev',
    pg_temp.shares(ece::text, '1000', 'false'), true);
  assert (select status = 'active' and due_from = today from public.recurring_expenses where id = rent);

  -- Another household sees and changes nothing, even with the right IDs.
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  assert not exists (select 1 from public.recurring_expenses);
  assert not exists (select 1 from public.recurring_expense_participants);
  assert not exists (select 1 from public.recurring_expense_occurrences);
  assert not exists (select 1 from public.due_recurring_expenses(null, today + 60));
  assert not exists (select 1 from public.due_recurring_expenses(home_id, today + 60));
  perform pg_temp.fails(format('select public.save_recurring_expense(%L, %L, 1, %L, 100, %L, %L, %L, true)', rent, other_id,
    other_home ->> 'member_id', 'Kira', 'Ev', pg_temp.shares(other_home ->> 'member_id', '100', 'false')), 'Recurring expense not found');
  perform pg_temp.fails(format('select public.delete_recurring_expense(%L, %L)', other_id, rent), 'Recurring expense not found');
  perform pg_temp.fails(format('select public.delete_recurring_expense(%L, %L)', home_id, rent), 'Household membership is required');
  perform pg_temp.fails(format('select public.skip_recurring_expense(%L, %L, %L)', other_id, rent, this_month), 'Recurring period is not due');
  perform pg_temp.fails(format('select public.skip_recurring_expense(%L, %L, %L)', home_id, rent, this_month), 'Household membership is required');
  begin
    delete from public.recurring_expenses;
    raise exception 'A direct write was accepted';
  exception when insufficient_privilege then null;
  end;

  -- The scheduled job reads the same rule across households.
  set local role service_role;
  assert exists (select 1 from public.due_recurring_expenses(null, today + 60) due where due.household_id = home_id);

  -- Removing a template keeps the expenses it led to; removing the household removes its templates.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  reset role;
  update public.recurring_expenses set due_from = today - 400 where id = rent;
  set local role authenticated;
  perform public.save_recurring_expense(net, home_id, extract(day from today)::integer, ece, 900, 'İnternet', 'Fatura',
    pg_temp.shares(ece::text, '900', 'false'), true);
  perform public.confirm_recurring_expense(home_id, net, this_month, expense, ece, 900, 'İnternet', 'Fatura', today,
    pg_temp.shares(ece::text, '900', 'false'));
  perform public.delete_recurring_expense(home_id, net);
  assert exists (select 1 from public.expenses where id = expense);
  perform public.save_recurring_expense(net, home_id, extract(day from today)::integer, ece, 900, 'İnternet', 'Fatura',
    pg_temp.shares(ece::text, '900', 'false'), true);
  perform public.confirm_recurring_expense(home_id, net, this_month, gen_random_uuid(), ece, 900, 'İnternet', 'Fatura', today,
    pg_temp.shares(ece::text, '900', 'false'));
  set local role service_role;
  perform public.admin_delete_household(owner_user, home_id, 'Kiralı ev');
  assert not exists (select 1 from public.recurring_expenses);
  assert not exists (select 1 from public.recurring_expense_occurrences);

  set local role anon;
  begin
    perform public.due_recurring_expenses(home_id);
    raise exception 'Signed-out access was accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
