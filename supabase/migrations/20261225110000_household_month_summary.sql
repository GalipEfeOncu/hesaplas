-- Keep in step with summarizeMonth in src/features/household/month-summary.ts.
create function public.household_month_summary(p_household_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date := date_trunc('month', p_month::timestamp)::date;
  v_end date := (date_trunc('month', p_month::timestamp) + interval '1 month')::date;
  v_previous date := (date_trunc('month', p_month::timestamp) - interval '1 month')::date;
begin
  if not public.is_household_member(p_household_id) then
    raise exception 'Household membership is required';
  end if;
  if p_month is null then
    raise exception 'Date is out of range';
  end if;

  return (
    with month_expenses as materialized (
      select expense.id, expense.payer_member_id, expense.amount_cents, expense.category
      from public.expenses expense
      where expense.household_id = p_household_id and expense.expense_date >= v_start and expense.expense_date < v_end
    ), categories as (
      select category, sum(amount_cents)::bigint as total from month_expenses group by category
    ), paid as (
      select payer_member_id as member_id, sum(amount_cents)::bigint as total from month_expenses group by payer_member_id
    ), shared as (
      select participant.member_id, sum(participant.share_cents)::bigint as total
      from month_expenses
      join public.expense_participants participant on participant.expense_id = month_expenses.id
      group by participant.member_id
    ), people as (
      select member.id, member.name, member.active, member.joined_at,
        coalesce(paid.total, 0) as paid_total, coalesce(shared.total, 0) as share_total
      from public.members member
      left join paid on paid.member_id = member.id
      left join shared on shared.member_id = member.id
      where member.household_id = p_household_id
        and (member.active or coalesce(paid.total, 0) > 0 or coalesce(shared.total, 0) > 0)
    )
    select jsonb_build_object(
      'total_cents', (select coalesce(sum(amount_cents), 0)::bigint from month_expenses),
      'previous_total_cents', (
        select coalesce(sum(expense.amount_cents), 0)::bigint from public.expenses expense
        where expense.household_id = p_household_id and expense.expense_date >= v_previous and expense.expense_date < v_start
      ),
      'expense_count', (select count(*) from month_expenses),
      'categories', (
        select coalesce(jsonb_agg(jsonb_build_object('category', category, 'total_cents', total)
          order by total desc, category collate "C"), '[]') from categories
      ),
      'members', (
        select jsonb_agg(jsonb_build_object('member_id', id, 'name', name, 'active', active,
          'paid_cents', paid_total, 'share_cents', share_total) order by joined_at, id) from people
      ),
      -- Months with at least one expense, newest first, for choosing a month.
      'months', (
        select coalesce(jsonb_agg(recorded.month order by recorded.month desc), '[]')
        from (
          select distinct to_char(expense.expense_date, 'YYYY-MM') as month
          from public.expenses expense where expense.household_id = p_household_id
        ) recorded
      )
    )
  );
end;
$$;
revoke all on function public.household_month_summary(uuid, date) from public, anon, authenticated;
grant execute on function public.household_month_summary(uuid, date) to authenticated;
