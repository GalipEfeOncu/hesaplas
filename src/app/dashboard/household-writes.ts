import {
  answerRemoteDebtPayment, createRemoteDebtPayment, createRemoteExpense, deleteRemoteDebtPayment, deleteRemoteExpense, updateRemoteExpense, type ExpenseInput,
} from "@/features/household/data-service";
import { saveLocalDebtPayments, saveLocalExpenses, type LocalSession } from "@/features/household/local-store";
import type { DebtPayment, Expense, Member } from "@/features/household/types";
import type { useHouseholdData } from "@/features/household/use-household-data";
import { awaitsConfirmation } from "./open-account";

export type Household = Pick<ReturnType<typeof useHouseholdData>, "remote" | "refreshAfterWrite" | "updateOpen">;
export type OpenData = { session: LocalSession; members: Member[]; expenses: Expense[]; debtPayments: DebtPayment[] };
export type PaymentInput = Pick<DebtPayment, "fromMemberId" | "toMemberId" | "amountCents" | "paidAt" | "note">;
export type OpenRecord = { kind: "expense"; record: Expense } | { kind: "payment" | "rejection"; record: DebtPayment };

/**
 * `unconfirmed` lists the contents sent without a clear answer. Any one of them may have been saved.
 * `repeats` means a monthly template with the same ID may have been saved too.
 */
export type SaveAttempt = { id: string; unconfirmed: string[]; repeats?: boolean };
export type SaveResult = { saved: true } | { saved: false; error: unknown; attempt: SaveAttempt | null };

function newAttempt(): SaveAttempt {
  return { id: crypto.randomUUID(), unconfirmed: [] };
}

function localId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function errorField(error: unknown, field: "code" | "message") {
  return error && typeof error === "object" && field in error ? String((error as Record<string, unknown>)[field]) : "";
}

/** Only a database error code proves that nothing was written. Classes 08 and 57 mean the connection was lost. */
function wasRefused(error: unknown) {
  return /^(?!08|57)[0-9A-Z]{5}$/.test(errorField(error, "code"));
}

export function savedEarlier(attempt: SaveAttempt | null, records: Array<{ id: string }>) {
  return Boolean(attempt && records.some((record) => record.id === attempt.id));
}

async function send(attempt: SaveAttempt, content: string, request: () => Promise<void>): Promise<SaveResult> {
  try {
    await request();
    return { saved: true };
  } catch (error) {
    if (wasRefused(error)) return { saved: false, error, attempt };
    return { saved: false, error, attempt: { ...attempt, unconfirmed: [...attempt.unconfirmed, content] } };
  }
}

function contentChanged(attempt: SaveAttempt, content: string) {
  return attempt.unconfirmed.some((sent) => sent !== content);
}

export async function createExpenseOnce(
  session: LocalSession, input: ExpenseInput, previous: SaveAttempt | null, create = createRemoteExpense,
) {
  const attempt = previous ?? newAttempt();
  const content = JSON.stringify(input);
  return send(attempt, content, async () => {
    await create(session, attempt.id, input);
    // Creating with a known ID returns the earlier record untouched, so changed content needs an update.
    if (contentChanged(attempt, content)) await updateRemoteExpense(session, attempt.id, input);
  });
}

export async function createPaymentOnce(session: LocalSession, input: PaymentInput, previous: SaveAttempt | null): Promise<SaveResult> {
  let attempt = previous ?? newAttempt();
  const content = JSON.stringify(input);
  if (contentChanged(attempt, content)) {
    // Payments cannot be edited. Remove the earlier one, if it was saved, before recording the new content.
    try {
      await deleteRemoteDebtPayment(session, attempt.id);
    } catch (error) {
      if (!errorField(error, "message").includes("Payment not found")) return { saved: false, error, attempt };
    }
    attempt = newAttempt();
  }
  return send(attempt, content, () => createRemoteDebtPayment(session, attempt.id, input));
}

export async function saveExpense(
  household: Household, data: OpenData, expenseId: string | null, input: ExpenseInput, attempt: SaveAttempt | null, seenUpdatedAt?: string,
): Promise<SaveResult> {
  try {
    if (household.remote) {
      if (!expenseId) return await createExpenseOnce(data.session, input, attempt);
      await updateRemoteExpense(data.session, expenseId, input, seenUpdatedAt);
      return { saved: true };
    }
    const now = new Date().toISOString();
    const expenses = expenseId
      ? data.expenses.map((expense) => expense.id === expenseId ? { ...expense, ...input, updatedAt: now } : expense)
      : [{ id: localId("expense"), householdId: data.session.householdId, ...input, createdAt: now, updatedAt: now }, ...data.expenses];
    saveLocalExpenses(data.session, expenses);
    household.updateOpen({ members: data.members, expenses, debtPayments: data.debtPayments });
    return { saved: true };
  } catch (error) {
    return { saved: false, error, attempt };
  } finally {
    // A failed request may still have been saved, so the list is refreshed either way.
    if (household.remote) household.refreshAfterWrite();
  }
}

export async function savePayment(
  household: Household, data: OpenData, input: PaymentInput, attempt: SaveAttempt | null,
): Promise<SaveResult> {
  if (household.remote) {
    const result = await createPaymentOnce(data.session, input, attempt);
    household.refreshAfterWrite();
    return result;
  }
  try {
    const pending = awaitsConfirmation(data.session, data.members, input.toMemberId) || undefined;
    const payment = { id: localId("payment"), householdId: data.session.householdId, ...input, pending, createdAt: new Date().toISOString() };
    const debtPayments = [payment, ...data.debtPayments];
    saveLocalDebtPayments(data.session, debtPayments);
    household.updateOpen({ members: data.members, expenses: data.expenses, debtPayments });
    return { saved: true };
  } catch (error) {
    return { saved: false, error, attempt };
  }
}

export async function confirmPayment(household: Household, data: OpenData, paymentId: string) {
  const debtPayments = data.debtPayments.map((payment) => payment.id === paymentId ? { ...payment, pending: undefined } : payment);
  try {
    if (household.remote) await answerRemoteDebtPayment(data.session, paymentId, true);
    else saveLocalDebtPayments(data.session, debtPayments);
    household.updateOpen({ members: data.members, expenses: data.expenses, debtPayments });
  } finally {
    if (household.remote) household.refreshAfterWrite();
  }
}

/** A rejection removes the payment too, but only its recipient can do it, and only while it is pending. */
export async function deleteRecord(household: Household, data: OpenData, { kind, record }: OpenRecord) {
  if (household.remote) {
    try {
      if (kind === "expense") await deleteRemoteExpense(data.session, record.id);
      else if (kind === "rejection") await answerRemoteDebtPayment(data.session, record.id, false);
      else await deleteRemoteDebtPayment(data.session, record.id);
    } finally {
      household.refreshAfterWrite();
    }
    return;
  }
  const expenses = kind === "expense" ? data.expenses.filter((expense) => expense.id !== record.id) : data.expenses;
  const debtPayments = kind !== "expense" ? data.debtPayments.filter((payment) => payment.id !== record.id) : data.debtPayments;
  if (kind === "expense") saveLocalExpenses(data.session, expenses);
  else saveLocalDebtPayments(data.session, debtPayments);
  household.updateOpen({ members: data.members, expenses, debtPayments });
}
