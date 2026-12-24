import type { RequestCache } from "./request-cache";
import type { DebtPayment, Expense, Member } from "./types";

type Ledger = { expenses: Expense[]; debtPayments: DebtPayment[] };

function isCoveredBy(ledger: Ledger, members: Member[]) {
  const ids = new Set(members.map((member) => member.id));
  return ledger.expenses.every((expense) => ids.has(expense.payerId) && expense.participantIds.every((id) => ids.has(id)))
    && ledger.debtPayments.every((payment) => ids.has(payment.fromMemberId) && ids.has(payment.toMemberId));
}

/**
 * Balances need every person in the ledger. Member rows are never deleted, so a list read
 * after the ledger names all of them. It is cached before the ledger that needs it is returned.
 */
export async function loadConsistentLedger(
  key: string,
  members: RequestCache<Member[]>,
  readLedger: () => Promise<Ledger>,
  readMembers: () => Promise<Member[]>,
  maxAge: number,
): Promise<Ledger> {
  const ledger = await readLedger();
  const known = members.get(key).value ?? await members.load(key, readMembers, maxAge);
  if (!isCoveredBy(ledger, known)) {
    // Drops a pending read as well, because it can predate the new member.
    members.expire(key);
    await members.load(key, readMembers, maxAge);
  }
  return ledger;
}
