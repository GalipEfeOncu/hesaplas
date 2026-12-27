import { describe, expect, it, vi } from "vitest";
import type { Expense, Member } from "../../features/household/types";
import { customExpenseShares, draftFromExpense, expenseMemberOptions, newExpenseDraft } from "./expense-draft";

vi.mock("@/features/household/calculations", () => import("../../features/household/calculations"));
vi.mock("@/features/household/expense-shares", () => import("../../features/household/expense-shares"));
vi.mock("@/features/household/local-date", () => import("../../features/household/local-date"));

const member = (id: string, active = true): Member =>
  ({ id, householdId: "home", name: id.toUpperCase(), role: "member", active, joinedAt: "2026-09-01" });
const members = [member("a"), member("b"), member("left", false)];
const expense: Expense = {
  id: "expense", householdId: "home", payerId: "a", amountCents: 10000, description: "Market", expenseDate: "2026-12-01",
  participantIds: ["a", "left"], participantShares: [{ memberId: "a", amountCents: 7000 }, { memberId: "left", amountCents: 3000 }],
  createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z",
};
const ids = (list: Member[]) => list.map((item) => item.id);

describe("expense members", () => {
  it("offers only active members for a new expense", () => {
    const options = expenseMemberOptions(members);
    expect(ids(options.payers)).toEqual(["a", "b"]);
    expect(ids(options.participants)).toEqual(["a", "b"]);
    expect(newExpenseDraft(members, "a").participants).toEqual(["a", "b"]);
  });

  it("keeps someone who left in the role they have in the saved expense", () => {
    const options = expenseMemberOptions(members, expense);
    expect(ids(options.payers)).toEqual(["a", "b"]);
    expect(ids(options.participants)).toEqual(["a", "b", "left"]);
    expect(ids(expenseMemberOptions(members, { ...expense, payerId: "left" }).payers)).toContain("left");
  });
});

describe("custom shares", () => {
  it("opens a custom split with its saved shares until something changes", () => {
    expect(draftFromExpense(expense)).toMatchObject({ amount: "100,00", splitMode: "custom", manualShares: {} });
    const saved = customExpenseShares(10000, ["a", "left"], {}, expense);
    expect(saved).toMatchObject({ saved: true, automaticCents: null });
    expect([...saved.shares!]).toEqual([["a", 7000], ["left", 3000]]);
    expect(customExpenseShares(12000, ["a", "left"], {}, expense)).toMatchObject({ saved: false, automaticCents: 12000 });
  });

  it("recognises an equal split whatever order its shares come in, and keeps who paid the extra kuruş", () => {
    const equal = { ...expense, participantIds: ["a", "b", "c"], participantShares: [
      { memberId: "a", amountCents: 3333 }, { memberId: "b", amountCents: 3334 }, { memberId: "c", amountCents: 3333 },
    ] };
    expect(draftFromExpense(equal)).toMatchObject({ splitMode: "equal", participants: ["b", "a", "c"], seenUpdatedAt: expense.updatedAt });
    const uneven = { ...equal, participantShares: [
      { memberId: "a", amountCents: 3332 }, { memberId: "b", amountCents: 3334 }, { memberId: "c", amountCents: 3334 },
    ] };
    expect(draftFromExpense(uneven).splitMode).toBe("custom");
  });

  it("keeps manual shares and gives the rest to the automatic ones", () => {
    const result = customExpenseShares(10000, ["a", "b", "c"], { a: "40" });
    expect([...result.shares!]).toEqual([["a", 4000], ["b", 3000], ["c", 3000]]);
    expect(result.automaticCents).toBe(6000);
  });

  it("explains shares that do not add up", () => {
    expect(customExpenseShares(10000, ["a", "b"], { a: "120" }).error).toBe("Paylar toplam tutarı ₺20,00 aşıyor.");
    expect(customExpenseShares(10000, ["a"], { a: "60" }).error).toBe("₺40,00 daha dağıtılmalı.");
    expect(customExpenseShares(null, ["a"], {})).toMatchObject({ shares: null, error: "" });
  });
});
