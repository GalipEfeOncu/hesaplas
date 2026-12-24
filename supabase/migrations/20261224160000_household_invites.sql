-- Separate invites that expire replace the single permanent household code.
-- The owner can read the code again until it expires, so it is stored as it is shared.
create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  code text not null unique check (code ~ '^EV-[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index household_invites_household_idx on public.household_invites (household_id, created_at desc);

alter table public.household_invites enable row level security;
revoke all on public.household_invites from public, anon, authenticated;
grant select on public.household_invites to authenticated;

create policy household_invites_select_owner on public.household_invites
  for select to authenticated using (public.is_household_owner(household_id));

-- Wrong codes entered during the last hour. Only the functions below can see them.
create table public.household_invite_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index household_invite_attempts_user_idx on public.household_invite_attempts (user_id, attempted_at);

alter table public.household_invite_attempts enable row level security;
revoke all on public.household_invite_attempts from public, anon, authenticated;

create function public.create_household_invite(p_household_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(8);
  v_invite public.household_invites;
begin
  perform public.lock_household_as_member(p_household_id, true);

  delete from public.household_invites where household_id = p_household_id and expires_at <= now();
  if (select count(*) from public.household_invites where household_id = p_household_id) >= 10 then
    raise exception 'Too many active invites';
  end if;

  -- 32 letters divide a byte evenly, so every code is equally likely.
  insert into public.household_invites (household_id, code)
  select p_household_id, 'EV-' || string_agg(substr(v_alphabet, get_byte(v_bytes, position) % 32 + 1, 1), '')
  from generate_series(0, 7) as position
  returning * into v_invite;

  return jsonb_build_object('id', v_invite.id, 'code', v_invite.code,
    'created_at', v_invite.created_at, 'expires_at', v_invite.expires_at);
end;
$$;

create function public.revoke_household_invite(p_invite_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;
  -- Outsiders get the same answer for an existing invite as for a missing one.
  select invite.household_id into v_household_id from public.household_invites invite
  where invite.id = p_invite_id and public.is_household_member(invite.household_id);
  if not found then
    raise exception 'Invite not found';
  end if;

  perform public.lock_household_as_member(v_household_id, true);
  delete from public.household_invites where id = p_invite_id;
end;
$$;

create function public.require_google_account()
returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;
  if not exists (
    select 1 from auth.users account
    where account.id = auth.uid()
      and coalesce(account.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google'
  ) then
    raise exception 'A Google account is required to change household data';
  end if;
  return auth.uid();
end;
$$;
revoke all on function public.require_google_account() from public, anon, authenticated;

-- Callers report a wrong guess as a result, not as an error: an error would also undo the record of it.
create function public.may_guess_invite(p_user_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  -- Parallel requests from one account must not each see the same number of attempts.
  perform pg_advisory_xact_lock(hashtextextended('household_invite_attempts:' || p_user_id, 0));
  delete from public.household_invite_attempts where attempted_at <= now() - interval '1 hour';
  return (select count(*) < 10 from public.household_invite_attempts where user_id = p_user_id);
end;
$$;
revoke all on function public.may_guess_invite(uuid) from public, anon, authenticated;

-- The caller holds the household lock. An active member keeps the current name and role.
create function public.admit_household_member(p_household public.households, p_user_id uuid, p_member_name text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_member public.members;
  v_status text := 'already_member';
begin
  select * into v_member from public.members member
  where member.household_id = p_household.id and member.user_id = p_user_id and member.active;
  if not found then
    if p_member_name is null or char_length(trim(p_member_name)) not between 2 and 80 then
      raise exception 'Name must have 2 to 80 characters';
    end if;
    v_status := 'joined';
    insert into public.members (household_id, user_id, name, role)
    values (p_household.id, p_user_id, trim(p_member_name), 'member')
    on conflict (household_id, user_id)
    do update set name = excluded.name, role = 'member', active = true, joined_at = now()
    returning * into v_member;
  end if;

  return jsonb_build_object('status', v_status, 'household_id', p_household.id, 'household_name', p_household.name,
    'member_id', v_member.id, 'member_name', v_member.name, 'role', v_member.role);
end;
$$;
revoke all on function public.admit_household_member(public.households, uuid, text) from public, anon, authenticated;

create function public.accept_household_invite(p_code text, p_member_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := public.require_google_account();
  v_code text := upper(trim(p_code));
  v_household public.households;
begin
  if not public.may_guess_invite(v_user_id) then
    return jsonb_build_object('status', 'limited');
  end if;

  -- The household lock makes a join wait for a removal, which also deletes the invites.
  select household.* into v_household from public.households household
  where household.id = (select invite.household_id from public.household_invites invite where invite.code = v_code)
  for update;
  if v_household.id is null or not exists (
    select 1 from public.household_invites invite
    where invite.code = v_code and invite.household_id = v_household.id and invite.expires_at > now()
  ) then
    insert into public.household_invite_attempts (user_id) values (v_user_id);
    return jsonb_build_object('status', 'invalid');
  end if;

  return public.admit_household_member(v_household, v_user_id, p_member_name);
end;
$$;

create function public.list_my_households()
returns table (
  household_id uuid, household_name text, member_id uuid, member_name text, role text,
  member_count integer, balance_cents bigint
)
language sql stable security definer set search_path = '' as $$
  select household.id, household.name, self.id, self.name, self.role::text,
    (select count(*)::integer from public.members member where member.household_id = household.id and member.active),
    coalesce((select balance.amount_cents::bigint from public.open_ledger_balances(household.id) balance
      where balance.member_id = self.id), 0)
  from public.members self
  join public.households household on household.id = self.household_id
  where self.user_id = auth.uid() and self.active
  order by self.joined_at desc, household.id;
$$;

-- A removed or departed member may know the open invites, and a closed household accepts nobody.
create function public.drop_invites_after_departure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.household_invites where household_id = new.household_id;
  return null;
end;
$$;
revoke all on function public.drop_invites_after_departure() from public, anon, authenticated;

create trigger drop_invites_after_departure after update of active on public.members
for each row when (old.active and not new.active) execute function public.drop_invites_after_departure();

revoke all on function public.create_household_invite(uuid) from public, anon, authenticated;
revoke all on function public.revoke_household_invite(uuid) from public, anon, authenticated;
revoke all on function public.accept_household_invite(text, text) from public, anon, authenticated;
revoke all on function public.list_my_households() from public, anon, authenticated;
grant execute on function public.create_household_invite(uuid) to authenticated;
grant execute on function public.revoke_household_invite(uuid) to authenticated;
grant execute on function public.accept_household_invite(text, text) to authenticated;
grant execute on function public.list_my_households() to authenticated;
