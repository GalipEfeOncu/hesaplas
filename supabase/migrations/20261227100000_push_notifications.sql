-- Web Push for each person. It has its own queue, because telegram_outbox belongs to a group.

-- Mirrors isPushEndpoint in src/features/push/endpoint.ts. The server posts to this address,
-- so only the push services of Google, Mozilla, Apple and Microsoft are accepted.
create function public.is_push_endpoint(p_endpoint text)
returns boolean language sql immutable set search_path = '' as $$
  select char_length(p_endpoint) <= 2048 and p_endpoint ~ ('^https://(fcm\.googleapis\.com'
    || '|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)'
    || '/[A-Za-z0-9._~:/?&=%+,;@!$*()-]+$');
$$;
revoke all on function public.is_push_endpoint(text) from public, anon, authenticated;

-- One row per device. The browser never reads it back.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (public.is_push_endpoint(endpoint)),
  p256dh text not null check (p256dh ~ '^B[A-Za-z0-9_-]{86}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  seen_at timestamptz not null default clock_timestamp()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- No row means that everything is on.
create table public.push_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  household_activity boolean not null default true,
  waiting boolean not null default true,
  reminders boolean not null default true
);

-- One job per device, so a retry reaches only the device that missed the message.
create table public.push_outbox (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('expense_added', 'period_closed', 'payment_pending', 'payment_received',
    'payment_confirmed', 'recurring_due', 'cleaning_turn', 'payment_reminder')),
  actor_member_id uuid references public.members(id) on delete cascade,
  queued_at timestamptz not null default now(),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  lease uuid
);
create index push_outbox_due_idx on public.push_outbox (available_at, id);
create index push_outbox_subscription_idx on public.push_outbox (subscription_id);

create table public.push_daily_runs (day date primary key);

alter table public.push_subscriptions enable row level security;
alter table public.push_preferences enable row level security;
alter table public.push_outbox enable row level security;
alter table public.push_daily_runs enable row level security;
revoke all on public.push_subscriptions, public.push_preferences, public.push_outbox, public.push_daily_runs
  from public, anon, authenticated, service_role;
grant select, delete on public.push_subscriptions to service_role;
grant select, update, delete on public.push_outbox to service_role;
grant select, insert, update on public.push_preferences to authenticated;

create policy push_preferences_select_own on public.push_preferences
for select to authenticated using ((select auth.uid()) = user_id);
create policy push_preferences_insert_own on public.push_preferences
for insert to authenticated with check ((select auth.uid()) = user_id);
create policy push_preferences_update_own on public.push_preferences
for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication is required';
  end if;
  if public.is_push_endpoint(p_endpoint) is not true then
    raise exception 'Push endpoint is not supported';
  end if;
  -- Another account takes the device over. Messages still queued for the former one go with its row.
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> v_user;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_user, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = clock_timestamp();
  -- Ten devices per person. The one unused for the longest time makes room.
  delete from public.push_subscriptions where id in (
    select device.id from public.push_subscriptions device
    where device.user_id = v_user and device.endpoint <> p_endpoint
    order by device.seen_at desc, device.id offset 9
  );
end;
$$;

create function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke all on function public.save_push_subscription(text, text, text) from public, anon, authenticated;
revoke all on function public.delete_push_subscription(text) from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;

-- Checked when a message is queued and again when it is sent.
create function public.push_wanted(p_user_id uuid, p_household_id uuid, p_kind text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.members member
    where member.household_id = p_household_id and member.user_id = p_user_id and member.active
  ) and coalesce((
    select case
      when p_kind in ('expense_added', 'period_closed') then choice.household_activity
      when p_kind = 'payment_reminder' then choice.reminders
      else choice.waiting end
    from public.push_preferences choice where choice.user_id = p_user_id
  ), true);
$$;
revoke all on function public.push_wanted(uuid, uuid, text) from public, anon, authenticated;

-- Returns how many devices will get the message. The signed-in person never does.
create function public.queue_push(p_kind text, p_member_ids uuid[])
returns integer language plpgsql set search_path = '' as $$
declare
  v_count integer;
begin
  insert into public.push_outbox (subscription_id, household_id, kind, actor_member_id)
  select device.id, member.household_id, p_kind, (
    select actor.id from public.members actor
    where actor.household_id = member.household_id and actor.user_id = auth.uid()
  )
  from public.members member
  join public.push_subscriptions device on device.user_id = member.user_id
  where member.id = any(p_member_ids)
    and member.user_id is distinct from auth.uid()
    and public.push_wanted(member.user_id, member.household_id, p_kind);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.queue_push(text, uuid[]) from public, anon, authenticated;

create function public.queue_push_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'expenses' then
    perform public.queue_push('expense_added', array(
      select new.payer_member_id
      union select share.member_id from public.expense_participants share where share.expense_id = new.id
    ));
  elsif tg_table_name = 'settlement_runs' then
    perform public.queue_push('period_closed', array(
      select member.id from public.members member where member.household_id = new.household_id
    ));
  elsif tg_op = 'UPDATE' then
    perform public.queue_push('payment_confirmed', array[new.from_member_id]);
  else
    perform public.queue_push(case when new.status = 'pending' then 'payment_pending' else 'payment_received' end,
      array[new.to_member_id]);
  end if;
  return null;
exception when others then
  -- The record matters more than its notification.
  raise warning 'Push notification skipped (SQLSTATE %)', sqlstate;
  return null;
end;
$$;
revoke all on function public.queue_push_event() from public, anon, authenticated;

-- Shares are inserted after the expense, within the same transaction.
create constraint trigger push_new_expense after insert on public.expenses
deferrable initially deferred for each row execute function public.queue_push_event();
create trigger push_new_payment after insert on public.debt_payments
for each row execute function public.queue_push_event();
create trigger push_confirmed_payment after update of status on public.debt_payments
for each row when (old.status = 'pending' and new.status = 'confirmed') execute function public.queue_push_event();
create trigger push_closed_period after insert on public.settlement_runs
for each row execute function public.queue_push_event();

-- For a morning Cron job. A second run on the same day sends nothing.
create function public.queue_daily_push(p_today date default public.istanbul_today())
returns integer language plpgsql set search_path = '' as $$
begin
  delete from public.push_daily_runs where day < p_today - 30;
  insert into public.push_daily_runs (day) values (p_today) on conflict do nothing;
  if not found then
    return 0;
  end if;
  -- Also cleans up when nothing has claimed messages for a while.
  delete from public.push_outbox where queued_at < now() - interval '1 day';

  -- Each due period is announced once, on its own day.
  return public.queue_push('recurring_due', array(
    select person.member_id
    from public.due_recurring_expenses(null, p_today) due
    join public.recurring_expenses template on template.id = due.recurring_expense_id
    cross join lateral (
      select template.payer_member_id as member_id
      union select share.member_id from public.recurring_expense_participants share
      where share.recurring_expense_id = template.id
    ) person
    where due.due_on = p_today
  )) + public.queue_push('cleaning_turn', array(
    select (
      select turn.member_id from public.cleaning_rota_members turn
      where turn.rota_id = rota.id order by turn.position limit 1
    )
    from public.cleaning_rotas rota
    where rota.active and rota.due_on = p_today
  ));
end;
$$;
revoke all on function public.queue_daily_push(date) from public, anon, authenticated, service_role;

-- Called after every queued message and by a Cron job each minute. Without a waiting
-- message or the two Vault secrets it does nothing.
create function public.wake_push_dispatch()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.push_outbox job where job.available_at <= now()) then
    return;
  end if;
  select max(decrypted_secret) filter (where name = 'push_dispatch_url'),
         max(decrypted_secret) filter (where name = 'push_dispatch_secret')
    into v_url, v_secret
    from vault.decrypted_secrets where name in ('push_dispatch_url', 'push_dispatch_secret');
  if v_url is not null and v_secret is not null then
    perform net.http_post(url := v_url, headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
      body := '{}'::jsonb, timeout_milliseconds := 55000);
  end if;
end;
$$;
revoke all on function public.wake_push_dispatch() from public, anon, authenticated, service_role;

create function public.wake_push_after_enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from queued) then
    perform public.wake_push_dispatch();
  end if;
  return null;
exception when others then
  raise warning 'Push dispatch wake-up deferred to cron (SQLSTATE %)', sqlstate;
  return null;
end;
$$;
revoke all on function public.wake_push_after_enqueue() from public, anon, authenticated;

create trigger push_wake_on_enqueue after insert on public.push_outbox
referencing new table as queued for each statement execute function public.wake_push_after_enqueue();

-- Leases a batch for two minutes. The worker deletes a sent job, and an unfinished one comes back.
create function public.claim_push_messages()
returns table (job_id bigint, lease_id uuid, attempt integer, subscription_id uuid, endpoint text, p256dh text,
  auth text, kind text, household_id uuid, household_name text, actor_name text)
language sql security definer set search_path = '' as $$
  -- Dropped after a day, or when the person has left or turned this kind off since.
  delete from public.push_outbox where id in (
    select job.id
    from public.push_outbox job
    join public.push_subscriptions device on device.id = job.subscription_id
    where job.available_at <= now() and (job.queued_at <= now() - interval '1 day'
      or not public.push_wanted(device.user_id, job.household_id, job.kind))
    for update of job skip locked
  );
  with candidate as (
    select job.id from public.push_outbox job where job.available_at <= now()
    order by job.available_at, job.id limit 20 for update skip locked
  ), claimed as (
    update public.push_outbox job set attempts = attempts + 1, lease = gen_random_uuid(),
      available_at = now() + interval '2 minutes'
    from candidate where candidate.id = job.id returning job.*
  )
  select claimed.id, claimed.lease, claimed.attempts, device.id, device.endpoint, device.p256dh, device.auth,
    claimed.kind, household.id, household.name, actor.name
  from claimed
  join public.push_subscriptions device on device.id = claimed.subscription_id
  join public.households household on household.id = claimed.household_id
  left join public.members actor on actor.id = claimed.actor_member_id;
$$;
revoke all on function public.claim_push_messages() from public, anon, authenticated;
grant execute on function public.claim_push_messages() to service_role;
