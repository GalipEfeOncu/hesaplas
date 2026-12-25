import { formatAmountInput } from "@/features/household/calculations";
import type { Member } from "@/features/household/types";
import type { RecurringExpense, RecurringExpenseInput } from "@/features/recurring/data-service";
import { customExpenseShares, type ExpenseDraft } from "./expense-draft";

/** The names of those who must be replaced before the template can go on. */
export function formerMembers(template: RecurringExpense, members: Member[]) {
  const ids = [template.payerId, ...template.participants.map((share) => share.memberId)];
  return members.filter((member) => !member.active && ids.includes(member.id)).map((member) => member.name);
}

/** Shares set by hand stay fixed; the others follow the amount entered for the month. */
export function draftFromTemplate(template: RecurringExpense, members: Member[], date: string): ExpenseDraft {
  const fixed = template.participants.filter((share) => share.fixedShareCents !== null);
  return {
    amount: formatAmountInput(template.amountCents), description: template.description, category: template.category, date,
    payer: template.payerId,
    participants: members.filter((member) => template.participants.some((share) => share.memberId === member.id)).map((member) => member.id),
    splitMode: fixed.length > 0 ? "custom" : "equal",
    manualShares: Object.fromEntries(fixed.map((share) => [share.memberId, formatAmountInput(share.fixedShareCents!)])),
    repeat: false, attempt: null,
  };
}

export function fixedShareIds(draft: ExpenseDraft) {
  return draft.splitMode === "custom" ? Object.keys(draft.manualShares) : [];
}

/** The template as it is, for pausing and resuming it. */
export function inputFromTemplate(template: RecurringExpense, members: Member[], active: boolean): RecurringExpenseInput {
  const draft = draftFromTemplate(template, members, "");
  const { shares, error } = customExpenseShares(template.amountCents, draft.participants, draft.manualShares);
  if (!shares) throw new Error(error || "Payları düzenleyip yeniden dene.");
  return {
    dayOfMonth: template.dayOfMonth, payerId: template.payerId, amountCents: template.amountCents,
    description: template.description, category: template.category, active,
    participantShares: [...shares].map(([memberId, amountCents]) => ({ memberId, amountCents })),
    fixedMemberIds: fixedShareIds(draft),
  };
}
