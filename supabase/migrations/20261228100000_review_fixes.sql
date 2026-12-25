-- As before, and the devices are locked first. A device removed at the same moment is now left out;
-- it used to fail the whole insert, so nobody was notified and a morning run was lost for every home.
create or replace function public.queue_push(p_kind text, p_member_ids uuid[])
returns integer language plpgsql set search_path = '' as $$
declare
  v_count integer;
begin
  insert into public.push_outbox (subscription_id, household_id, kind, actor_member_id)
  select device.id, member.household_id, p_kind, (
    select actor.id from public.members actor
    where actor.household_id = member.household_id and actor.user_id = auth.uid()
  )
  from public.members member
  join public.push_subscriptions device on device.user_id = member.user_id
  where member.id = any(p_member_ids)
    and member.user_id is distinct from auth.uid()
    and public.push_wanted(member.user_id, member.household_id, p_kind)
  for key share of device;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
