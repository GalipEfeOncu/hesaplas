-- When a member was last reminded of a payment. The sender is not kept.
create table public.payment_reminders (
  member_id uuid primary key references public.members(id) on delete cascade,
  reminded_at timestamptz not null default now()
);
alter table public.payment_reminders enable row level security;
revoke all on public.payment_reminders from public, anon, authenticated, service_role;

-- Returns false when no device can receive the reminder, which does not count toward the limit.
create function public.send_payment_reminder(p_household_id uuid, p_member_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
  v_owed numeric;
  v_owes numeric;
begin
  if not exists (
    select 1 from public.members member
    where member.id = p_member_id and member.household_id = p_household_id and member.active
  ) then
    raise exception 'Member not found';
  end if;

  select
    coalesce(sum(balance.amount_cents) filter (where balance.member_id = v_self.id), 0),
    coalesce(-sum(balance.amount_cents) filter (where balance.member_id = p_member_id), 0)
  into v_owed, v_owes
  from public.open_ledger_balances(p_household_id) balance;
  -- What pending payments cover needs no reminder. Mirrors payableBalances in calculations.ts.
  select
    v_owed - coalesce(sum(payment.amount_cents) filter (where payment.to_member_id = v_self.id), 0),
    v_owes - coalesce(sum(payment.amount_cents) filter (where payment.from_member_id = p_member_id), 0)
  into v_owed, v_owes
  from public.debt_payments payment
  where payment.household_id = p_household_id and payment.status = 'pending';
  if v_owed <= 0 or v_owes <= 0 then
    raise exception 'A reminder needs an open debt';
  end if;

  if exists (
    select 1 from public.payment_reminders reminder
    where reminder.member_id = p_member_id and reminder.reminded_at > now() - interval '3 days'
  ) then
    raise exception 'A reminder was sent recently';
  end if;
  if public.queue_push('payment_reminder', array[p_member_id]) = 0 then
    return false;
  end if;
  insert into public.payment_reminders (member_id) values (p_member_id)
  on conflict (member_id) do update set reminded_at = excluded.reminded_at;
  return true;
end;
$$;
revoke all on function public.send_payment_reminder(uuid, uuid) from public, anon, authenticated;
grant execute on function public.send_payment_reminder(uuid, uuid) to authenticated;

-- Covers every way of leaving, and with it account deletion.
create function public.drop_push_data_after_departure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.payment_reminders where member_id = new.id;
  delete from public.push_outbox job using public.push_subscriptions device
  where device.id = job.subscription_id and device.user_id = new.user_id and job.household_id = new.household_id;
  return null;
end;
$$;
revoke all on function public.drop_push_data_after_departure() from public, anon, authenticated;

create trigger drop_push_data_after_departure after update of active on public.members
for each row when (old.active and not new.active) execute function public.drop_push_data_after_departure();
