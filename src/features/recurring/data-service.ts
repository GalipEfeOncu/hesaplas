import { createClient } from "@/lib/supabase/client";
import type { ExpenseInput } from "@/features/household/data-service";

/** A share without an amount is automatic. `member_left` means the template waits to be edited. */
export type RecurringExpense = {
  id: string;
  dayOfMonth: number;
  payerId: string;
  amountCents: number;
  description: string;
  category: string;
  status: "active" | "paused" | "member_left";
  participants: { memberId: string; fixedShareCents: number | null }[];
};
/** `period` is the first day of the month. */
export type DueRecurringExpense = { template: RecurringExpense; period: string; dueOn: string };
export type RecurringExpenses = { templates: RecurringExpense[]; due: DueRecurringExpense[] };

type TemplateRow = {
  id: string; day_of_month: number; payer_member_id: string; amount_cents: number; description: string; category: string;
  status: RecurringExpense["status"];
  participants: { member_id: string; fixed_share_cents: number | null }[];
};
type DueRow = { recurring_expense_id: string; period: string; due_on: string };

export async function loadRecurringExpenses(householdId: string): Promise<RecurringExpenses> {
  const supabase = createClient();
  const [templateResult, dueResult] = await Promise.all([
    supabase.from("recurring_expenses")
      .select("id,day_of_month,payer_member_id,amount_cents,description,category,status,participants:recurring_expense_participants(member_id,fixed_share_cents)")
      .eq("household_id", householdId).order("day_of_month").order("id")
      .overrideTypes<TemplateRow[], { merge: false }>(),
    // The database alone decides which months are due.
    supabase.rpc("due_recurring_expenses", { p_household_id: householdId }),
  ]);
  if (templateResult.error) throw templateResult.error;
  if (dueResult.error) throw dueResult.error;

  const templates = templateResult.data.map((row): RecurringExpense => ({
    id: row.id, dayOfMonth: row.day_of_month, payerId: row.payer_member_id, amountCents: row.amount_cents,
    description: row.description, category: row.category, status: row.status,
    participants: row.participants.map((share) => ({ memberId: share.member_id, fixedShareCents: share.fixed_share_cents })),
  }));
  const due = (dueResult.data as DueRow[]).flatMap((row) => {
    const template = templates.find((item) => item.id === row.recurring_expense_id);
    return template ? [{ template, period: row.period, dueOn: row.due_on }] : [];
  });
  return { templates, due };
}

export type RecurringExpenseInput = Omit<ExpenseInput, "expenseDate" | "participantIds"> & {
  dayOfMonth: number;
  fixedMemberIds: string[];
  active: boolean;
};

export async function saveRecurringExpense(householdId: string, id: string, input: RecurringExpenseInput) {
  const { error } = await createClient().rpc("save_recurring_expense", {
    p_id: id,
    p_household_id: householdId,
    p_day_of_month: input.dayOfMonth,
    p_payer_member_id: input.payerId,
    p_amount_cents: input.amountCents,
    p_description: input.description,
    p_category: input.category,
    p_participant_shares: input.participantShares.map((share) => ({
      member_id: share.memberId, share_cents: share.amountCents, fixed: input.fixedMemberIds.includes(share.memberId),
    })),
    p_active: input.active,
  });
  if (error) throw error;
}

export async function deleteRecurringExpense(householdId: string, id: string) {
  const { error } = await createClient().rpc("delete_recurring_expense", { p_household_id: householdId, p_id: id });
  if (error) throw error;
}

/** Repeating this with the same expense ID adds nothing. */
export async function confirmRecurringExpense(householdId: string, { template, period }: { template: Pick<RecurringExpense, "id">; period: string }, expenseId: string, input: ExpenseInput) {
  const { error } = await createClient().rpc("confirm_recurring_expense", {
    p_household_id: householdId,
    p_id: template.id,
    p_period: period,
    p_expense_id: expenseId,
    p_payer_member_id: input.payerId,
    p_amount_cents: input.amountCents,
    p_description: input.description,
    p_category: input.category,
    p_expense_date: input.expenseDate,
    p_participant_shares: input.participantShares.map((share) => ({ member_id: share.memberId, share_cents: share.amountCents })),
  });
  if (error) throw error;
}

export async function skipRecurringExpense(householdId: string, { template, period }: DueRecurringExpense) {
  const { error } = await createClient().rpc("skip_recurring_expense", { p_household_id: householdId, p_id: template.id, p_period: period });
  if (error) throw error;
}
