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
  namesake_user uuid := gen_random_uuid();
  admin_user uuid := gen_random_uuid();
  home jsonb;
  code text;
  home_id uuid;
  a uuid;
  b uuid;
  namesake uuid;
  old_home jsonb;
  settled uuid;
  cleaning uuid := gen_random_uuid();
  namesake_cleaning uuid := gen_random_uuid();
  old_cleaning uuid := gen_random_uuid();
  deleted_cleaning uuid := gen_random_uuid();
  rejoined uuid;
  blocked boolean := false;
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{}'),
    (member_user, '{"providers":["google"]}', '{"full_name":"Deniz Gerçekisim"}'),
    (namesake_user, '{"providers":["google"]}', '{}'),
    (admin_user, '{"providers":["google"]}', '{}');
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('Hesap evi', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  a := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(namesake_user);
  namesake := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(member_user);
  insert into public.user_preferences (user_id) values (member_user);
  b := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;
  settled := public.create_expense_with_shares_atomic(home_id, b, 900, 'Kapanan market', 'Market', current_date,
    pg_temp.shares(a::text, '300', b::text, '300', namesake::text, '300'));
  set constraints all immediate;
  set constraints all deferred;
  perform public.record_debt_payment_atomic(home_id, a, b, 200, current_date, '');
  perform public.close_settlement_atomic(home_id, array[settled]);
  perform public.create_expense_with_shares_atomic(home_id, b, 100, 'Açık market', 'Market', current_date, pg_temp.shares(b::text, '100'));
  perform public.record_cleaning(cleaning, home_id, b, current_date, null, 'Balkon', false);
  perform public.record_cleaning(namesake_cleaning, home_id, namesake, current_date, null, 'Mutfak', false);
  perform public.record_cleaning(deleted_cleaning, home_id, namesake, current_date, null, 'Salon', false);
  perform public.rename_own_member(home_id, 'Deniz K.');
  perform public.delete_cleaning_log(home_id, deleted_cleaning);

  -- A second household that an administrator has already deleted.
  old_home := public.create_household('Silinen ev', 'Eski adım');
  reset role;
  insert into public.cleaning_logs (id, household_id, area_name, cleaner_name, cleaned_on)
  values (old_cleaning, home_id, 'Hol', 'Deniz', current_date);
  set local role service_role;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.admin_delete_household(admin_user, (old_home ->> 'household_id')::uuid, 'Silinen ev');

  -- An active membership always wins.
  perform pg_temp.expect_error('Leave all households', format('select public.prepare_account_deletion(%L)', member_user));
  reset role;
  begin
    delete from auth.users where id = member_user;
  exception when foreign_key_violation or restrict_violation then blocked := true;
  end;
  assert blocked, 'An account with an active membership was deleted';

  -- Leaving does not unlink the account by itself.
  set local role authenticated;
  perform pg_temp.sign_in(member_user);
  perform public.leave_household(home_id);
  perform pg_temp.expect_error('permission denied', format('select public.prepare_account_deletion(%L)', member_user));
  reset role;
  blocked := false;
  begin
    delete from auth.users where id = member_user;
  exception when foreign_key_violation or restrict_violation then blocked := true;
  end;
  assert blocked, 'An account with a linked inactive membership was deleted';

  set local role service_role;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.prepare_account_deletion(member_user);
  perform public.prepare_account_deletion(member_user);
  reset role;
  assert (select user_id is null and name = 'Ayrılan üye' and not active from public.members where id = b);
  assert (select name = 'Ece' and user_id = owner_user from public.members where id = a);
  assert (select count(*) = 2 from public.expenses where payer_member_id = b);
  assert (select settlement_run_id is not null from public.expenses where id = settled);

  -- Cleaning records and history change by ID only. The namesake keeps the name.
  assert (select cleaner_name = 'Ayrılan üye' and recorded_by_name = 'Ayrılan üye' from public.cleaning_logs where id = cleaning);
  assert (select cleaner_name = 'Deniz' and recorded_by_name = 'Ayrılan üye' from public.cleaning_logs where id = namesake_cleaning);
  assert (select cleaner_name = 'Deniz' from public.cleaning_logs where id = old_cleaning);
  assert not exists (select from public.household_audit_log where actor_user_id = member_user and actor_name <> 'Ayrılan üye');
  assert not exists (select from public.household_audit_log where member_names ->> b::text <> 'Ayrılan üye');
  assert not exists (
    select from public.household_audit_log log
    where log::text ~ 'Deniz K|Eski adım|Gerçekisim'
      or log::text like '%Deniz%' and not (log.record_id = namesake or log.actor_user_id = namesake_user
        or log.member_names ? namesake::text or log::text like '%' || namesake || '%')
  ), 'The history still names the deleted account';
  assert exists (select from public.household_audit_log where record_id = settled and entity = 'expense_participants'
    and after_values -> 'participants' @> jsonb_build_array(
      jsonb_build_object('member_id', a, 'name', 'Ece', 'share_cents', 300),
      jsonb_build_object('member_id', b, 'name', 'Ayrılan üye', 'share_cents', 300),
      jsonb_build_object('member_id', namesake, 'name', 'Deniz', 'share_cents', 300)));
  assert exists (select from public.household_audit_log where record_id = deleted_cleaning
    and member_names = jsonb_build_object(b, 'Ayrılan üye', namesake, 'Deniz'));
  assert exists (select from public.household_audit_log where entity = 'members' and record_id = namesake
    and entity_label = 'Deniz' and after_values ->> 'name' = 'Deniz' and actor_name = 'Deniz');

  -- Rejoining before the deletion creates a fresh membership that blocks it again.
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(member_user);
  rejoined := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;
  assert rejoined <> b;
  reset role;
  perform pg_temp.expect_error('Leave all households', format('select public.prepare_account_deletion(%L)', member_user));
  perform pg_temp.expect_error('members_active_requires_account', format('update public.members set user_id = null where id = %L', rejoined));
  set local role authenticated;
  perform public.leave_household(home_id);
  reset role;
  perform public.prepare_account_deletion(member_user);

  delete from auth.users where id = member_user;
  assert not exists (select from auth.users where id = member_user);
  assert not exists (select from public.user_preferences where user_id = member_user);
  assert (select count(*) = 2 from public.expenses where payer_member_id = b);

  -- The remaining owner closes the household and deletes the account.
  set local role authenticated;
  perform pg_temp.sign_in(namesake_user);
  perform public.leave_household(home_id);
  perform pg_temp.sign_in(owner_user);
  perform public.leave_household(home_id);
  reset role;
  perform public.prepare_account_deletion(owner_user);
  delete from auth.users where id = owner_user;
  assert (select owner_user_id is null from public.households where id = home_id);
  assert (select count(*) = 2 from public.settlements where household_id = home_id);

  -- The administrator can still rename and delete the closed household.
  set local role service_role;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.admin_update_household_name(admin_user, home_id, 'Kapanan ev');
  perform public.admin_delete_household(admin_user, home_id, 'Kapanan ev');
  assert not exists (select from public.households where id = home_id);

  -- An account without any household needs nothing.
  perform public.prepare_account_deletion(gen_random_uuid());
  assert not has_function_privilege('anon', 'public.prepare_account_deletion(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.prepare_account_deletion(uuid)', 'EXECUTE');
end;
$$;
rollback;
