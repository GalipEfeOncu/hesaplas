-- The household owner can ask recipients to confirm payments. It starts turned off,
-- and then every payment counts at once, as before.
alter table public.households add column payment_confirmation boolean not null default false;

-- A payment that waits has status 'pending'. confirmed_at is set only when the recipient
-- confirmed a waiting payment, so it stays empty on payments that counted at once.
alter table public.debt_payments
  add column status text not null default 'confirmed' check (status in ('pending', 'confirmed')),
  add column confirmed_at timestamptz,
  add constraint debt_payments_pending_is_open
    check (status = 'confirmed' or (confirmed_at is null and settlement_run_id is null));
create index debt_payments_pending_idx on public.debt_payments (household_id) where status = 'pending';

-- As before, without the pending payments.
-- Mirrors calculateBalances in src/features/household/calculations.ts.
create or replace function public.open_ledger_balances(p_household_id uuid)
returns table (member_id uuid, amount_cents numeric)
language sql
stable
set search_path = ''
as $$
  select delta.member_id, sum(delta.amount_cents)
  from (
    select expense.payer_member_id as member_id, expense.amount_cents::numeric as amount_cents
    from public.expenses expense
    where expense.household_id = p_household_id and expense.settlement_run_id is null
    union all
    select participant.member_id, -participant.share_cents::numeric
    from public.expense_participants participant
    join public.expenses expense on expense.id = participant.expense_id
    where expense.household_id = p_household_id and expense.settlement_run_id is null
    union all
    select payment.from_member_id, payment.amount_cents::numeric
    from public.debt_payments payment
    where payment.household_id = p_household_id and payment.settlement_run_id is null
      and payment.status = 'confirmed'
    union all
    select payment.to_member_id, -payment.amount_cents::numeric
    from public.debt_payments payment
    where payment.household_id = p_household_id and payment.settlement_run_id is null
      and payment.status = 'confirmed'
  ) delta
  group by delta.member_id;
$$;

-- As before, and a payment can wait for its recipient. The signature without an ID calls this one.
create or replace function public.record_debt_payment_atomic(
  p_id uuid,
  p_household_id uuid,
  p_from_member_id uuid,
  p_to_member_id uuid,
  p_amount_cents bigint,
  p_paid_at date,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
  v_existing public.debt_payments;
  v_awaits_recipient boolean;
  v_from_balance numeric;
  v_to_balance numeric;
  v_from_pending numeric;
  v_to_pending numeric;
begin
  if p_id is null then
    raise exception 'Payment ID is required';
  end if;

  select * into v_existing from public.debt_payments payment where payment.id = p_id;
  if found then
    if v_existing.household_id = p_household_id and v_existing.created_by_user_id = auth.uid() then
      return p_id;
    end if;
    raise exception 'Payment could not be saved' using errcode = '23505';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;
  if p_paid_at is null then
    raise exception 'Payment date is required';
  end if;
  if p_paid_at not between date '0001-01-01' and date '9999-12-31' then
    raise exception 'Date is out of range';
  end if;
  if char_length(trim(coalesce(p_description, ''))) > 160 then
    raise exception 'Payment note cannot exceed 160 characters';
  end if;
  if p_from_member_id is null or p_to_member_id is null or p_from_member_id = p_to_member_id then
    raise exception 'Payment sender and recipient must be different household members';
  end if;
  if (
    select count(*) from public.members member
    where member.id in (p_from_member_id, p_to_member_id) and member.household_id = p_household_id
  ) <> 2 then
    raise exception 'Payment sender and recipient must be members of this household';
  end if;

  select
    coalesce(sum(balance.amount_cents) filter (where balance.member_id = p_from_member_id), 0),
    coalesce(sum(balance.amount_cents) filter (where balance.member_id = p_to_member_id), 0)
  into v_from_balance, v_to_balance
  from public.open_ledger_balances(p_household_id) balance;

  if v_from_balance >= 0 then
    raise exception 'The selected sender does not currently owe money';
  end if;
  if v_to_balance <= 0 then
    raise exception 'The selected recipient is not currently owed money';
  end if;
  if p_amount_cents::numeric > least(abs(v_from_balance), v_to_balance) then
    raise exception 'Payment exceeds the open debt between these balances';
  end if;

  -- Pending payments leave the balances alone, but what they cover cannot be recorded twice.
  select
    coalesce(sum(payment.amount_cents) filter (where payment.from_member_id = p_from_member_id), 0),
    coalesce(sum(payment.amount_cents) filter (where payment.to_member_id = p_to_member_id), 0)
  into v_from_pending, v_to_pending
  from public.debt_payments payment
  where payment.household_id = p_household_id and payment.status = 'pending';
  if p_amount_cents::numeric > least(abs(v_from_balance) - v_from_pending, v_to_balance - v_to_pending) then
    raise exception 'Pending payments already cover this debt';
  end if;

  -- Someone who left cannot answer, so a payment to them counts at once.
  select household.payment_confirmation and recipient.active and recipient.id <> v_self.id
  into v_awaits_recipient
  from public.households household
  join public.members recipient on recipient.household_id = household.id
  where recipient.id = p_to_member_id;

  insert into public.debt_payments (
    id, household_id, from_member_id, to_member_id, amount_cents, paid_at, description, created_by_user_id, status
  )
  values (
    p_id, p_household_id, p_from_member_id, p_to_member_id, p_amount_cents, p_paid_at,
    trim(coalesce(p_description, '')), auth.uid(),
    case when v_awaits_recipient then 'pending' else 'confirmed' end
  );
  return p_id;
end;
$$;

-- Confirming ignores the current debt: the money has already changed hands.
create function public.confirm_debt_payment(p_household_id uuid, p_payment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
  v_payment public.debt_payments;
begin
  select * into v_payment from public.debt_payments payment
  where payment.id = p_payment_id and payment.household_id = p_household_id;
  if not found then
    raise exception 'Pending payment not found';
  end if;
  if v_payment.to_member_id <> v_self.id then
    raise exception 'Only the recipient can answer a payment';
  end if;
  -- A repeated confirmation changes nothing.
  update public.debt_payments set status = 'confirmed', confirmed_at = now()
  where id = p_payment_id and status = 'pending';
end;
$$;

create function public.reject_debt_payment(p_household_id uuid, p_payment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_self public.members := public.lock_household_as_member(p_household_id);
  v_payment public.debt_payments;
begin
  select * into v_payment from public.debt_payments payment
  where payment.id = p_payment_id and payment.household_id = p_household_id and payment.status = 'pending';
  if not found then
    raise exception 'Pending payment not found';
  end if;
  if v_payment.to_member_id <> v_self.id then
    raise exception 'Only the recipient can answer a payment';
  end if;
  delete from public.debt_payments where id = p_payment_id;
end;
$$;

create function public.set_payment_confirmation(p_household_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id, true);
  if not p_enabled and exists (
    select 1 from public.debt_payments payment
    where payment.household_id = p_household_id and payment.status = 'pending'
  ) then
    raise exception 'Pending payments must be answered first';
  end if;
  update public.households set payment_confirmation = p_enabled where id = p_household_id;
end;
$$;

revoke all on function public.confirm_debt_payment(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reject_debt_payment(uuid, uuid) from public, anon, authenticated;
revoke all on function public.set_payment_confirmation(uuid, boolean) from public, anon, authenticated;
grant execute on function public.confirm_debt_payment(uuid, uuid) to authenticated;
grant execute on function public.reject_debt_payment(uuid, uuid) to authenticated;
grant execute on function public.set_payment_confirmation(uuid, boolean) to authenticated;

-- As before, and nobody leaves behind a payment that waits for an answer.
create or replace function public.deactivate_settled_member(p_household_id uuid, p_member_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.debt_payments payment
    where payment.household_id = p_household_id and payment.status = 'pending'
      and p_member_id in (payment.from_member_id, payment.to_member_id)
  ) then
    raise exception 'Member has a pending payment';
  end if;
  if exists (
    select 1 from public.open_ledger_balances(p_household_id) balance
    where balance.member_id = p_member_id and balance.amount_cents <> 0
  ) then
    raise exception 'Open balance must be zero';
  end if;
  update public.members set active = false where id = p_member_id;
end;
$$;

-- As before, and a period cannot close over a pending payment.
create or replace function public.close_settlement_atomic(
  p_household_id uuid,
  p_expense_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  run_id uuid;
  requested_expense_ids uuid[] := coalesce(p_expense_ids, array[]::uuid[]);
  open_expense_count integer;
  open_payment_count integer;
  selected_expense_count integer;
  unique_expense_count integer;
  updated_expense_count integer;
  updated_payment_count integer;
  net_delta numeric;
begin
  perform public.lock_household_as_member(p_household_id);

  if exists (
    select 1 from public.debt_payments payment
    where payment.household_id = p_household_id and payment.status = 'pending'
  ) then
    raise exception 'Pending payments must be answered first';
  end if;

  if exists (
    select 1 from unnest(requested_expense_ids) as requested(expense_id)
    where requested.expense_id is null
  ) then
    raise exception 'Expense list is invalid';
  end if;

  select count(distinct requested.expense_id)::integer
  into unique_expense_count
  from unnest(requested_expense_ids) as requested(expense_id);
  if unique_expense_count <> cardinality(requested_expense_ids) then
    raise exception 'Expense list cannot contain duplicates';
  end if;

  select count(*)::integer into open_expense_count
  from public.expenses expense
  where expense.household_id = p_household_id
    and expense.settlement_run_id is null;
  select count(*)::integer into open_payment_count
  from public.debt_payments payment
  where payment.household_id = p_household_id
    and payment.settlement_run_id is null;

  if open_expense_count + open_payment_count = 0 then
    raise exception 'There are no open expenses or direct payments to settle';
  end if;
  if cardinality(requested_expense_ids) <> open_expense_count then
    raise exception 'The settlement must include every open expense';
  end if;

  perform expense.id
  from public.expenses expense
  where expense.household_id = p_household_id
    and expense.id = any(requested_expense_ids)
    and expense.settlement_run_id is null
  order by expense.id
  for update;
  get diagnostics selected_expense_count = row_count;
  if selected_expense_count <> open_expense_count then
    raise exception 'Some expenses are missing or already settled';
  end if;

  if exists (
    select 1
    from public.expenses expense
    where expense.household_id = p_household_id
      and expense.settlement_run_id is null
      and (
        not exists (
          select 1 from public.members payer
          where payer.id = expense.payer_member_id and payer.household_id = p_household_id
        )
        or (
          select coalesce(sum(participant.share_cents), 0)
          from public.expense_participants participant
          where participant.expense_id = expense.id
        ) <> expense.amount_cents
        or exists (
          select 1
          from public.expense_participants participant
          join public.members member on member.id = participant.member_id
          where participant.expense_id = expense.id and member.household_id <> p_household_id
        )
      )
  ) then
    raise exception 'Open expenses contain invalid participant data';
  end if;

  if exists (
    select 1
    from public.debt_payments payment
    join public.members member on member.id in (payment.from_member_id, payment.to_member_id)
    where payment.household_id = p_household_id
      and payment.settlement_run_id is null
      and member.household_id <> p_household_id
  ) then
    raise exception 'Open direct payments contain invalid member data';
  end if;

  select coalesce(sum(balance.amount_cents), 0)
  into net_delta
  from public.open_ledger_balances(p_household_id) balance;
  if net_delta <> 0 then
    raise exception 'Open ledger does not balance; check expense shares and direct payments';
  end if;

  insert into public.settlement_runs (household_id, created_by_user_id)
  values (p_household_id, auth.uid())
  returning id into run_id;

  with balances as (
    select balance.member_id, balance.amount_cents
    from public.open_ledger_balances(p_household_id) balance
  ), creditors as (
    select member_id,
      sum(amount_cents) over (order by amount_cents desc, member_id) - amount_cents as start_cents,
      sum(amount_cents) over (order by amount_cents desc, member_id) as end_cents
    from balances where amount_cents > 0
  ), debtors as (
    select member_id,
      sum(-amount_cents) over (order by amount_cents, member_id) + amount_cents as start_cents,
      sum(-amount_cents) over (order by amount_cents, member_id) as end_cents
    from balances where amount_cents < 0
  )
  insert into public.settlements (
    settlement_run_id,
    household_id,
    from_member_id,
    to_member_id,
    amount_cents
  )
  select
    run_id,
    p_household_id,
    debtor.member_id,
    creditor.member_id,
    (least(debtor.end_cents, creditor.end_cents) - greatest(debtor.start_cents, creditor.start_cents))::bigint
  from debtors debtor
  cross join creditors creditor
  where least(debtor.end_cents, creditor.end_cents) > greatest(debtor.start_cents, creditor.start_cents);

  update public.expenses
  set settlement_run_id = run_id
  where household_id = p_household_id
    and settlement_run_id is null;
  get diagnostics updated_expense_count = row_count;
  if updated_expense_count <> open_expense_count then
    raise exception 'Not all expenses could be settled';
  end if;

  update public.debt_payments
  set settlement_run_id = run_id
  where household_id = p_household_id
    and settlement_run_id is null;
  get diagnostics updated_payment_count = row_count;
  if updated_payment_count <> open_payment_count then
    raise exception 'Not all direct payments could be settled';
  end if;

  return run_id;
end;
$$;

-- The linked group hears about a payment when it starts to count.
drop trigger telegram_new_payment on public.debt_payments;
create trigger telegram_new_payment after insert on public.debt_payments
for each row when (new.status = 'confirmed') execute function public.queue_telegram_event();
create trigger telegram_confirmed_payment after update of status on public.debt_payments
for each row when (old.status = 'pending' and new.status = 'confirmed') execute function public.queue_telegram_event();

drop trigger telegram_deleted_payment on public.debt_payments;
create trigger telegram_deleted_payment before delete on public.debt_payments
for each row when (old.status = 'confirmed') execute function public.queue_telegram_deletion();
