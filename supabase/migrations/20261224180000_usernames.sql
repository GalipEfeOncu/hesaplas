-- A unique handle for invites. It is separate from the name used inside a household,
-- cannot be listed or searched, and must be typed in full.
create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$')
);
alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from public, anon, authenticated;
grant select on public.user_profiles to authenticated;
create policy user_profiles_select_own on public.user_profiles
  for select to authenticated using (user_id = (select auth.uid()));

-- An invite addressed to one account. A declined one stays until it expires, so that
-- the same person is not asked again right away.
create table public.household_member_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  invited_user_id uuid not null references auth.users(id) on delete cascade,
  invited_by_user_id uuid not null references auth.users(id) on delete cascade,
  invited_username text not null,
  status text not null default 'pending' check (status in ('pending', 'declined')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  unique (household_id, invited_user_id)
);
create index household_member_invites_invited_idx on public.household_member_invites (invited_user_id);
create index household_member_invites_inviter_idx on public.household_member_invites (invited_by_user_id);

alter table public.household_member_invites enable row level security;
revoke all on public.household_member_invites from public, anon, authenticated;
grant select (id, household_id, invited_username, status, created_at, expires_at)
  on public.household_member_invites to authenticated;
create policy household_member_invites_select_owner on public.household_member_invites
  for select to authenticated using (public.is_household_owner(household_id));

create function public.is_reserved_username(p_username text)
returns boolean language sql immutable set search_path = '' as $$
  select p_username = any (array['admin', 'yonetici', 'yonetim', 'destek', 'support', 'sistem', 'system', 'resmi', 'official', 'guvenlik'])
    or p_username like '%hesaplas%';
$$;
revoke all on function public.is_reserved_username(text) from public, anon, authenticated;

-- Derives a handle from the account name and adds digits while it is taken.
create function public.assign_username(p_user_id uuid)
returns text language plpgsql set search_path = '' as $$
declare
  v_username text;
  v_base text;
begin
  select profile.username into v_username from public.user_profiles profile where profile.user_id = p_user_id;
  if found then return v_username; end if;

  select coalesce(nullif(trim(account.raw_user_meta_data ->> 'full_name'), ''), account.raw_user_meta_data ->> 'name', '')
  into v_base from auth.users account where account.id = p_user_id;
  v_base := lower(translate(v_base, 'ÇĞIİÖŞÜÂÎÛçğıöşüâîû', 'cgiiosuaiucgiosuaiu'));
  v_base := trim(both '_' from left(trim(both '_' from regexp_replace(v_base, '[^a-z0-9]+', '_', 'g')), 15));
  if char_length(v_base) < 3 or public.is_reserved_username(v_base) then v_base := 'uye'; end if;

  v_username := v_base;
  loop
    if v_username <> 'uye' then
      insert into public.user_profiles (user_id, username) values (p_user_id, v_username) on conflict do nothing;
      select profile.username into v_username from public.user_profiles profile where profile.user_id = p_user_id;
      if found then return v_username; end if;
    end if;
    v_username := v_base || '_' || lpad(floor(random() * 10000)::integer::text, 4, '0');
  end loop;
end;
$$;
revoke all on function public.assign_username(uuid) from public, anon, authenticated;

create function public.get_my_username()
returns text language plpgsql security definer set search_path = '' as $$
begin
  return public.assign_username(public.require_google_account());
end;
$$;

-- Someone who joins through a link can be invited elsewhere without opening the page that shows the handle.
create function public.assign_username_to_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.assign_username(new.user_id);
  return null;
end;
$$;
revoke all on function public.assign_username_to_member() from public, anon, authenticated;

create trigger assign_username after insert on public.members
for each row when (new.user_id is not null) execute function public.assign_username_to_member();

create function public.set_my_username(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := public.require_google_account();
  v_username text := lower(ltrim(trim(p_username), '@'));
begin
  if v_username is null or v_username !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'Username is not valid';
  end if;
  if exists (select 1 from public.user_profiles where user_id = v_user_id and username = v_username) then
    return jsonb_build_object('status', 'saved', 'username', v_username);
  end if;
  -- "Taken" reveals that an account exists, so it counts as a guess.
  if not public.may_guess_invite(v_user_id) then
    return jsonb_build_object('status', 'limited');
  end if;

  if not public.is_reserved_username(v_username) then
    begin
      insert into public.user_profiles (user_id, username) values (v_user_id, v_username)
      on conflict (user_id) do update set username = excluded.username;
      return jsonb_build_object('status', 'saved', 'username', v_username);
    exception when unique_violation then null;
    end;
  end if;
  insert into public.household_invite_attempts (user_id) values (v_user_id);
  return jsonb_build_object('status', 'taken');
end;
$$;

create function public.invite_household_member(p_household_id uuid, p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_username text := lower(ltrim(trim(p_username), '@'));
  v_invited_id uuid;
  v_invite public.household_member_invites;
  -- Taken before the household lock, in the same order as accept_household_invite.
  v_may_guess boolean := public.may_guess_invite(auth.uid());
begin
  perform public.lock_household_as_member(p_household_id, true);
  if not v_may_guess then
    return jsonb_build_object('status', 'limited');
  end if;

  select profile.user_id into v_invited_id from public.user_profiles profile where profile.username = v_username;
  if not found then
    insert into public.household_invite_attempts (user_id) values (v_user_id);
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from public.members where household_id = p_household_id and user_id = v_invited_id and active) then
    return jsonb_build_object('status', 'already_member');
  end if;

  delete from public.household_member_invites where expires_at <= now();
  select * into v_invite from public.household_member_invites
  where household_id = p_household_id and invited_user_id = v_invited_id;
  if found then
    return jsonb_build_object('status', case v_invite.status when 'pending' then 'already_invited' else 'declined' end);
  end if;
  -- Counted across all households of the account, so extra households do not raise the limit.
  if (select count(*) from public.household_member_invites where invited_by_user_id = v_user_id) >= 10 then
    raise exception 'Too many active invites';
  end if;

  insert into public.household_member_invites (household_id, invited_user_id, invited_by_user_id, invited_username)
  values (p_household_id, v_invited_id, v_user_id, v_username)
  returning * into v_invite;
  return jsonb_build_object('status', 'invited', 'id', v_invite.id, 'username', v_invite.invited_username,
    'created_at', v_invite.created_at, 'expires_at', v_invite.expires_at);
end;
$$;

create function public.revoke_member_invite(p_invite_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;
  select invite.household_id into v_household_id from public.household_member_invites invite
  where invite.id = p_invite_id and public.is_household_member(invite.household_id);
  if not found then
    raise exception 'Invite not found';
  end if;

  perform public.lock_household_as_member(v_household_id, true);
  delete from public.household_member_invites where id = p_invite_id and status = 'pending';
  if not found then
    raise exception 'Invite not found';
  end if;
end;
$$;

create function public.list_my_invites()
returns table (
  id uuid, household_name text, invited_by_name text, invited_by_username text, member_count integer, expires_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select invite.id, household.name, inviter.name, profile.username,
    (select count(*)::integer from public.members member where member.household_id = household.id and member.active),
    invite.expires_at
  from public.household_member_invites invite
  join public.households household on household.id = invite.household_id
  left join public.members inviter on inviter.household_id = household.id and inviter.user_id = invite.invited_by_user_id
  left join public.user_profiles profile on profile.user_id = invite.invited_by_user_id
  where invite.invited_user_id = auth.uid() and invite.status = 'pending' and invite.expires_at > now()
  order by invite.created_at desc, invite.id;
$$;

create function public.respond_to_household_invite(p_invite_id uuid, p_accept boolean, p_member_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := public.require_google_account();
  v_household public.households;
begin
  select household.* into v_household from public.households household
  where household.id = (select invite.household_id from public.household_member_invites invite
    where invite.id = p_invite_id and invite.invited_user_id = v_user_id)
  for update;
  if v_household.id is null or not exists (
    select 1 from public.household_member_invites invite
    where invite.id = p_invite_id and invite.status = 'pending' and invite.expires_at > now()
  ) then
    raise exception 'Invite not found';
  end if;

  if p_accept is not true then
    update public.household_member_invites set status = 'declined' where id = p_invite_id;
    return jsonb_build_object('status', 'declined');
  end if;
  delete from public.household_member_invites where id = p_invite_id;
  return public.admit_household_member(v_household, v_user_id, p_member_name);
end;
$$;

-- An invite to one account stays valid when someone else departs, unless nobody is left.
create or replace function public.drop_invites_after_departure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.household_invites where household_id = new.household_id;
  if not exists (select 1 from public.members where household_id = new.household_id and active) then
    delete from public.household_member_invites where household_id = new.household_id;
  end if;
  return null;
end;
$$;

revoke all on function public.get_my_username() from public, anon, authenticated;
revoke all on function public.set_my_username(text) from public, anon, authenticated;
revoke all on function public.invite_household_member(uuid, text) from public, anon, authenticated;
revoke all on function public.revoke_member_invite(uuid) from public, anon, authenticated;
revoke all on function public.list_my_invites() from public, anon, authenticated;
revoke all on function public.respond_to_household_invite(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.get_my_username() to authenticated;
grant execute on function public.set_my_username(text) to authenticated;
grant execute on function public.invite_household_member(uuid, text) to authenticated;
grant execute on function public.revoke_member_invite(uuid) to authenticated;
grant execute on function public.list_my_invites() to authenticated;
grant execute on function public.respond_to_household_invite(uuid, boolean, text) to authenticated;

-- Current members can be invited right away, without opening the app first.
do $$
begin
  perform public.assign_username(account.id) from auth.users account
  where coalesce(account.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google';
end;
$$;
