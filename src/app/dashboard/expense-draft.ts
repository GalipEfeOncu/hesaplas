import { formatAmountInput, formatCurrency, parseAmountToCents, splitAmount } from "@/features/household/calculations";
import { allocateExpenseShares } from "@/features/household/expense-shares";
import { localDateInputValue } from "@/features/household/local-date";
import type { Expense, Member } from "@/features/household/types";
import type { SaveAttempt } from "./household-writes";

export type ExpenseDraft = {
  amount: string;
  description: string;
  category: string;
  date: string;
  payer: string;
  participants: string[];
  splitMode: "equal" | "custom";
  manualShares: Record<string, string>;
  /** Only a new expense can be repeated every month. */
  repeat: boolean;
  attempt: SaveAttempt | null;
  /** Version of the saved expense this draft started from. */
  seenUpdatedAt?: string;
};

function shareError(status: "invalid-share" | "over-total" | "unallocated", amountCents: number, manualShares: string[]) {
  if (status === "invalid-share") return "Geçerli bir kişi payı gir. Payı olmayan kişiye 0 yazabilirsin.";
  const missing = amountCents - manualShares.reduce((sum, share) => sum + (parseAmountToCents(share, true) ?? 0), 0);
  return missing > 0 ? `${formatCurrency(missing)} daha dağıtılmalı.` : `Paylar toplam tutarı ${formatCurrency(-missing)} aşıyor.`;
}

export function newExpenseDraft(members: Member[], payer: string): ExpenseDraft {
  return {
    amount: "", description: "", category: "Genel", date: localDateInputValue(), payer,
    participants: members.filter((member) => member.active).map((member) => member.id),
    splitMode: "equal", manualShares: {}, repeat: false, attempt: null,
  };
}

export function draftFromExpense(expense: Expense): ExpenseDraft {
  // The kuruş that do not divide evenly went to the first people in the form, but the saved shares arrive in another order.
  const shareOf = new Map(expense.participantShares?.map(({ memberId, amountCents }) => [memberId, amountCents]));
  const participants = [...expense.participantIds].sort((a, b) => (shareOf.get(b) ?? 0) - (shareOf.get(a) ?? 0));
  const equalShares = splitAmount(expense.amountCents, participants);
  const wasEqualSplit = !expense.participantShares
    || expense.participantShares.every(({ memberId, amountCents }) => equalShares.get(memberId) === amountCents);
  return {
    amount: formatAmountInput(expense.amountCents), description: expense.description,
    category: expense.category ?? "Genel", date: expense.expenseDate, payer: expense.payerId,
    participants: wasEqualSplit ? participants : expense.participantIds, splitMode: wasEqualSplit ? "equal" : "custom", manualShares: {}, repeat: false, attempt: null,
    seenUpdatedAt: expense.updatedAt,
  };
}

/** Someone who has left keeps the role they already have in the saved expense, but cannot be added to one. */
export function expenseMemberOptions(members: Member[], savedExpense?: Expense) {
  return {
    payers: members.filter((member) => member.active || savedExpense?.payerId === member.id),
    participants: members.filter((member) => member.active || savedExpense?.participantIds.includes(member.id)),
  };
}

export function customExpenseShares(
  amountCents: number | null,
  participantIds: string[],
  manualShares: Record<string, string>,
  savedExpense?: Expense,
): { shares: Map<string, number> | null; saved: boolean; error: string; automaticCents: number | null } {
  if (savedExpense?.participantShares
    && savedExpense.amountCents === amountCents
    && Object.keys(manualShares).length === 0
    && savedExpense.participantShares.length === participantIds.length
    && savedExpense.participantShares.every(({ memberId }) => participantIds.includes(memberId))) {
    const shares = new Map(savedExpense.participantShares.map((share) => [share.memberId, share.amountCents]));
    return { shares, saved: true, error: "", automaticCents: null };
  }
  if (!amountCents || participantIds.length === 0) return { shares: null, saved: false, error: "", automaticCents: null };

  const allocation = allocateExpenseShares(amountCents, participantIds, manualShares);
  if (allocation.status !== "ready") {
    return { shares: null, saved: false, error: shareError(allocation.status, amountCents, participantIds.filter((id) => Object.hasOwn(manualShares, id)).map((id) => manualShares[id])), automaticCents: null };
  }
  const automaticCents = participantIds.reduce((sum, id) =>
    sum + (Object.hasOwn(manualShares, id) ? 0 : allocation.shares.get(id) ?? 0), 0);
  return { shares: allocation.shares, saved: false, error: "", automaticCents };
}
