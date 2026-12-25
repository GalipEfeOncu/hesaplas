-- An optional order of members for one cleaning area. The member with the lowest
-- position is on turn; passing the turn moves that member to the end. A member who
-- drops out therefore never leaves the rota pointing at someone who is gone.
create table public.cleaning_rotas (
  id uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  area_id uuid not null references public.cleaning_areas(id) on delete cascade,
  every_days integer not null check (every_days between 1 and 365),
  due_on date not null,
  active boolean not null default true,
  unique (household_id, area_id)
);

create table public.cleaning_rota_members (
  rota_id uuid not null references public.cleaning_rotas(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  position integer not null,
  primary key (rota_id, member_id),
  unique (rota_id, position)
);
create index cleaning_rota_members_member_idx on public.cleaning_rota_members (member_id);

alter table public.cleaning_rotas enable row level security;
alter table public.cleaning_rota_members enable row level security;

revoke all on public.cleaning_rotas, public.cleaning_rota_members from public, anon, authenticated;
grant select on public.cleaning_rotas, public.cleaning_rota_members to authenticated;

create policy cleaning_rotas_select_member on public.cleaning_rotas
for select to authenticated
using (public.is_household_member(household_id));

create policy cleaning_rota_members_select_member on public.cleaning_rota_members
for select to authenticated
using (exists (
  select 1 from public.cleaning_rotas rota
  where rota.id = rota_id and public.is_household_member(rota.household_id)
));

-- The caller holds the household lock. Nothing happens if someone else is on turn.
create function public.pass_cleaning_turn(p_rota_id uuid, p_member_id uuid)
returns void language sql set search_path = '' as $$
  update public.cleaning_rota_members turn
  set position = (select max(other.position) + 1 from public.cleaning_rota_members other where other.rota_id = p_rota_id)
  where turn.rota_id = p_rota_id and turn.member_id = p_member_id
    and turn.position = (select min(other.position) from public.cleaning_rota_members other where other.rota_id = p_rota_id);
$$;
revoke all on function public.pass_cleaning_turn(uuid, uuid) from public, anon, authenticated;

-- Creates or replaces a rota. The first member in the list is on turn.
create function public.save_cleaning_rota(
  p_id uuid,
  p_household_id uuid,
  p_area_id uuid,
  p_every_days integer,
  p_due_on date,
  p_active boolean,
  p_member_ids uuid[]
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);

  if not exists (
    select 1 from public.cleaning_areas area
    where area.id = p_area_id and (area.household_id is null or area.household_id = p_household_id)
  ) then
    raise exception 'Cleaning area is unavailable in this household';
  end if;
  if p_due_on is null or p_due_on not between date '0001-01-01' and date '9999-12-31' then
    raise exception 'Date is out of range';
  end if;
  if coalesce(cardinality(p_member_ids), 0) = 0 then
    raise exception 'A cleaning rota needs a member';
  end if;
  if (
    select count(*) from public.members member
    where member.household_id = p_household_id and member.active and member.id = any(p_member_ids)
  ) <> cardinality(p_member_ids) then
    raise exception 'Member not found';
  end if;
  if exists (
    select 1 from public.cleaning_rotas rota
    where rota.household_id = p_household_id and rota.area_id = p_area_id and rota.id <> p_id
  ) then
    raise exception 'This area already has a cleaning rota';
  end if;

  insert into public.cleaning_rotas as rota (id, household_id, area_id, every_days, due_on, active)
  values (p_id, p_household_id, p_area_id, p_every_days, p_due_on, p_active)
  on conflict (id) do update
    set area_id = excluded.area_id, every_days = excluded.every_days,
        due_on = excluded.due_on, active = excluded.active
    where rota.household_id = p_household_id;
  if not found then
    raise exception 'Cleaning rota not found';
  end if;

  delete from public.cleaning_rota_members where rota_id = p_id;
  insert into public.cleaning_rota_members (rota_id, member_id, position)
  select p_id, chosen.member_id, chosen.position
  from unnest(p_member_ids) with ordinality as chosen(member_id, position);
end;
$$;

-- The caller names the member it saw on turn, so two people skipping at once pass the turn only once.
create function public.skip_cleaning_turn(p_household_id uuid, p_rota_id uuid, p_member_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  if not exists (
    select 1 from public.cleaning_rotas rota
    where rota.id = p_rota_id and rota.household_id = p_household_id and rota.active
  ) then
    raise exception 'Cleaning rota not found';
  end if;
  perform public.pass_cleaning_turn(p_rota_id, p_member_id);
end;
$$;

create function public.delete_cleaning_rota(p_household_id uuid, p_rota_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  delete from public.cleaning_rotas where id = p_rota_id and household_id = p_household_id;
  if not found then
    raise exception 'Cleaning rota not found';
  end if;
end;
$$;

revoke all on function public.save_cleaning_rota(uuid, uuid, uuid, integer, date, boolean, uuid[]) from public, anon, authenticated;
revoke all on function public.skip_cleaning_turn(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.delete_cleaning_rota(uuid, uuid) from public, anon, authenticated;
grant execute on function public.save_cleaning_rota(uuid, uuid, uuid, integer, date, boolean, uuid[]) to authenticated;
grant execute on function public.skip_cleaning_turn(uuid, uuid, uuid) to authenticated;
grant execute on function public.delete_cleaning_rota(uuid, uuid) to authenticated;

-- A trigger covers every way of leaving a household. Callers already hold the household lock.
create function public.leave_cleaning_rotas()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cleaning_rota_members where member_id = new.id;
  delete from public.cleaning_rotas rota
  where rota.household_id = new.household_id
    and not exists (select 1 from public.cleaning_rota_members member where member.rota_id = rota.id);
  return null;
end;
$$;
revoke all on function public.leave_cleaning_rotas() from public, anon, authenticated;

create trigger leave_cleaning_rotas after update of active on public.members
for each row when (old.active and not new.active) execute function public.leave_cleaning_rotas();

-- As before, and the area's rota moves on in the same transaction.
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
  v_area_id uuid;
  v_area_name text;
  v_area_key text;
  v_listed_name text;
  v_cleaner_name text;
  v_recorder public.members;
  v_rota_id uuid;
begin
  if not public.is_household_member(p_household_id) or not exists (
    select 1 from auth.users account
    where account.id = auth.uid()
      and coalesce(account.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google'
  ) then
    raise exception 'An active household membership and Google account are required' using errcode = '42501';
  end if;
  v_recorder := public.lock_household_as_member(p_household_id);

  if exists (select 1 from public.cleaning_logs log where log.id = p_id and log.household_id = p_household_id) then
    return;
  end if;

  select member.name into v_cleaner_name
  from public.members member
  where member.id = p_cleaner_id and member.household_id = p_household_id and member.active;
  if not found then
    raise exception 'Cleaner must be an active member of this household' using errcode = '22023';
  end if;

  if p_area_id is not null then
    select area.id, area.name into v_area_id, v_area_name
    from public.cleaning_areas area
    where area.id = p_area_id and (area.household_id is null or area.household_id = p_household_id);
    if not found then
      raise exception 'Cleaning area is unavailable in this household' using errcode = '22023';
    end if;
  else
    v_area_name := btrim(regexp_replace(normalize(coalesce(p_area_name, '')), '[[:space:]]+', ' ', 'g'));
    if char_length(v_area_name) not between 1 and 80 then
      raise exception 'Cleaning area name must have 1 to 80 characters' using errcode = '22023';
    end if;
    v_area_key := lower(translate(v_area_name, 'IİŞĞÜÖÇ', 'ıişğüöç') collate "C");
    -- A typed name that matches a listed area counts as that area.
    select area.id, area.name into v_area_id, v_listed_name
    from public.cleaning_areas area
    where area.name_key = v_area_key and (area.household_id is null or area.household_id = p_household_id)
    order by area.household_id nulls first
    limit 1;
    v_area_name := coalesce(v_listed_name, v_area_name);
  end if;

  insert into public.cleaning_logs (
    id, household_id, area_name, cleaner_name, cleaned_on, cleaner_member_id, recorded_by_member_id, recorded_by_name
  )
  values (
    p_id, p_household_id, v_area_name, v_cleaner_name, p_cleaned_on, p_cleaner_id, v_recorder.id, v_recorder.name
  )
  on conflict (id) do nothing;

  if not found then
    raise exception 'Cleaning record could not be saved' using errcode = '23505';
  end if;

  if v_area_id is null and p_save_area then
    insert into public.cleaning_areas (household_id, name) values (p_household_id, v_area_name)
    on conflict (household_id, name_key) do nothing;
  end if;

  -- A record older than the area's latest one only completes the history.
  update public.cleaning_rotas rota set due_on = p_cleaned_on + rota.every_days
  where rota.household_id = p_household_id and rota.area_id = v_area_id and rota.active
    and not exists (
      select 1 from public.cleaning_logs log
      where log.household_id = p_household_id and log.area_name = v_area_name and log.cleaned_on > p_cleaned_on
    )
  returning rota.id into v_rota_id;
  perform public.pass_cleaning_turn(v_rota_id, p_cleaner_id);
end;
$$;
