import { createClient } from "@/lib/supabase/client";

export type HouseholdMembership = {
  householdId: string;
  householdName: string;
  memberId: string;
  memberName: string;
  role: "owner" | "member";
};

type MembershipRow = {
  id: string;
  household_id: string;
  name: string;
  role: "owner" | "member";
  household: { name: string } | Array<{ name: string }> | null;
};

async function callRpc<T = unknown>(name: string, args: Record<string, unknown>) {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw error;
  return data as T;
}

export async function listRemoteHouseholds(userId: string): Promise<HouseholdMembership[]> {
  const { data, error } = await createClient().from("members")
    .select("id, household_id, name, role, household:households(name)")
    .eq("user_id", userId).eq("active", true)
    .order("joined_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as MembershipRow[]).map((row) => ({
    householdId: row.household_id,
    householdName: (Array.isArray(row.household) ? row.household[0] : row.household)?.name ?? "Ev hesabı",
    memberId: row.id,
    memberName: row.name,
    role: row.role,
  }));
}

export const renameRemoteHousehold = (householdId: string, name: string) =>
  callRpc<void>("rename_household", { p_household_id: householdId, p_name: name });

export const renameRemoteMember = (householdId: string, name: string) =>
  callRpc<void>("rename_own_member", { p_household_id: householdId, p_name: name });

export const leaveRemoteHousehold = (householdId: string) =>
  callRpc<void>("leave_household", { p_household_id: householdId });

export const transferRemoteHousehold = (householdId: string, memberId: string) =>
  callRpc<void>("transfer_household_ownership", { p_household_id: householdId, p_member_id: memberId });

/** Also replaces the invite code, so the removed member cannot rejoin with the old one. Returns the new code. */
export const removeRemoteMember = (householdId: string, memberId: string) =>
  callRpc<string>("remove_household_member", { p_household_id: householdId, p_member_id: memberId });
