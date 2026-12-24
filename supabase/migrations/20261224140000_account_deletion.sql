-- A deleted account leaves its membership rows and money history behind without a name.
-- members.user_id keeps ON DELETE RESTRICT: an account with any linked membership
-- cannot be deleted until prepare_account_deletion has run.
alter table public.members
  alter column user_id drop not null,
  add constraint members_active_requires_account check (user_id is not null or not active);
alter table public.households alter column owner_user_id drop not null;

-- The author ID stays on ledger rows as an opaque value. Rewriting settled rows
-- for every deleted account would touch immutable history for no benefit.
alter table public.expenses drop constraint expenses_created_by_user_id_fkey;
alter table public.debt_payments drop constraint debt_payments_created_by_user_id_fkey;
alter table public.settlement_runs drop constraint settlement_runs_created_by_user_id_fkey;

create function public.redact_audit_values(p_values jsonb, p_member_id uuid, p_own_record boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p_own_record and p_values ? 'name' then
    p_values := p_values || '{"name": "Ayrılan üye"}';
  end if;
  if jsonb_typeof(p_values -> 'participants') = 'array' then
    p_values := jsonb_set(p_values, '{participants}', (
      select coalesce(jsonb_agg(case when share.value ->> 'member_id' = p_member_id::text
        then share.value || '{"name": "Ayrılan üye"}' else share.value end order by share.position), '[]'::jsonb)
      from jsonb_array_elements(p_values -> 'participants') with ordinality as share(value, position)
    ));
  end if;
  return p_values;
end;
$$;
revoke all on function public.redact_audit_values(jsonb, uuid, boolean) from public, anon, authenticated;

create function public.prepare_account_deletion(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_membership record;
begin
  perform household.id from public.households household
  where household.owner_user_id = p_user_id or household.id in (
    select member.household_id from public.members member where member.user_id = p_user_id
  )
  order by household.id
  for update;

  if exists (select 1 from public.members member where member.user_id = p_user_id and member.active) then
    raise exception 'Leave all households before deleting the account';
  end if;
  if exists (
    select 1 from public.households household
    join public.members member on member.household_id = household.id and member.active
    where household.owner_user_id = p_user_id
  ) then
    raise exception 'Owner must transfer ownership before deleting the account';
  end if;

  -- The write triggers expect a signed-in Google account.
  perform set_config('request.jwt.claim.sub', p_user_id::text, true);

  update public.cleaning_logs log set cleaner_name = 'Ayrılan üye'
  from public.members member where member.id = log.cleaner_member_id and member.user_id = p_user_id;
  update public.cleaning_logs log set recorded_by_name = 'Ayrılan üye'
  from public.members member where member.id = log.recorded_by_member_id and member.user_id = p_user_id;

  update public.households set owner_user_id = null where owner_user_id = p_user_id;
  update public.members set user_id = null, name = 'Ayrılan üye' where user_id = p_user_id and not active;

  -- Only entries tied to the account or its member ID are changed, never by name alone.
  -- The update above logged the account ID of every remaining membership. Older
  -- entries add those of households an administrator has deleted.
  for v_membership in
    select distinct log.household_id, log.record_id as member_id
    from public.household_audit_log log
    where log.entity = 'members'
      and p_user_id::text in (log.before_values ->> 'user_id', log.after_values ->> 'user_id')
  loop
    update public.household_audit_log log
    set entity_label = case
          when log.entity = 'members' and log.record_id = v_membership.member_id then 'Ayrılan üye'
          -- Early share entries ended with the name of the member they belong to.
          when log.entity = 'expense_participants'
            and v_membership.member_id::text in (log.before_values ->> 'member_id', log.after_values ->> 'member_id')
            then regexp_replace(log.entity_label, ' · [^·]*$', ' · Ayrılan üye')
          else log.entity_label end,
        before_values = public.redact_audit_values(log.before_values, v_membership.member_id,
          log.entity = 'members' and log.record_id = v_membership.member_id),
        after_values = public.redact_audit_values(log.after_values, v_membership.member_id,
          log.entity = 'members' and log.record_id = v_membership.member_id),
        member_names = case when log.member_names ? v_membership.member_id::text
          then log.member_names || jsonb_build_object(v_membership.member_id, 'Ayrılan üye')
          else log.member_names end
    where log.household_id = v_membership.household_id and (
      (log.entity = 'members' and log.record_id = v_membership.member_id)
      or log.member_names ? v_membership.member_id::text
      or log.before_values -> 'participants' @> jsonb_build_array(jsonb_build_object('member_id', v_membership.member_id))
      or log.after_values -> 'participants' @> jsonb_build_array(jsonb_build_object('member_id', v_membership.member_id))
    );
  end loop;

  update public.household_audit_log set actor_name = 'Ayrılan üye' where actor_user_id = p_user_id;
  -- The entry for the anonymization itself would show the same name twice.
  update public.household_audit_log
  set before_values = before_values - 'name', after_values = after_values - 'name'
  where actor_user_id = p_user_id and entity = 'members' and action = 'update'
    and after_values @> '{"user_id": null}';
end;
$$;
revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
