import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { readAllByIds, readAllPages } from "@/lib/supabase/pagination";
import { requireCompleteExpenseShares } from "./expense-shares";
import type { LocalSession } from "./local-store";
import type { MonthSummary } from "./month-summary";
import type { Balance, DebtPayment, Expense, ExpenseShare, Member, SettlementRun, Transfer } from "./types";

type HouseholdRpcResult = {
  household_id: string;
  household_name: string;
  member_id: string;
  role: "owner" | "member";
};

type RemoteMember = {
  id: string;
  household_id: string;
  user_id: string;
  name: string;
  role: "owner" | "member";
  active: boolean;
  joined_at: string;
  payment_details?: { iban: string } | null;
};

type RemoteMembership = RemoteMember & {
  household: { name: string; payment_confirmation: boolean } | Array<{ name: string; payment_confirmation: boolean }> | null;
};

type RemoteExpense = {
  id: string;
  household_id: string;
  payer_member_id: string;
  amount_cents: number;
  description: string;
  category: string;
  expense_date: string;
  settlement_run_id: string | null;
  created_at: string;
  updated_at: string;
};

type RemoteParticipant = { member_id: string; share_cents: number | string };
type RemoteExpenseParticipant = RemoteParticipant & { expense_id: string };

type RemoteExpenseWithParticipants = RemoteExpense & {
  expense_participants: RemoteParticipant[];
  last_participant: Pick<RemoteParticipant, "member_id">[];
};

type RemoteMonthSummary = {
  total_cents: number;
  previous_total_cents: number;
  expense_count: number;
  categories: { category: string; total_cents: number }[];
  members: { member_id: string; name: string; active: boolean; paid_cents: number; share_cents: number }[];
  months: string[];
};

export class HouseholdMembershipNotFoundError extends Error {
  constructor() {
    super("Bu hesapla açılmış bir ev üyeliği bulunamadı.");
    this.name = "HouseholdMembershipNotFoundError";
  }
}

export type HouseholdAuditAction = "insert" | "update" | "delete";

export type HouseholdAuditEntry = {
  id: number;
  occurred_at: string;
  actor_name: string;
  action: HouseholdAuditAction;
  entity: string;
  entity_label: string | null;
  before_values: Record<string, unknown> | null;
  after_values: Record<string, unknown> | null;
  member_names: Record<string, string>;
};

const AUDIT_PAGE_SIZE = 25;

type RemoteDebtPayment = {
  id: string;
  household_id: string;
  from_member_id: string;
  to_member_id: string;
  amount_cents: number;
  paid_at: string;
  description: string;
  status: "pending" | "confirmed";
  settlement_run_id: string | null;
  created_at: string;
};

export type ExpenseInput = {
  payerId: string;
  amountCents: number;
  description: string;
  category: string;
  expenseDate: string;
  participantIds: string[];
  participantShares: ExpenseShare[];
};

function toMember(member: RemoteMember): Member {
  return {
    id: member.id,
    householdId: member.household_id,
    name: member.name,
    role: member.role,
    active: member.active,
    joinedAt: member.joined_at,
    iban: member.payment_details?.iban,
  };
}

function toExpense(expense: RemoteExpense, expenseParticipants: RemoteParticipant[]): Expense {
  const shares = requireCompleteExpenseShares(expense.id, expense.amount_cents, expenseParticipants.map((participant) => participant.share_cents));
  return {
    id: expense.id,
    householdId: expense.household_id,
    payerId: expense.payer_member_id,
    amountCents: expense.amount_cents,
    description: expense.description,
    category: expense.category,
    expenseDate: expense.expense_date,
    participantIds: expenseParticipants.map((participant) => participant.member_id),
    participantShares: expenseParticipants.map((participant, index) => ({ memberId: participant.member_id, amountCents: shares[index] })),
    settlementRunId: expense.settlement_run_id ?? undefined,
    createdAt: expense.created_at,
    updatedAt: expense.updated_at,
  };
}

function toDebtPayment(payment: RemoteDebtPayment): DebtPayment {
  return {
    id: payment.id,
    householdId: payment.household_id,
    fromMemberId: payment.from_member_id,
    toMemberId: payment.to_member_id,
    amountCents: payment.amount_cents,
    paidAt: payment.paid_at,
    note: payment.description,
    pending: payment.status === "pending" || undefined,
    settlementRunId: payment.settlement_run_id ?? undefined,
    createdAt: payment.created_at,
  };
}

function toRpcResult(value: unknown): HouseholdRpcResult {
  if (!value || typeof value !== "object") throw new Error("Supabase household response is invalid.");
  const result = value as Record<string, unknown>;
  if (typeof result.household_id !== "string" || typeof result.member_id !== "string") {
    throw new Error("Supabase household response is incomplete.");
  }
  return {
    household_id: result.household_id,
    household_name: typeof result.household_name === "string" ? result.household_name : "Ev hesabı",
    member_id: result.member_id,
    role: result.role === "owner" ? "owner" : "member",
  };
}

function sessionFromRpc(result: HouseholdRpcResult, memberName: string): LocalSession {
  return {
    householdId: result.household_id,
    householdName: result.household_name,
    memberId: result.member_id,
    memberName,
    role: result.role,
  };
}

/** For setting up or joining a home, where a lost session has to lead back to signing in. The database checks other writes itself. */
export async function getGoogleClient() {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error("Ev hesabına erişmek için Google ile giriş yapmalısın.");
  const providers = user.app_metadata.providers;
  const hasGoogleIdentity = Array.isArray(providers) && providers.includes("google");
  if (!hasGoogleIdentity) {
    throw new Error("Bu işlem için Google hesabıyla giriş yapmalısın.");
  }
  return supabase;
}

export async function loadRemoteHouseholdSession(
  userId: string,
  preferredHouseholdId: string | null,
): Promise<LocalSession> {
  // The browser's user ID selects the membership; PostgREST authorizes it with the session and RLS.
  const supabase = createClient();
  let query = supabase
    .from("members")
    .select("id, household_id, user_id, name, role, active, joined_at, household:households(name, payment_confirmation)")
    .eq("user_id", userId)
    .eq("active", true);
  if (preferredHouseholdId) query = query.eq("household_id", preferredHouseholdId);

  const { data, error } = await query
    .order("joined_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new HouseholdMembershipNotFoundError();

  const membership = data as unknown as RemoteMembership;
  const household = Array.isArray(membership.household) ? membership.household[0] : membership.household;
  return {
    householdId: membership.household_id,
    householdName: household?.name ?? "Ev hesabı",
    memberId: membership.id,
    memberName: membership.name,
    role: membership.role,
    paymentConfirmation: household?.payment_confirmation,
  };
}

export async function createRemoteHousehold(householdName: string, memberName: string) {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured.");
  const supabase = await getGoogleClient();
  const { data, error } = await supabase.rpc("create_household", {
    household_name: householdName,
    member_name: memberName,
  });
  if (error) throw error;
  return sessionFromRpc(toRpcResult(data), memberName);
}

export async function loadRemoteMembers(session: LocalSession, supabase = createClient()) {
  const rows = await readAllPages<RemoteMember>((from, to) => supabase.from("members")
    .select("id, household_id, user_id, name, role, active, joined_at, payment_details:member_payment_details(iban)", { count: "exact" }).eq("household_id", session.householdId)
    .order("joined_at").order("id").range(from, to).returns<RemoteMember[]>());
  return rows.map(toMember);
}

export async function loadHouseholdAuditPage(
  householdId: string,
  action: HouseholdAuditAction | "",
  beforeId?: number,
  signal?: AbortSignal,
) {
  let query = createClient().from("household_audit_log")
    .select("id, occurred_at, actor_name, action, entity, entity_label, before_values, after_values, member_names")
    .eq("household_id", householdId)
    .order("id", { ascending: false })
    .limit(AUDIT_PAGE_SIZE + 1);
  if (action) query = query.eq("action", action);
  if (beforeId !== undefined) query = query.lt("id", beforeId);
  if (signal) query = query.abortSignal(signal);

  const { data, error } = await query.returns<HouseholdAuditEntry[]>();
  if (error) throw error;
  return { entries: data.slice(0, AUDIT_PAGE_SIZE), hasMore: data.length > AUDIT_PAGE_SIZE };
}

async function loadRemoteExpenses(session: LocalSession, settled: boolean, supabase: ReturnType<typeof createClient>) {
  const expenses = await readAllPages<RemoteExpenseWithParticipants>((from, to) => {
    const query = supabase.from("expenses")
      .select(
        `id, household_id, payer_member_id, amount_cents, description, category, expense_date,
        settlement_run_id, created_at, updated_at, expense_participants(member_id, share_cents),
        last_participant:expense_participants(member_id)`,
        { count: "exact" },
      )
      .eq("household_id", session.householdId)
      .order("member_id", { referencedTable: "expense_participants" })
      .order("member_id", { referencedTable: "last_participant", ascending: false })
      .limit(1, { referencedTable: "last_participant" })
      .order("expense_date", { ascending: false }).order("id").range(from, to);
    return settled ? query.not("settlement_run_id", "is", null) : query.is("settlement_run_id", null);
  });
  // The amount check alone cannot detect a missing zero-cent share at the embedded row limit.
  const truncatedExpenseIds = expenses
    .filter((expense) => expense.expense_participants.at(-1)?.member_id !== expense.last_participant[0]?.member_id)
    .map((expense) => expense.id);
  const participants = await readAllByIds<RemoteExpenseParticipant>(truncatedExpenseIds, (ids, from, to) =>
    supabase.from("expense_participants").select("expense_id, member_id, share_cents", { count: "exact" })
      .in("expense_id", ids).order("expense_id").order("member_id").range(from, to));
  const participantsByExpense = new Map<string, RemoteParticipant[]>(truncatedExpenseIds.map((id) => [id, []]));
  for (const participant of participants) {
    const shares = participantsByExpense.get(participant.expense_id) ?? [];
    shares.push(participant);
    participantsByExpense.set(participant.expense_id, shares);
  }

  return expenses.map((expense) => toExpense(expense, participantsByExpense.get(expense.id) ?? expense.expense_participants));
}

async function loadRemoteDebtPayments(session: LocalSession, settled: boolean, supabase: ReturnType<typeof createClient>) {
  const payments = await readAllPages<RemoteDebtPayment>((from, to) => {
    const query = supabase.from("debt_payments")
      .select("id, household_id, from_member_id, to_member_id, amount_cents, paid_at, description, status, settlement_run_id, created_at", { count: "exact" })
      .eq("household_id", session.householdId)
      .order("paid_at", { ascending: false }).order("id").range(from, to);
    return settled ? query.not("settlement_run_id", "is", null) : query.is("settlement_run_id", null);
  });
  return payments.map(toDebtPayment);
}

export async function loadRemoteOpenLedger(session: LocalSession, supabase = createClient()) {
  const [expenses, debtPayments] = await Promise.all([
    loadRemoteExpenses(session, false, supabase),
    loadRemoteDebtPayments(session, false, supabase),
  ]);
  return { expenses, debtPayments };
}

export async function loadRemoteActivityHistory(session: LocalSession) {
  const supabase = createClient();
  const activity = Promise.all([
    loadRemoteExpenses(session, true, supabase),
    loadRemoteDebtPayments(session, true, supabase),
  ]);
  const [[expenses, payments], runs] = await Promise.all([
    activity,
    loadSettlementRuns(session, supabase, activity),
  ]);
  return { expenses, payments, runs };
}

/** `month` is YYYY-MM. */
export async function loadRemoteMonthSummary(session: LocalSession, month: string): Promise<MonthSummary> {
  const { data, error } = await createClient().rpc("household_month_summary", { p_household_id: session.householdId, p_month: `${month}-01` });
  if (error) throw error;
  const row = data as RemoteMonthSummary;
  return {
    totalCents: row.total_cents,
    previousTotalCents: row.previous_total_cents,
    expenseCount: row.expense_count,
    categories: row.categories.map(({ category, total_cents }) => ({ category, totalCents: total_cents })),
    members: row.members.map(({ member_id, name, active, paid_cents, share_cents }) =>
      ({ memberId: member_id, name, active, paidCents: paid_cents, shareCents: share_cents })),
    months: row.months,
  };
}

export async function createRemoteDebtPayment(
  session: LocalSession,
  /** Keep the same ID when a failed save is retried, so the payment is recorded once. */
  id: string,
  input: { fromMemberId: string; toMemberId: string; amountCents: number; paidAt: string; note: string },
) {
  const supabase = createClient();
  const { error } = await supabase.rpc("record_debt_payment_atomic", {
    p_id: id,
    p_household_id: session.householdId,
    p_from_member_id: input.fromMemberId,
    p_to_member_id: input.toMemberId,
    p_amount_cents: input.amountCents,
    p_paid_at: input.paidAt,
    p_description: input.note,
  });
  if (error) throw error;
}

export async function deleteRemoteDebtPayment(session: LocalSession, paymentId: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc("delete_debt_payment_atomic", {
    p_household_id: session.householdId,
    p_payment_id: paymentId,
  });
  if (error) throw error;
}

/** Only the recipient of a pending payment can answer it. Rejecting removes the payment. */
export async function answerRemoteDebtPayment(session: LocalSession, paymentId: string, received: boolean) {
  const supabase = createClient();
  const { error } = await supabase.rpc(received ? "confirm_debt_payment" : "reject_debt_payment", {
    p_household_id: session.householdId,
    p_payment_id: paymentId,
  });
  if (error) throw error;
}

/** Keep the same ID when a failed save is retried, so the expense is recorded once. */
export async function createRemoteExpense(session: LocalSession, id: string, input: ExpenseInput) {
  const supabase = createClient();
  const { error } = await supabase.rpc("create_expense_with_shares_atomic", {
    p_id: id,
    p_household_id: session.householdId,
    p_payer_member_id: input.payerId,
    p_amount_cents: input.amountCents,
    p_description: input.description,
    p_category: input.category,
    p_expense_date: input.expenseDate,
    p_participant_shares: input.participantShares.map((share) => ({ member_id: share.memberId, share_cents: share.amountCents })),
  });
  if (error) throw error;
}

/** `seenUpdatedAt` is the version the person edited. The save is refused if a housemate changed the expense since. */
export async function updateRemoteExpense(session: LocalSession, expenseId: string, input: ExpenseInput, seenUpdatedAt?: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc("update_expense_with_shares_atomic", {
    p_household_id: session.householdId,
    p_expense_id: expenseId,
    p_payer_member_id: input.payerId,
    p_amount_cents: input.amountCents,
    p_description: input.description,
    p_category: input.category,
    p_expense_date: input.expenseDate,
    p_participant_shares: input.participantShares.map((share) => ({ member_id: share.memberId, share_cents: share.amountCents })),
    ...(seenUpdatedAt && { p_seen_updated_at: seenUpdatedAt }),
  });
  if (error) throw error;
}

export async function deleteRemoteExpense(session: LocalSession, expenseId: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc("delete_expense_atomic", {
    p_household_id: session.householdId,
    p_expense_id: expenseId,
  });
  if (error) throw error;
}

type SettledActivityRef = { id: string; settlementRunId?: string };

async function loadSettledActivityRefs(
  table: "expenses" | "debt_payments",
  runIds: string[],
  supabase: ReturnType<typeof createClient>,
): Promise<SettledActivityRef[]> {
  const rows = await readAllByIds<{ id: string; settlement_run_id: string }>(runIds, (ids, from, to) =>
    supabase.from(table).select("id, settlement_run_id", { count: "exact" })
      .in("settlement_run_id", ids).order("settlement_run_id").order("id").range(from, to));
  return rows.map((row) => ({ id: row.id, settlementRunId: row.settlement_run_id }));
}

async function loadSettlementRuns(
  session: LocalSession,
  supabase: ReturnType<typeof createClient>,
  activity?: Promise<[Expense[], DebtPayment[]]>,
) {
  const runRows = await readAllPages<{ id: string; household_id: string; created_at: string }>((from, to) =>
    supabase.from("settlement_runs").select("id, household_id, created_at", { count: "exact" })
      .eq("household_id", session.householdId).order("created_at", { ascending: false }).order("id").range(from, to));
  if (runRows.length === 0) return [];

  const runIds = runRows.map((run) => run.id);
  const [settlementRows, [settledExpenseRows, settledPaymentRows]] = await Promise.all([
    readAllByIds<{ settlement_run_id: string; from_member_id: string; to_member_id: string; amount_cents: number }>(runIds, (ids, from, to) =>
      supabase.from("settlements").select("settlement_run_id, from_member_id, to_member_id, amount_cents", { count: "exact" })
        .in("settlement_run_id", ids).order("settlement_run_id").order("id").range(from, to)),
    activity ?? Promise.all([
      loadSettledActivityRefs("expenses", runIds, supabase),
      loadSettledActivityRefs("debt_payments", runIds, supabase),
    ]),
  ]);
  return runRows.map((run) => ({
    id: run.id,
    householdId: run.household_id,
    createdAt: run.created_at,
    expenseIds: settledExpenseRows.filter((expense) => expense.settlementRunId === run.id).map((expense) => expense.id).sort(),
    paymentIds: settledPaymentRows.filter((payment) => payment.settlementRunId === run.id).map((payment) => payment.id).sort(),
    transfers: settlementRows.filter((settlement) => settlement.settlement_run_id === run.id).map((settlement): Transfer => ({ fromMemberId: settlement.from_member_id, toMemberId: settlement.to_member_id, amountCents: settlement.amount_cents })),
  } satisfies SettlementRun));
}

export async function loadRemoteSettlementRuns(session: LocalSession, supabase = createClient()) {
  return loadSettlementRuns(session, supabase);
}

/** Refused if the balances are no longer the ones the person saw. */
export async function closeRemoteSettlement(session: LocalSession, expenseIds: string[], balances: Balance[]) {
  const supabase = createClient();
  const { data: runId, error } = await supabase.rpc("close_settlement_atomic", {
    p_household_id: session.householdId,
    p_expense_ids: expenseIds,
    p_seen_balances: balances.filter((balance) => balance.amountCents !== 0)
      .map((balance) => ({ member_id: balance.memberId, amount_cents: balance.amountCents })),
  });
  if (error) throw error;
  if (typeof runId !== "string") throw new Error("Kapatılan dönem numarası alınamadı.");
  return runId;
}
