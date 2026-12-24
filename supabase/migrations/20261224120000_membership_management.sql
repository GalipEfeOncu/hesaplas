-- Members manage a household only through these functions. Direct writes would let
-- an owner reassign accounts, move members between households or choose a weak code.
drop policy if exists members_update_owner_only on public.members;
drop policy if exists households_update_owner on public.households;
revoke insert, update, delete, truncate, references, trigger
  on table public.households, public.members from public, anon, authenticated;

-- An owner who left must not be able to reopen the household.
create or replace function public.is_household_owner(household_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.households household
    join public.members member on member.household_id = household.id and member.user_id = household.owner_user_id
    where household.id = household_uuid
      and household.owner_user_id = auth.uid()
      and member.active
  );
$$;

-- The function checks ownership itself and is now the only way to change the code.
alter function public.rotate_household_join_code(uuid) security definer;

-- The row lock makes a join wait for a removal and then see the replaced code.
create or replace function public.join_household(join_code text, member_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_household public.households;
  new_member public.members;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  select * into target_household
  from public.households
  where join_code_hash = encode(extensions.digest(lower(trim(join_code)), 'sha256'), 'hex')
  for update;

  if target_household.id is null then
    raise exception 'Invalid household code';
  end if;

  insert into public.members (household_id, user_id, name, role)
  values (target_household.id, auth.uid(), trim(member_name), 'member')
  on conflict (household_id, user_id)
  do update set name = excluded.name, active = true, joined_at = now()
  returning * into new_member;

  return jsonb_build_object(
    'household_id', target_household.id,
    'household_name', target_household.name,
    'member_id', new_member.id,
    'join_code', trim(join_code),
    'role', new_member.role
  );
end;
$$;

create function public.rename_household(p_household_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id, true);
  if p_name is null or char_length(trim(p_name)) not between 2 and 80 then
    raise exception 'Name must have 2 to 80 characters';
  end if;
  update public.households set name = trim(p_name) where id = p_household_id;
end;
$$;

create function public.rename_own_member(p_household_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
begin
  if p_name is null or char_length(trim(p_name)) not between 2 and 80 then
    raise exception 'Name must have 2 to 80 characters';
  end if;
  update public.members set name = trim(p_name) where id = v_self.id;
end;
$$;

-- Runs after the household lock, so no ledger write can slip in before the change of state.
create function public.deactivate_settled_member(p_household_id uuid, p_member_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.open_ledger_balances(p_household_id) balance
    where balance.member_id = p_member_id and balance.amount_cents <> 0
  ) then
    raise exception 'Open balance must be zero';
  end if;
  update public.members set active = false where id = p_member_id;
end;
$$;
revoke all on function public.deactivate_settled_member(uuid, uuid) from public, anon, authenticated;

create function public.leave_household(p_household_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
begin
  if not exists (
    select 1 from public.members member
    where member.household_id = p_household_id and member.active and member.id <> v_self.id
  ) then
    -- The last member closes the household. No code can match this value, and
    -- the Telegram group becomes available to another household.
    update public.households set join_code_hash = 'closed:' || gen_random_uuid() where id = p_household_id;
    delete from public.telegram_groups where household_id = p_household_id;
  elsif public.is_household_owner(p_household_id) then
    raise exception 'Owner must transfer ownership before leaving';
  end if;
  perform public.deactivate_settled_member(p_household_id, v_self.id);
end;
$$;

create function public.transfer_household_ownership(p_household_id uuid, p_member_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id, true);
  v_new_owner_id uuid;
begin
  select member.user_id into v_new_owner_id from public.members member
  where member.id = p_member_id and member.household_id = p_household_id
    and member.active and member.id <> v_self.id;
  if not found then
    raise exception 'Member not found';
  end if;

  update public.households set owner_user_id = v_new_owner_id where id = p_household_id;
  update public.members set role = case when id = p_member_id then 'owner' else 'member' end
  where household_id = p_household_id and (id = p_member_id or role = 'owner');

  -- Telegram links cascade with their owner's account, so a live link must follow the
  -- household. An unfinished setup belongs to the previous owner and is dropped.
  update public.telegram_groups set owner_id = v_new_owner_id where household_id = p_household_id and active;
  delete from public.telegram_groups where household_id = p_household_id and not active;
end;
$$;

create function public.remove_household_member(p_household_id uuid, p_member_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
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
  return public.rotate_household_join_code(p_household_id);
end;
$$;

revoke all on function public.rename_household(uuid, text) from public, anon, authenticated;
revoke all on function public.rename_own_member(uuid, text) from public, anon, authenticated;
revoke all on function public.leave_household(uuid) from public, anon, authenticated;
revoke all on function public.transfer_household_ownership(uuid, uuid) from public, anon, authenticated;
revoke all on function public.remove_household_member(uuid, uuid) from public, anon, authenticated;

grant execute on function public.rename_household(uuid, text) to authenticated;
grant execute on function public.rename_own_member(uuid, text) to authenticated;
grant execute on function public.leave_household(uuid) to authenticated;
grant execute on function public.transfer_household_ownership(uuid, uuid) to authenticated;
grant execute on function public.remove_household_member(uuid, uuid) to authenticated;
