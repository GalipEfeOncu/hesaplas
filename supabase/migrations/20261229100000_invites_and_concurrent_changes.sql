-- 1. A username invite no longer outlives the membership it was for.
-- Joining by a code or link left it pending, so a removed member could accept it and return.
create or replace function public.admit_household_member(p_household public.households, p_user_id uuid, p_member_name text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_member public.members;
  v_status text := 'already_member';
begin
  select * into v_member from public.members member
  where member.household_id = p_household.id and member.user_id = p_user_id and member.active;
  if not found then
    if p_member_name is null or char_length(trim(p_member_name)) not between 2 and 80 then
      raise exception 'Name must have 2 to 80 characters';
    end if;
    v_status := 'joined';
    insert into public.members (household_id, user_id, name, role)
    values (p_household.id, p_user_id, trim(p_member_name), 'member')
    on conflict (household_id, user_id)
    do update set name = excluded.name, role = 'member', active = true, joined_at = now()
    returning * into v_member;
  end if;
  delete from public.household_member_invites where household_id = p_household.id and invited_user_id = p_user_id;

  return jsonb_build_object('status', v_status, 'household_id', p_household.id, 'household_name', p_household.name,
    'member_id', v_member.id, 'member_name', v_member.name, 'role', v_member.role);
end;
$$;

create or replace function public.drop_invites_after_departure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.household_invites where household_id = new.household_id;
  delete from public.household_member_invites invite
  where invite.household_id = new.household_id and (
    invite.invited_user_id = new.user_id
    or not exists (select 1 from public.members where household_id = new.household_id and active)
  );
  return null;
end;
$$;

-- Invites left behind so far. One sent after the person last joined is a real new invite to a former member.
delete from public.household_member_invites invite
using public.members member
where member.household_id = invite.household_id and member.user_id = invite.invited_user_id
  and (member.active or invite.created_at <= member.joined_at);

-- 2. Three writes now also take what the person saw and refuse when a housemate changed it meanwhile.
-- The versions without it stay for app copies that are still open. The names differ in number of
-- arguments and have no defaults, so every call fits exactly one of them.
-- Saving again after a lost reply still works: a record that already holds exactly what is sent is not refused.

-- `p_seen_balances` lists every member whose balance was not zero on the screen.
create function public.close_settlement_atomic(p_household_id uuid, p_expense_ids uuid[], p_seen_balances jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  if exists (
    select 1
    from (select balance.member_id, balance.amount_cents from public.open_ledger_balances(p_household_id) balance
      where balance.amount_cents <> 0) as current
    full join jsonb_to_recordset(coalesce(p_seen_balances, '[]'::jsonb)) as seen(member_id uuid, amount_cents bigint)
      on seen.member_id = current.member_id
    where seen.amount_cents is distinct from current.amount_cents
  ) then
    raise exception 'The open account has changed';
  end if;
  return public.close_settlement_atomic(p_household_id, p_expense_ids);
end;
$$;

create function public.update_expense_with_shares_atomic(
  p_household_id uuid,
  p_expense_id uuid,
  p_payer_member_id uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_expense_date date,
  p_participant_shares jsonb,
  p_seen_updated_at timestamptz
)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_household_as_member(p_household_id);
  if exists (
    select 1 from public.expenses expense
    where expense.id = p_expense_id and expense.household_id = p_household_id
      and expense.settlement_run_id is null and expense.updated_at is distinct from p_seen_updated_at
      and not (
        expense.payer_member_id = p_payer_member_id and expense.amount_cents = p_amount_cents
        and expense.description = trim(p_description) and expense.category = coalesce(nullif(trim(p_category), ''), 'Genel')
        and expense.expense_date = p_expense_date
        and not exists (
          select 1
          from (select share.member_id, share.share_cents from public.expense_participants share
            where share.expense_id = p_expense_id) as current
          full join jsonb_to_recordset(p_participant_shares) as requested(member_id uuid, share_cents bigint)
            on requested.member_id = current.member_id
          where requested.share_cents is distinct from current.share_cents
        )
      )
  ) then
    raise exception 'The expense has changed';
  end if;
  return public.update_expense_with_shares_atomic(p_household_id, p_expense_id, p_payer_member_id, p_amount_cents,
    p_description, p_category, p_expense_date, p_participant_shares);
end;
$$;

-- Only for a rota that exists. The version without the seen values also creates one.
create function public.save_cleaning_rota(
  p_id uuid,
  p_household_id uuid,
  p_area_id uuid,
  p_every_days integer,
  p_due_on date,
  p_active boolean,
  p_member_ids uuid[],
  p_seen_due_on date,
  p_seen_member_ids uuid[]
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_rota public.cleaning_rotas;
  v_member_ids uuid[];
begin
  perform public.lock_household_as_member(p_household_id);
  select * into v_rota from public.cleaning_rotas rota
  where rota.id = p_id and rota.household_id = p_household_id;
  if not found then
    raise exception 'Cleaning rota not found';
  end if;
  select array_agg(turn.member_id order by turn.position) into v_member_ids
  from public.cleaning_rota_members turn where turn.rota_id = p_id;
  if (v_rota.due_on, v_member_ids) is distinct from (p_seen_due_on, p_seen_member_ids)
    and (v_rota.area_id, v_rota.every_days, v_rota.due_on, v_rota.active, v_member_ids)
      is distinct from (p_area_id, p_every_days, p_due_on, p_active, p_member_ids)
  then
    raise exception 'The cleaning rota has changed';
  end if;
  perform public.save_cleaning_rota(p_id, p_household_id, p_area_id, p_every_days, p_due_on, p_active, p_member_ids);
end;
$$;

revoke all on function public.close_settlement_atomic(uuid, uuid[], jsonb) from public, anon, authenticated;
revoke all on function public.update_expense_with_shares_atomic(uuid, uuid, uuid, bigint, text, text, date, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.save_cleaning_rota(uuid, uuid, uuid, integer, date, boolean, uuid[], date, uuid[]) from public, anon, authenticated;
grant execute on function public.close_settlement_atomic(uuid, uuid[], jsonb) to authenticated;
grant execute on function public.update_expense_with_shares_atomic(uuid, uuid, uuid, bigint, text, text, date, jsonb, timestamptz) to authenticated;
grant execute on function public.save_cleaning_rota(uuid, uuid, uuid, integer, date, boolean, uuid[], date, uuid[]) to authenticated;
