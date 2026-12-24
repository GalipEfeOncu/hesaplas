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

do $$
declare
  owner_user uuid := gen_random_uuid();
  member_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  guesser uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  owner_member uuid;
  second_member uuid;
  other_home uuid;
  first_invite jsonb;
  second_invite jsonb;
  accepted jsonb;
  invalid constant jsonb := '{"status": "invalid"}';
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select id, '{"providers":["google"]}', '{}' from unnest(array[owner_user, member_user, other_user, guesser]) as account(id);
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values (guest, '{"providers":["anonymous"]}', '{}');

  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Davet evi', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  owner_member := (home ->> 'member_id')::uuid;
  assert not home ? 'join_code';
  first_invite := public.create_household_invite(home_id);
  second_invite := public.create_household_invite(home_id);
  assert first_invite ->> 'code' ~ '^EV-[A-HJ-NP-Z2-9]{8}$' and first_invite ->> 'code' <> second_invite ->> 'code';
  assert (first_invite ->> 'expires_at')::timestamptz = now() + interval '7 days';
  assert (select count(*) = 2 from public.household_invites where household_id = home_id);

  -- Joining ignores case and spaces, and an invite serves several people.
  perform pg_temp.sign_in(member_user);
  accepted := public.accept_household_invite('  ' || lower(first_invite ->> 'code') || ' ', ' Deniz ');
  second_member := (accepted ->> 'member_id')::uuid;
  assert accepted @> jsonb_build_object('status', 'joined', 'household_id', home_id, 'household_name', 'Davet evi',
    'member_name', 'Deniz', 'role', 'member');
  accepted := public.accept_household_invite(second_invite ->> 'code', 'Başka ad');
  assert accepted @> jsonb_build_object('status', 'already_member', 'member_id', second_member, 'member_name', 'Deniz');
  assert (select name = 'Deniz' from public.members where id = second_member);
  perform pg_temp.sign_in(owner_user);
  assert public.accept_household_invite(first_invite ->> 'code', 'Ece 2') @> '{"status": "already_member", "role": "owner"}';

  -- Only the owner sees and manages the codes, and only through the functions.
  perform pg_temp.expect_error('permission denied', format('insert into public.household_invites (household_id, code) values (%L, %L)', home_id, 'EV-AAAAAAAA'));
  perform pg_temp.expect_error('permission denied', format('update public.household_invites set expires_at = now() + interval ''1 year'' where household_id = %L', home_id));
  perform pg_temp.expect_error('permission denied', format('delete from public.household_invites where household_id = %L', home_id));
  perform pg_temp.expect_error('permission denied', 'select * from public.household_invite_attempts');
  perform pg_temp.sign_in(member_user);
  assert not exists (select from public.household_invites);
  perform pg_temp.expect_error('Only the household owner', format('select public.create_household_invite(%L)', home_id));
  perform pg_temp.expect_error('Only the household owner', format('select public.revoke_household_invite(%L)', first_invite ->> 'id'));
  perform pg_temp.sign_in(other_user);
  assert not exists (select from public.household_invites);
  perform pg_temp.expect_error('ousehold membership', format('select public.create_household_invite(%L)', home_id));
  perform pg_temp.expect_error('Invite not found', format('select public.revoke_household_invite(%L)', first_invite ->> 'id'));
  perform pg_temp.expect_error('Name must have', format('select public.accept_household_invite(%L, %L)', first_invite ->> 'code', ' a '));
  perform pg_temp.expect_error('Name must have', format('select public.accept_household_invite(%L, null)', first_invite ->> 'code'));

  -- Revoked and expired invites answer exactly like unknown codes.
  perform pg_temp.sign_in(owner_user);
  perform public.revoke_household_invite((first_invite ->> 'id')::uuid);
  perform pg_temp.expect_error('Invite not found', format('select public.revoke_household_invite(%L)', first_invite ->> 'id'));
  perform pg_temp.sign_in(other_user);
  assert public.accept_household_invite(first_invite ->> 'code', 'Can') = invalid;
  reset role;
  update public.household_invites set expires_at = now() where id = (second_invite ->> 'id')::uuid;
  set local role authenticated;
  assert public.accept_household_invite(second_invite ->> 'code', 'Can') = invalid;
  assert public.accept_household_invite(null, 'Can') = invalid;
  assert not exists (select from public.members where household_id = home_id);

  -- Ten active invites at most. Expired ones are cleared and do not count.
  perform pg_temp.sign_in(owner_user);
  for i in 1..10 loop first_invite := public.create_household_invite(home_id); end loop;
  assert (select count(*) = 10 from public.household_invites where household_id = home_id);
  perform pg_temp.expect_error('Too many active invites', format('select public.create_household_invite(%L)', home_id));

  -- Ten wrong codes in an hour block the account, even for a correct code.
  perform pg_temp.sign_in(guesser);
  for i in 1..10 loop
    assert public.accept_household_invite('EV-YANLISXX', 'Tahminci') = invalid;
  end loop;
  assert public.accept_household_invite(first_invite ->> 'code', 'Tahminci') = '{"status": "limited"}';
  reset role;
  assert not exists (select from public.members where user_id = guesser);
  update public.household_invite_attempts set attempted_at = now() - interval '1 hour' where user_id = guesser;
  set local role authenticated;
  assert public.accept_household_invite(first_invite ->> 'code', 'Tahminci') ->> 'status' = 'joined';
  perform public.leave_household(home_id);

  -- A departure drops every invite of that household and no other.
  perform pg_temp.sign_in(other_user);
  other_home := (public.create_household('Diğer ev', 'Can') ->> 'household_id')::uuid;
  perform public.create_household_invite(other_home);
  perform pg_temp.sign_in(owner_user);
  assert not exists (select from public.household_invites where household_id = home_id);
  first_invite := public.create_household_invite(home_id);
  perform public.remove_household_member(home_id, second_member);
  assert not exists (select from public.household_invites where household_id = home_id);
  perform pg_temp.sign_in(member_user);
  assert public.accept_household_invite(first_invite ->> 'code', 'Deniz') = invalid;
  perform pg_temp.sign_in(other_user);
  assert (select count(*) = 1 from public.household_invites where household_id = other_home);

  -- A removed member can return with a new invite and keeps the member record.
  perform pg_temp.sign_in(owner_user);
  first_invite := public.create_household_invite(home_id);
  perform pg_temp.sign_in(member_user);
  accepted := public.accept_household_invite(first_invite ->> 'code', 'Deniz K.');
  assert accepted @> jsonb_build_object('status', 'joined', 'member_id', second_member, 'member_name', 'Deniz K.');

  -- The household list shows the caller's own balance and nothing about other households.
  perform public.create_expense_with_shares_atomic(gen_random_uuid(), home_id, owner_member, 1000, 'Market', 'Market', current_date,
    jsonb_build_array(jsonb_build_object('member_id', owner_member, 'share_cents', 400),
      jsonb_build_object('member_id', second_member, 'share_cents', 600)));
  assert (select count(*) = 1 and bool_and(household_id = home_id and household_name = 'Davet evi' and member_id = second_member
    and member_name = 'Deniz K.' and role = 'member' and member_count = 2 and balance_cents = -600) from public.list_my_households());
  perform pg_temp.sign_in(owner_user);
  assert (select balance_cents = 600 and role = 'owner' from public.list_my_households());
  perform pg_temp.sign_in(other_user);
  assert (select count(*) = 1 and bool_and(household_id = other_home and balance_cents = 0) from public.list_my_households());
  perform public.leave_household(other_home);
  assert not exists (select from public.list_my_households());
  perform pg_temp.sign_in(null);
  assert not exists (select from public.list_my_households());

  -- Signed-out callers and accounts without Google
  perform pg_temp.expect_error('Authentication is required', format('select public.accept_household_invite(%L, %L)', first_invite ->> 'code', 'Can'));
  perform pg_temp.expect_error('Authentication is required', format('select public.revoke_household_invite(%L)', first_invite ->> 'id'));
  perform pg_temp.sign_in(guest);
  perform pg_temp.expect_error('Google account', format('select public.accept_household_invite(%L, %L)', first_invite ->> 'code', 'Misafir'));

  reset role;
  assert not has_function_privilege('anon', 'public.create_household_invite(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.revoke_household_invite(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.accept_household_invite(text,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.list_my_households()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.drop_invites_after_departure()', 'EXECUTE')
    and not has_table_privilege('anon', 'public.household_invites', 'SELECT');
  assert to_regprocedure('public.join_household(text,text)') is null
    and to_regprocedure('public.rotate_household_join_code(uuid)') is null;
end;
$$;
rollback;
