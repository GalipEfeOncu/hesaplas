-- Direct writes skipped the share check: one expense without matching shares, or one
-- added to a closed period, stopped the account from loading for the whole household.
-- The first version of the expense functions relied on those direct grants.
drop function public.create_expense_atomic(uuid, uuid, bigint, text, text, date, uuid[]);
drop function public.update_expense_atomic(uuid, uuid, uuid, bigint, text, text, date, uuid[]);
drop policy if exists expenses_insert_member on public.expenses;
drop policy if exists expenses_update_member on public.expenses;
drop policy if exists participants_write_member on public.expense_participants;
revoke all on table public.expenses, public.expense_participants from public, anon, authenticated;
grant select on table public.expenses, public.expense_participants to authenticated;
-- The deployed interface still deletes open expenses directly.
grant delete on table public.expenses to authenticated;

-- Locks the household before the expense, in the same order as every other ledger write.
create function public.delete_expense_atomic(p_household_id uuid, p_expense_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  delete from public.expenses
  where id = p_expense_id and household_id = p_household_id and settlement_run_id is null;
  if not found then
    raise exception 'Open expense not found';
  end if;
end;
$$;
revoke all on function public.delete_expense_atomic(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_expense_atomic(uuid, uuid) to authenticated;
