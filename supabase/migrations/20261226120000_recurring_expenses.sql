-- Monthly templates. A template never creates an expense by itself: when its day comes
-- the period is due until a member confirms or skips it.
create table public.recurring_expenses (
  id uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  day_of_month integer not null check (day_of_month between 1 and 31),
  payer_member_id uuid not null references public.members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  description text not null,
  category text not null,
  -- 'member_left': the payer or a participant left, so the template waits to be edited.
  status text not null check (status in ('active', 'paused', 'member_left')),
  -- Periods whose day comes earlier than this are never due.
  due_from date not null
);
create index recurring_expenses_household_idx on public.recurring_expenses (household_id);
create index recurring_expenses_payer_idx on public.recurring_expenses (payer_member_id);

-- Only hand-set shares hold an amount. The rest is divided when a period is confirmed.
create table public.recurring_expense_participants (
  recurring_expense_id uuid not null references public.recurring_expenses(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  fixed_share_cents bigint check (fixed_share_cents >= 0),
  primary key (recurring_expense_id, member_id)
);
create index recurring_expense_participants_member_idx on public.recurring_expense_participants (member_id);

-- A confirmed or skipped period. The row outlives its expense, so deleting that expense does not bring the period back.
create table public.recurring_expense_occurrences (
  recurring_expense_id uuid not null references public.recurring_expenses(id) on delete cascade,
  period date not null check (extract(day from period) = 1),
  skipped boolean not null,
  expense_id uuid references public.expenses(id) on delete set null,
  primary key (recurring_expense_id, period),
  check (not skipped or expense_id is null)
);
create index recurring_expense_occurrences_expense_idx on public.recurring_expense_occurrences (expense_id);

alter table public.recurring_expenses enable row level security;
alter table public.recurring_expense_participants enable row level security;
alter table public.recurring_expense_occurrences enable row level security;

revoke all on public.recurring_expenses, public.recurring_expense_participants, public.recurring_expense_occurrences
  from public, anon, authenticated, service_role;
grant select on public.recurring_expenses, public.recurring_expense_participants, public.recurring_expense_occurrences
  to authenticated, service_role;

create policy recurring_expenses_select_member on public.recurring_expenses
for select to authenticated
using (public.is_household_member(household_id));

create policy recurring_expense_participants_select_member on public.recurring_expense_participants
for select to authenticated
using (exists (
  select 1 from public.recurring_expenses template
  where template.id = recurring_expense_id and public.is_household_member(template.household_id)
));

create policy recurring_expense_occurrences_select_member on public.recurring_expense_occurrences
for select to authenticated
using (exists (
  select 1 from public.recurring_expenses template
  where template.id = recurring_expense_id and public.is_household_member(template.household_id)
));

create function public.istanbul_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Istanbul')::date;
$$;

-- A day the month does not have falls on its last day.
create function public.recurring_due_date(p_period date, p_day_of_month integer)
returns date language sql immutable set search_path = '' as $$
  select least(p_period + p_day_of_month - 1, (p_period + interval '1 month')::date - 1);
$$;

-- The only place that decides which periods are due: the last three whose day has come,
-- without those confirmed or skipped. Without a household it covers every one the caller can read.
create function public.due_recurring_expenses(p_household_id uuid default null, p_today date default public.istanbul_today())
returns table (recurring_expense_id uuid, household_id uuid, period date, due_on date)
language sql stable set search_path = '' as $$
  select template.id, template.household_id, recent.period, recent.due_on
  from public.recurring_expenses template
  cross join lateral (
    select month.period, public.recurring_due_date(month.period, template.day_of_month) as due_on
    from (
      select (date_trunc('month', p_today::timestamp) - make_interval(months => back))::date as period
      from generate_series(0, 3) as back
    ) month
    where public.recurring_due_date(month.period, template.day_of_month) <= p_today
    order by month.period desc
    limit 3
  ) recent
  where (p_household_id is null or template.household_id = p_household_id)
    and template.status = 'active'
    and recent.due_on >= template.due_from
    and not exists (
      select 1 from public.recurring_expense_occurrences handled
      where handled.recurring_expense_id = template.id and handled.period = recent.period
    )
  order by recent.due_on, template.id;
$$;

revoke all on function public.istanbul_today() from public, anon, authenticated;
revoke all on function public.recurring_due_date(date, integer) from public, anon, authenticated;
revoke all on function public.due_recurring_expenses(uuid, date) from public, anon, authenticated;
grant execute on function public.istanbul_today() to authenticated, service_role;
grant execute on function public.recurring_due_date(date, integer) to authenticated, service_role;
grant execute on function public.due_recurring_expenses(uuid, date) to authenticated, service_role;

-- Creates or replaces a template. Shares add up to the amount; `fixed` marks those set by hand.
create function public.save_recurring_expense(
  p_id uuid,
  p_household_id uuid,
  p_day_of_month integer,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_participant_shares jsonb,
  p_active boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_existing public.recurring_expenses;
  v_due_from date := public.istanbul_today();
begin
  perform public.lock_household_as_member(p_household_id);
  perform public.assert_expense_input_valid(p_household_id, p_payer_member_id, p_amount_cents,
    p_description, p_category, v_due_from, p_participant_shares, '{}');

  select * into v_existing from public.recurring_expenses template where template.id = p_id;
  if found and v_existing.household_id <> p_household_id then
    raise exception 'Recurring expense not found';
  end if;
  -- Replacing someone who left keeps the waiting periods. Resuming after a pause starts from today,
  -- and so does a template whose former member has come back.
  if v_existing.status = 'active' or (v_existing.status = 'member_left' and exists (
    select 1 from public.members member
    where not member.active and (member.id = v_existing.payer_member_id or member.id in (
      select participant.member_id from public.recurring_expense_participants participant
      where participant.recurring_expense_id = p_id
    ))
  )) then
    v_due_from := v_existing.due_from;
  end if;

  insert into public.recurring_expenses (
    id, household_id, day_of_month, payer_member_id, amount_cents, description, category, status, due_from
  )
  values (
    p_id, p_household_id, p_day_of_month, p_payer_member_id, p_amount_cents, trim(p_description),
    coalesce(nullif(trim(p_category), ''), 'Genel'), case when p_active then 'active' else 'paused' end, v_due_from
  )
  on conflict (id) do update
    set day_of_month = excluded.day_of_month, payer_member_id = excluded.payer_member_id,
        amount_cents = excluded.amount_cents, description = excluded.description,
        category = excluded.category, status = excluded.status, due_from = excluded.due_from;

  delete from public.recurring_expense_participants where recurring_expense_id = p_id;
  insert into public.recurring_expense_participants (recurring_expense_id, member_id, fixed_share_cents)
  select p_id, requested.member_id, case when requested.fixed then requested.share_cents end
  from jsonb_to_recordset(p_participant_shares) as requested(member_id uuid, share_cents bigint, fixed boolean);
end;
$$;

create function public.delete_recurring_expense(p_household_id uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  delete from public.recurring_expenses where id = p_id and household_id = p_household_id;
  if not found then
    raise exception 'Recurring expense not found';
  end if;
end;
$$;

-- The caller holds the household lock.
create function public.assert_recurring_period_due(p_household_id uuid, p_id uuid, p_period date)
returns void language plpgsql set search_path = '' as $$
declare
  v_skipped boolean;
begin
  select handled.skipped into v_skipped
  from public.recurring_expense_occurrences handled
  join public.recurring_expenses template on template.id = handled.recurring_expense_id
  where template.id = p_id and template.household_id = p_household_id and handled.period = p_period;
  if found then
    if v_skipped then
      raise exception 'Recurring period was skipped';
    end if;
    raise exception 'Recurring period was confirmed';
  end if;
  if not exists (
    select 1 from public.due_recurring_expenses(p_household_id) due
    where due.recurring_expense_id = p_id and due.period = p_period
  ) then
    raise exception 'Recurring period is not due';
  end if;
end;
$$;
revoke all on function public.assert_recurring_period_due(uuid, uuid, date) from public, anon, authenticated;

-- The amount, shares and date apply to this period only. Repeating a call with the same expense ID changes nothing.
create function public.confirm_recurring_expense(
  p_household_id uuid,
  p_id uuid,
  p_period date,
  p_expense_id uuid,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_expense_date date,
  p_participant_shares jsonb
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  if exists (
    select 1 from public.recurring_expense_occurrences handled
    join public.recurring_expenses template on template.id = handled.recurring_expense_id
    where template.id = p_id and template.household_id = p_household_id
      and handled.period = p_period and handled.expense_id = p_expense_id
  ) then
    return;
  end if;
  perform public.assert_recurring_period_due(p_household_id, p_id, p_period);

  perform public.create_expense_with_shares_atomic(p_expense_id, p_household_id, p_payer_member_id, p_amount_cents,
    p_description, p_category, p_expense_date, p_participant_shares);
  insert into public.recurring_expense_occurrences (recurring_expense_id, period, skipped, expense_id)
  values (p_id, p_period, false, p_expense_id);
end;
$$;

create function public.skip_recurring_expense(p_household_id uuid, p_id uuid, p_period date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  if exists (
    select 1 from public.recurring_expense_occurrences handled
    join public.recurring_expenses template on template.id = handled.recurring_expense_id
    where template.id = p_id and template.household_id = p_household_id
      and handled.period = p_period and handled.skipped
  ) then
    return;
  end if;
  perform public.assert_recurring_period_due(p_household_id, p_id, p_period);
  insert into public.recurring_expense_occurrences (recurring_expense_id, period, skipped)
  values (p_id, p_period, true);
end;
$$;

revoke all on function public.save_recurring_expense(uuid, uuid, integer, uuid, bigint, text, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.delete_recurring_expense(uuid, uuid) from public, anon, authenticated;
revoke all on function public.confirm_recurring_expense(uuid, uuid, date, uuid, uuid, bigint, text, text, date, jsonb) from public, anon, authenticated;
revoke all on function public.skip_recurring_expense(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.save_recurring_expense(uuid, uuid, integer, uuid, bigint, text, text, jsonb, boolean) to authenticated;
grant execute on function public.delete_recurring_expense(uuid, uuid) to authenticated;
grant execute on function public.confirm_recurring_expense(uuid, uuid, date, uuid, uuid, bigint, text, text, date, jsonb) to authenticated;
grant execute on function public.skip_recurring_expense(uuid, uuid, date) to authenticated;

-- A trigger covers every way of leaving a household. Callers already hold the household lock.
create function public.pause_recurring_expenses_after_departure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.recurring_expenses template set status = 'member_left'
  where template.household_id = new.household_id and template.status = 'active'
    and (template.payer_member_id = new.id or exists (
      select 1 from public.recurring_expense_participants participant
      where participant.recurring_expense_id = template.id and participant.member_id = new.id
    ));
  return null;
end;
$$;
revoke all on function public.pause_recurring_expenses_after_departure() from public, anon, authenticated;

create trigger pause_recurring_expenses_after_departure after update of active on public.members
for each row when (old.active and not new.active) execute function public.pause_recurring_expenses_after_departure();
