import { createClient } from "@/lib/supabase/client";
import { getGoogleClient } from "./data-service";
import type { LocalSession } from "./local-store";
import { callRpc } from "./membership-service";

export type HouseholdInvite = { id: string; code: string; expiresAt: string };

/** An invite sent to one account by username. A declined one blocks another until it expires. */
export type MemberInvite = { id: string; username: string; status: "pending" | "declined"; expiresAt: string };

/** An invite waiting for the answer of the current account. */
export type ReceivedInvite = {
  id: string;
  householdName: string;
  invitedByName: string | null;
  invitedByUsername: string | null;
  memberCount: number;
  expiresAt: string;
};

type InviteRow = { id: string; code: string; expires_at: string };

type Joined = {
  status: "joined" | "already_member";
  household_id: string;
  household_name: string;
  member_id: string;
  member_name: string;
  role: "owner" | "member";
};

const REJECTIONS = {
  invalid: "Bu davet kodu geçerli değil veya süresi dolmuş. Ev sahibinden yeni bir davet iste.",
  limited: "Çok fazla yanlış deneme yapıldı. Bir saat sonra yeniden dene.",
  taken: "Bu kullanıcı adı alınmış. Başka bir ad dene.",
  not_found: "Bu kullanıcı adıyla kimse bulunamadı. Adı ev arkadaşına sorup kontrol et.",
  already_member: "Bu kişi zaten evde.",
  already_invited: "Bu kişinin yanıt bekleyen bir daveti zaten var.",
  declined: "Bu kişi daveti reddetti. O davetin süresi dolana kadar yeniden davet edilemez.",
};

/** An answer the server gives as a value instead of an error. */
export class RejectedError extends Error {
  constructor(readonly reason: keyof typeof REJECTIONS) {
    super(REJECTIONS[reason]);
    this.name = "RejectedError";
  }
}

const expiryDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });
export const formatInviteExpiry = (expiresAt: string) => expiryDate.format(new Date(expiresAt));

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

const toSession = (result: Joined): LocalSession => ({
  householdId: result.household_id,
  householdName: result.household_name,
  memberId: result.member_id,
  memberName: result.member_name,
  role: result.role,
});

/** An existing member keeps the current name, so the returned session can differ from `memberName`. */
export async function acceptHouseholdInvite(code: string, memberName: string): Promise<{ alreadyMember: boolean; session: LocalSession }> {
  const supabase = await getGoogleClient();
  const { data, error } = await supabase.rpc("accept_household_invite", { p_code: code, p_member_name: memberName });
  if (error) throw error;
  const result = data as Joined | { status: "invalid" } | { status: "limited" };
  if (result.status === "invalid" || result.status === "limited") throw new RejectedError(result.status);
  return { alreadyMember: result.status === "already_member", session: toSession(result) };
}

/** Returns null for a username the server would never accept, which saves the user a counted attempt. */
export function parseUsername(input: string) {
  const username = input.trim().replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(username) ? username : null;
}

/** The server assigns a username from the account name on the first call. */
export const getMyUsername = () => callRpc<string>("get_my_username");

export async function setMyUsername(username: string) {
  const result = await callRpc<{ status: "saved"; username: string } | { status: "taken" | "limited" }>("set_my_username", { p_username: username });
  if (result.status !== "saved") throw new RejectedError(result.status);
  return result.username;
}

export async function listMemberInvites(householdId: string): Promise<MemberInvite[]> {
  // The other columns are not granted, so `*` would fail.
  const { data, error } = await createClient().from("household_member_invites")
    .select("id, invited_username, status, expires_at")
    .eq("household_id", householdId)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((row) => ({ id: row.id, username: row.invited_username, status: row.status, expiresAt: row.expires_at }));
}

export async function inviteMember(householdId: string, username: string): Promise<MemberInvite> {
  const result = await callRpc<
    | { status: "invited"; id: string; username: string; expires_at: string }
    | { status: "not_found" | "already_member" | "already_invited" | "declined" | "limited" }
  >("invite_household_member", { p_household_id: householdId, p_username: username });
  if (result.status !== "invited") throw new RejectedError(result.status);
  return { id: result.id, username: result.username, status: "pending", expiresAt: result.expires_at };
}

export const revokeMemberInvite = (inviteId: string) =>
  callRpc<void>("revoke_member_invite", { p_invite_id: inviteId });

export async function listReceivedInvites(): Promise<ReceivedInvite[]> {
  const rows = await callRpc<Array<{
    id: string; household_name: string; invited_by_name: string | null; invited_by_username: string | null; member_count: number; expires_at: string;
  }>>("list_my_invites");
  return rows.map((row) => ({
    id: row.id,
    householdName: row.household_name,
    invitedByName: row.invited_by_name,
    invitedByUsername: row.invited_by_username,
    memberCount: row.member_count,
    expiresAt: row.expires_at,
  }));
}

/** Someone who joined another way in the meantime keeps the current name. */
export async function acceptReceivedInvite(inviteId: string, memberName: string) {
  return toSession(await callRpc<Joined>("respond_to_household_invite", { p_invite_id: inviteId, p_accept: true, p_member_name: memberName }));
}

export const declineReceivedInvite = (inviteId: string) =>
  callRpc("respond_to_household_invite", { p_invite_id: inviteId, p_accept: false, p_member_name: null });
