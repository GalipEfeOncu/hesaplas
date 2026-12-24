import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import { acceptHouseholdInvite, createHouseholdInvite, listHouseholdInvites, revokeHouseholdInvite } from "./invite-service";
import { listRemoteHouseholds } from "./membership-service";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/pagination", () => import("../../lib/supabase/pagination"));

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
    expect(requests.map(({ url, body }) => [url.pathname.split("/").at(-1), body])).toEqual([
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

it("reads every household with its member count and balance", async () => {
  answer = [{ ...membership, member_count: 3, balance_cents: -12550 }];
  await expect(listRemoteHouseholds()).resolves.toEqual([{
    householdId: "home", householdName: "Çamlık Ev", memberId: "member", memberName: "Ece", role: "member", memberCount: 3, balanceCents: -12550,
  }]);
});
