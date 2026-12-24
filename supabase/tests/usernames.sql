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
  invited_user uuid := gen_random_uuid();
  namesake_user uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  unnamed uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  home_id uuid;
  other_home uuid;
  result jsonb;
  invite_id uuid;
  handle text;
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{"full_name":"Ece Işık"}'),
    (invited_user, '{"providers":["google"]}', '{"name":"ÇAĞRI İnce-Öz"}'),
    (namesake_user, '{"providers":["google"]}', '{"full_name":"Çağrı İnce Öz"}'),
    (stranger, '{"providers":["google"]}', '{"full_name":"Hesaplaş Destek"}'),
    (unnamed, '{"providers":["google"]}', '{"full_name":"李"}'),
    (guest, '{"providers":["anonymous"]}', '{}');

  -- Assigned handles are plain letters, stable and unique.
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  assert public.get_my_username() = 'ece_isik' and public.get_my_username() = 'ece_isik';
  perform pg_temp.sign_in(invited_user);
  assert public.get_my_username() = 'cagri_ince_oz';
  perform pg_temp.sign_in(namesake_user);
  assert public.get_my_username() ~ '^cagri_ince_oz_[0-9]{4}$';
  perform pg_temp.sign_in(stranger);
  assert public.get_my_username() ~ '^uye_[0-9]{4}$';
  perform pg_temp.sign_in(unnamed);
  assert public.get_my_username() ~ '^uye_[0-9]{4}$';

  -- Changing it
  perform pg_temp.sign_in(invited_user);
  assert public.set_my_username(' @Cagri_1 ') = '{"status": "saved", "username": "cagri_1"}';
  assert public.set_my_username('cagri_1') ->> 'status' = 'saved';
  foreach handle in array array['ab', 'çağrı', 'a b c', 'nokta.li', repeat('a', 21), ''] loop
    perform pg_temp.expect_error('Username is not valid', format('select public.set_my_username(%L)', handle));
  end loop;
  perform pg_temp.expect_error('Username is not valid', 'select public.set_my_username(null)');
  assert public.set_my_username('ECE_ISIK') = '{"status": "taken"}' and public.set_my_username('destek') = '{"status": "taken"}'
    and public.set_my_username('hesaplas_ekip') = '{"status": "taken"}';
  assert public.get_my_username() = 'cagri_1';

  -- Nobody can list or read the handles of others.
  assert (select count(*) = 1 from public.user_profiles);
  perform pg_temp.expect_error('permission denied', 'update public.user_profiles set username = ''baska''');
  perform pg_temp.expect_error('permission denied', format('select public.assign_username(%L)', owner_user));

  perform pg_temp.sign_in(owner_user);
  home_id := (public.create_household('Davet evi', 'Ece') ->> 'household_id')::uuid;
  assert public.invite_household_member(home_id, 'cagri_ince_oz') = '{"status": "not_found"}';
  assert public.invite_household_member(home_id, null) = '{"status": "not_found"}';
  assert public.invite_household_member(home_id, 'ece_isik') = '{"status": "already_member"}';

  -- Joining a household is enough to get a handle.
  reset role;
  delete from public.user_profiles where user_id = namesake_user;
  set local role authenticated;
  result := public.create_household_invite(home_id);
  perform pg_temp.sign_in(namesake_user);
  assert public.accept_household_invite(result ->> 'code', 'Çağrı') ->> 'status' = 'joined';
  assert (select username ~ '^cagri_ince_oz(_[0-9]{4})?$' from public.user_profiles where user_id = namesake_user);
  perform public.leave_household(home_id);
  perform pg_temp.sign_in(owner_user);
  result := public.invite_household_member(home_id, '@Cagri_1');
  invite_id := (result ->> 'id')::uuid;
  assert result @> '{"status": "invited", "username": "cagri_1"}';
  assert public.invite_household_member(home_id, 'cagri_1') = '{"status": "already_invited"}';
  assert (select count(*) = 1 and bool_and(id = invite_id and status = 'pending') from (
    select id, status from public.household_member_invites) as visible);
  perform pg_temp.expect_error('permission denied', 'select invited_user_id from public.household_member_invites');
  perform pg_temp.expect_error('permission denied', 'update public.household_member_invites set status = ''pending''');

  -- Being invited gives no access, and only the invited account can answer.
  perform pg_temp.sign_in(stranger);
  assert not exists (select from public.list_my_invites()) and not exists (select id from public.household_member_invites);
  perform pg_temp.expect_error('Invite not found', format('select public.respond_to_household_invite(%L, true, %L)', invite_id, 'Yabancı'));
  perform pg_temp.expect_error('Invite not found', format('select public.revoke_member_invite(%L)', invite_id));
  perform pg_temp.expect_error('ousehold membership', format('select public.invite_household_member(%L, %L)', home_id, 'cagri_1'));
  perform pg_temp.sign_in(invited_user);
  assert not exists (select from public.members where household_id = home_id);
  assert (select count(*) = 1 and bool_and(id = invite_id and household_name = 'Davet evi' and invited_by_name = 'Ece'
    and invited_by_username = 'ece_isik' and member_count = 1) from public.list_my_invites());
  perform pg_temp.expect_error('Name must have', format('select public.respond_to_household_invite(%L, true)', invite_id));

  -- A declined invite is hidden, cannot be revoked away and blocks another one until it expires.
  assert public.respond_to_household_invite(invite_id, false) = '{"status": "declined"}';
  assert not exists (select from public.list_my_invites());
  perform pg_temp.expect_error('Invite not found', format('select public.respond_to_household_invite(%L, true, %L)', invite_id, 'Çağrı'));
  perform pg_temp.sign_in(owner_user);
  perform pg_temp.expect_error('Invite not found', format('select public.revoke_member_invite(%L)', invite_id));
  assert public.invite_household_member(home_id, 'cagri_1') = '{"status": "declined"}';
  reset role;
  update public.household_member_invites set expires_at = now() where id = invite_id;
  set local role authenticated;
  result := public.invite_household_member(home_id, 'cagri_1');
  assert result ->> 'status' = 'invited';

  -- Revoking and accepting
  perform public.revoke_member_invite((result ->> 'id')::uuid);
  invite_id := (public.invite_household_member(home_id, 'cagri_1') ->> 'id')::uuid;
  perform pg_temp.sign_in(invited_user);
  perform pg_temp.expect_error('Invite not found', format('select public.respond_to_household_invite(%L, true, %L)', result ->> 'id', 'Çağrı'));
  result := public.respond_to_household_invite(invite_id, true, ' Çağrı ');
  assert result @> jsonb_build_object('status', 'joined', 'household_id', home_id, 'member_name', 'Çağrı', 'role', 'member');
  assert (select count(*) = 1 from public.list_my_households());
  perform pg_temp.expect_error('Invite not found', format('select public.respond_to_household_invite(%L, true, %L)', invite_id, 'Çağrı'));
  perform pg_temp.expect_error('Only the household owner', format('select public.invite_household_member(%L, %L)', home_id, 'ece_isik'));

  -- An expired invite cannot be accepted. One to another account survives a departure.
  perform pg_temp.sign_in(namesake_user);
  handle := public.get_my_username();
  perform pg_temp.sign_in(owner_user);
  invite_id := (public.invite_household_member(home_id, handle) ->> 'id')::uuid;
  perform pg_temp.sign_in(invited_user);
  perform public.leave_household(home_id);
  perform pg_temp.sign_in(namesake_user);
  assert exists (select from public.list_my_invites());
  reset role;
  update public.household_member_invites set expires_at = now() where id = invite_id;
  set local role authenticated;
  assert not exists (select from public.list_my_invites());
  perform pg_temp.expect_error('Invite not found', format('select public.respond_to_household_invite(%L, true, %L)', invite_id, 'Çağrı'));

  -- The limit covers all households of the account, and closing a household drops its invites.
  reset role;
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
  select gen_random_uuid(), '{"providers":["google"]}', jsonb_build_object('full_name', 'Toplu ' || i) from generate_series(1, 11) i;
  perform public.assign_username(id) from auth.users where raw_user_meta_data ->> 'full_name' like 'Toplu %';
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  other_home := (public.create_household('İkinci ev', 'Ece') ->> 'household_id')::uuid;
  for i in 1..10 loop
    assert public.invite_household_member(case when i <= 5 then home_id else other_home end, 'toplu_' || i) ->> 'status' = 'invited';
  end loop;
  perform pg_temp.expect_error('Too many active invites', format('select public.invite_household_member(%L, %L)', other_home, 'toplu_11'));
  perform public.leave_household(other_home);
  assert public.invite_household_member(home_id, 'toplu_11') ->> 'status' = 'invited';

  -- Guessing handles is limited together with guessing codes.
  perform pg_temp.sign_in(stranger);
  other_home := (public.create_household('Tahmin evi', 'Tahminci') ->> 'household_id')::uuid;
  for i in 1..9 loop
    assert public.invite_household_member(other_home, 'yok_' || i) = '{"status": "not_found"}';
  end loop;
  assert public.set_my_username('ece_isik') = '{"status": "taken"}';
  assert public.invite_household_member(other_home, 'ece_isik') = '{"status": "limited"}'
    and public.set_my_username('yeni_ad') = '{"status": "limited"}'
    and public.accept_household_invite('EV-AAAAAAAA', 'Tahminci') = '{"status": "limited"}';

  -- Signed-out callers and accounts without Google
  perform pg_temp.sign_in(null);
  perform pg_temp.expect_error('Authentication is required', 'select public.get_my_username()');
  perform pg_temp.expect_error('Authentication is required', format('select public.invite_household_member(%L, %L)', home_id, 'cagri_1'));
  assert not exists (select from public.list_my_invites());
  perform pg_temp.sign_in(guest);
  perform pg_temp.expect_error('Google account', 'select public.get_my_username()');
  perform pg_temp.expect_error('Google account', format('select public.respond_to_household_invite(%L, true, %L)', invite_id, 'Misafir'));

  -- Deleting an account removes its handle and its invites.
  reset role;
  perform public.prepare_account_deletion(invited_user);
  delete from auth.users where id = invited_user;
  assert not exists (select from public.user_profiles where user_id = invited_user or username = 'cagri_1')
    and not exists (select from public.household_member_invites where invited_user_id = invited_user or invited_username = 'cagri_1');

  assert not has_function_privilege('anon', 'public.get_my_username()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_my_username(text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.invite_household_member(uuid,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.revoke_member_invite(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.list_my_invites()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.respond_to_household_invite(uuid,boolean,text)', 'EXECUTE')
    and not has_table_privilege('anon', 'public.user_profiles', 'SELECT')
    and not has_table_privilege('authenticated', 'public.user_profiles', 'INSERT, UPDATE, DELETE, TRUNCATE');
end;
$$;
rollback;
