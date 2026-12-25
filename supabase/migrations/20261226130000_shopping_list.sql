-- One shared shopping list per household. An item is on the list while it has no expense.
-- Deleting the expense therefore puts its items back, still checked, as if the expense had been abandoned.
create table public.shopping_items (
  id uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  added_by_member_id uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  checked_by_member_id uuid references public.members(id) on delete set null,
  expense_id uuid references public.expenses(id) on delete set null,
  check (expense_id is null or checked_at is not null)
);
create index shopping_items_active_idx on public.shopping_items (household_id, created_at) where expense_id is null;
create index shopping_items_expense_idx on public.shopping_items (expense_id) where expense_id is not null;
create index shopping_items_added_by_idx on public.shopping_items (added_by_member_id);
create index shopping_items_checked_by_idx on public.shopping_items (checked_by_member_id);

alter table public.shopping_items enable row level security;
revoke all on public.shopping_items from public, anon, authenticated;
grant select on public.shopping_items to authenticated;

create policy shopping_items_select_member on public.shopping_items
for select to authenticated
using (public.is_household_member(household_id));

-- Repeating a request with the same ID adds nothing.
create function public.add_shopping_item(p_id uuid, p_household_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member public.members;
  v_name text;
begin
  v_member := public.lock_household_as_member(p_household_id);
  if exists (select 1 from public.shopping_items item where item.id = p_id and item.household_id = p_household_id) then
    return;
  end if;

  v_name := btrim(regexp_replace(normalize(coalesce(p_name, '')), '[[:space:]]+', ' ', 'g'));
  if char_length(v_name) not between 1 and 80 then
    raise exception 'Shopping item name must have 1 to 80 characters';
  end if;
  if (
    select count(*) from public.shopping_items item
    where item.household_id = p_household_id and item.expense_id is null
  ) >= 100 then
    raise exception 'Shopping list is full';
  end if;

  insert into public.shopping_items (id, household_id, name, added_by_member_id)
  values (p_id, p_household_id, v_name, v_member.id);
end;
$$;

-- Sets the state the caller asked for, so two people checking the same item agree. The first one is kept.
create function public.set_shopping_item_checked(p_household_id uuid, p_item_id uuid, p_checked boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member public.members;
begin
  v_member := public.lock_household_as_member(p_household_id);
  if not exists (
    select 1 from public.shopping_items item
    where item.id = p_item_id and item.household_id = p_household_id and item.expense_id is null
  ) then
    raise exception 'Shopping item not found';
  end if;

  update public.shopping_items item
  set checked_at = case when p_checked then now() end,
      checked_by_member_id = case when p_checked then v_member.id end
  where item.id = p_item_id and (item.checked_at is not null) <> p_checked;
end;
$$;

-- Items that are already gone are skipped. With p_only_checked, an item someone unchecked meanwhile stays.
create function public.delete_shopping_items(p_household_id uuid, p_item_ids uuid[], p_only_checked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  delete from public.shopping_items item
  where item.household_id = p_household_id and item.id = any(p_item_ids) and item.expense_id is null
    and (item.checked_at is not null or not p_only_checked);
end;
$$;

-- Takes the items written into a saved expense off the list. They were bought, even if someone unchecked one
-- meanwhile. Deleted items and items that already belong to an expense are skipped, so repeating is harmless.
create function public.link_shopping_items(p_household_id uuid, p_expense_id uuid, p_item_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member public.members;
begin
  v_member := public.lock_household_as_member(p_household_id);
  if not exists (
    select 1 from public.expenses expense
    where expense.id = p_expense_id and expense.household_id = p_household_id
  ) then
    raise exception 'Expense not found';
  end if;

  update public.shopping_items item
  set expense_id = p_expense_id,
      checked_by_member_id = case when item.checked_at is null then v_member.id else item.checked_by_member_id end,
      checked_at = coalesce(item.checked_at, now())
  where item.household_id = p_household_id and item.id = any(p_item_ids) and item.expense_id is null;
end;
$$;

revoke all on function public.add_shopping_item(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.set_shopping_item_checked(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.delete_shopping_items(uuid, uuid[], boolean) from public, anon, authenticated;
revoke all on function public.link_shopping_items(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.add_shopping_item(uuid, uuid, text) to authenticated;
grant execute on function public.set_shopping_item_checked(uuid, uuid, boolean) to authenticated;
grant execute on function public.delete_shopping_items(uuid, uuid[], boolean) to authenticated;
grant execute on function public.link_shopping_items(uuid, uuid, uuid[]) to authenticated;
