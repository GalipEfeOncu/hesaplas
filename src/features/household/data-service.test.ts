import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import { closeRemoteSettlement, loadRemoteActivityHistory, loadRemoteOpenLedger } from "./data-service";
import type { LocalSession } from "./local-store";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/pagination", () => import("../../lib/supabase/pagination"));

const session: LocalSession = {
  householdId: "household",
  householdName: "Ev",
  memberId: "a",
  memberName: "A",
  role: "owner",
};

const expense = {
  id: "expense",
  household_id: "household",
  payer_member_id: "a",
  amount_cents: 100,
  description: "Market",
  category: "Market",
  expense_date: "2026-12-05",
  settlement_run_id: null,
  created_at: "2026-12-05T10:00:00Z",
  updated_at: "2026-12-05T10:00:00Z",
  expense_participants: [{ member_id: "a", share_cents: 100 }],
  last_participant: [{ member_id: "a" }],
};

function createTestClient(getRows: (table: string, url: URL) => unknown[]) {
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const table = url.pathname.split("/").at(-1)!;
    expect(new Headers(init?.headers).get("Prefer")).toContain("count=exact");
    const rows = getRows(table, url);
    const range = rows.length > 0 ? `0-${rows.length - 1}/${rows.length}` : "*/0";
    return Response.json(rows, { headers: { "Content-Range": range } });
  });
  const client = createSupabaseClient("https://test.supabase.co", "test", { global: { fetch } });
  return { client, fetch };
}

describe("household data service", () => {
  it("loads typical open expenses and payments in two requests", async () => {
    const { client, fetch } = createTestClient((table, url) => {
      expect(url.searchParams.get("household_id")).toBe("eq.household");
      expect(url.searchParams.get("settlement_run_id")).toBe("is.null");
      if (table === "debt_payments") return [];
      expect(table).toBe("expenses");
      expect(url.searchParams.get("select")).toContain("expense_participants(member_id,share_cents)");
      expect(url.searchParams.get("expense_participants.order")).toBe("member_id.asc");
      expect(url.searchParams.get("last_participant.order")).toBe("member_id.desc");
      expect(url.searchParams.get("last_participant.limit")).toBe("1");
      return [expense];
    });

    const result = await loadRemoteOpenLedger(session, client);
    expect(result.expenses[0].participantShares).toEqual([{ memberId: "a", amountCents: 100 }]);
    expect(result.debtPayments).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("loads capped embedded shares even when the omitted share was zero", async () => {
    const { client, fetch } = createTestClient((table, url) => {
      if (table === "debt_payments") return [];
      if (table === "expenses") return [{ ...expense, last_participant: [{ member_id: "b" }] }];
      expect(table).toBe("expense_participants");
      expect(url.searchParams.get("expense_id")).toBe("in.(expense)");
      return [
        { expense_id: "expense", member_id: "a", share_cents: 100 },
        { expense_id: "expense", member_id: "b", share_cents: 0 },
      ];
    });

    const result = await loadRemoteOpenLedger(session, client);
    expect(result.expenses[0].participantShares).toEqual([
      { memberId: "a", amountCents: 100 },
      { memberId: "b", amountCents: 0 },
    ]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("uses the settled activity rows already fetched when building settlement runs", async () => {
    const { client, fetch } = createTestClient((table, url) => {
      if (table === "expenses" || table === "debt_payments") {
        expect(url.searchParams.get("settlement_run_id")).toBe("not.is.null");
      }
      if (table === "expenses") return [{ ...expense, settlement_run_id: "run" }];
      if (table === "debt_payments") return [{
        id: "payment",
        household_id: "household",
        from_member_id: "b",
        to_member_id: "a",
        amount_cents: 10,
        paid_at: "2026-12-05",
        description: "",
        settlement_run_id: "run",
        created_at: "2026-12-05T10:00:00Z",
      }];
      if (table === "settlement_runs") return [{
        id: "run",
        household_id: "household",
        created_at: "2026-12-05T10:00:00Z",
      }];
      expect(table).toBe("settlements");
      expect(url.searchParams.get("settlement_run_id")).toBe("in.(run)");
      return [];
    });
    vi.mocked(createClient).mockReturnValueOnce(client);

    const history = await loadRemoteActivityHistory(session);
    expect(history.runs[0]).toMatchObject({ expenseIds: ["expense"], paymentIds: ["payment"], transfers: [] });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("acknowledges a successful settlement with its run ID immediately after the write", async () => {
    const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(new URL(String(input)).pathname).toBe("/rest/v1/rpc/close_settlement_atomic");
      expect(init?.method).toBe("POST");
      expect(init?.body).toBe(JSON.stringify({
        p_household_id: "household", p_expense_ids: ["expense"],
        p_seen_balances: [{ member_id: "a", amount_cents: 50 }, { member_id: "b", amount_cents: -50 }],
      }));
      return Response.json("settlement-run");
    });
    const client = createSupabaseClient("https://test.supabase.co", "test", { global: { fetch } });
    vi.mocked(createClient).mockReturnValueOnce(client);

    await expect(closeRemoteSettlement(session, ["expense"], [
      { memberId: "a", amountCents: 50 }, { memberId: "b", amountCents: -50 }, { memberId: "c", amountCents: 0 },
    ])).resolves.toBe("settlement-run");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
