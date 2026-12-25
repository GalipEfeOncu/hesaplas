-- Run after the migrations on a disposable database.
begin;

-- The active list as "name:checker", in order of name.
create function pg_temp.list_state(p_household_id uuid) returns text language sql as $$
  select coalesce(string_agg(item.name || ':' || case when item.checked_at is null then '-' else checker.name end, ' ' order by item.name), '')
  from public.shopping_items item
  left join public.members checker on checker.id = item.checked_by_member_id
  where item.household_id = p_household_id and item.expense_id is null;
$$;

do $$
declare
  owner_user uuid := gen_random_uuid();
  mert_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  home jsonb;
  code text;
  home_id uuid;
  ece uuid;
  mert uuid;
  other_home jsonb;
  other_id uuid;
  bread uuid := gen_random_uuid();
  cheese uuid := gen_random_uuid();
  milk uuid := gen_random_uuid();
  soap uuid := gen_random_uuid();
  expense uuid := gen_random_uuid();
  second_expense uuid := gen_random_uuid();
begin
  insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
    (owner_user, '{"providers":["google"]}', '{}'),
    (mert_user, '{"providers":["google"]}', '{}'),
    (other_user, '{"providers":["google"]}', '{}');

  set local role authenticated;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  home := public.create_household('Alışveriş evi', 'Ece');
  home_id := (home ->> 'household_id')::uuid;
  ece := (home ->> 'member_id')::uuid;
  code := public.create_household_invite(home_id) ->> 'code';
  perform set_config('request.jwt.claim.sub', mert_user::text, true);
  mert := (public.accept_household_invite(code, 'Mert') ->> 'member_id')::uuid;

  -- Adding tidies the name and keeps who added it. A repeated request adds nothing.
  perform public.add_shopping_item(bread, home_id, '  Ekmek ');
  perform public.add_shopping_item(bread, home_id, 'Ekmek');
  perform public.add_shopping_item(cheese, home_id, E'Peynir\t');
  perform public.add_shopping_item(milk, home_id, 'Süt');
  perform public.add_shopping_item(soap, home_id, repeat('S', 80));
  perform public.delete_shopping_items(home_id, array[soap], false);
  perform public.delete_shopping_items(home_id, array[soap], false);
  assert pg_temp.list_state(home_id) = 'Ekmek:- Peynir:- Süt:-', pg_temp.list_state(home_id);
  assert (select added_by_member_id = mert from public.shopping_items where id = bread);
  begin
    perform public.add_shopping_item(gen_random_uuid(), home_id, '   ');
    raise exception 'An empty name was saved';
  exception when raise_exception then
    assert sqlerrm like 'Shopping item name must have%', sqlerrm;
  end;
  begin
    perform public.add_shopping_item(gen_random_uuid(), home_id, repeat('S', 81));
    raise exception 'A long name was saved';
  exception when raise_exception then
    assert sqlerrm like 'Shopping item name must have%', sqlerrm;
  end;

  -- Two people checking the same item agree, and the first one stays on record.
  perform public.set_shopping_item_checked(home_id, bread, true);
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  perform public.set_shopping_item_checked(home_id, bread, true);
  assert pg_temp.list_state(home_id) = 'Ekmek:Mert Peynir:- Süt:-', pg_temp.list_state(home_id);
  perform public.set_shopping_item_checked(home_id, bread, false);
  perform public.set_shopping_item_checked(home_id, bread, false);
  assert (select checked_by_member_id is null from public.shopping_items where id = bread);

  -- Removing the checked items leaves one that was unchecked meanwhile.
  perform public.set_shopping_item_checked(home_id, milk, true);
  perform public.delete_shopping_items(home_id, array[bread, milk], true);
  assert pg_temp.list_state(home_id) = 'Ekmek:- Peynir:-', pg_temp.list_state(home_id);
  begin
    perform public.set_shopping_item_checked(home_id, milk, true);
    raise exception 'A deleted item was checked';
  exception when raise_exception then
    assert sqlerrm = 'Shopping item not found', sqlerrm;
  end;

  -- Linking takes the items off the list, including one unchecked or deleted meanwhile. Repeating changes nothing.
  perform public.set_shopping_item_checked(home_id, bread, true);
  perform public.create_expense_with_shares_atomic(expense, home_id, ece, 10000, 'Ekmek, Peynir', 'Market',
    date '2026-12-20', jsonb_build_array(jsonb_build_object('member_id', ece, 'share_cents', 10000)));
  perform public.create_expense_with_shares_atomic(second_expense, home_id, ece, 5000, 'Ekmek', 'Market',
    date '2026-12-20', jsonb_build_array(jsonb_build_object('member_id', ece, 'share_cents', 5000)));
  perform public.link_shopping_items(home_id, expense, array[bread, cheese, milk]);
  perform public.link_shopping_items(home_id, expense, array[bread, cheese, milk]);
  perform public.link_shopping_items(home_id, second_expense, array[bread]);
  assert pg_temp.list_state(home_id) = '', pg_temp.list_state(home_id);
  assert (select count(*) = 2 from public.shopping_items where expense_id = expense);
  perform public.delete_shopping_items(home_id, array[bread], false);
  begin
    perform public.set_shopping_item_checked(home_id, bread, false);
    raise exception 'A bought item was unchecked';
  exception when raise_exception then
    assert sqlerrm = 'Shopping item not found', sqlerrm;
  end;

  -- Deleting the expense puts its items back, still checked.
  perform public.delete_expense_atomic(home_id, expense);
  assert pg_temp.list_state(home_id) = 'Ekmek:Ece Peynir:Ece', pg_temp.list_state(home_id);
  begin
    perform public.link_shopping_items(home_id, expense, array[bread]);
    raise exception 'Items were linked to a deleted expense';
  exception when raise_exception then
    assert sqlerrm = 'Expense not found', sqlerrm;
  end;

  -- Another household sees nothing and cannot touch the items or use the expense.
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  other_home := public.create_household('Diğer ev', 'Can');
  other_id := (other_home ->> 'household_id')::uuid;
  assert not exists (select 1 from public.shopping_items), 'Items of another household are visible';
  begin
    perform public.add_shopping_item(gen_random_uuid(), home_id, 'Çay');
    raise exception 'A nonmember added an item';
  exception when raise_exception then
    assert sqlerrm = 'Household membership is required', sqlerrm;
  end;
  begin
    perform public.set_shopping_item_checked(home_id, bread, false);
    raise exception 'A nonmember unchecked an item';
  exception when raise_exception then
    assert sqlerrm = 'Household membership is required', sqlerrm;
  end;
  begin
    perform public.delete_shopping_items(home_id, array[bread], false);
    raise exception 'A nonmember deleted an item';
  exception when raise_exception then
    assert sqlerrm = 'Household membership is required', sqlerrm;
  end;
  begin
    perform public.link_shopping_items(home_id, second_expense, array[bread]);
    raise exception 'A nonmember linked an item';
  exception when raise_exception then
    assert sqlerrm = 'Household membership is required', sqlerrm;
  end;
  begin
    perform public.set_shopping_item_checked(other_id, bread, false);
    raise exception 'An item of another household was unchecked';
  exception when raise_exception then
    assert sqlerrm = 'Shopping item not found', sqlerrm;
  end;
  begin
    perform public.link_shopping_items(other_id, second_expense, array[bread]);
    raise exception 'An expense of another household was used';
  exception when raise_exception then
    assert sqlerrm = 'Expense not found', sqlerrm;
  end;
  perform public.delete_shopping_items(other_id, array[bread, cheese], false);

  -- The list holds 100 items. Items of an expense do not count.
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  assert pg_temp.list_state(home_id) = 'Ekmek:Ece Peynir:Ece', 'Another household changed the list';
  perform public.link_shopping_items(home_id, second_expense, array[bread]);
  perform public.add_shopping_item(gen_random_uuid(), home_id, 'Ürün ' || number) from generate_series(1, 99) number;
  begin
    perform public.add_shopping_item(gen_random_uuid(), home_id, 'Fazla');
    raise exception 'The list grew past its limit';
  exception when raise_exception then
    assert sqlerrm = 'Shopping list is full', sqlerrm;
  end;

  assert not has_table_privilege('authenticated', 'public.shopping_items', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('anon', 'public.shopping_items', 'SELECT');
  assert not has_function_privilege('anon', 'public.add_shopping_item(uuid,uuid,text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.set_shopping_item_checked(uuid,uuid,boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.delete_shopping_items(uuid,uuid[],boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.link_shopping_items(uuid,uuid,uuid[])', 'EXECUTE');

  -- The list stays out of the audit log and Telegram. A deleted account leaves its items without its name.
  perform set_config('request.jwt.claim.sub', mert_user::text, true);
  perform public.leave_household(home_id);
  assert not exists (select 1 from public.shopping_items), 'A former member still sees the list';
  reset role;
  assert not exists (select 1 from public.household_audit_log where entity = 'shopping_items' or after_values ->> 'name' = 'Ekmek');
  perform public.prepare_account_deletion(mert_user);
  delete from auth.users where id = mert_user;
  assert (
    select member.name = 'Ayrılan üye' from public.shopping_items item
    join public.members member on member.id = item.added_by_member_id
    where item.id = cheese
  );

  -- An administrator can still delete a household with open and bought items.
  perform public.admin_delete_household(owner_user, home_id, 'Alışveriş evi');
  assert not exists (select 1 from public.shopping_items where household_id = home_id);
end;
$$;
rollback;
