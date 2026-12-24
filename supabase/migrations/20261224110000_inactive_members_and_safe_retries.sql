-- Open records may keep referring to a member who left. Their balance still counts,
-- they can settle it, and records they are on stay editable. New expenses take
-- active members only. Client-generated IDs make a repeated save harmless.

-- Every definer write starts here: it serializes the household and returns the caller's membership.
create function public.lock_household_as_member(p_household_id uuid, p_owner_only boolean default false)
returns public.members
language plpgsql
set search_path = ''
as $$
declare
  v_member public.members;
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

  perform household.id from public.households household
  where household.id = p_household_id
  for update;

  select * into v_member from public.members member
  where member.household_id = p_household_id and member.user_id = auth.uid() and member.active;
  if not found then
    raise exception 'Household membership is required';
  end if;

  if p_owner_only and not exists (
    select 1 from public.households household
    where household.id = p_household_id and household.owner_user_id = auth.uid()
  ) then
    raise exception 'Only the household owner can do this';
  end if;
  return v_member;
end;
$$;
revoke all on function public.lock_household_as_member(uuid, boolean) from public, anon, authenticated;

-- Mirrors calculateBalances in src/features/household/calculations.ts.
create function public.open_ledger_balances(p_household_id uuid)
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
    union all
    select payment.to_member_id, -payment.amount_cents::numeric
    from public.debt_payments payment
    where payment.household_id = p_household_id and payment.settlement_run_id is null
  ) delta
  group by delta.member_id;
$$;
revoke all on function public.open_ledger_balances(uuid) from public, anon, authenticated;

create function public.assert_expense_input_valid(
  p_household_id uuid,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_expense_date date,
  p_participant_shares jsonb,
  p_allowed_inactive_ids uuid[]
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
  v_member_count integer;
  v_share_count integer;
  v_unique_count integer;
  v_total numeric;
begin
  if p_description is null or char_length(trim(p_description)) not between 2 and 160 then
    raise exception 'Expense description must contain between 2 and 160 characters';
  end if;
  if p_category is null or char_length(trim(p_category)) > 80 then
    raise exception 'Expense category is invalid';
  end if;
  if p_expense_date is null then
    raise exception 'Expense date is required';
  end if;
  if p_expense_date not between date '0001-01-01' and date '9999-12-31' then
    raise exception 'Date is out of range';
  end if;
  if not exists (
    select 1 from public.members member
    where member.id = p_payer_member_id
      and member.household_id = p_household_id
      and (member.active or member.id = any(p_allowed_inactive_ids))
  ) then
    raise exception 'Payer must be an active member of this household';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Expense amount must be greater than zero';
  end if;
  -- JavaScript cannot represent larger integers exactly.
  if p_amount_cents > 9007199254740991 then
    raise exception 'Expense amount is too large';
  end if;
  if jsonb_typeof(p_participant_shares) is distinct from 'array' then
    raise exception 'Participant shares must be a JSON array';
  end if;
  if jsonb_array_length(p_participant_shares) = 0 then
    raise exception 'An expense needs at least one participant share';
  end if;

  select
    count(*)::integer,
    count(requested.member_id)::integer,
    count(requested.share_cents)::integer,
    count(distinct requested.member_id)::integer,
    coalesce(sum(requested.share_cents), 0)
  into v_count, v_member_count, v_share_count, v_unique_count, v_total
  from jsonb_to_recordset(p_participant_shares) as requested(member_id uuid, share_cents bigint);

  if v_count <> v_member_count or v_count <> v_share_count then
    raise exception 'Expense participant shares are invalid';
  end if;
  if v_count <> v_unique_count then
    raise exception 'Expense participants cannot contain duplicates';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_participant_shares) as requested(share_cents bigint)
    where requested.share_cents < 0
  ) then
    raise exception 'Expense shares cannot be negative';
  end if;
  if v_total <> p_amount_cents then
    raise exception 'Participant shares must add up to the expense total';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_participant_shares) as requested(member_id uuid)
    where not exists (
      select 1 from public.members member
      where member.id = requested.member_id
        and member.household_id = p_household_id
        and (member.active or member.id = any(p_allowed_inactive_ids))
    )
  ) then
    raise exception 'Every participant must be an active member of this household';
  end if;
end;
$$;
revoke all on function public.assert_expense_input_valid(uuid, uuid, bigint, text, text, date, jsonb, uuid[])
  from public, anon, authenticated;

create function public.create_expense_with_shares_atomic(
  p_id uuid,
  p_household_id uuid,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_expense_date date,
  p_participant_shares jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.expenses;
begin
  perform public.lock_household_as_member(p_household_id);
  if p_id is null then
    raise exception 'Expense ID is required';
  end if;

  select * into v_existing from public.expenses expense where expense.id = p_id;
  if found then
    if v_existing.household_id = p_household_id and v_existing.created_by_user_id = auth.uid() then
      return p_id;
    end if;
    raise exception 'Expense could not be saved' using errcode = '23505';
  end if;

  perform public.assert_expense_input_valid(p_household_id, p_payer_member_id, p_amount_cents,
    p_description, p_category, p_expense_date, p_participant_shares, '{}');

  insert into public.expenses (
    id, household_id, payer_member_id, amount_cents, description, category, expense_date, created_by_user_id
  )
  values (
    p_id, p_household_id, p_payer_member_id, p_amount_cents, trim(p_description),
    coalesce(nullif(trim(p_category), ''), 'Genel'), p_expense_date, auth.uid()
  );

  insert into public.expense_participants (expense_id, member_id, share_cents)
  select p_id, requested.member_id, requested.share_cents
  from jsonb_to_recordset(p_participant_shares) as requested(member_id uuid, share_cents bigint);

  return p_id;
end;
$$;

-- The deployed interface still calls the signature without an ID.
create or replace function public.create_expense_with_shares_atomic(
  p_household_id uuid,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_expense_date date,
  p_participant_shares jsonb
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.create_expense_with_shares_atomic(gen_random_uuid(), p_household_id, p_payer_member_id,
    p_amount_cents, p_description, p_category, p_expense_date, p_participant_shares);
$$;

create or replace function public.update_expense_with_shares_atomic(
  p_household_id uuid,
  p_expense_id uuid,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_expense_date date,
  p_participant_shares jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expense public.expenses;
  v_current_member_ids uuid[];
  v_before jsonb;
  v_after jsonb;
begin
  perform public.lock_household_as_member(p_household_id);

  select * into v_expense from public.expenses expense
  where expense.id = p_expense_id and expense.household_id = p_household_id;
  if not found then
    raise exception 'Expense not found';
  end if;
  if v_expense.settlement_run_id is not null then
    raise exception 'A settled expense cannot be changed or deleted';
  end if;

  select array_agg(share.member_id) || v_expense.payer_member_id into v_current_member_ids
  from public.expense_participants share where share.expense_id = p_expense_id;

  perform public.assert_expense_input_valid(p_household_id, p_payer_member_id, p_amount_cents,
    p_description, p_category, p_expense_date, p_participant_shares, v_current_member_ids);

  v_before := public.telegram_expense_snapshot(p_expense_id);

  update public.expenses
  set payer_member_id = p_payer_member_id,
      amount_cents = p_amount_cents,
      description = trim(p_description),
      category = coalesce(nullif(trim(p_category), ''), 'Genel'),
      expense_date = p_expense_date
  where id = p_expense_id;

  -- Unchanged shares stay in place so the audit log records only real changes.
  delete from public.expense_participants as share
  where share.expense_id = p_expense_id and not exists (
    select 1 from jsonb_to_recordset(p_participant_shares) as requested(member_id uuid)
    where requested.member_id = share.member_id
  );

  insert into public.expense_participants as share (expense_id, member_id, share_cents)
  select p_expense_id, requested.member_id, requested.share_cents
  from jsonb_to_recordset(p_participant_shares) as requested(member_id uuid, share_cents bigint)
  on conflict (expense_id, member_id) do update set share_cents = excluded.share_cents
  where share.share_cents is distinct from excluded.share_cents;

  v_after := public.telegram_expense_snapshot(p_expense_id);
  if v_after is distinct from v_before then
    perform public.queue_telegram_change(p_household_id, 'expense_updated', p_expense_id,
      v_after || jsonb_build_object('previous', v_before));
  end if;

  return p_expense_id;
end;
$$;

-- Replaced by assert_expense_input_valid.
drop function public.assert_expense_shares_valid(uuid, bigint, jsonb);

create function public.record_debt_payment_atomic(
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
  v_existing public.debt_payments;
  v_from_balance numeric;
  v_to_balance numeric;
begin
  perform public.lock_household_as_member(p_household_id);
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

  insert into public.debt_payments (
    id, household_id, from_member_id, to_member_id, amount_cents, paid_at, description, created_by_user_id
  )
  values (
    p_id, p_household_id, p_from_member_id, p_to_member_id, p_amount_cents, p_paid_at,
    trim(coalesce(p_description, '')), auth.uid()
  );
  return p_id;
end;
$$;

create or replace function public.record_debt_payment_atomic(
  p_household_id uuid,
  p_from_member_id uuid,
  p_to_member_id uuid,
  p_amount_cents bigint,
  p_paid_at date,
  p_description text
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.record_debt_payment_atomic(gen_random_uuid(), p_household_id, p_from_member_id,
    p_to_member_id, p_amount_cents, p_paid_at, p_description);
$$;

create function public.delete_debt_payment_atomic(p_household_id uuid, p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_household_as_member(p_household_id);
  delete from public.debt_payments
  where id = p_payment_id and household_id = p_household_id and settlement_run_id is null;
  if not found then
    raise exception 'Payment not found or already settled';
  end if;
end;
$$;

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

revoke all on function public.create_expense_with_shares_atomic(uuid, uuid, uuid, bigint, text, text, date, jsonb) from public, anon, authenticated;
revoke all on function public.record_debt_payment_atomic(uuid, uuid, uuid, uuid, bigint, date, text) from public, anon, authenticated;
revoke all on function public.delete_debt_payment_atomic(uuid, uuid) from public, anon, authenticated;

grant execute on function public.create_expense_with_shares_atomic(uuid, uuid, uuid, bigint, text, text, date, jsonb) to authenticated;
grant execute on function public.record_debt_payment_atomic(uuid, uuid, uuid, uuid, bigint, date, text) to authenticated;
grant execute on function public.delete_debt_payment_atomic(uuid, uuid) to authenticated;
