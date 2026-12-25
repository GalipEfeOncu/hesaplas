import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRemoteExpense, updateRemoteExpense } from "@/features/household/data-service";
import { confirmRecurringExpense, deleteRecurringExpense, saveRecurringExpense } from "@/features/recurring/data-service";
import type { ExpenseDraft } from "./expense-draft";
import type { OpenData, SaveResult } from "./household-writes";
import { istanbulToday, saveNewExpense } from "./new-expense";

vi.mock("@/features/household/data-service", () => ({
  answerRemoteDebtPayment: vi.fn(), createRemoteDebtPayment: vi.fn(), createRemoteExpense: vi.fn(), deleteRemoteDebtPayment: vi.fn(), deleteRemoteExpense: vi.fn(), updateRemoteExpense: vi.fn(),
}));
vi.mock("@/features/recurring/data-service", () => ({ confirmRecurringExpense: vi.fn(), deleteRecurringExpense: vi.fn(), saveRecurringExpense: vi.fn() }));
vi.mock("@/features/household/calculations", () => import("../../features/household/calculations"));
vi.mock("@/features/household/expense-shares", () => import("../../features/household/expense-shares"));
vi.mock("@/features/household/local-date", () => import("../../features/household/local-date"));
vi.mock("@/features/household/local-store", () => ({ saveLocalDebtPayments: vi.fn(), saveLocalExpenses: vi.fn() }));

const data: OpenData = {
  session: { householdId: "home", householdName: "Ev", memberId: "a", memberName: "A", role: "owner" }, members: [], expenses: [], debtPayments: [],
};
const household = { remote: true, refreshAfterWrite: vi.fn(), updateOpen: vi.fn(), refreshRecurring: vi.fn() };
const input = (expenseDate: string, amountCents = 5000) => ({
  payerId: "a", amountCents, description: "Kira", category: "Ev", expenseDate,
  participantIds: ["a"], participantShares: [{ memberId: "a", amountCents }],
});
const draft = (changes: Partial<ExpenseDraft> = {}): ExpenseDraft => ({
  amount: "50", description: "Kira", category: "Ev", date: "", payer: "a", participants: ["a"],
  splitMode: "equal", manualShares: {}, repeat: true, attempt: null, ...changes,
});
const connectionLost = { message: "TypeError: Failed to fetch", code: "" };

function failedAttempt(result: SaveResult) {
  if (result.saved || !result.attempt) throw new Error("Expected a failed save with an attempt.");
  return result.attempt;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date("2026-12-26T12:00:00Z") });
});

describe("saveNewExpense", () => {
  it("saves an ordinary expense without a template", async () => {
    expect(await saveNewExpense(household, data, input("2026-12-26"), draft({ repeat: false }))).toEqual({ saved: true });
    expect(createRemoteExpense).toHaveBeenCalledOnce();
    expect(saveRecurringExpense).not.toHaveBeenCalled();
    expect(deleteRecurringExpense).not.toHaveBeenCalled();
  });

  it("answers this month with an expense of today, so it is not asked for again", async () => {
    expect(await saveNewExpense(household, data, input("2026-12-26"), draft({ splitMode: "custom", manualShares: { a: "50" } }))).toEqual({ saved: true });
    const id = vi.mocked(saveRecurringExpense).mock.calls[0][1];
    expect(saveRecurringExpense).toHaveBeenCalledWith("home", id, expect.objectContaining({ dayOfMonth: 26, fixedMemberIds: ["a"], active: true }));
    expect(confirmRecurringExpense).toHaveBeenCalledWith("home", { template: { id }, period: "2026-12-01" }, id, input("2026-12-26"));
    expect(createRemoteExpense).not.toHaveBeenCalled();
    expect(household.refreshRecurring).toHaveBeenCalledOnce();
  });

  it("adds an earlier expense as it is, because its month is never due", async () => {
    await saveNewExpense(household, data, input("2026-12-05"), draft());
    expect(vi.mocked(saveRecurringExpense).mock.calls[0][2].dayOfMonth).toBe(5);
    expect(createRemoteExpense).toHaveBeenCalledOnce();
    expect(confirmRecurringExpense).not.toHaveBeenCalled();
  });

  it("does not add the expense when the template was refused", async () => {
    vi.mocked(saveRecurringExpense).mockRejectedValueOnce({ message: "x", code: "P0001" });
    expect(await saveNewExpense(household, data, input("2026-12-05"), draft())).toMatchObject({ saved: false });
    expect(createRemoteExpense).not.toHaveBeenCalled();
  });

  it("retries with the same template and expense", async () => {
    vi.mocked(confirmRecurringExpense).mockRejectedValueOnce(connectionLost);
    const attempt = failedAttempt(await saveNewExpense(household, data, input("2026-12-26"), draft()));
    expect(await saveNewExpense(household, data, input("2026-12-26", 7000), draft({ attempt }))).toEqual({ saved: true });
    expect(new Set(vi.mocked(saveRecurringExpense).mock.calls.map((call) => call[1]))).toEqual(new Set([attempt.id]));
    expect(vi.mocked(confirmRecurringExpense).mock.calls.map((call) => call[2])).toEqual([attempt.id, attempt.id]);
    expect(updateRemoteExpense).toHaveBeenCalledWith(data.session, attempt.id, input("2026-12-26", 7000));
  });

  it.each([null, { message: "Recurring expense not found", code: "P0001" }])("takes the template back when a retry no longer repeats", async (missing) => {
    vi.mocked(createRemoteExpense).mockRejectedValueOnce(connectionLost);
    if (missing) vi.mocked(deleteRecurringExpense).mockRejectedValueOnce(missing);
    const attempt = failedAttempt(await saveNewExpense(household, data, input("2026-12-05"), draft()));
    expect(await saveNewExpense(household, data, input("2026-12-05"), draft({ repeat: false, attempt }))).toEqual({ saved: true });
    expect(deleteRecurringExpense).toHaveBeenCalledWith("home", attempt.id);
    expect(saveRecurringExpense).toHaveBeenCalledOnce();
    expect(createRemoteExpense).toHaveBeenCalledTimes(2);
  });
});

it("uses the day in Istanbul", () => {
  expect(istanbulToday(new Date("2026-12-31T21:30:00Z"))).toBe("2027-01-01");
});
