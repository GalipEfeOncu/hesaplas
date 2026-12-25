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
  -- Published examples, not real accounts.
  iban text := 'TR330006100519786457841326';
  other_iban text := 'TR320010009999901234567890';
  owner_user uuid := gen_random_uuid();
  member_user uuid := gen_random_uuid();
  removed_user uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  home jsonb;
  home_id uuid;
  code text;
  b uuid;
  c uuid;
  invalid text;
  set_sql text := 'select public.set_my_iban(%L, %L)';
begin
  insert into auth.users (id, raw_app_meta_data) values
    (owner_user, '{"providers":["google"]}'), (member_user, '{"providers":["google"]}'),
    (removed_user, '{"providers":["google"]}'), (stranger, '{"providers":["google"]}'), (guest, '{}');
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  home := public.create_household('IBAN evi', 'Ada');
  home_id := (home ->> 'household_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform pg_temp.sign_in(member_user);
  b := (public.accept_household_invite(code, 'Berk') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(removed_user);
  c := (public.accept_household_invite(code, 'Cem') ->> 'member_id')::uuid;
  perform pg_temp.sign_in(stranger);
  perform public.create_household('Başka ev', 'Mert');

  -- Members save only their own IBAN, and only a valid Turkish one.
  perform pg_temp.sign_in(member_user);
  foreach invalid in array array['', 'TR330006100519786457841327', 'TR33000610051978645784132', 'TR3300061005197864578413260',
      'tr330006100519786457841326', 'TR33 0006 1005 1978 6457 8413 26', 'DE89370400440532013000', E'TR330006100519786457841326\n'] loop
    perform pg_temp.expect_error('IBAN is not valid', format(set_sql, home_id, invalid));
  end loop;
  perform public.set_my_iban(home_id, other_iban);
  perform public.set_my_iban(home_id, iban);
  perform pg_temp.sign_in(removed_user);
  perform public.set_my_iban(home_id, other_iban);
  perform pg_temp.expect_error('permission denied', format('update public.member_payment_details set iban = %L', iban));
  perform pg_temp.expect_error('permission denied', 'delete from public.member_payment_details');
  perform pg_temp.expect_error('permission denied',
    format('insert into public.member_payment_details values (%L, %L, %L)', home ->> 'member_id', home_id, iban));

  -- Housemates see it, other people do not.
  perform pg_temp.sign_in(owner_user);
  assert (select count(*) = 2 from public.member_payment_details);
  assert (select details.iban = 'TR330006100519786457841326' from public.member_payment_details details where member_id = b);
  perform pg_temp.sign_in(stranger);
  assert (select count(*) = 0 from public.member_payment_details), 'Another household sees an IBAN';
  perform pg_temp.expect_error('Household membership is required', format(set_sql, home_id, iban));
  perform pg_temp.sign_in(guest);
  perform pg_temp.expect_error('A Google account is required', format(set_sql, home_id, iban));
  reset role;
  set local role anon;
  perform pg_temp.expect_error('permission denied', 'select * from public.member_payment_details');
  perform pg_temp.expect_error('permission denied', format(set_sql, home_id, iban));
  reset role;

  -- Removal, leaving and account deletion.
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  perform public.remove_household_member(home_id, c);
  assert (select array_agg(member_id) = array[b] from public.member_payment_details), 'A removed member keeps an IBAN';
  perform pg_temp.sign_in(removed_user);
  assert (select count(*) = 0 from public.member_payment_details), 'A removed member still sees an IBAN';
  perform pg_temp.sign_in(member_user);
  perform public.set_my_iban(home_id, null);
  assert (select count(*) = 0 from public.member_payment_details), 'The IBAN was not removed';
  perform public.set_my_iban(home_id, iban);
  perform public.leave_household(home_id);
  reset role;
  assert (select count(*) = 0 from public.member_payment_details), 'A departed member keeps an IBAN';
  perform public.prepare_account_deletion(member_user);
  delete from auth.users where id = member_user;

  assert not exists (select 1 from public.household_audit_log log
    where log.before_values::text ~ 'TR[0-9]{24}' or log.after_values::text ~ 'TR[0-9]{24}' or log.entity_label ~ 'TR[0-9]{24}'),
    'An IBAN reached the audit log';

  -- Deleting a whole household takes the IBAN along.
  set local role authenticated;
  perform pg_temp.sign_in(owner_user);
  perform public.set_my_iban(home_id, iban);
  reset role;
  perform public.admin_delete_household(stranger, home_id, 'IBAN evi');
  assert (select count(*) = 0 from public.member_payment_details);
end;
$$;

rollback;
