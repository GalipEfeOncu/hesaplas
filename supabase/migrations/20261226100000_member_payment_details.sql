-- A separate table, because every column of members is copied to the audit log.
-- An IBAN reaches neither that log nor Telegram.

-- Mirrors parseIban in src/features/household/iban.ts.
create function public.is_turkish_iban(p_iban text)
returns boolean language sql immutable set search_path = '' as $$
  -- The country code moves to the end as numbers: T is 29 and R is 27.
  select case when p_iban ~ '^TR[0-9]{24}$'
    then (substr(p_iban, 5) || '2927' || substr(p_iban, 3, 2))::numeric % 97 = 1
    else false end;
$$;
revoke all on function public.is_turkish_iban(text) from public, anon, authenticated;

create table public.member_payment_details (
  member_id uuid primary key references public.members(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  iban text not null check (public.is_turkish_iban(iban))
);
create index member_payment_details_household_idx on public.member_payment_details (household_id);

alter table public.member_payment_details enable row level security;
revoke all on table public.member_payment_details from public, anon, authenticated, service_role;
grant select on table public.member_payment_details to authenticated;

create policy member_payment_details_select_member on public.member_payment_details
for select to authenticated
using (public.is_household_member(household_id));

-- Null removes the IBAN.
create function public.set_my_iban(p_household_id uuid, p_iban text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
begin
  if p_iban is null then
    delete from public.member_payment_details where member_id = v_self.id;
    return;
  end if;
  if not public.is_turkish_iban(p_iban) then
    raise exception 'IBAN is not valid';
  end if;
  insert into public.member_payment_details (member_id, household_id, iban)
  values (v_self.id, p_household_id, p_iban)
  on conflict (member_id) do update set iban = excluded.iban;
end;
$$;
revoke all on function public.set_my_iban(uuid, text) from public, anon, authenticated;
grant execute on function public.set_my_iban(uuid, text) to authenticated;

-- An account can only be deleted after leaving every household, so this covers that too.
create function public.drop_payment_details_after_departure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_payment_details where member_id = new.id;
  return null;
end;
$$;
revoke all on function public.drop_payment_details_after_departure() from public, anon, authenticated;

create trigger drop_payment_details_after_departure after update of active on public.members
for each row when (old.active and not new.active) execute function public.drop_payment_details_after_departure();
