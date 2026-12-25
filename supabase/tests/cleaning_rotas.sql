-- Run after the migrations on a disposable database.
begin;

-- The turn first, then the others in order, then the due date.
create function pg_temp.rota_state(p_rota_id uuid) returns text language sql as $$
  select string_agg(member.name, ' ' order by turn.position) || ' ' || rota.due_on
  from public.cleaning_rotas rota
  join public.cleaning_rota_members turn on turn.rota_id = rota.id
  join public.members member on member.id = turn.member_id
  where rota.id = p_rota_id
  group by rota.id;
$$;

do $$
declare
  owner_user uuid := gen_random_uuid();
  deniz_user uuid := gen_random_uuid();
  mert_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  home jsonb;
  code text;
  home_id uuid;
  ece uuid;
  deniz uuid;
  mert uuid;
  other_home jsonb;
  oven uuid;
  hall uuid;
  balcony uuid;
  custom_area uuid;
  rota uuid := gen_random_uuid();
  hall_rota uuid := gen_random_uuid();
  mert_rota uuid := gen_random_uuid();
  log_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{}'),
    (deniz_user, '{"providers":["google"]}', '{}'),
    (mert_user, '{"providers":["google"]}', '{}'),
    (other_user, '{"providers":["google"]}', '{}');

  set local role authenticated;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  home := public.create_household('Sıralı ev', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  ece := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform set_config('request.jwt.claim.sub', mert_user::text, true);
  mert := (public.accept_household_invite(code, 'Mert') ->> 'member_id')::uuid;
  perform set_config('request.jwt.claim.sub', deniz_user::text, true);
  deniz := (public.accept_household_invite(code, 'Deniz') ->> 'member_id')::uuid;

  select id into strict oven from public.cleaning_areas where name = 'Ocak' and household_id is null;
  select id into strict hall from public.cleaning_areas where name = 'Hol' and household_id is null;
  select id into strict balcony from public.cleaning_areas where name = 'Balkon' and household_id is null;

  -- A household without a rota records as before.
  perform public.record_cleaning(gen_random_uuid(), home_id, deniz, date '2026-12-01', oven, null, false);
  assert not exists (select 1 from public.cleaning_rotas);

  -- Any member can set up a rota. The first person is on turn.
  perform public.save_cleaning_rota(rota, home_id, oven, 7, date '2026-12-08', true, array[ece, deniz, mert]);
  assert pg_temp.rota_state(rota) = 'Ece Deniz Mert 2026-12-08', pg_temp.rota_state(rota);

  -- The member on turn cleans, and a repeated save does not count twice.
  perform public.record_cleaning(log_id, home_id, ece, date '2026-12-09', oven, null, false);
  perform public.record_cleaning(log_id, home_id, ece, date '2026-12-09', oven, null, false);
  assert pg_temp.rota_state(rota) = 'Deniz Mert Ece 2026-12-16', pg_temp.rota_state(rota);
  assert (select cleaner_member_id = ece from public.cleaning_logs where id = log_id);

  -- Someone else cleans, here with the area typed by hand: the date moves, the turn stays.
  perform public.record_cleaning(gen_random_uuid(), home_id, mert, date '2026-12-12', null, ' ocak ', false);
  assert pg_temp.rota_state(rota) = 'Deniz Mert Ece 2026-12-19', pg_temp.rota_state(rota);

  -- An older record and a record of another area change nothing.
  perform public.record_cleaning(gen_random_uuid(), home_id, deniz, date '2026-12-11', oven, null, false);
  perform public.record_cleaning(gen_random_uuid(), home_id, deniz, date '2026-12-14', hall, null, false);
  perform public.record_cleaning(gen_random_uuid(), home_id, deniz, date '2026-12-14', null, 'Oda kapısı', false);
  assert pg_temp.rota_state(rota) = 'Deniz Mert Ece 2026-12-19', pg_temp.rota_state(rota);

  -- A record on the same day as the latest one still counts.
  perform public.record_cleaning(gen_random_uuid(), home_id, deniz, date '2026-12-12', oven, null, false);
  assert pg_temp.rota_state(rota) = 'Mert Ece Deniz 2026-12-19', pg_temp.rota_state(rota);

  -- Deleting a record does not move the turn back.
  perform public.delete_cleaning_log(home_id, log_id);
  assert pg_temp.rota_state(rota) = 'Mert Ece Deniz 2026-12-19', pg_temp.rota_state(rota);

  -- Skipping passes the turn and keeps the date. Two people skipping the same turn pass it once.
  perform public.skip_cleaning_turn(home_id, rota, mert);
  perform public.skip_cleaning_turn(home_id, rota, mert);
  assert pg_temp.rota_state(rota) = 'Ece Deniz Mert 2026-12-19', pg_temp.rota_state(rota);

  -- A paused rota stands still.
  perform public.save_cleaning_rota(rota, home_id, oven, 7, date '2026-12-19', false, array[ece, deniz, mert]);
  perform public.record_cleaning(gen_random_uuid(), home_id, ece, date '2026-12-18', oven, null, false);
  begin
    perform public.skip_cleaning_turn(home_id, rota, ece);
    raise exception 'A paused rota was skipped';
  exception when raise_exception then
    assert sqlerrm = 'Cleaning rota not found', sqlerrm;
  end;
  assert pg_temp.rota_state(rota) = 'Ece Deniz Mert 2026-12-19', pg_temp.rota_state(rota);

  -- Editing replaces the order, frequency and date.
  perform public.save_cleaning_rota(rota, home_id, oven, 3, date '2026-12-20', true, array[deniz, ece, mert]);
  assert pg_temp.rota_state(rota) = 'Deniz Ece Mert 2026-12-20', pg_temp.rota_state(rota);
  assert (select every_days = 3 and active from public.cleaning_rotas where id = rota);

  begin
    perform public.save_cleaning_rota(gen_random_uuid(), home_id, oven, 7, date '2026-12-20', true, array[ece]);
    raise exception 'An area got a second rota';
  exception when raise_exception then
    assert sqlerrm = 'This area already has a cleaning rota', sqlerrm;
  end;
  begin
    perform public.save_cleaning_rota(gen_random_uuid(), home_id, hall, 7, date '2026-12-20', true, array[ece, ece]);
    raise exception 'A member was listed twice';
  exception when raise_exception then
    assert sqlerrm = 'Member not found', sqlerrm;
  end;
  begin
    perform public.save_cleaning_rota(gen_random_uuid(), home_id, hall, 7, date '2026-12-20', true, '{}');
    raise exception 'A rota without members was saved';
  exception when raise_exception then
    assert sqlerrm = 'A cleaning rota needs a member', sqlerrm;
  end;
  begin
    perform public.save_cleaning_rota(gen_random_uuid(), home_id, hall, 0, date '2026-12-20', true, array[ece]);
    raise exception 'A frequency of zero days was saved';
  exception when check_violation then null;
  end;

  -- Another household sees nothing and cannot use the area, the rota or its members.
  perform public.record_cleaning(gen_random_uuid(), home_id, ece, date '2026-12-01', null, 'Kiler', true);
  select id into strict custom_area from public.cleaning_areas where household_id = home_id;
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  other_home := public.create_household('Diğer ev', 'Can');
  assert not exists (select 1 from public.cleaning_rotas), 'A rota of another household is visible';
  assert not exists (select 1 from public.cleaning_rota_members), 'Rota members of another household are visible';
  begin
    perform public.skip_cleaning_turn(home_id, rota, deniz);
    raise exception 'A nonmember skipped a turn';
  exception when raise_exception then
    assert sqlerrm = 'Household membership is required', sqlerrm;
  end;
  begin
    perform public.skip_cleaning_turn((other_home ->> 'household_id')::uuid, rota, deniz);
    raise exception 'A rota of another household was skipped';
  exception when raise_exception then
    assert sqlerrm = 'Cleaning rota not found', sqlerrm;
  end;
  begin
    perform public.delete_cleaning_rota((other_home ->> 'household_id')::uuid, rota);
    raise exception 'A rota of another household was deleted';
  exception when raise_exception then
    assert sqlerrm = 'Cleaning rota not found', sqlerrm;
  end;
  begin
    perform public.save_cleaning_rota(rota, (other_home ->> 'household_id')::uuid, hall, 7, date '2026-12-20', true,
      array[(other_home ->> 'member_id')::uuid]);
    raise exception 'A rota of another household was replaced';
  exception when raise_exception then
    assert sqlerrm = 'Cleaning rota not found', sqlerrm;
  end;
  begin
    perform public.save_cleaning_rota(gen_random_uuid(), (other_home ->> 'household_id')::uuid, hall, 7,
      date '2026-12-20', true, array[ece]);
    raise exception 'A member of another household entered a rota';
  exception when raise_exception then
    assert sqlerrm = 'Member not found', sqlerrm;
  end;
  begin
    perform public.save_cleaning_rota(gen_random_uuid(), (other_home ->> 'household_id')::uuid, custom_area, 7,
      date '2026-12-20', true, array[(other_home ->> 'member_id')::uuid]);
    raise exception 'An area of another household got a rota';
  exception when raise_exception then
    assert sqlerrm like 'Cleaning area is unavailable%', sqlerrm;
  end;
  perform public.record_cleaning(gen_random_uuid(), (other_home ->> 'household_id')::uuid,
    (other_home ->> 'member_id')::uuid, date '2026-12-24', oven, null, false);

  assert not has_table_privilege('authenticated', 'public.cleaning_rotas', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('authenticated', 'public.cleaning_rota_members', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('anon', 'public.cleaning_rotas', 'SELECT');
  assert not has_table_privilege('anon', 'public.cleaning_rota_members', 'SELECT');
  assert not has_function_privilege('anon', 'public.save_cleaning_rota(uuid,uuid,uuid,integer,date,boolean,uuid[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.skip_cleaning_turn(uuid,uuid,uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.delete_cleaning_rota(uuid,uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.pass_cleaning_turn(uuid,uuid)', 'EXECUTE');

  -- A removed member who was on turn: the next one takes over. A rota left empty goes away.
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  assert pg_temp.rota_state(rota) = 'Deniz Ece Mert 2026-12-20', pg_temp.rota_state(rota);
  perform public.save_cleaning_rota(hall_rota, home_id, hall, 7, date '2026-12-21', true, array[deniz]);
  perform public.save_cleaning_rota(mert_rota, home_id, balcony, 7, date '2026-12-22', true, array[mert, ece]);
  perform public.remove_household_member(home_id, deniz);
  assert pg_temp.rota_state(rota) = 'Ece Mert 2026-12-20', pg_temp.rota_state(rota);
  assert not exists (select 1 from public.cleaning_rotas where id = hall_rota), 'An empty rota remained';
  begin
    perform public.save_cleaning_rota(rota, home_id, oven, 3, date '2026-12-20', true, array[deniz, ece]);
    raise exception 'A former member entered a rota';
  exception when raise_exception then
    assert sqlerrm = 'Member not found', sqlerrm;
  end;

  -- A member who leaves drops out too, and the order still works. The account can then be deleted.
  perform set_config('request.jwt.claim.sub', mert_user::text, true);
  perform public.leave_household(home_id);
  assert not exists (select 1 from public.cleaning_rotas), 'A former member still sees rotas';
  reset role;
  perform public.prepare_account_deletion(mert_user);
  delete from auth.users where id = mert_user;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  assert pg_temp.rota_state(mert_rota) = 'Ece 2026-12-22', pg_temp.rota_state(mert_rota);
  perform public.record_cleaning(gen_random_uuid(), home_id, ece, date '2026-12-21', oven, null, false);
  assert pg_temp.rota_state(rota) = 'Ece 2026-12-24', pg_temp.rota_state(rota);

  perform public.delete_cleaning_rota(home_id, mert_rota);
  assert not exists (select 1 from public.cleaning_rotas where id = mert_rota);

  -- An administrator can still delete a household that has a rota.
  reset role;
  perform public.admin_delete_household(owner_user, home_id, 'Sıralı ev');
  assert not exists (select 1 from public.cleaning_rotas where household_id = home_id);
end;
$$;
rollback;
