-- The linked group also hears about cleanings, shopping items, new recurring expenses and new
-- members, and gets a morning message. Payments and closed periods now carry their details.
alter table public.telegram_outbox drop constraint telegram_outbox_event_kind_check;
alter table public.telegram_outbox add constraint telegram_outbox_event_kind_check check (event_kind in (
  'expenses', 'debt_payments', 'settlement_runs', 'expense_updated', 'expense_deleted', 'payment_deleted',
  'cleaning_logs', 'shopping_items', 'recurring_expenses', 'members', 'daily_digest'));

-- Open balances with names. The worker turns them into payments with the code the screen uses.
create function public.telegram_open_balances(p_household_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', member.id, 'name', member.name, 'amount', balance.amount_cents)
    order by member.name, member.id), '[]'::jsonb)
  from public.open_ledger_balances(p_household_id) balance
  join public.members member on member.id = balance.member_id
  where balance.amount_cents <> 0;
$$;
revoke all on function public.telegram_open_balances(uuid) from public, anon, authenticated;

create or replace function public.queue_telegram_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_details jsonb;
begin
  if not exists (
    select 1 from public.telegram_groups binding where binding.household_id = new.household_id and binding.active
  ) then
    return new;
  end if;
  if tg_table_name = 'expenses' then
    v_details := public.telegram_expense_details(new.id, new.household_id);
  elsif tg_table_name = 'debt_payments' then
    v_details := jsonb_build_object(
      'amount', new.amount_cents, 'date', new.paid_at, 'description', new.description,
      'from', (select member.name from public.members member where member.id = new.from_member_id),
      'to', (select member.name from public.members member where member.id = new.to_member_id));
  else
    -- The run is inserted before its records are archived, so the balances it closes are still open.
    v_details := jsonb_build_object('balances', public.telegram_open_balances(new.household_id));
  end if;
  perform public.queue_telegram_change(new.household_id, tg_table_name, new.id, v_details);
  return new;
end;
$$;

create function public.queue_telegram_news() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.telegram_groups binding where binding.household_id = new.household_id and binding.active
  ) then
    return null;
  end if;
  if tg_table_name = 'cleaning_logs' then
    perform public.queue_telegram_change(new.household_id, 'cleaning_logs', new.id, jsonb_build_object(
      'cleaner', new.cleaner_name, 'area', new.area_name, 'date', new.cleaned_on,
      'today', new.cleaned_on = public.istanbul_today(),
      'next', (
        select jsonb_build_object('name', member.name, 'date', rota.due_on)
        from public.cleaning_rotas rota
        join public.cleaning_areas area on area.id = rota.area_id
        join public.cleaning_rota_members turn on turn.rota_id = rota.id
        join public.members member on member.id = turn.member_id
        where rota.household_id = new.household_id and rota.active and area.name = new.area_name
        order by turn.position limit 1
      )));
  elsif tg_table_name = 'recurring_expenses' then
    perform public.queue_telegram_change(new.household_id, 'recurring_expenses', new.id, jsonb_build_object(
      'description', new.description, 'amount', new.amount_cents, 'category', new.category, 'day', new.day_of_month,
      'payer', (select member.name from public.members member where member.id = new.payer_member_id)));
  else
    perform public.queue_telegram_change(new.household_id, 'members', new.id, jsonb_build_object('name', new.name));
  end if;
  return null;
exception when others then
  -- The record matters more than its message.
  raise warning 'Telegram message skipped (SQLSTATE %)', sqlstate;
  return null;
end;
$$;
revoke all on function public.queue_telegram_news() from public, anon, authenticated;

-- The rota moves on after the record is inserted, within the same transaction.
create constraint trigger telegram_new_cleaning after insert on public.cleaning_logs
deferrable initially deferred for each row execute function public.queue_telegram_news();
create trigger telegram_new_recurring_expense after insert on public.recurring_expenses
for each row when (new.status = 'active') execute function public.queue_telegram_news();
create trigger telegram_new_member after insert on public.members
for each row when (new.active) execute function public.queue_telegram_news();
create trigger telegram_returned_member after update of active on public.members
for each row when (new.active and not old.active) execute function public.queue_telegram_news();

-- Items added within two minutes share one message. The household lock of the caller keeps two
-- additions from starting two messages, and a message the worker has taken is never changed.
create function public.queue_telegram_shopping_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
begin
  v_item := jsonb_build_array(jsonb_build_object('name', new.name, 'by', coalesce(
    (select member.name from public.members member where member.id = new.added_by_member_id), 'Ev üyesi')));
  update public.telegram_outbox job
  set expense_details = jsonb_set(job.expense_details, '{items}', job.expense_details -> 'items' || v_item)
  from public.telegram_groups binding
  where binding.id = job.group_id and binding.household_id = new.household_id
    and job.event_kind = 'shopping_items' and job.attempts = 0 and job.available_at > now();
  if not found then
    insert into public.telegram_outbox (group_id, event_kind, event_id, expense_details, available_at)
    select binding.id, 'shopping_items', new.id, jsonb_build_object('items', v_item), now() + interval '2 minutes'
    from public.telegram_groups binding
    where binding.household_id = new.household_id and binding.active
    for key share;
  end if;
  return null;
exception when others then
  raise warning 'Telegram message skipped (SQLSTATE %)', sqlstate;
  return null;
end;
$$;
revoke all on function public.queue_telegram_shopping_item() from public, anon, authenticated;
create trigger telegram_new_shopping_item after insert on public.shopping_items
for each row execute function public.queue_telegram_shopping_item();

-- What the morning message and the bot's commands show. `week` covers the seven days that end on p_week_end.
create function public.telegram_household_state(p_household_id uuid, p_week_end date default public.istanbul_today())
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'today', public.istanbul_today(),
    'balances', public.telegram_open_balances(p_household_id),
    'pending', (
      select coalesce(jsonb_agg(jsonb_build_object('from_id', payment.from_member_id, 'to_id', payment.to_member_id,
        'from', sender.name, 'to', recipient.name, 'amount', payment.amount_cents)
        order by payment.created_at, payment.id), '[]'::jsonb)
      from public.debt_payments payment
      join public.members sender on sender.id = payment.from_member_id
      join public.members recipient on recipient.id = payment.to_member_id
      where payment.household_id = p_household_id and payment.status = 'pending'
    ),
    'shopping', (
      select coalesce(jsonb_agg(item.name order by item.created_at, item.id), '[]'::jsonb)
      from public.shopping_items item
      where item.household_id = p_household_id and item.expense_id is null and item.checked_at is null
    ),
    'cleaning', (
      select coalesce(jsonb_agg(jsonb_build_object('area', area.name, 'name', turn.name, 'date', rota.due_on)
        order by rota.due_on, area.name), '[]'::jsonb)
      from public.cleaning_rotas rota
      join public.cleaning_areas area on area.id = rota.area_id
      cross join lateral (
        select member.name from public.cleaning_rota_members rota_member
        join public.members member on member.id = rota_member.member_id
        where rota_member.rota_id = rota.id order by rota_member.position limit 1
      ) turn
      where rota.household_id = p_household_id and rota.active
    ),
    'recurring', (
      select coalesce(jsonb_agg(jsonb_build_object('description', template.description, 'amount', template.amount_cents,
        'day', template.day_of_month, 'waiting', due.waiting, 'due_today', due.due_today)
        order by template.day_of_month, template.description, template.id), '[]'::jsonb)
      from public.recurring_expenses template
      cross join lateral (
        select count(*) > 0 as waiting, coalesce(bool_or(period.due_on = public.istanbul_today()), false) as due_today
        from public.due_recurring_expenses(p_household_id) period
        where period.recurring_expense_id = template.id
      ) due
      where template.household_id = p_household_id and template.status = 'active'
    ),
    'week', jsonb_build_object(
      'expense_total', (
        select coalesce(sum(expense.amount_cents), 0) from public.expenses expense
        where expense.household_id = p_household_id and expense.expense_date between p_week_end - 6 and p_week_end),
      'expense_count', (
        select count(*) from public.expenses expense
        where expense.household_id = p_household_id and expense.expense_date between p_week_end - 6 and p_week_end),
      'cleaning_count', (
        select count(*) from public.cleaning_logs log
        where log.household_id = p_household_id and log.cleaned_on between p_week_end - 6 and p_week_end)
    )
  );
$$;
revoke all on function public.telegram_household_state(uuid, date) from public, anon, authenticated;
grant execute on function public.telegram_household_state(uuid, date) to service_role;

create table public.telegram_daily_runs (day date primary key);
alter table public.telegram_daily_runs enable row level security;
revoke all on public.telegram_daily_runs from public, anon, authenticated, service_role;

-- For a morning Cron job. A second run on the same day queues nothing. The worker reads the
-- household when it sends, and sends nothing on a weekday without news.
create function public.queue_daily_telegram(p_today date default public.istanbul_today())
returns integer language plpgsql set search_path = '' as $$
declare
  v_count integer;
begin
  delete from public.telegram_daily_runs where day < p_today - 30;
  insert into public.telegram_daily_runs (day) values (p_today) on conflict do nothing;
  if not found then
    return 0;
  end if;
  -- An unsent message from an earlier morning is out of date.
  delete from public.telegram_outbox where event_kind = 'daily_digest';
  insert into public.telegram_outbox (group_id, event_kind, event_id, expense_details)
  select binding.id, 'daily_digest', gen_random_uuid(),
    jsonb_build_object('day', p_today, 'weekly', extract(isodow from p_today) = 7)
  from public.telegram_groups binding where binding.active;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.queue_daily_telegram(date) from public, anon, authenticated, service_role;
