import { describe, expect, it, vi } from "vitest";
import type { DebtPayment, Expense, Member } from "../../features/household/types";
import { openAccount, paymentChoices } from "./open-account";

vi.mock("@/features/household/calculations", () => import("../../features/household/calculations"));

const member = (id: string, active = true): Member =>
  ({ id, householdId: "home", name: id.toUpperCase(), role: "member", active, joinedAt: "2026-09-01" });
const members = [member("a"), member("b"), member("left", false), member("gone", false)];
const expense = (changes: Partial<Expense> = {}): Expense => ({
  id: "expense", householdId: "home", payerId: "a", amountCents: 30000, description: "Market", expenseDate: "2026-12-01",
  participantIds: ["a", "b", "left"], createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z", ...changes,
});
const payment = (changes: Partial<DebtPayment> = {}): DebtPayment => ({
  id: "payment", householdId: "home", fromMemberId: "left", toMemberId: "a", amountCents: 10000, paidAt: "2026-12-02", note: "",
  createdAt: "2026-12-02T10:00:00Z", ...changes,
});

describe("openAccount", () => {
  it("includes someone who left with an open debt instead of failing", () => {
    const open = openAccount(members, { expenses: [expense()], debtPayments: [] });
    expect(open.members.map((item) => item.id)).toEqual(["a", "b", "left"]);
    expect(open.balances).toContainEqual({ memberId: "left", amountCents: -10000 });
    expect(paymentChoices(open.balances, "left", "a")).toMatchObject({ fromId: "left", toId: "a", maxCents: 10000 });
  });

  it("includes someone who left with open credit", () => {
    const open = openAccount(members, { expenses: [expense({ payerId: "left" })], debtPayments: [] });
    expect(open.members.map((item) => item.id)).toContain("left");
    expect(open.balances).toContainEqual({ memberId: "left", amountCents: 20000 });
  });

  it("hides them again once their balance is settled", () => {
    const open = openAccount(members, { expenses: [expense()], debtPayments: [payment()] });
    expect(open.members.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("ignores records from closed periods", () => {
    const open = openAccount(members, {
      expenses: [expense({ settlementRunId: "run" })], debtPayments: [payment({ settlementRunId: "run" })],
    });
    expect(open).toMatchObject({ expenses: [], payments: [], totalCents: 0 });
    expect(open.balances.every((balance) => balance.amountCents === 0)).toBe(true);
  });
});

describe("pending payments", () => {
  const pending = payment({ id: "pending", fromMemberId: "b", amountCents: 4000, pending: true });

  it("change no balance but reduce what can still be recorded", () => {
    const open = openAccount(members, { expenses: [expense()], debtPayments: [pending] });
    expect(open).toMatchObject({ payments: [], pendingPayments: [pending] });
    expect(open.balances).toContainEqual({ memberId: "b", amountCents: -10000 });
    expect(paymentChoices(open.payable, "b", "a")).toMatchObject({ fromId: "b", toId: "a", maxCents: 6000 });
  });

  it("leave nothing to record once they cover the debt", () => {
    const open = openAccount([member("a"), member("b")], {
      expenses: [expense({ participantIds: ["a", "b"] })], debtPayments: [{ ...pending, amountCents: 15000 }],
    });
    expect(paymentChoices(open.payable, "b", "a")).toMatchObject({ debtors: [], creditors: [], maxCents: 0 });
  });
});

describe("paymentChoices", () => {
  const balances = [
    { memberId: "a", amountCents: 7000 }, { memberId: "b", amountCents: -5000 },
    { memberId: "c", amountCents: 3000 }, { memberId: "d", amountCents: -5000 },
  ];

  it("keeps a valid selection and limits the amount to both balances", () => {
    expect(paymentChoices(balances, "d", "c")).toMatchObject({ fromId: "d", toId: "c", maxCents: 3000 });
  });

  it("falls back when the selection no longer owes or is owed money", () => {
    expect(paymentChoices(balances, "a", "b")).toMatchObject({ fromId: "b", toId: "a", maxCents: 5000 });
    expect(paymentChoices([], "a", "b")).toMatchObject({ fromId: "", toId: "", maxCents: 0 });
  });
});
