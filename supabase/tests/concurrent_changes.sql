-- Leftover username invites, and saves based on something a housemate changed meanwhile.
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

create function pg_temp.seen(variadic p_values text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', p_values[i], 'amount_cents', p_values[i + 1]::bigint))
  from generate_series(1, array_length(p_values, 1), 2) i;
$$;

do $$
declare
  owner_user uuid := gen_random_uuid();
  member_user uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  a uuid;
  b uuid;
  handle text;
  code text;
  invite_id uuid;
  expense uuid := gen_random_uuid();
  opened_at timestamptz;
  rota uuid := gen_random_uuid();
  area uuid;
  close_sql text := 'select public.close_settlement_atomic(%L, array[%L]::uuid[], %L)';
  update_sql text := 'select public.update_expense_with_shares_atomic(%L, %L, %L, 5000, %L, %L, current_date, %L, %L)';
  rota_sql text := 'select public.save_cleaning_rota(%L, %L, %L, 3, date ''2026-12-20'', true, %L, %L, %L)';
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select id, '{"providers":["google"]}', '{"full_name":"Deneme Kişi"}' from unnest(array[owner_user, member_user, stranger]) as account(id);
  set local role authenticated;
  perform pg_temp.sign_in(member_user);
  handle := public.get_my_username();
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Değişen ev', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;

  -- Joining by code also uses up the username invite.
  invite_id := (public.invite_household_member(home_id, handle) ->> 'id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(member_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  assert not exists (select from public.list_my_invites());

  -- An invite that was left behind before this rule goes with the member.
  reset role;
  insert into public.household_member_invites (household_id, invited_user_id, invited_by_user_id, invited_username)
  values (home_id, member_user, owner_user, handle) returning id into invite_id;
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  perform public.remove_household_member(home_id, b);
  perform pg_temp.sign_in(member_user);
  assert not exists (select from public.list_my_invites());
  perform pg_temp.expect_error('Invite not found', format('select public.respond_to_household_invite(%L, true, %L)', invite_id, 'Berk'));

  -- A new invite to a former member works.
  perform pg_temp.sign_in(owner_user);
  invite_id := (public.invite_household_member(home_id, handle) ->> 'id')::uuid;
  perform pg_temp.sign_in(member_user);
  assert public.respond_to_household_invite(invite_id, true, 'Berk') ->> 'status' = 'joined';

  -- Expense
  perform pg_temp.sign_in(owner_user);
  perform public.create_expense_with_shares_atomic(expense, home_id, a, 1000, 'Market', 'Market', current_date,
    pg_temp.shares(a::text, '500', b::text, '500'));
  reset role;
  -- Everything here shares one transaction time, so an earlier one is set by hand.
  set constraints all immediate;
  alter table public.expenses disable trigger expenses_touch_updated_at;
  update public.expenses set updated_at = now() - interval '1 hour' where id = expense returning updated_at into opened_at;
  alter table public.expenses enable trigger expenses_touch_updated_at;
  set local role authenticated;
  perform pg_temp.sign_in(member_user);
  perform public.update_expense_with_shares_atomic(home_id, expense, a, 90000, 'Market', 'Market', current_date,
    pg_temp.shares(a::text, '0', b::text, '90000'), opened_at);
  assert (select amount_cents = 90000 and updated_at <> opened_at from public.expenses where id = expense);
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('The expense has changed', format(update_sql, home_id, expense, a, 'Pazar', 'Market',
    pg_temp.shares(a::text, '2500', b::text, '2500'), opened_at));
  perform pg_temp.expect_error('The expense has changed', format(update_sql, home_id, expense, a, 'Pazar', 'Market',
    pg_temp.shares(a::text, '2500', b::text, '2500'), null));
  perform pg_temp.expect_error('Expense not found', format(update_sql, home_id, gen_random_uuid(), a, 'Pazar', 'Market',
    pg_temp.shares(a::text, '2500', b::text, '2500'), opened_at));
  assert (select amount_cents = 90000 from public.expenses where id = expense);
  -- The same content again, as after a lost reply. One different share is a change.
  perform public.update_expense_with_shares_atomic(home_id, expense, a, 90000, 'Market ', 'Market', current_date,
    pg_temp.shares(b::text, '90000', a::text, '0'), opened_at);
  perform pg_temp.expect_error('The expense has changed', format('select public.update_expense_with_shares_atomic(%L, %L, %L, 90000, %L, %L, current_date, %L, %L)',
    home_id, expense, a, 'Market', 'Market', pg_temp.shares(b::text, '90000'), opened_at));

  -- Closing the period
  perform pg_temp.expect_error('The open account has changed', format(close_sql, home_id, expense, pg_temp.seen(a::text, '500', b::text, '-500')));
  perform pg_temp.expect_error('The open account has changed', format(close_sql, home_id, expense, pg_temp.seen(a::text, '90000')));
  perform pg_temp.expect_error('The open account has changed', format(close_sql, home_id, expense, '[]'));
  perform pg_temp.expect_error('The open account has changed', format(close_sql, home_id, expense, null));
  assert not exists (select from public.settlement_runs where household_id = home_id);
  perform public.close_settlement_atomic(home_id, array[expense], pg_temp.seen(b::text, '-90000', a::text, '90000'));
  assert (select count(*) = 1 and sum(amount_cents) = 90000 from public.settlements where household_id = home_id);
  perform pg_temp.expect_error('settled expense cannot be changed', format(update_sql, home_id, expense, a, 'Pazar', 'Market',
    pg_temp.shares(a::text, '2500', b::text, '2500'), opened_at));

  -- Cleaning rota
  select id into area from public.cleaning_areas where household_id is null order by id limit 1;
  perform public.save_cleaning_rota(rota, home_id, area, 7, date '2026-12-20', true, array[a, b]);
  perform pg_temp.sign_in(member_user);
  perform public.skip_cleaning_turn(home_id, rota, a);
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('The cleaning rota has changed', format(rota_sql, rota, home_id, area, array[a, b], '2026-12-20', array[a, b]));
  perform pg_temp.expect_error('The cleaning rota has changed', format(rota_sql, rota, home_id, area, array[a, b], '2026-12-19', array[b, a]));
  perform pg_temp.expect_error('Cleaning rota not found', format(rota_sql, gen_random_uuid(), home_id, area, array[a, b], '2026-12-20', array[b, a]));
  perform public.save_cleaning_rota(rota, home_id, area, 3, date '2026-12-20', true, array[b, a], date '2026-12-20', array[b, a]);
  assert (select every_days = 3 from public.cleaning_rotas where id = rota);
  -- A pass that only the date or only the order shows is noticed, and the same save after a lost reply is accepted.
  perform public.save_cleaning_rota(rota, home_id, area, 3, date '2026-12-20', true, array[b, a], date '2026-12-01', array[a, b]);

  -- Access
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('ousehold membership', format(close_sql, home_id, expense, '[]'));
  perform pg_temp.expect_error('ousehold membership', format(update_sql, home_id, expense, a, 'Pazar', 'Market', '[]', opened_at));
  perform pg_temp.expect_error('ousehold membership', format(rota_sql, rota, home_id, area, array[a, b], '2026-12-20', array[b, a]));
  assert not has_function_privilege('anon', 'public.close_settlement_atomic(uuid,uuid[],jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.update_expense_with_shares_atomic(uuid,uuid,uuid,bigint,text,text,date,jsonb,timestamptz)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.save_cleaning_rota(uuid,uuid,uuid,integer,date,boolean,uuid[],date,uuid[])', 'EXECUTE');
end;
$$;

rollback;
