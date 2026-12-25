import { splitAmount } from "./calculations";
import type { Expense, Member } from "./types";

export type MonthSummary = {
  totalCents: number;
  previousTotalCents: number;
  expenseCount: number;
  categories: { category: string; totalCents: number }[];
  members: { memberId: string; name: string; active: boolean; paidCents: number; shareCents: number }[];
  /** Months with at least one expense as YYYY-MM, newest first. */
  months: string[];
};

export function previousMonth(month: string) {
  const [year, number] = month.split("-").map(Number);
  return number === 1 ? `${String(year - 1).padStart(4, "0")}-12` : `${month.slice(0, 5)}${String(number - 1).padStart(2, "0")}`;
}

/** The example data version of `household_month_summary` in the database. Keep both in step. */
export function summarizeMonth(members: Member[], expenses: Expense[], month: string): MonthSummary {
  const inMonth = (value: string) => expenses.filter((expense) => expense.expenseDate.startsWith(value));
  const total = (list: Expense[]) => list.reduce((sum, expense) => sum + expense.amountCents, 0);
  const monthExpenses = inMonth(month);
  const categories = new Map<string, number>();
  const paid = new Map<string, number>();
  const shares = new Map<string, number>();
  const add = (totals: Map<string, number>, key: string, amountCents: number) => totals.set(key, (totals.get(key) ?? 0) + amountCents);

  for (const expense of monthExpenses) {
    add(categories, expense.category || "Genel", expense.amountCents);
    add(paid, expense.payerId, expense.amountCents);
    if (expense.participantShares) {
      for (const share of expense.participantShares) add(shares, share.memberId, share.amountCents);
    } else {
      for (const [memberId, amountCents] of splitAmount(expense.amountCents, expense.participantIds)) add(shares, memberId, amountCents);
    }
  }

  return {
    totalCents: total(monthExpenses),
    previousTotalCents: total(inMonth(previousMonth(month))),
    expenseCount: monthExpenses.length,
    categories: [...categories]
      .map(([category, totalCents]) => ({ category, totalCents }))
      .sort((a, b) => b.totalCents - a.totalCents || (a.category < b.category ? -1 : 1)),
    members: members
      .map(({ id, name, active }) => ({ memberId: id, name, active, paidCents: paid.get(id) ?? 0, shareCents: shares.get(id) ?? 0 }))
      .filter((member) => member.active || member.paidCents > 0 || member.shareCents > 0),
    months: [...new Set(expenses.map((expense) => expense.expenseDate.slice(0, 7)))].sort().reverse(),
  };
}
