import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import {
  acceptHouseholdInvite, acceptReceivedInvite, createHouseholdInvite, declineReceivedInvite, getMyUsername, inviteMember, listHouseholdInvites,
  listMemberInvites, listReceivedInvites, parseUsername, revokeHouseholdInvite, revokeMemberInvite, setMyUsername,
} from "./invite-service";
import { listRemoteHouseholds } from "./membership-service";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/pagination", () => import("../../lib/supabase/pagination"));

const calls = () => requests.map(({ url, body }) => [url.pathname.split("/").at(-1), body]);
const requests: Array<{ url: URL; body: unknown }> = [];
let answer: unknown;

beforeEach(() => {
  requests.length = 0;
  const client = createSupabaseClient("https://test.supabase.co", "test", { global: {
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: new URL(String(input)), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return answer === undefined ? new Response(null, { status: 204 }) : Response.json(answer);
    },
  } });
  vi.spyOn(client.auth, "getUser").mockResolvedValue({
    data: { user: { id: "account", app_metadata: { providers: ["google"] }, user_metadata: {}, aud: "authenticated", created_at: "" } },
    error: null,
  });
  vi.mocked(createClient).mockReturnValue(client);
});

const row = { id: "invite", code: "EV-7K4P2M9Q", created_at: "2026-12-24T10:00:00Z", expires_at: "2026-12-31T10:00:00Z" };
const invite = { id: "invite", code: "EV-7K4P2M9Q", expiresAt: "2026-12-31T10:00:00Z" };
const membership = { household_id: "home", household_name: "Çamlık Ev", member_id: "member", member_name: "Ece", role: "member" };

describe("household invites", () => {
  it("lists only invites that have not expired", async () => {
    answer = [row];
    await expect(listHouseholdInvites("home")).resolves.toEqual([invite]);
    const { searchParams } = requests[0].url;
    expect(searchParams.get("household_id")).toBe("eq.home");
    expect(Date.parse(searchParams.get("expires_at")!.slice("gt.".length))).toBeGreaterThan(Date.now() - 60_000);
  });

  it("creates and cancels an invite", async () => {
    answer = row;
    await expect(createHouseholdInvite("home")).resolves.toEqual(invite);
    answer = undefined;
    await revokeHouseholdInvite("invite");
    expect(calls()).toEqual([
      ["create_household_invite", { p_household_id: "home" }],
      ["revoke_household_invite", { p_invite_id: "invite" }],
    ]);
  });

  it("opens the household after joining", async () => {
    answer = { status: "joined", ...membership };
    await expect(acceptHouseholdInvite("EV-7K4P2M9Q", "Ece")).resolves.toEqual({
      alreadyMember: false,
      session: { householdId: "home", householdName: "Çamlık Ev", memberId: "member", memberName: "Ece", role: "member" },
    });
    expect(requests[0].body).toEqual({ p_code: "EV-7K4P2M9Q", p_member_name: "Ece" });
  });

  it("keeps the current name of someone who is already a member", async () => {
    answer = { status: "already_member", ...membership };
    await expect(acceptHouseholdInvite("EV-7K4P2M9Q", "Başka Ad")).resolves.toMatchObject({
      alreadyMember: true, session: { memberName: "Ece" },
    });
  });

  it.each([
    ["invalid", "geçerli değil veya süresi dolmuş"],
    ["limited", "Bir saat sonra yeniden dene"],
  ])("explains the %s answer", async (status, message) => {
    answer = { status };
    await expect(acceptHouseholdInvite("EV-7K4P2M9Q", "Ece")).rejects.toThrow(message);
  });
});

describe("usernames", () => {
  it.each([[" @Cagri_1 ", "cagri_1"], ["ECE_ISIK", "ece_isik"], ["a".repeat(20), "a".repeat(20)]])("accepts %j", (input, username) => {
    expect(parseUsername(input)).toBe(username);
  });

  it.each(["", "@", "ab", "çağrı", "a b c", "nokta.li", "a".repeat(21)])("rejects %j before asking the server", (input) => {
    expect(parseUsername(input)).toBeNull();
  });

  it("reads and changes the username", async () => {
    answer = "ece_isik";
    await expect(getMyUsername()).resolves.toBe("ece_isik");
    answer = { status: "saved", username: "ece_1" };
    await expect(setMyUsername("ece_1")).resolves.toBe("ece_1");
    expect(calls().at(-1)).toEqual(["set_my_username", { p_username: "ece_1" }]);
  });

  it.each([["taken", "alınmış"], ["limited", "Bir saat sonra"]])("explains the %s answer", async (status, message) => {
    answer = { status };
    await expect(setMyUsername("ece_1")).rejects.toThrow(message);
  });
});

describe("invites by username", () => {
  const expires_at = "2026-12-31T10:00:00Z";

  it("asks only for the granted columns", async () => {
    answer = [{ id: "invite", invited_username: "cagri_1", status: "declined", expires_at }];
    await expect(listMemberInvites("home")).resolves.toEqual([{ id: "invite", username: "cagri_1", status: "declined", expiresAt: expires_at }]);
    const { searchParams } = requests[0].url;
    expect(searchParams.get("select")).toBe("id,invited_username,status,expires_at");
    expect(searchParams.get("household_id")).toBe("eq.home");
    expect(searchParams.get("expires_at")).toMatch(/^gt\./);
  });

  it("sends and cancels an invite", async () => {
    answer = { status: "invited", id: "invite", username: "cagri_1", created_at: "2026-12-24T10:00:00Z", expires_at };
    await expect(inviteMember("home", "cagri_1")).resolves.toEqual({ id: "invite", username: "cagri_1", status: "pending", expiresAt: expires_at });
    answer = undefined;
    await revokeMemberInvite("invite");
    expect(calls()).toEqual([
      ["invite_household_member", { p_household_id: "home", p_username: "cagri_1" }],
      ["revoke_member_invite", { p_invite_id: "invite" }],
    ]);
  });

  it.each([
    ["not_found", "kimse bulunamadı"],
    ["already_member", "zaten evde"],
    ["already_invited", "yanıt bekleyen"],
    ["declined", "reddetti"],
    ["limited", "Bir saat sonra"],
  ])("explains the %s answer", async (status, message) => {
    answer = { status };
    await expect(inviteMember("home", "cagri_1")).rejects.toThrow(message);
  });

  it("keeps a received invite whose sender has no name", async () => {
    answer = [{ id: "invite", household_name: "Çamlık Ev", invited_by_name: null, invited_by_username: null, member_count: 2, expires_at }];
    await expect(listReceivedInvites()).resolves.toEqual([
      { id: "invite", householdName: "Çamlık Ev", invitedByName: null, invitedByUsername: null, memberCount: 2, expiresAt: expires_at },
    ]);
  });

  it.each(["joined", "already_member"])("returns the household to open after %s", async (status) => {
    answer = { status, ...membership };
    await expect(acceptReceivedInvite("invite", "Ece")).resolves.toMatchObject({ householdId: "home", memberName: "Ece" });
    expect(calls()).toEqual([["respond_to_household_invite", { p_invite_id: "invite", p_accept: true, p_member_name: "Ece" }]]);
  });

  it("declines without sending a name", async () => {
    answer = { status: "declined" };
    await declineReceivedInvite("invite");
    expect(calls()).toEqual([["respond_to_household_invite", { p_invite_id: "invite", p_accept: false, p_member_name: null }]]);
  });
});

it("reads every household with its member count and balance", async () => {
  answer = [{ ...membership, member_count: 3, balance_cents: -12550 }];
  await expect(listRemoteHouseholds()).resolves.toEqual([{
    householdId: "home", householdName: "Çamlık Ev", memberId: "member", memberName: "Ece", role: "member", memberCount: 3, balanceCents: -12550,
  }]);
});
