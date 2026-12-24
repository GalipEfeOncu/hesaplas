-- Names stay as they were on the day of the record. The member references let account
-- deletion find them. Earlier records have none, because a name alone can match two members.
alter table public.cleaning_logs
  add column recorded_by_name text,
  add column cleaner_member_id uuid references public.members(id) on delete set null,
  add column recorded_by_member_id uuid references public.members(id) on delete set null;

create or replace function public.record_cleaning(
  p_id uuid,
  p_household_id uuid,
  p_cleaner_id uuid,
  p_cleaned_on date,
  p_area_id uuid,
  p_area_name text,
  p_save_area boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  area_name text;
  area_key text;
  cleaner_name text;
  recorder public.members;
begin
  if not public.is_household_member(p_household_id) or not exists (
    select 1 from auth.users account
    where account.id = auth.uid()
      and coalesce(account.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google'
  ) then
    raise exception 'An active household membership and Google account are required' using errcode = '42501';
  end if;

  if exists (select 1 from public.cleaning_logs log where log.id = p_id and log.household_id = p_household_id) then
    return;
  end if;

  select member.name into cleaner_name
  from public.members member
  where member.id = p_cleaner_id and member.household_id = p_household_id and member.active;
  if not found then
    raise exception 'Cleaner must be an active member of this household' using errcode = '22023';
  end if;

  if p_area_id is not null then
    select area.name into area_name
    from public.cleaning_areas area
    where area.id = p_area_id and (area.household_id is null or area.household_id = p_household_id);
    if not found then
      raise exception 'Cleaning area is unavailable in this household' using errcode = '22023';
    end if;
  else
    area_name := btrim(regexp_replace(normalize(coalesce(p_area_name, '')), '[[:space:]]+', ' ', 'g'));
    if char_length(area_name) not between 1 and 80 then
      raise exception 'Cleaning area name must have 1 to 80 characters' using errcode = '22023';
    end if;
    area_key := lower(translate(area_name, 'IİŞĞÜÖÇ', 'ıişğüöç') collate "C");
    select coalesce((
      select area.name from public.cleaning_areas area
      where area.name_key = area_key and (area.household_id is null or area.household_id = p_household_id)
      order by area.household_id nulls first
      limit 1
    ), area_name) into area_name;
  end if;

  select * into recorder from public.members member
  where member.household_id = p_household_id and member.user_id = auth.uid();

  insert into public.cleaning_logs (
    id, household_id, area_name, cleaner_name, cleaned_on, cleaner_member_id, recorded_by_member_id, recorded_by_name
  )
  values (
    p_id, p_household_id, area_name, cleaner_name, p_cleaned_on, p_cleaner_id, recorder.id, recorder.name
  )
  on conflict (id) do nothing;

  if not found then
    if not exists (select 1 from public.cleaning_logs log where log.id = p_id and log.household_id = p_household_id) then
      raise exception 'Cleaning record could not be saved' using errcode = '23505';
    end if;
    return;
  end if;

  if p_area_id is null and p_save_area and not exists (
    select 1 from public.cleaning_areas area where area.household_id is null and area.name_key = area_key
  ) then
    insert into public.cleaning_areas (household_id, name) values (p_household_id, area_name)
    on conflict (household_id, name_key) do nothing;
  end if;
end;
$$;

create function public.delete_cleaning_log(p_household_id uuid, p_log_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
  v_log public.cleaning_logs;
begin
  delete from public.cleaning_logs
  where id = p_log_id and household_id = p_household_id
  returning * into v_log;
  if not found then
    raise exception 'Cleaning record not found';
  end if;

  insert into public.household_audit_log (
    household_id, actor_user_id, actor_name, action, entity, record_id, entity_label, before_values, member_names
  )
  values (
    p_household_id, v_self.user_id, v_self.name, 'delete', 'cleaning_logs', v_log.id, v_log.area_name,
    -- As in ledger entries, a known member is stored by ID and named in member_names.
    jsonb_strip_nulls(to_jsonb(v_log) || jsonb_build_object(
      'cleaner_name', case when v_log.cleaner_member_id is null then v_log.cleaner_name end,
      'recorded_by_name', case when v_log.recorded_by_member_id is null then v_log.recorded_by_name end)),
    (select coalesce(jsonb_object_agg(person.id, person.name), '{}'::jsonb)
     from (values (v_log.cleaner_member_id, v_log.cleaner_name),
                  (v_log.recorded_by_member_id, v_log.recorded_by_name)) as person(id, name)
     where person.id is not null)
  );
end;
$$;

revoke all on function public.delete_cleaning_log(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_cleaning_log(uuid, uuid) to authenticated;
