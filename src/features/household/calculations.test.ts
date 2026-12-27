import { describe, expect, it } from "vitest";
import {
  calculateBalances,
  formatCurrency,
  parseAmountToCents,
  simplifyDebts,
  splitAmount,
} from "./calculations";
import type { DebtPayment, Expense, Member } from "./types";

const members: Member[] = [
  { id: "a", householdId: "home", name: "A", role: "owner", active: true, joinedAt: "2026-09-01" },
  { id: "b", householdId: "home", name: "B", role: "member", active: true, joinedAt: "2026-09-01" },
  { id: "c", householdId: "home", name: "C", role: "member", active: true, joinedAt: "2026-09-01" },
  { id: "d", householdId: "home", name: "D", role: "member", active: true, joinedAt: "2026-09-01" },
];

const expense = (payerId: string, amountCents: number, participantIds = members.map((member) => member.id)): Expense => ({
  id: `${payerId}-${amountCents}`,
  householdId: "home",
  payerId,
  amountCents,
  description: "Test expense",
  expenseDate: "2026-09-18",
  participantIds,
  createdAt: "2026-09-18T10:00:00.000Z",
  updatedAt: "2026-09-18T10:00:00.000Z",
});

describe("splitAmount", () => {
  it("keeps the total exact when cents do not divide evenly", () => {
    expect([...splitAmount(10000, ["a", "b", "c"])]).toEqual([
      ["a", 3334],
      ["b", 3333],
      ["c", 3333],
    ]);
  });
});

describe("calculateBalances", () => {
  it("calculates the four-person example from the product plan", () => {
    const balances = calculateBalances(members, [
      expense("a", 200000),
      expense("b", 300000),
      expense("c", 100000),
      expense("d", 100000),
    ]);

    expect(balances).toEqual([
      { memberId: "a", amountCents: 25000 },
      { memberId: "b", amountCents: 125000 },
      { memberId: "c", amountCents: -75000 },
      { memberId: "d", amountCents: -75000 },
    ]);
  });

  it("counts a payment only after its confirmation", () => {
    // supabase/tests/payment_confirmation.sql expects the same balances for the same records.
    const payment = (id: string, fromMemberId: string, amountCents: number, pending?: boolean): DebtPayment =>
      ({ id, householdId: "home", fromMemberId, toMemberId: "a", amountCents, paidAt: "2026-09-19", note: "", pending, createdAt: "2026-09-19T10:00:00.000Z" });
    const balances = (pending?: boolean) => calculateBalances(members.slice(0, 3), [expense("a", 90000, ["a", "b", "c"])],
      [payment("p1", "c", 5000), payment("p2", "b", 10000, pending)]).map((balance) => balance.amountCents);

    expect(balances(true)).toEqual([55000, -30000, -25000]);
    expect(balances()).toEqual([45000, -20000, -25000]);
  });

  it("only charges selected participants", () => {
    const balances = calculateBalances(members, [expense("a", 60000, ["a", "b", "c"])]);

    expect(balances).toEqual([
      { memberId: "a", amountCents: 40000 },
      { memberId: "b", amountCents: -20000 },
      { memberId: "c", amountCents: -20000 },
      { memberId: "d", amountCents: 0 },
    ]);
  });
});

describe("simplifyDebts", () => {
  it("produces the smallest direct transfer list for the example", () => {
    expect(simplifyDebts([
      { memberId: "a", amountCents: 25000 },
      { memberId: "b", amountCents: 125000 },
      { memberId: "c", amountCents: -75000 },
      { memberId: "d", amountCents: -75000 },
    ])).toEqual([
      { fromMemberId: "c", toMemberId: "b", amountCents: 75000 },
      { fromMemberId: "d", toMemberId: "b", amountCents: 50000 },
      { fromMemberId: "d", toMemberId: "a", amountCents: 25000 },
    ]);
  });

  it("pairs equal amounts by member ID, whatever order the members come in", () => {
    expect(simplifyDebts([
      { memberId: "d", amountCents: -5000 },
      { memberId: "b", amountCents: 5000 },
      { memberId: "c", amountCents: -5000 },
      { memberId: "a", amountCents: 5000 },
    ])).toEqual([
      { fromMemberId: "c", toMemberId: "a", amountCents: 5000 },
      { fromMemberId: "d", toMemberId: "b", amountCents: 5000 },
    ]);
  });
});

describe("money helpers", () => {
  it("parses Turkish and dot-decimal amounts without changing their value", () => {
    expect(parseAmountToCents("1.250,50")).toBe(125050);
    expect(parseAmountToCents("1,250.50")).toBe(125050);
    expect(parseAmountToCents("12.50")).toBe(1250);
    expect(parseAmountToCents("12,50")).toBe(1250);
    expect(parseAmountToCents("1.250")).toBe(125000);
    expect(parseAmountToCents("1.234,567")).toBeNull();
    expect(parseAmountToCents("12.3456")).toBeNull();
    expect(parseAmountToCents("12,345")).toBeNull();
    expect(parseAmountToCents("0")).toBeNull();
    expect(parseAmountToCents("not an amount")).toBeNull();
    expect(formatCurrency(125050)).toContain("1.250,50");
  });

  it.each([
    ["150+27+85", 26200],
    ["100 - 12,50 * 2 + 30 / 3", 8500],
    ["(100 − 12,50) × 2 ÷ 5", 3500],
    ["1.250,50 + 1,250.50", 250100],
    ["20/5/2", 200],
    ["2/(1-2)+3", 100],
    ["0,29*100", 2900],
    ["1/3*3", 100],
    ["3/8", 38],
    ["1/6", 17],
  ])("calculates %s in cents", (value, expected) => {
    expect(parseAmountToCents(value)).toBe(expected);
  });

  it.each([
    "20/0",
    "20/(2-2)",
    "9-10",
    "1-1",
    "150+",
    "1++2",
    "2(3+4)",
    "(2+3",
    "2+3)",
    "2**3",
    "1+NaN",
    "90071992547409,91+0,01",
  ])("rejects invalid expense amount %s", (value) => {
    expect(parseAmountToCents(value)).toBeNull();
  });

  it("allows a zero result only for shares and rejects negative fractions of a cent", () => {
    expect(parseAmountToCents("2-2", true)).toBe(0);
    expect(parseAmountToCents("(1-2)/1000", true)).toBeNull();
  });
});
