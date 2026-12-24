-- Apply after the app that uses household_invites is live: the previous version still
-- calls these functions. A permanent code no longer opens a household.
drop function public.join_household(text, text);
drop function public.rotate_household_join_code(uuid);

-- Existing hashes stay as they are: nothing reads them, and clearing them would add
-- a misleading entry to the history of every household.
alter table public.households alter column join_code_hash drop not null;
comment on column public.households.join_code_hash is 'Unused since household_invites.';

create or replace function public.create_household(household_name text, member_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  new_household public.households;
  new_member public.members;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  insert into public.households (name, owner_user_id)
  values (trim(household_name), auth.uid())
  returning * into new_household;

  insert into public.members (household_id, user_id, name, role)
  values (new_household.id, auth.uid(), trim(member_name), 'owner')
  returning * into new_member;

  return jsonb_build_object(
    'household_id', new_household.id,
    'household_name', new_household.name,
    'member_id', new_member.id,
    'role', new_member.role
  );
end;
$$;

create or replace function public.leave_household(p_household_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
begin
  if not exists (
    select 1 from public.members member
    where member.household_id = p_household_id and member.active and member.id <> v_self.id
  ) then
    -- The last member closes the household: its invites go with the departure, and
    -- the Telegram group becomes available to another household.
    delete from public.telegram_groups where household_id = p_household_id;
  elsif public.is_household_owner(p_household_id) then
    raise exception 'Owner must transfer ownership before leaving';
  end if;
  perform public.deactivate_settled_member(p_household_id, v_self.id);
end;
$$;

drop function public.remove_household_member(uuid, uuid);
create function public.remove_household_member(p_household_id uuid, p_member_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id, true);
begin
  if not exists (
    select 1 from public.members member
    where member.id = p_member_id and member.household_id = p_household_id
      and member.active and member.id <> v_self.id
  ) then
    raise exception 'Member not found';
  end if;
  perform public.deactivate_settled_member(p_household_id, p_member_id);
end;
$$;
revoke all on function public.remove_household_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_household_member(uuid, uuid) to authenticated;
