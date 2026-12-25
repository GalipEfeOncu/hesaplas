import { createClient } from "@/lib/supabase/client";

export type HouseholdSummary = {
  householdId: string;
  householdName: string;
  memberId: string;
  memberName: string;
  role: "owner" | "member";
  memberCount: number;
  balanceCents: number;
};

type HouseholdSummaryRow = {
  household_id: string;
  household_name: string;
  member_id: string;
  member_name: string;
  role: "owner" | "member";
  member_count: number;
  balance_cents: number;
};

export async function callRpc<T = unknown>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw error;
  return data as T;
}

export async function listRemoteHouseholds(): Promise<HouseholdSummary[]> {
  const rows = await callRpc<HouseholdSummaryRow[]>("list_my_households");
  return rows.map((row) => ({
    householdId: row.household_id,
    householdName: row.household_name,
    memberId: row.member_id,
    memberName: row.member_name,
    role: row.role,
    memberCount: row.member_count,
    balanceCents: row.balance_cents,
  }));
}

export const renameRemoteHousehold = (householdId: string, name: string) =>
  callRpc<void>("rename_household", { p_household_id: householdId, p_name: name });

export const renameRemoteMember = (householdId: string, name: string) =>
  callRpc<void>("rename_own_member", { p_household_id: householdId, p_name: name });

export const setPaymentConfirmation = (householdId: string, enabled: boolean) =>
  callRpc<void>("set_payment_confirmation", { p_household_id: householdId, p_enabled: enabled });

/** Null removes it. */
export const setMyIban = (householdId: string, iban: string | null) =>
  callRpc<void>("set_my_iban", { p_household_id: householdId, p_iban: iban });

export const leaveRemoteHousehold = (householdId: string) =>
  callRpc<void>("leave_household", { p_household_id: householdId });

export const transferRemoteHousehold = (householdId: string, memberId: string) =>
  callRpc<void>("transfer_household_ownership", { p_household_id: householdId, p_member_id: memberId });

/** Also cancels every invite of the household, so the removed member cannot rejoin with an old one. */
export const removeRemoteMember = (householdId: string, memberId: string) =>
  callRpc<void>("remove_household_member", { p_household_id: householdId, p_member_id: memberId });
