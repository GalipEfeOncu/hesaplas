import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerRemoteDebtPayment, createRemoteDebtPayment, createRemoteExpense, deleteRemoteDebtPayment, updateRemoteExpense,
} from "@/features/household/data-service";
import { saveLocalDebtPayments } from "@/features/household/local-store";
import type { LocalSession } from "../../features/household/local-store";
import {
  confirmPayment, createExpenseOnce, createPaymentOnce, deleteRecord, savedEarlier, savePayment, type SaveResult,
} from "./household-writes";

vi.mock("@/features/household/data-service", () => ({
  answerRemoteDebtPayment: vi.fn(), createRemoteDebtPayment: vi.fn(), createRemoteExpense: vi.fn(), deleteRemoteDebtPayment: vi.fn(), deleteRemoteExpense: vi.fn(), updateRemoteExpense: vi.fn(),
}));
vi.mock("@/features/household/calculations", () => import("../../features/household/calculations"));
vi.mock("@/features/household/local-store", () => ({ saveLocalDebtPayments: vi.fn(), saveLocalExpenses: vi.fn() }));

const session: LocalSession = { householdId: "home", householdName: "Ev", memberId: "a", memberName: "A", role: "owner" };
const connectionLost = { message: "TypeError: Failed to fetch", code: "" };
const refused = { message: "Payment exceeds the open debt between these balances", code: "P0001" };
const expense = (amountCents: number) => ({
  payerId: "a", amountCents, description: "Market", category: "Genel", expenseDate: "2026-12-01",
  participantIds: ["a"], participantShares: [{ memberId: "a", amountCents }],
});
const payment = (amountCents: number) => ({ fromMemberId: "b", toMemberId: "a", amountCents, paidAt: "2026-12-01", note: "" });

function failedAttempt(result: SaveResult) {
  if (result.saved || !result.attempt) throw new Error("Expected a failed save with an attempt.");
  return result.attempt;
}

beforeEach(() => { vi.resetAllMocks(); });

describe("createExpenseOnce", () => {
  it("retries unchanged content with the same UUID", async () => {
    vi.mocked(createRemoteExpense).mockRejectedValueOnce(connectionLost);
    const attempt = failedAttempt(await createExpenseOnce(session, expense(5000), null));
    expect(attempt.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(await createExpenseOnce(session, expense(5000), attempt)).toEqual({ saved: true });
    expect(vi.mocked(createRemoteExpense).mock.calls.map((call) => call[1])).toEqual([attempt.id, attempt.id]);
    expect(updateRemoteExpense).not.toHaveBeenCalled();
  });

  it("writes changed content over a save that may have gone through", async () => {
    vi.mocked(createRemoteExpense).mockRejectedValueOnce(connectionLost);
    vi.mocked(updateRemoteExpense).mockRejectedValueOnce(connectionLost);
    const first = failedAttempt(await createExpenseOnce(session, expense(5000), null));
    const second = failedAttempt(await createExpenseOnce(session, expense(7000), first));
    expect(second.id).toBe(first.id);
    // The server may still hold either amount, so the same content needs the update again.
    expect(await createExpenseOnce(session, expense(7000), second)).toEqual({ saved: true });
    expect(vi.mocked(updateRemoteExpense).mock.calls).toEqual([
      [session, first.id, expense(7000)], [session, first.id, expense(7000)],
    ]);
  });

  it("does not treat a refused save as possibly saved", async () => {
    vi.mocked(createRemoteExpense).mockRejectedValueOnce(refused);
    const attempt = failedAttempt(await createExpenseOnce(session, expense(5000), null));
    await createExpenseOnce(session, expense(7000), attempt);
    expect(updateRemoteExpense).not.toHaveBeenCalled();
  });

  it.each([
    ["the API lost the database", { message: "Database connection error", code: "PGRST001" }],
    ["the database was shutting down", { message: "terminating connection", code: "57P01" }],
    ["the sign-in check lost the network", { message: "Failed to fetch", code: undefined }],
  ])("treats a save as uncertain when %s", async (_, error) => {
    vi.mocked(createRemoteExpense).mockRejectedValueOnce(error);
    const attempt = failedAttempt(await createExpenseOnce(session, expense(5000), null));
    await createExpenseOnce(session, expense(7000), attempt);
    expect(updateRemoteExpense).toHaveBeenCalledWith(session, attempt.id, expense(7000));
  });

  it("uses a new ID for every new draft", async () => {
    await createExpenseOnce(session, expense(5000), null);
    await createExpenseOnce(session, expense(5000), null);
    const [first, second] = vi.mocked(createRemoteExpense).mock.calls.map((call) => call[1]);
    expect(first).not.toBe(second);
  });
});

describe("createPaymentOnce", () => {
  it("retries unchanged content with the same ID", async () => {
    vi.mocked(createRemoteDebtPayment).mockRejectedValueOnce(connectionLost);
    const attempt = failedAttempt(await createPaymentOnce(session, payment(5000), null));
    expect(await createPaymentOnce(session, payment(5000), attempt)).toEqual({ saved: true });
    expect(vi.mocked(createRemoteDebtPayment).mock.calls.map((call) => call[1])).toEqual([attempt.id, attempt.id]);
    expect(deleteRemoteDebtPayment).not.toHaveBeenCalled();
  });

  it.each([["was saved", undefined], ["was not saved", { message: "Payment not found or already settled", code: "P0001" }]])(
    "replaces the earlier payment when its content changed and it %s", async (_, deleteError) => {
      vi.mocked(createRemoteDebtPayment).mockRejectedValueOnce(connectionLost);
      const attempt = failedAttempt(await createPaymentOnce(session, payment(5000), null));
      if (deleteError) vi.mocked(deleteRemoteDebtPayment).mockRejectedValueOnce(deleteError);
      expect(await createPaymentOnce(session, payment(7000), attempt)).toEqual({ saved: true });
      expect(deleteRemoteDebtPayment).toHaveBeenCalledWith(session, attempt.id);
      const [, id, input] = vi.mocked(createRemoteDebtPayment).mock.calls[1];
      expect(id).not.toBe(attempt.id);
      expect(input).toEqual(payment(7000));
    },
  );

  it("does not record a second payment while the first is still uncertain", async () => {
    vi.mocked(createRemoteDebtPayment).mockRejectedValueOnce(connectionLost);
    const attempt = failedAttempt(await createPaymentOnce(session, payment(5000), null));
    vi.mocked(deleteRemoteDebtPayment).mockRejectedValueOnce(connectionLost);
    expect(await createPaymentOnce(session, payment(7000), attempt)).toEqual({ saved: false, error: connectionLost, attempt });
    expect(createRemoteDebtPayment).toHaveBeenCalledTimes(1);
  });
});

it("recognizes an earlier attempt in the refreshed records", () => {
  expect(savedEarlier({ id: "one", unconfirmed: [] }, [{ id: "one" }])).toBe(true);
  expect(savedEarlier({ id: "one", unconfirmed: [] }, [{ id: "two" }])).toBe(false);
  expect(savedEarlier(null, [{ id: "one" }])).toBe(false);
});

describe("deleteRecord", () => {
  const record = { id: "p1", householdId: "home", ...payment(5000), createdAt: "2026-12-01T10:00:00Z" };
  const data = { session, members: [], expenses: [], debtPayments: [record, { ...record, id: "p2" }] };

  it("removes only the chosen payment from example data", async () => {
    const household = { remote: false, updateOpen: vi.fn(), refreshAfterWrite: vi.fn() };
    await deleteRecord(household, data, { kind: "payment", record });
    expect(saveLocalDebtPayments).toHaveBeenCalledWith(session, [data.debtPayments[1]]);
    expect(household.updateOpen).toHaveBeenCalledWith({ members: [], expenses: [], debtPayments: [data.debtPayments[1]] });
    expect(deleteRemoteDebtPayment).not.toHaveBeenCalled();
  });

  it("deletes a shared payment on the server and refreshes", async () => {
    const household = { remote: true, updateOpen: vi.fn(), refreshAfterWrite: vi.fn() };
    await deleteRecord(household, data, { kind: "payment", record });
    expect(deleteRemoteDebtPayment).toHaveBeenCalledWith(session, "p1");
    expect(household.refreshAfterWrite).toHaveBeenCalled();
  });
});

describe("payment confirmation", () => {
  const member = (id: string, active = true) =>
    ({ id, householdId: "home", name: id, role: "member" as const, active, joinedAt: "2026-09-01" });
  const pending = { id: "p1", householdId: "home", ...payment(100), pending: true, createdAt: "2026-12-01T10:00:00Z" };
  const household = (remote: boolean) => ({ remote, refreshAfterWrite: vi.fn(), updateOpen: vi.fn() });
  const data = {
    session: { ...session, paymentConfirmation: true }, members: [member("a"), member("b"), member("left", false)], expenses: [], debtPayments: [pending],
  };

  it.each([
    ["waits for another member", "b", true],
    ["counts at once when the recipient enters it", "a", undefined],
    ["counts at once for someone who left", "left", undefined],
  ])("%s", async (_, toMemberId, expected) => {
    await savePayment(household(false), { ...data, debtPayments: [] }, { ...payment(100), toMemberId }, null);
    expect(vi.mocked(saveLocalDebtPayments).mock.calls[0][1][0].pending).toBe(expected);
  });

  it("counts at once while the setting is off", async () => {
    await savePayment(household(false), { ...data, session, debtPayments: [] }, { ...payment(100), toMemberId: "b" }, null);
    expect(vi.mocked(saveLocalDebtPayments).mock.calls[0][1][0].pending).toBeUndefined();
  });

  it("confirms on the server before the balance changes", async () => {
    const refused = household(true);
    vi.mocked(answerRemoteDebtPayment).mockRejectedValueOnce(connectionLost);
    await expect(confirmPayment(refused, data, "p1")).rejects.toBe(connectionLost);
    expect(refused.updateOpen).not.toHaveBeenCalled();
    expect(refused.refreshAfterWrite).toHaveBeenCalledOnce();

    const accepted = household(true);
    await confirmPayment(accepted, data, "p1");
    expect(answerRemoteDebtPayment).toHaveBeenLastCalledWith(data.session, "p1", true);
    expect(accepted.updateOpen.mock.calls[0][0].debtPayments[0].pending).toBeUndefined();
  });

  it("rejects through the recipient's own function", async () => {
    await deleteRecord(household(true), data, { kind: "rejection", record: pending });
    expect(answerRemoteDebtPayment).toHaveBeenCalledWith(data.session, "p1", false);
    expect(deleteRemoteDebtPayment).not.toHaveBeenCalled();
  });
});
