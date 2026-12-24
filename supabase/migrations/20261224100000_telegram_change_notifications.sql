-- Expense edits, expense deletions and payment deletions also reach the linked group.
alter table public.telegram_outbox drop constraint telegram_outbox_event_kind_check;
alter table public.telegram_outbox add constraint telegram_outbox_event_kind_check check (event_kind in (
  'expenses', 'debt_payments', 'settlement_runs', 'expense_updated', 'expense_deleted', 'payment_deleted'));

-- The triggers run once per event. The same record can be edited twice, or deleted and
-- saved again with its ID, while an earlier message still waits in the queue.
alter table public.telegram_outbox drop constraint telegram_outbox_group_id_event_kind_event_id_key;
create index telegram_outbox_group on public.telegram_outbox (group_id);

create function public.telegram_expense_snapshot(p_expense_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'description', expense.description, 'amount', expense.amount_cents,
    'category', expense.category, 'date', expense.expense_date,
    'payer_id', payer.id, 'payer', payer.name,
    'shares', (
      select coalesce(jsonb_agg(jsonb_build_object('id', member.id, 'name', member.name, 'amount', share.share_cents)
        order by member.name, member.id), '[]'::jsonb)
      from public.expense_participants share
      join public.members member on member.id = share.member_id
      where share.expense_id = expense.id
    )
  )
  from public.expenses expense
  join public.members payer on payer.id = expense.payer_member_id
  where expense.id = p_expense_id;
$$;
revoke all on function public.telegram_expense_snapshot(uuid) from public, anon, authenticated;

create function public.queue_telegram_change(p_household_id uuid, p_kind text, p_event_id uuid, p_details jsonb)
returns void language sql set search_path = '' as $$
  insert into public.telegram_outbox (group_id, event_kind, event_id, expense_details)
  select telegram_group.id, p_kind, p_event_id, p_details || jsonb_build_object('actor', coalesce((
    select member.name from public.members member
    where member.household_id = p_household_id and member.user_id = auth.uid()
  ), 'Ev üyesi'))
  from public.telegram_groups telegram_group
  where telegram_group.household_id = p_household_id and telegram_group.active
  for key share;
$$;
revoke all on function public.queue_telegram_change(uuid, text, uuid, jsonb) from public, anon, authenticated;

create function public.queue_telegram_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- An administrator deleting a whole household also removes its group link.
  if auth.role() is not distinct from 'service_role' then return old; end if;

  if tg_table_name = 'expenses' then
    perform public.queue_telegram_change(old.household_id, 'expense_deleted', old.id,
      public.telegram_expense_snapshot(old.id));
  else
    perform public.queue_telegram_change(old.household_id, 'payment_deleted', old.id, jsonb_build_object(
      'amount', old.amount_cents, 'date', old.paid_at, 'description', old.description,
      'from', (select member.name from public.members member where member.id = old.from_member_id),
      'to', (select member.name from public.members member where member.id = old.to_member_id)));
  end if;
  return old;
end;
$$;
revoke all on function public.queue_telegram_deletion() from public, anon, authenticated;

-- BEFORE keeps the shares readable. They cascade away with the expense.
create trigger telegram_deleted_expense before delete on public.expenses
for each row execute function public.queue_telegram_deletion();
create trigger telegram_deleted_payment before delete on public.debt_payments
for each row execute function public.queue_telegram_deletion();

-- The deployed worker cannot word the new kinds. It keeps its own function and
-- kinds, and the new kinds wait for the worker that calls claim_telegram_message.
create or replace function public.claim_telegram_delivery()
returns table(job_id bigint, lease_id uuid, attempt int, group_id uuid, chat_id text, household_id uuid, kind text, details jsonb)
language sql set search_path = '' as $$
  with candidate as (
    select o.id from public.telegram_outbox o where o.available_at <= now()
      and o.event_kind in ('expenses', 'debt_payments', 'settlement_runs')
    order by o.available_at, o.id limit 1 for update skip locked
  ), claimed as (
    update public.telegram_outbox o set attempts = attempts + 1, lease = gen_random_uuid(),
      available_at = now() + interval '2 minutes'
    from candidate c where c.id = o.id returning o.*
  )
  select c.id, c.lease, c.attempts, g.id, g.chat_id, g.household_id, c.event_kind, c.expense_details
  from claimed c join public.telegram_groups g on g.id = c.group_id and g.active;
$$;

create function public.claim_telegram_message()
returns table(job_id bigint, lease_id uuid, attempt int, group_id uuid, chat_id text, household_id uuid, kind text, details jsonb)
language sql set search_path = '' as $$
  with candidate as (
    select o.id from public.telegram_outbox o where o.available_at <= now()
    order by o.available_at, o.id limit 1 for update skip locked
  ), claimed as (
    update public.telegram_outbox o set attempts = attempts + 1, lease = gen_random_uuid(),
      available_at = now() + interval '2 minutes'
    from candidate c where c.id = o.id returning o.*
  )
  select c.id, c.lease, c.attempts, g.id, g.chat_id, g.household_id, c.event_kind, c.expense_details
  from claimed c join public.telegram_groups g on g.id = c.group_id and g.active;
$$;
revoke all on function public.claim_telegram_message() from public, anon, authenticated;
grant execute on function public.claim_telegram_message() to service_role;
