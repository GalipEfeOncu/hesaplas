import type { Page } from "@playwright/test";
import type { DebtPayment, Expense, Member } from "../src/features/household/types";

const householdId = "e2e-household";
const createdAt = "2026-01-05T10:00:00.000Z";

export const ada = { id: "m1", name: "Ada" };
export const mert = { id: "m2", name: "Mert" };
export const zeynep = { id: "m3", name: "Zeynep" };

export function expense(id: string, payerId: string, amountCents: number, participantIds: string[], description: string): Expense {
  return { id, householdId, payerId, amountCents, participantIds, description, category: "Market", expenseDate: "2026-01-05", createdAt, updatedAt: createdAt };
}

export function payment(id: string, fromMemberId: string, toMemberId: string, amountCents: number, pending?: boolean): DebtPayment {
  return { id, householdId, fromMemberId, toMemberId, amountCents, paidAt: "2026-01-06", note: "", pending, createdAt };
}

type ExampleData = { expenses?: Expense[]; payments?: DebtPayment[]; inactiveIds?: string[]; ibans?: Record<string, string>; names?: Record<string, string>; paymentConfirmation?: boolean };

export async function openExampleHousehold(page: Page, path: string, { expenses = [], payments = [], inactiveIds = [], ibans = {}, names = {}, paymentConfirmation }: ExampleData = {}) {
  const members: Member[] = [ada, mert, zeynep].map((member, index) => ({
    ...member, name: names[member.id] ?? member.name, householdId, role: index === 0 ? "owner" : "member", active: !inactiveIds.includes(member.id), joinedAt: createdAt, iban: ibans[member.id],
  }));
  const session = { householdId, householdName: "Örnek Ev", memberId: ada.id, memberName: ada.name, role: "owner", paymentConfirmation };
  await page.goto("/gizlilik");
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, JSON.stringify(value));
  }, {
    "ev-hesap-session": session,
    [`ev-hesap-members-${householdId}`]: members,
    [`ev-hesap-expenses-${householdId}`]: expenses,
    [`ev-hesap-debt-payments-${householdId}`]: payments,
  });
  await page.goto(path);
}
