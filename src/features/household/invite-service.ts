import { createClient } from "@/lib/supabase/client";
import { getGoogleClient } from "./data-service";
import type { LocalSession } from "./local-store";
import { callRpc } from "./membership-service";

export type HouseholdInvite = { id: string; code: string; expiresAt: string };

type InviteRow = { id: string; code: string; expires_at: string };

type AcceptResult =
  | { status: "invalid" }
  | { status: "limited" }
  | {
    status: "joined" | "already_member";
    household_id: string;
    household_name: string;
    member_id: string;
    member_name: string;
    role: "owner" | "member";
  };

const REJECTIONS = {
  invalid: "Bu davet kodu geçerli değil veya süresi dolmuş. Ev sahibinden yeni bir davet iste.",
  limited: "Çok fazla yanlış kod denendi. Bir saat sonra yeniden dene.",
};

export class InviteRejectedError extends Error {
  constructor(readonly reason: keyof typeof REJECTIONS) {
    super(REJECTIONS[reason]);
    this.name = "InviteRejectedError";
  }
}

const toInvite = (row: InviteRow): HouseholdInvite => ({ id: row.id, code: row.code, expiresAt: row.expires_at });

export async function listHouseholdInvites(householdId: string): Promise<HouseholdInvite[]> {
  const { data, error } = await createClient().from("household_invites")
    .select("id, code, expires_at")
    .eq("household_id", householdId)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map(toInvite);
}

export async function createHouseholdInvite(householdId: string) {
  return toInvite(await callRpc<InviteRow>("create_household_invite", { p_household_id: householdId }));
}

export const revokeHouseholdInvite = (inviteId: string) =>
  callRpc<void>("revoke_household_invite", { p_invite_id: inviteId });

/** An existing member keeps the current name, so the returned session can differ from `memberName`. */
export async function acceptHouseholdInvite(code: string, memberName: string): Promise<{ alreadyMember: boolean; session: LocalSession }> {
  const supabase = await getGoogleClient();
  const { data, error } = await supabase.rpc("accept_household_invite", { p_code: code, p_member_name: memberName });
  if (error) throw error;
  const result = data as AcceptResult;
  if (result.status === "invalid" || result.status === "limited") throw new InviteRejectedError(result.status);
  return {
    alreadyMember: result.status === "already_member",
    session: {
      householdId: result.household_id,
      householdName: result.household_name,
      memberId: result.member_id,
      memberName: result.member_name,
      role: result.role,
    },
  };
}
