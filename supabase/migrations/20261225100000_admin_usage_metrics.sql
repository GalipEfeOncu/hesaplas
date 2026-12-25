-- Aggregate usage ratios for the admin panel. Returns monthly counts only: no
-- household, person or expense leaves this function.
create function public.admin_usage_metrics(p_excluded_owner_ids uuid[])
returns table (
  created_month date,
  household_count integer,
  second_member_count integer,
  three_expense_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    date_trunc('month', household.created_at at time zone 'Europe/Istanbul')::date,
    count(*)::integer,
    -- Leaving a household or deleting an account keeps the membership row.
    (count(*) filter (where membership.total >= 2))::integer,
    (count(*) filter (where first_week.total >= 3))::integer
  from public.households household
  cross join lateral (
    select count(*) as total
    from public.members member
    where member.household_id = household.id
  ) membership
  cross join lateral (
    -- The audit log still knows the expenses that were deleted later. Expenses
    -- older than the audit log are only in their own table.
    select count(*) as total
    from (
      select expense.id
      from public.expenses expense
      where expense.household_id = household.id
        and expense.created_at < household.created_at + interval '7 days'
      union
      select log.record_id
      from public.household_audit_log log
      where log.household_id = household.id
        and log.entity = 'expenses'
        and log.action = 'insert'
        and log.occurred_at < household.created_at + interval '7 days'
    ) entered
  ) first_week
  where household.created_at <= now() - interval '7 days'
    -- A household whose owner deleted the account has no owner and still counts.
    and (household.owner_user_id = any (p_excluded_owner_ids)) is not true
  group by 1
  order by 1 desc;
$$;

revoke all on function public.admin_usage_metrics(uuid[])
  from public, anon, authenticated;
grant execute on function public.admin_usage_metrics(uuid[])
  to service_role;
