import { calculateBalances, payableBalances } from "@/features/household/calculations";
import type { LocalSession } from "@/features/household/local-store";
import type { Balance, DebtPayment, Expense, Member } from "@/features/household/types";

export function openAccount(members: Member[], ledger: { expenses: Expense[]; debtPayments: DebtPayment[] }) {
  const expenses = ledger.expenses.filter((expense) => !expense.settlementRunId);
  const payments = ledger.debtPayments.filter((payment) => !payment.settlementRunId && !payment.pending);
  const pendingPayments = ledger.debtPayments.filter((payment) => payment.pending);
  // Open records can still name someone who has left, so every member takes part in the calculation.
  const balances = calculateBalances(members, expenses, payments);
  const unsettled = new Set(balances.filter((balance) => balance.amountCents !== 0).map((balance) => balance.memberId));
  return {
    expenses,
    payments,
    pendingPayments,
    balances,
    payable: payableBalances(balances, pendingPayments),
    totalCents: expenses.reduce((sum, expense) => sum + expense.amountCents, 0),
    members: members.filter((member) => member.active || unsettled.has(member.id)),
  };
}

/** Someone who left cannot answer, so a payment to them counts at once. */
export function awaitsConfirmation(session: LocalSession, members: Member[], recipientId: string) {
  return Boolean(session.paymentConfirmation) && recipientId !== session.memberId
    && members.some((member) => member.id === recipientId && member.active);
}

export function paymentChoices(balances: Balance[], fromId: string, toId: string) {
  const debtors = balances.filter((balance) => balance.amountCents < 0);
  const creditors = balances.filter((balance) => balance.amountCents > 0);
  const from = debtors.find((balance) => balance.memberId === fromId) ?? debtors[0];
  const to = creditors.find((balance) => balance.memberId === toId) ?? creditors[0];
  return {
    debtors,
    creditors,
    fromId: from?.memberId ?? "",
    toId: to?.memberId ?? "",
    maxCents: from && to ? Math.min(-from.amountCents, to.amountCents) : 0,
  };
}
