-- Run after the migrations on a disposable database.
begin;
do $$
declare
  owner_user uuid := gen_random_uuid();
  friend_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  home jsonb;
  code text;
  home_id uuid;
  owner_member uuid;
  friend_member uuid;
  other_home jsonb;
  preset uuid;
  custom_area uuid;
  custom_log uuid := gen_random_uuid();
  deleted_log uuid := gen_random_uuid();
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{}'),
    (friend_user, '{"providers":["google"]}', '{}'),
    (other_user, '{"providers":["google"]}', '{}');

  set local role authenticated;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  home := public.create_household('Temizlik evi', 'Ece');
  code := public.create_household_invite((home ->> 'household_id')::uuid) ->> 'code';
  home_id := (home ->> 'household_id')::uuid;
  owner_member := (home ->> 'member_id')::uuid;

  perform set_config('request.jwt.claim.sub', friend_user::text, true);
  friend_member := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;
  select id into strict preset from public.cleaning_areas where name = 'Ocak' and household_id is null;

  perform public.record_cleaning(gen_random_uuid(), home_id, owner_member, date '2026-12-08', preset, null, false);
  perform public.record_cleaning(gen_random_uuid(), home_id, friend_member, date '2026-12-07', null, 'Oda kapısı', false);
  perform public.record_cleaning(custom_log, home_id, friend_member, date '2026-12-08', null, 'Çamaşır makinesi', true);
  perform public.record_cleaning(custom_log, home_id, friend_member, date '2026-12-08', null, 'Çamaşır makinesi', true);
  perform public.record_cleaning(gen_random_uuid(), home_id, friend_member, date '2026-12-06', null, '  ÇAMAŞIR   MAKİNESİ  ', true);
  perform public.record_cleaning(gen_random_uuid(), home_id, friend_member, date '2026-12-06', null, 'OCAK', true);

  assert (select count(*) = 1 from public.cleaning_logs where id = custom_log), 'A retry duplicated the log';
  assert exists (select 1 from public.cleaning_logs where area_name = 'Ocak' and cleaner_name = 'Ece' and cleaned_on = date '2026-12-08');
  assert exists (select 1 from public.cleaning_logs where area_name = 'Oda kapısı');
  assert (select count(*) = 1 from public.cleaning_areas where household_id = home_id), 'One-off or duplicate areas entered the catalog';

  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  select id into strict custom_area from public.cleaning_areas where name = 'Çamaşır makinesi' and household_id = home_id;
  perform public.record_cleaning(gen_random_uuid(), home_id, owner_member, date '2026-12-08', custom_area, null, false);

  assert (select recorded_by_name = 'Deniz' and cleaner_name = 'Deniz' from public.cleaning_logs where id = custom_log);
  perform public.record_cleaning(deleted_log, home_id, friend_member, date '2026-12-05', preset, null, false);
  assert (select recorded_by_name = 'Ece' and cleaner_name = 'Deniz' from public.cleaning_logs where id = deleted_log);
  assert not exists (select 1 from public.household_audit_log where entity = 'cleaning_logs'), 'Adding a log entered the audit history';

  perform set_config('request.jwt.claim.sub', other_user::text, true);
  begin
    perform public.delete_cleaning_log(home_id, deleted_log);
    raise exception 'A nonmember could delete a log';
  exception when raise_exception then
    assert sqlerrm like 'Household membership%', sqlerrm;
  end;

  perform set_config('request.jwt.claim.sub', friend_user::text, true);
  perform public.delete_cleaning_log(home_id, deleted_log);
  assert not exists (select 1 from public.cleaning_logs where id = deleted_log);
  assert (select count(*) = 1 from public.household_audit_log where entity = 'cleaning_logs' and action = 'delete'
    and record_id = deleted_log and entity_label = 'Ocak' and actor_name = 'Deniz' and after_values is null
    and before_values @> jsonb_build_object('area_name', 'Ocak', 'cleaned_on', '2026-12-05',
      'cleaner_member_id', friend_member, 'recorded_by_member_id', owner_member)
    and not before_values ?| array['cleaner_name', 'recorded_by_name']
    and member_names = jsonb_build_object(friend_member, 'Deniz', owner_member, 'Ece'));
  begin
    perform public.delete_cleaning_log(home_id, deleted_log);
    raise exception 'A missing log was deleted';
  exception when raise_exception then
    assert sqlerrm like 'Cleaning record not found%', sqlerrm;
  end;

  -- A record from before the member references keeps its readable name.
  reset role;
  insert into public.cleaning_logs (id, household_id, area_name, cleaner_name, cleaned_on)
  values (deleted_log, home_id, 'Hol', 'Deniz', date '2026-12-04');
  set local role authenticated;
  perform public.delete_cleaning_log(home_id, deleted_log);
  assert exists (select 1 from public.household_audit_log where entity = 'cleaning_logs' and entity_label = 'Hol'
    and before_values ->> 'cleaner_name' = 'Deniz' and member_names = '{}');

  perform set_config('request.jwt.claim.sub', other_user::text, true);
  other_home := public.create_household('Diğer ev', 'Mert');
  assert not exists (select 1 from public.cleaning_logs where household_id = home_id);
  assert not exists (select 1 from public.cleaning_areas where household_id = home_id);
  assert not has_table_privilege('authenticated', 'public.cleaning_logs', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('anon', 'public.cleaning_logs', 'SELECT');
  assert not has_function_privilege('anon', 'public.delete_cleaning_log(uuid,uuid)', 'EXECUTE');
  begin
    perform public.delete_cleaning_log((other_home ->> 'household_id')::uuid, custom_log);
    raise exception 'A log of another household was deleted';
  exception when raise_exception then
    assert sqlerrm like 'Cleaning record not found%', sqlerrm;
  end;

  begin
    perform public.record_cleaning(gen_random_uuid(), home_id, owner_member, current_date, preset, null, false);
    raise exception 'A nonmember could write a log';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.record_cleaning(gen_random_uuid(), (other_home ->> 'household_id')::uuid,
      (other_home ->> 'member_id')::uuid, current_date, custom_area, null, false);
    raise exception 'A different household could use the custom area';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.record_cleaning(gen_random_uuid(), (other_home ->> 'household_id')::uuid,
      owner_member, current_date, preset, null, false);
    raise exception 'A member from another household was accepted';
  exception when invalid_parameter_value then null;
  end;

  reset role;
  update auth.users set raw_app_meta_data = '{"providers":["anonymous"]}' where id = friend_user;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', friend_user::text, true);
  assert exists (select 1 from public.cleaning_logs where id = custom_log);
  begin
    perform public.record_cleaning(gen_random_uuid(), home_id, friend_member, current_date, preset, null, false);
    raise exception 'An unlinked account could write a log';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
