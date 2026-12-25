import type { RecurringExpenses } from "@/features/recurring/data-service";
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
  await coverMembers(key, members, readMembers, maxAge, (known) => isCoveredBy(ledger, known));
  return ledger;
}

/** Someone missing from the member list would drop out of a template, and the others would silently take over the share. */
export async function loadConsistentRecurring(
  key: string,
  members: RequestCache<Member[]>,
  readRecurring: () => Promise<RecurringExpenses>,
  readMembers: () => Promise<Member[]>,
  maxAge: number,
): Promise<RecurringExpenses> {
  const recurring = await readRecurring();
  await coverMembers(key, members, readMembers, maxAge, (known) => {
    const activeById = new Map(known.map((member) => [member.id, member.active]));
    // Only a stopped or paused template can name someone who left.
    return recurring.templates.every(({ status, payerId, participants }) =>
      [payerId, ...participants.map((share) => share.memberId)].every((id) => status === "active" ? activeById.get(id) : activeById.has(id)));
  });
  return recurring;
}

async function coverMembers(
  key: string, members: RequestCache<Member[]>, readMembers: () => Promise<Member[]>, maxAge: number, isCovered: (known: Member[]) => boolean,
) {
  const known = members.get(key).value ?? await members.load(key, readMembers, maxAge);
  if (isCovered(known)) return;
  // Drops a pending read as well, because it can predate the new member.
  members.expire(key);
  await members.load(key, readMembers, maxAge);
}
