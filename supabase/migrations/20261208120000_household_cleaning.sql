create table public.cleaning_areas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  name_key text generated always as (
    lower(translate(normalize(name), 'IİŞĞÜÖÇ', 'ıişğüöç') collate "C")
  ) stored,
  preset_group text check (preset_group in ('Mutfak', 'Banyo ve tuvalet', 'Ortak alanlar')),
  check ((household_id is null) = (preset_group is not null)),
  unique nulls not distinct (household_id, name_key)
);

insert into public.cleaning_areas (name, preset_group) values
  ('Mutfak tezgâhı', 'Mutfak'), ('Ocak', 'Mutfak'), ('Fırın', 'Mutfak'),
  ('Mikrodalga', 'Mutfak'), ('Mutfak lavabosu', 'Mutfak'), ('Buzdolabı', 'Mutfak'),
  ('Yemek masası', 'Mutfak'), ('Mutfak zemini', 'Mutfak'), ('Çöp kovası', 'Mutfak'),
  ('Tuvalet', 'Banyo ve tuvalet'), ('Duş', 'Banyo ve tuvalet'), ('Banyo lavabosu', 'Banyo ve tuvalet'),
  ('Banyo aynası', 'Banyo ve tuvalet'), ('Banyo zemini', 'Banyo ve tuvalet'),
  ('Salon', 'Ortak alanlar'), ('Ortak masa', 'Ortak alanlar'), ('Hol', 'Ortak alanlar'),
  ('Ortak oda', 'Ortak alanlar'), ('Balkon', 'Ortak alanlar'), ('Camlar', 'Ortak alanlar');

create table public.cleaning_logs (
  id uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  area_name text not null check (char_length(area_name) between 1 and 80),
  cleaner_name text not null,
  cleaned_on date not null check (cleaned_on between date '0001-01-01' and date '9999-12-31'),
  created_at timestamptz not null default now()
);

create index cleaning_logs_household_history_idx
  on public.cleaning_logs (household_id, cleaned_on desc, created_at desc, id desc);

alter table public.cleaning_areas enable row level security;
alter table public.cleaning_logs enable row level security;

revoke all on public.cleaning_areas, public.cleaning_logs from public, anon, authenticated;
grant select on public.cleaning_areas, public.cleaning_logs to authenticated;

create policy cleaning_areas_select_member on public.cleaning_areas
for select to authenticated
using (household_id is null or public.is_household_member(household_id));

create policy cleaning_logs_select_member on public.cleaning_logs
for select to authenticated
using (public.is_household_member(household_id));

create function public.record_cleaning(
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

  insert into public.cleaning_logs (id, household_id, area_name, cleaner_name, cleaned_on)
  values (p_id, p_household_id, area_name, cleaner_name, p_cleaned_on)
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

revoke all on function public.record_cleaning(uuid, uuid, uuid, date, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.record_cleaning(uuid, uuid, uuid, date, uuid, text, boolean) to authenticated;
