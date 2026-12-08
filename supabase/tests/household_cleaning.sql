-- Run after the migrations on a disposable database.
begin;
do $$
declare
  owner_user uuid := gen_random_uuid();
  friend_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  owner_member uuid;
  friend_member uuid;
  other_home jsonb;
  preset uuid;
  custom_area uuid;
  custom_log uuid := gen_random_uuid();
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{}'),
    (friend_user, '{"providers":["google"]}', '{}'),
    (other_user, '{"providers":["google"]}', '{}');

  set local role authenticated;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  home := public.create_household('Temizlik evi', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  owner_member := (home ->> 'member_id')::uuid;

  perform set_config('request.jwt.claim.sub', friend_user::text, true);
  friend_member := (public.join_household(home ->> 'join_code', 'Deniz') ->> 'member_id')::uuid;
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

  perform set_config('request.jwt.claim.sub', other_user::text, true);
  other_home := public.create_household('Diğer ev', 'Mert');
  assert not exists (select 1 from public.cleaning_logs where household_id = home_id);
  assert not exists (select 1 from public.cleaning_areas where household_id = home_id);
  assert not has_table_privilege('authenticated', 'public.cleaning_logs', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('anon', 'public.cleaning_logs', 'SELECT');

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
