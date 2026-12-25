import { createRemoteExpense, type ExpenseInput } from "@/features/household/data-service";
import type { useHouseholdData } from "@/features/household/use-household-data";
import { confirmRecurringExpense, deleteRecurringExpense, saveRecurringExpense } from "@/features/recurring/data-service";
import type { ExpenseDraft } from "./expense-draft";
import { createExpenseOnce, saveExpense, type OpenData, type SaveResult } from "./household-writes";
import { fixedShareIds } from "./recurring-draft";

type Household = Pick<ReturnType<typeof useHouseholdData>, "remote" | "refreshAfterWrite" | "updateOpen" | "refreshRecurring">;

/** The database decides which months are due by this day. */
export function istanbulToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

async function removeTemplate(householdId: string, id: string) {
  try {
    await deleteRecurringExpense(householdId, id);
  } catch (error) {
    if (!(error as { message?: string } | null)?.message?.includes("Recurring expense not found")) throw error;
  }
}

/** With `draft.repeat` the expense is saved together with a template that reminds of it every month. */
export async function saveNewExpense(household: Household, data: OpenData, input: ExpenseInput, draft: ExpenseDraft): Promise<SaveResult> {
  if (!draft.repeat && !draft.attempt?.repeats) return saveExpense(household, data, null, input, draft.attempt);

  const { householdId } = data.session;
  // The template has the ID of the expense, so a retry replaces it instead of adding another.
  const result = await createExpenseOnce(data.session, input, draft.attempt, async (session, id, content) => {
    if (!draft.repeat) {
      await removeTemplate(householdId, id);
      return createRemoteExpense(session, id, content);
    }
    await saveRecurringExpense(householdId, id, {
      ...content, dayOfMonth: Number(content.expenseDate.slice(8)), fixedMemberIds: fixedShareIds(draft), active: true,
    });
    // A template saved on its own day is due at once, so this expense has to answer that month.
    if (content.expenseDate === istanbulToday()) {
      return confirmRecurringExpense(householdId, { template: { id }, period: `${content.expenseDate.slice(0, 7)}-01` }, id, content);
    }
    return createRemoteExpense(session, id, content);
  });
  household.refreshAfterWrite();
  await household.refreshRecurring();
  return result.saved || !result.attempt ? result : { ...result, attempt: { ...result.attempt, repeats: true } };
}
