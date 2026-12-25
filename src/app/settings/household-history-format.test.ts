import { describe, expect, it, vi } from "vitest";
import type { HouseholdAuditEntry } from "@/features/household/data-service";
import { auditFields, displayText, entryLabel, entryTitle, fieldLabel } from "./household-history-format";

vi.mock("@/features/household/calculations", () => import("../../features/household/calculations"));

const ECE = "11111111-1111-4111-8111-111111111111";
const CAN = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "33333333-3333-4333-8333-333333333333";
const RAW_ID = /[a-f0-9]{8}-[a-f0-9]{4}-/;

function entry(values: Partial<HouseholdAuditEntry>): HouseholdAuditEntry {
  return {
    id: 1, occurred_at: "2026-12-20T10:00:00Z", actor_name: "Ece", action: "update", entity: "members",
    entity_label: null, before_values: null, after_values: null, member_names: { [ECE]: "Ece", [CAN]: "Can" }, ...values,
  };
}

function visibleText(item: HouseholdAuditEntry) {
  return auditFields(item).map((field) =>
    [item.before_values, item.after_values].map((values) => values && displayText(field, values[field], item)).join(" ")).join("\n");
}

describe("household history text", () => {
  it("describes a deleted payment without raw IDs", () => {
    const item = entry({ entity: "debt_payments", action: "delete", before_values: {
      id: ACCOUNT, household_id: ACCOUNT, created_by_user_id: ACCOUNT, from_member_id: CAN, to_member_id: ECE,
      amount_cents: 12550, paid_at: "2026-12-19", description: "", settlement_run_id: null,
    } });
    expect(entryTitle(item)).toBe("Borç ödemesi silindi");
    expect(auditFields(item)).toEqual(["amount_cents", "paid_at", "from_member_id", "to_member_id"]);
    expect(visibleText(item)).toContain("Can");
    expect(visibleText(item)).toContain("125,50");
    expect(visibleText(item)).not.toMatch(RAW_ID);
  });

  it("describes a deleted cleaning record", () => {
    const item = entry({ entity: "cleaning_logs", action: "delete", before_values: {
      id: ACCOUNT, area_name: "Mutfak", cleaner_name: "Can", cleaned_on: "2026-12-19", recorded_by_name: null,
    } });
    expect(entryTitle(item)).toBe("Temizlik kaydı silindi");
    expect(entryLabel(item)).toBe("Mutfak");
    expect(visibleText(item)).toContain("19 Ara 2026");
    expect(auditFields(item)).toEqual(["area_name", "cleaner_name", "cleaned_on"]);
  });

  it("names the linked people of a deleted cleaning record", () => {
    const item = entry({ entity: "cleaning_logs", action: "delete", entity_label: "Mutfak", before_values: {
      id: ACCOUNT, area_name: "Mutfak", cleaner_member_id: CAN, recorded_by_member_id: ECE, cleaned_on: "2026-12-19",
    } });
    expect(auditFields(item).map((field) => [fieldLabel(item, field), displayText(field, item.before_values?.[field], item)])).toEqual([
      ["Alan", "Mutfak"], ["Temizleyen", "Can"], ["Temizlik tarihi", "19 Ara 2026"], ["Kaydeden", "Ece"],
    ]);
  });

  it.each([
    ["Üyelik sona erdi", { active: true }, { active: false }],
    ["Üye eve yeniden katıldı", { active: false }, { active: true }],
    ["Yeni ev sahibi oldu", { role: "member" }, { role: "owner" }],
    ["Ev sahipliğini devretti", { role: "owner" }, { role: "member" }],
    ["Üye adı değiştirildi", { name: "Ece" }, { name: "Ece K." }],
    ["Üyenin hesabı silindi", { name: "Ece", user_id: ACCOUNT }, { name: "Ayrılan üye", user_id: null }],
  ])("titles a membership change: %s", (title, before_values, after_values) => {
    const item = entry({ before_values, after_values });
    expect(entryTitle(item)).toBe(title);
    expect(visibleText(item)).not.toMatch(RAW_ID);
  });

  it("hides the account IDs in an ownership change and names a household rename", () => {
    const transfer = entry({ entity: "households", before_values: { owner_user_id: ACCOUNT }, after_values: { owner_user_id: ECE } });
    expect(entryTitle(transfer)).toBe("Ev sahipliği devredildi");
    expect(auditFields(transfer)).toEqual([]);
    expect(entryTitle(entry({ entity: "households", before_values: { name: "Ev" }, after_values: { name: "Yeni ev" } })))
      .toBe("Ev adı değiştirildi");
  });

  it("tells the steps of a payment that needed confirmation", () => {
    const payment = { from_member_id: CAN, to_member_id: ECE, amount_cents: 100, confirmed_at: null };
    const pending = entry({ entity: "debt_payments", action: "insert", after_values: { ...payment, status: "pending" } });
    expect(entryTitle(pending)).toBe("Borç ödemesi eklendi");
    expect(visibleText(pending)).toContain("Bekliyor");
    const confirmed = entry({ entity: "debt_payments", before_values: { status: "pending" }, after_values: { status: "confirmed" } });
    expect(entryTitle(confirmed)).toBe("Ödeme onaylandı");
    expect(entryTitle(entry({ entity: "debt_payments", action: "delete", before_values: { ...payment, status: "pending" } })))
      .toBe("Onay bekleyen ödeme kaldırıldı");
    expect(entryTitle(entry({ entity: "households", before_values: { payment_confirmation: false }, after_values: { payment_confirmation: true } })))
      .toBe("Ödeme onayı açıldı");
  });

  it("does not mention confirmation in households that never used it", () => {
    expect(auditFields(entry({ entity: "debt_payments", action: "insert", after_values: { amount_cents: 100, status: "confirmed" } }))).toEqual(["amount_cents"]);
    expect(auditFields(entry({ entity: "households", action: "insert", after_values: { name: "Ev", payment_confirmation: false } }))).toEqual(["name"]);
  });

  it("shows the settlement state instead of the period ID", () => {
    const item = entry({ entity: "expenses", before_values: { settlement_run_id: null }, after_values: { settlement_run_id: ACCOUNT } });
    expect(visibleText(item)).toBe("Açık Kapatıldı");
  });
});
