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
  guest uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  owner_member uuid;
  second_member uuid;
  third_member uuid;
  other_home uuid;
  other_member uuid;
  guest_member uuid;
  first_code text;
  new_code text;
  binding uuid;
  expense uuid;
  rejoined jsonb;
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select id, '{"providers":["google"]}', '{}' from unnest(array[owner_user, member_user, third_user, stranger, guest]) as account(id);

  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Üyelik evi', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  owner_member := (home ->> 'member_id')::uuid;
  first_code := home ->> 'join_code';
  perform pg_temp.sign_in(member_user);
  second_member := (public.join_household(first_code, 'Deniz') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(third_user);
  third_member := (public.join_household(first_code, 'Can') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(guest);
  guest_member := (public.join_household(first_code, 'Misafir') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(stranger);
  home := public.create_household('Yabancı ev', 'Mert');
  other_home := (home ->> 'household_id')::uuid;
  other_member := (home ->> 'member_id')::uuid;

  -- No direct writes, not even for the owner.
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('permission denied', format('update public.members set user_id = %L where id = %L', stranger, second_member));
  perform pg_temp.expect_error('permission denied', format('update public.members set active = false where id = %L', second_member));
  perform pg_temp.expect_error('permission denied', format('delete from public.members where id = %L', second_member));
  perform pg_temp.expect_error('permission denied', format('insert into public.members (household_id, user_id, name) values (%L, %L, %L)', home_id, stranger, 'Mert'));
  perform pg_temp.expect_error('permission denied', format('update public.households set join_code_hash = %L where id = %L', 'x', home_id));
  perform pg_temp.expect_error('permission denied', format('update public.households set name = %L where id = %L', 'Yeni', home_id));
  perform pg_temp.expect_error('permission denied', format('select public.lock_household_as_member(%L)', home_id));
  perform pg_temp.expect_error('permission denied', format('select * from public.open_ledger_balances(%L)', home_id));
  perform pg_temp.expect_error('permission denied', format('select public.deactivate_settled_member(%L, %L)', home_id, second_member));

  -- Names
  perform public.rename_household(home_id, '  Yeni ev  ');
  assert (select name = 'Yeni ev' from public.households where id = home_id);
  perform pg_temp.expect_error('Name must have 2 to 80 characters', format('select public.rename_household(%L, %L)', home_id, ' a '));
  perform pg_temp.expect_error('Name must have 2 to 80 characters', format('select public.rename_household(%L, null)', home_id));
  perform pg_temp.sign_in(member_user);
  perform pg_temp.expect_error('Only the household owner', format('select public.rename_household(%L, %L)', home_id, 'Ele geçirildi'));
  perform public.rename_own_member(home_id, ' Deniz K. ');
  assert (select name = 'Deniz K.' from public.members where id = second_member);
  assert (select name = 'Ece' from public.members where id = owner_member);
  perform pg_temp.expect_error('Name must have 2 to 80 characters', format('select public.rename_own_member(%L, %L)', home_id, repeat('a', 81)));

  -- Members without the owner role, strangers and signed-out callers
  perform pg_temp.expect_error('Only the household owner', format('select public.transfer_household_ownership(%L, %L)', home_id, second_member));
  perform pg_temp.expect_error('Only the household owner', format('select public.remove_household_member(%L, %L)', home_id, third_member));
  perform pg_temp.expect_error('Only the household owner', format('select public.rotate_household_join_code(%L)', home_id));
  perform pg_temp.sign_in(stranger);
  perform pg_temp.expect_error('ousehold membership', format('select public.rename_household(%L, %L)', home_id, 'Ele geçirildi'));
  perform pg_temp.expect_error('ousehold membership', format('select public.rename_own_member(%L, %L)', home_id, 'Mert'));
  perform pg_temp.expect_error('ousehold membership', format('select public.leave_household(%L)', home_id));
  perform pg_temp.expect_error('ousehold membership', format('select public.transfer_household_ownership(%L, %L)', home_id, second_member));
  perform pg_temp.expect_error('ousehold membership', format('select public.remove_household_member(%L, %L)', home_id, second_member));
  perform pg_temp.expect_error('ousehold membership', format('select public.leave_household(%L)', gen_random_uuid()));
  perform pg_temp.expect_error('Member not found', format('select public.transfer_household_ownership(%L, %L)', other_home, second_member));
  perform pg_temp.expect_error('Member not found', format('select public.remove_household_member(%L, %L)', other_home, second_member));
  perform pg_temp.sign_in(null);
  perform pg_temp.expect_error('Authentication is required', format('select public.leave_household(%L)', home_id));

  -- An account without a Google identity
  reset role;
  update auth.users set raw_app_meta_data = '{"providers":["anonymous"]}' where id = guest;
  set local role authenticated;
  perform pg_temp.sign_in(guest);
  perform pg_temp.expect_error('Google account', format('select public.leave_household(%L)', home_id));

  -- An open balance blocks both leaving and removal.
  perform pg_temp.sign_in(member_user);
  expense := public.create_expense_with_shares_atomic(gen_random_uuid(), home_id, owner_member, 1000, 'Market', 'Market', current_date,
    pg_temp.shares(owner_member::text, '500', second_member::text, '500'));
  perform pg_temp.expect_error('Open balance must be zero', format('select public.leave_household(%L)', home_id));
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('Open balance must be zero', format('select public.remove_household_member(%L, %L)', home_id, second_member));
  perform pg_temp.expect_error('Owner must transfer ownership', format('select public.leave_household(%L)', home_id));
  perform pg_temp.expect_error('Member not found', format('select public.remove_household_member(%L, %L)', home_id, owner_member));
  perform pg_temp.expect_error('Member not found', format('select public.remove_household_member(%L, %L)', home_id, other_member));

  -- Removal replaces the code, and a removed member loses access.
  new_code := public.remove_household_member(home_id, third_member);
  assert new_code like 'EV-%' and new_code <> first_code;
  assert (select not active from public.members where id = third_member);
  perform pg_temp.expect_error('Member not found', format('select public.remove_household_member(%L, %L)', home_id, third_member));
  perform pg_temp.expect_error('Member not found', format('select public.transfer_household_ownership(%L, %L)', home_id, third_member));
  perform pg_temp.sign_in(third_user);
  assert not exists (select from public.members where household_id = home_id);
  perform pg_temp.expect_error('ousehold membership', format('select public.rename_own_member(%L, %L)', home_id, 'Can'));
  perform pg_temp.expect_error('Invalid household code', format('select public.join_household(%L, %L)', first_code, 'Can'));
  rejoined := public.join_household(new_code, 'Can B.');
  assert (rejoined ->> 'member_id')::uuid = third_member and rejoined ->> 'role' = 'member';
  assert (select active and name = 'Can B.' from public.members where id = third_member);

  -- Ownership moves in all three places, and the Telegram link follows it.
  reset role;
  insert into public.telegram_groups (household_id, owner_id, chat_id, active)
  values (home_id, owner_user, '-100900', true) returning id into binding;
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('Member not found', format('select public.transfer_household_ownership(%L, %L)', home_id, owner_member));
  perform public.transfer_household_ownership(home_id, second_member);
  assert (select owner_user_id = member_user from public.households where id = home_id);
  assert (select array_agg(id) = array[second_member] from public.members where household_id = home_id and role = 'owner');
  perform pg_temp.expect_error('Only the household owner', format('select public.rename_household(%L, %L)', home_id, 'Eski sahip'));
  reset role;
  assert (select owner_id = member_user from public.telegram_groups where id = binding);
  set local role authenticated;

  -- The former owner can leave once the balance closes.
  perform pg_temp.expect_error('Open balance must be zero', format('select public.leave_household(%L)', home_id));
  perform public.record_debt_payment_atomic(gen_random_uuid(), home_id, second_member, owner_member, 500, current_date, '');
  perform public.leave_household(home_id);
  assert not exists (select from public.households where id = home_id);
  perform pg_temp.expect_error('ousehold membership', format('select public.leave_household(%L)', home_id));

  -- The last member closes the household and cannot reopen it.
  perform pg_temp.sign_in(member_user);
  perform public.remove_household_member(home_id, guest_member);
  new_code := public.remove_household_member(home_id, third_member);
  perform public.leave_household(home_id);
  perform pg_temp.expect_error('Only the household owner', format('select public.rotate_household_join_code(%L)', home_id));
  perform pg_temp.expect_error('Invalid household code', format('select public.join_household(%L, %L)', new_code, 'Deniz'));
  reset role;
  assert not exists (select from public.members where household_id = home_id and active);
  assert exists (select from public.expenses where id = expense);
  assert not exists (select from public.telegram_groups where id = binding);
  assert (select count(*) >= 3 from public.household_audit_log where household_id = home_id and entity = 'members'
    and after_values = '{"active": false}');

  assert not has_function_privilege('anon', 'public.rename_household(uuid,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.rename_own_member(uuid,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.leave_household(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.transfer_household_ownership(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.remove_household_member(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.rotate_household_join_code(uuid)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.members', 'INSERT, UPDATE, DELETE, TRUNCATE')
    and not has_any_column_privilege('authenticated', 'public.members', 'INSERT, UPDATE')
    and not has_any_column_privilege('authenticated', 'public.households', 'INSERT, UPDATE');
end;
$$;
rollback;
