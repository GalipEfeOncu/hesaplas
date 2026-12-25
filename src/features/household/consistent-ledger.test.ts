import { describe, expect, it, vi } from "vitest";
import { loadConsistentLedger, loadConsistentRecurring } from "./consistent-ledger";
import { RequestCache } from "./request-cache";
import type { Expense, Member } from "./types";

const KEY = "user:home";
const FRESH_FOR = 60_000;

function member(id: string): Member {
  return { id, householdId: "home", name: id, role: "member", active: true, joinedAt: "2026-01-01" };
}

function ledgerWith(...participantIds: string[]) {
  const expense: Expense = {
    id: "expense", householdId: "home", payerId: participantIds[0], amountCents: 100, description: "Market",
    expenseDate: "2026-01-01", participantIds, createdAt: "", updatedAt: "",
  };
  return { expenses: [expense], debtPayments: [] };
}

describe("consistent household ledger", () => {
  it("reuses the cached members when they cover the ledger", async () => {
    const members = new RequestCache<Member[]>();
    members.set(KEY, [member("a"), member("b")], FRESH_FOR);
    const readMembers = vi.fn(async () => []);
    await loadConsistentLedger(KEY, members, async () => ledgerWith("a", "b"), readMembers, FRESH_FOR);
    expect(readMembers).not.toHaveBeenCalled();
  });

  it("caches a new member before returning the expense that includes them", async () => {
    const members = new RequestCache<Member[]>();
    members.set(KEY, [member("a")], FRESH_FOR);
    await loadConsistentLedger(KEY, members, async () => ledgerWith("a", "new"), async () => [member("a"), member("new")], FRESH_FOR);
    expect(members.get(KEY).value?.map(({ id }) => id)).toEqual(["a", "new"]);
  });

  it("covers people in debt payments", async () => {
    const members = new RequestCache<Member[]>();
    members.set(KEY, [member("a")], FRESH_FOR);
    const payment = { id: "p", householdId: "home", fromMemberId: "new", toMemberId: "a", amountCents: 1, paidAt: "", note: "", createdAt: "" };
    const readMembers = vi.fn(async () => [member("a"), member("new")]);
    await loadConsistentLedger(KEY, members, async () => ({ expenses: [], debtPayments: [payment] }), readMembers, FRESH_FOR);
    expect(readMembers).toHaveBeenCalledOnce();
  });

  it("shares the first member read", async () => {
    const members = new RequestCache<Member[]>();
    const readMembers = vi.fn(async () => [member("a")]);
    const first = members.load(KEY, readMembers, FRESH_FOR);
    await loadConsistentLedger(KEY, members, async () => ledgerWith("a"), readMembers, FRESH_FOR);
    await first;
    expect(readMembers).toHaveBeenCalledOnce();
  });

  it("ignores a member read that started before the new member joined", async () => {
    const members = new RequestCache<Member[]>();
    members.set(KEY, [member("a")], FRESH_FOR);
    const oldRead = Promise.withResolvers<Member[]>();
    const pending = members.load(KEY, () => oldRead.promise, FRESH_FOR, true);
    await loadConsistentLedger(KEY, members, async () => ledgerWith("a", "new"), async () => [member("a"), member("new")], FRESH_FOR);
    oldRead.resolve([member("a")]);
    await pending;
    expect(members.get(KEY).value).toHaveLength(2);
  });

  it("keeps the previous ledger when the new member cannot be loaded", async () => {
    const members = new RequestCache<Member[]>();
    const ledgers = new RequestCache<ReturnType<typeof ledgerWith>>();
    members.set(KEY, [member("a")], FRESH_FOR);
    ledgers.set(KEY, ledgerWith("a"), FRESH_FOR);
    const offline = new Error("offline");
    await expect(ledgers.load(KEY, () => loadConsistentLedger(
      KEY, members, async () => ledgerWith("a", "new"), async () => { throw offline; }, FRESH_FOR,
    ) as Promise<ReturnType<typeof ledgerWith>>, FRESH_FOR, true)).rejects.toBe(offline);
    expect(ledgers.get(KEY).value?.expenses[0].participantIds).toEqual(["a"]);
    expect(members.get(KEY).value).toHaveLength(1);
  });
});

describe("consistent recurring expenses", () => {
  const recurringWith = (status: "active" | "paused" | "member_left", ...ids: string[]) => ({
    templates: [{
      id: "rent", dayOfMonth: 1, payerId: "a", amountCents: 9000, description: "Kira", category: "Ev", status,
      participants: ids.map((memberId) => ({ memberId, fixedShareCents: null })),
    }],
    due: [],
  });

  it.each([
    ["active", "joined", [member("a")]],
    ["active", "came back", [member("a"), { ...member("new"), active: false }]],
    ["paused", "joined", [member("a")]],
  ] as const)("reads the members again before an %s template names someone who just %s", async (status, _, known) => {
    const members = new RequestCache<Member[]>();
    members.set(KEY, [...known], FRESH_FOR);
    await loadConsistentRecurring(KEY, members, async () => recurringWith(status, "a", "new"), async () => [member("a"), member("new")], FRESH_FOR);
    expect(members.get(KEY).value).toEqual([member("a"), member("new")]);
  });

  it.each(["member_left", "paused"] as const)("does not read them again for a %s template that someone left", async (status) => {
    const members = new RequestCache<Member[]>();
    members.set(KEY, [member("a"), { ...member("old"), active: false }], FRESH_FOR);
    const readMembers = vi.fn(async () => []);
    await loadConsistentRecurring(KEY, members, async () => recurringWith(status, "a", "old"), readMembers, FRESH_FOR);
    expect(readMembers).not.toHaveBeenCalled();
  });
});
