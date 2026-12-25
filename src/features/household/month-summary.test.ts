import { describe, expect, it } from "vitest";
import { previousMonth, summarizeMonth } from "./month-summary";
import type { Expense, Member } from "./types";

const member = (id: string, name: string, active = true): Member =>
  ({ id, householdId: "home", name, role: "member", active, joinedAt: "2026-01-01" });
const members = [member("a", "Ada"), member("b", "Berk"), member("c", "Cem", false)];

let nextId = 0;
function spend(payerId: string, expenseDate: string, category: string | undefined, amountCents: number, participantIds: string[], more: Partial<Expense> = {}): Expense {
  return {
    id: `e${nextId++}`, householdId: "home", payerId, amountCents, category, expenseDate, participantIds,
    description: "Deneme", createdAt: "2026-01-01", updatedAt: "2026-01-01", ...more,
  };
}

// The same example as supabase/tests/household_month_summary.sql.
const expenses = [
  spend("a", "2026-03-01", "Market", 1001, ["a", "b", "c"], { settlementRunId: "run" }),
  spend("c", "2026-03-15", "Market", 4999, ["c"], { settlementRunId: "run" }),
  spend("a", "2026-02-28", undefined, 10000, ["a", "b"], { settlementRunId: "run" }),
  spend("b", "2026-03-31", "Fatura", 25050, ["a", "b"], {
    participantShares: [{ memberId: "a", amountCents: 12525 }, { memberId: "b", amountCents: 12525 }],
  }),
  spend("b", "2026-04-01", "Genel", 777, ["a", "b"]),
];

describe("summarizeMonth", () => {
  it("adds up open and closed expenses of the month to the kuruş", () => {
    const march = summarizeMonth(members, expenses, "2026-03");
    expect(march).toEqual({
      totalCents: 31050,
      previousTotalCents: 10000,
      expenseCount: 3,
      categories: [{ category: "Fatura", totalCents: 25050 }, { category: "Market", totalCents: 6000 }],
      members: [
        { memberId: "a", name: "Ada", active: true, paidCents: 1001, shareCents: 12859 },
        { memberId: "b", name: "Berk", active: true, paidCents: 25050, shareCents: 12859 },
        { memberId: "c", name: "Cem", active: false, paidCents: 4999, shareCents: 5332 },
      ],
      months: ["2026-04", "2026-03", "2026-02"],
    });
    expect(march.members.reduce((sum, person) => sum + person.paidCents, 0)).toBe(march.totalCents);
    expect(march.members.reduce((sum, person) => sum + person.shareCents, 0)).toBe(march.totalCents);
  });

  it("leaves out a former member without amounts in the month", () => {
    const april = summarizeMonth(members, expenses, "2026-04");
    expect(april.members.map(({ name, paidCents, shareCents }) => [name, paidCents, shareCents])).toEqual([["Ada", 0, 389], ["Berk", 777, 388]]);
    expect(april.previousTotalCents).toBe(31050);
  });

  it("keeps the household visible in a month without expenses", () => {
    expect(summarizeMonth(members, [], "2026-03")).toMatchObject({ totalCents: 0, expenseCount: 0, categories: [], months: [], members: [{ name: "Ada" }, { name: "Berk" }] });
  });
});

it("steps back over the year boundary", () => {
  expect(previousMonth("2026-01")).toBe("2025-12");
  expect(previousMonth("2026-10")).toBe("2026-09");
});
