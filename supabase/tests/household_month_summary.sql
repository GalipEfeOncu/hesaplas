-- Monthly totals and household isolation. src/features/household/month-summary.test.ts uses the same example.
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

create function pg_temp.spend(p_home uuid, p_payer uuid, p_date date, p_category text, variadic p_shares text[])
returns uuid language sql as $$
  select public.create_expense_with_shares_atomic(gen_random_uuid(), p_home, p_payer,
    (select sum(p_shares[i + 1]::bigint)::bigint from generate_series(1, array_length(p_shares, 1), 2) i),
    'Deneme', p_category, p_date,
    (select jsonb_agg(jsonb_build_object('member_id', p_shares[i], 'share_cents', p_shares[i + 1]::bigint))
      from generate_series(1, array_length(p_shares, 1), 2) i));
$$;

-- "name paid/share" per person, ordered by name because everyone joins at the same instant here.
create function pg_temp.people(p_summary jsonb) returns text language sql as $$
  select string_agg(format('%s%s %s/%s', person ->> 'name', case when (person ->> 'active')::boolean then '' else '*' end,
    person ->> 'paid_cents', person ->> 'share_cents'), ', ' order by person ->> 'name')
  from jsonb_array_elements(p_summary -> 'members') person;
$$;

do $$
declare
  ada_user uuid := gen_random_uuid();
  berk_user uuid := gen_random_uuid();
  cem_user uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  code text;
  a uuid;
  b uuid;
  c uuid;
  other jsonb;
  first_expense uuid;
  settled uuid[];
  march jsonb;
  summary jsonb;
  summary_sql text := 'select public.household_month_summary(%L, %L)';
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select id, '{"providers":["google"]}', '{}' from unnest(array[ada_user, berk_user, cem_user, stranger]) as account(id);
  set local role authenticated;
  perform pg_temp.sign_in(ada_user);
  home := public.create_household('Özet evi', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(berk_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(cem_user);
  c := (public.accept_household_invite(code, 'Cem') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(stranger);
  other := public.create_household('Başka ev', 'Mert');
  perform pg_temp.spend((other ->> 'household_id')::uuid, (other ->> 'member_id')::uuid, '2026-03-10', 'Market', other ->> 'member_id', '555');

  -- An empty household still lists its people.
  perform pg_temp.sign_in(ada_user);
  summary := public.household_month_summary(home_id, '2026-03-01');
  assert summary - 'members' = '{"total_cents":0,"previous_total_cents":0,"expense_count":0,"categories":[],"months":[]}', summary;
  assert pg_temp.people(summary) = 'Ada 0/0, Berk 0/0, Cem 0/0', pg_temp.people(summary);

  first_expense := pg_temp.spend(home_id, a, '2026-03-01', 'Market', a::text, '334', b::text, '334', c::text, '333');
  settled := array[
    first_expense,
    pg_temp.spend(home_id, c, '2026-03-15', 'Market', c::text, '4999'),
    pg_temp.spend(home_id, a, '2026-02-28', 'Genel', a::text, '5000', b::text, '5000')
  ];
  perform public.record_debt_payment_atomic(gen_random_uuid(), home_id, b, a, 1000, '2026-03-20', null);

  -- Closing the period and a departure leave the summary as it was.
  march := public.household_month_summary(home_id, '2026-03-31');
  perform public.close_settlement_atomic(home_id, settled);
  assert public.household_month_summary(home_id, '2026-03-01') = march;
  perform pg_temp.sign_in(cem_user);
  perform public.leave_household(home_id);
  perform pg_temp.expect_error('Household membership is required', format(summary_sql, home_id, '2026-03-01'));

  perform pg_temp.sign_in(berk_user);
  perform pg_temp.spend(home_id, b, '2026-03-31', 'Fatura', a::text, '12525', b::text, '12525');
  perform pg_temp.spend(home_id, b, '2026-04-01', 'Genel', a::text, '389', b::text, '388');
  march := public.household_month_summary(home_id, '2026-03-17');
  assert march - 'members' = '{"total_cents":31050,"previous_total_cents":10000,"expense_count":3,
    "categories":[{"category":"Fatura","total_cents":25050},{"category":"Market","total_cents":6000}],
    "months":["2026-04","2026-03","2026-02"]}', march;
  assert pg_temp.people(march) = 'Ada 1001/12859, Berk 25050/12859, Cem* 4999/5332', pg_temp.people(march);
  assert (march ->> 'total_cents')::bigint = (
    select sum(amount_cents) from public.expenses where household_id = home_id and to_char(expense_date, 'YYYY-MM') = '2026-03');
  assert (march ->> 'total_cents')::bigint = all (
    select sum((person ->> 'paid_cents')::bigint) from jsonb_array_elements(march -> 'members') person
    union all select sum((person ->> 'share_cents')::bigint) from jsonb_array_elements(march -> 'members') person
    union all select sum((category ->> 'total_cents')::bigint) from jsonb_array_elements(march -> 'categories') category);

  -- A former member without amounts in the month is left out.
  summary := public.household_month_summary(home_id, '2026-04-01');
  assert pg_temp.people(summary) = 'Ada 0/389, Berk 777/388', pg_temp.people(summary);
  assert (summary ->> 'previous_total_cents')::bigint = 31050;

  perform pg_temp.expect_error('Date is out of range', format(summary_sql, home_id, null));
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('Household membership is required', format(summary_sql, home_id, '2026-03-01'));
  assert (public.household_month_summary((other ->> 'household_id')::uuid, '2026-03-01') ->> 'total_cents')::bigint = 555;
  perform pg_temp.sign_in(null);
  perform pg_temp.expect_error('Household membership is required', format(summary_sql, home_id, '2026-03-01'));
  reset role;
  assert not has_function_privilege('anon', 'public.household_month_summary(uuid,date)', 'EXECUTE');
end;
$$;
rollback;
