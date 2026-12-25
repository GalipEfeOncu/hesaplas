import { describe, expect, it, vi } from "vitest";
import type { Member } from "../../features/household/types";
import type { RecurringExpense } from "../../features/recurring/data-service";
import { customExpenseShares } from "./expense-draft";
import { draftFromTemplate, formerMembers, inputFromTemplate } from "./recurring-draft";

vi.mock("@/features/household/calculations", () => import("../../features/household/calculations"));
vi.mock("@/features/household/expense-shares", () => import("../../features/household/expense-shares"));
vi.mock("@/features/household/local-date", () => import("../../features/household/local-date"));

const member = (id: string, active = true): Member =>
  ({ id, householdId: "home", name: id.toUpperCase(), role: "member", active, joinedAt: "2026-09-01" });
const members = [member("a"), member("b"), member("c")];
const rent: RecurringExpense = {
  id: "rent", dayOfMonth: 1, payerId: "a", amountCents: 100000, description: "Kira", category: "Ev", status: "active",
  participants: [{ memberId: "c", fixedShareCents: null }, { memberId: "a", fixedShareCents: 50000 }, { memberId: "b", fixedShareCents: null }],
};

describe("recurring expense drafts", () => {
  it("keeps hand-set shares and divides the rest when the amount changes for one month", () => {
    const draft = draftFromTemplate(rent, members, "2026-12-01");
    expect(draft).toMatchObject({ splitMode: "custom", date: "2026-12-01", payer: "a", participants: ["a", "b", "c"] });
    const { shares } = customExpenseShares(120001, draft.participants, draft.manualShares);
    expect([...shares!]).toEqual([["a", 50000], ["b", 35001], ["c", 35000]]);
  });

  it("opens an equal split without fixed shares", () => {
    const equal = { ...rent, participants: rent.participants.map((share) => ({ ...share, fixedShareCents: null })) };
    expect(draftFromTemplate(equal, members, "2026-12-01")).toMatchObject({ splitMode: "equal", manualShares: {} });
    expect(inputFromTemplate(equal, members, false)).toMatchObject({ active: false, fixedMemberIds: [] });
  });

  it("sends the same shares back when a template is paused", () => {
    expect(inputFromTemplate(rent, members, false)).toMatchObject({
      amountCents: 100000, fixedMemberIds: ["a"],
      participantShares: [{ memberId: "a", amountCents: 50000 }, { memberId: "b", amountCents: 25000 }, { memberId: "c", amountCents: 25000 }],
    });
  });

  it("names the payer and participants who have left", () => {
    expect(formerMembers(rent, members)).toEqual([]);
    expect(formerMembers(rent, [member("a", false), member("b"), member("c", false), member("d", false)])).toEqual(["A", "C"]);
  });
});
