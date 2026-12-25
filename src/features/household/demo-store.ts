import { calculateBalances, simplifyDebts } from "./calculations";
import { localDateInputValue } from "./local-date";
import {
  readLocalDebtPayments, readLocalExpenses, readLocalSettlementRuns, saveLocalDebtPayments, saveLocalExpenses, saveLocalSettlementRuns,
  type LocalSession,
} from "./local-store";
import type { DebtPayment, Expense, Member, SettlementRun } from "./types";

/**
 * The sample household at /deneme. It lives in this browser only, next to a real session it never touches:
 * the household ID keeps its storage keys separate, and the database would refuse it because it is not a UUID.
 */
const householdId = "deneme-evi";
export const DEMO_SESSION: LocalSession = { householdId, householdName: "Örnek ev", memberId: "ece", memberName: "Ece", role: "owner" };
const MONTH_KEY = `ev-hesap-month-${householdId}`;

export type DemoData = { members: Member[]; expenses: Expense[]; debtPayments: DebtPayment[]; runs: SettlementRun[] };

const everyone = ["ece", "mert", "deniz", "ayse", "can"];
const names = ["Ece", "Mert", "Deniz", "Ayşe", "Can"];

/** Dates count back from today, and one expense is always from today, so the current month is never empty. */
export function sampleData(now = new Date()): DemoData {
  const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, now.getHours(), now.getMinutes());
  const expense = (
    id: string, days: number, payerId: string, lira: number, description: string, category: string, participantIds = everyone, settlementRunId?: string,
  ): Expense => {
    const createdAt = daysAgo(days).toISOString();
    return {
      id, householdId, payerId, amountCents: lira * 100, description, category, participantIds,
      expenseDate: localDateInputValue(daysAgo(days)), createdAt, updatedAt: createdAt, ...(settlementRunId && { settlementRunId }),
    };
  };
  const members = everyone.map((id, index): Member => ({
    id, householdId, name: names[index], role: index === 0 ? "owner" : "member", active: true, joinedAt: daysAgo(60).toISOString(),
  }));
  const closed = [
    expense("dogalgaz", 24, "can", 1500, "Doğalgaz faturası", "Fatura", everyone, "onceki-donem"),
    expense("ampul", 29, "mert", 250, "Ampul ve pil", "Ev", everyone, "onceki-donem"),
    expense("market", 36, "ayse", 1200, "Haftalık market", "Market", everyone, "onceki-donem"),
  ];
  return {
    members,
    expenses: [
      expense("pazar", 0, "ece", 900, "Pazar alışverişi", "Market", ["ece", "mert", "deniz"]),
      expense("temizlik", 2, "deniz", 300, "Temizlik malzemesi", "Ev", ["deniz", "ayse", "can"]),
      expense("su", 4, "mert", 600, "Su faturası", "Fatura", ["mert", "ayse"]),
      expense("internet", 8, "ece", 500, "İnternet", "Fatura"),
      expense("elektrik", 11, "deniz", 950, "Elektrik faturası", "Fatura"),
      ...closed,
    ],
    debtPayments: [{
      id: "ayse-ece", householdId, fromMemberId: "ayse", toMemberId: "ece", amountCents: 20000,
      paidAt: localDateInputValue(daysAgo(3)), note: "", createdAt: daysAgo(3).toISOString(),
    }],
    runs: [{
      id: "onceki-donem", householdId, createdAt: daysAgo(16).toISOString(), expenseIds: closed.map(({ id }) => id), paymentIds: [],
      transfers: simplifyDebts(calculateBalances(members, closed, [])),
    }],
  };
}

const currentMonth = () => localDateInputValue().slice(0, 7);

function load(): DemoData {
  const sample = sampleData();
  try {
    // Records kept from an earlier month would leave the current one empty, so the sample starts over.
    if (window.localStorage.getItem(MONTH_KEY) !== currentMonth()) return sample;
    return {
      members: sample.members,
      expenses: readLocalExpenses(DEMO_SESSION),
      debtPayments: readLocalDebtPayments(DEMO_SESSION),
      runs: readLocalSettlementRuns(DEMO_SESSION),
    };
  } catch {
    return sample;
  }
}

let current: { data: DemoData; resets: number } | null = null;
const listeners = new Set<() => void>();

function publish(next: typeof current) {
  current = next;
  listeners.forEach((listener) => listener());
}

function onStorage({ key }: StorageEvent) {
  if (key === null || key.endsWith(householdId)) publish({ data: load(), resets: current?.resets ?? 0 });
}

export function subscribeDemo(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export const readDemo = () => current ??= { data: load(), resets: 0 };

/** Nothing is stored before the first change, so an untouched sample always carries today's dates. */
export function changeDemo(change: Partial<Omit<DemoData, "members">>) {
  const { data, resets } = readDemo();
  const next = { ...data, ...change };
  saveLocalExpenses(DEMO_SESSION, next.expenses);
  saveLocalDebtPayments(DEMO_SESSION, next.debtPayments);
  saveLocalSettlementRuns(DEMO_SESSION, next.runs);
  window.localStorage.setItem(MONTH_KEY, currentMonth());
  publish({ data: next, resets });
}

export function resetDemo() {
  try {
    const stored = Object.keys(window.localStorage).filter((key) => key.endsWith(householdId));
    stored.forEach((key) => window.localStorage.removeItem(key));
  } catch { /* Without browser storage there is nothing to clear. */ }
  publish({ data: sampleData(), resets: readDemo().resets + 1 });
}
