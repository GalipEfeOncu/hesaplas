import { describe, expect, it } from "vitest";
import { expenseMessage, notificationMessage, retryDelay } from "./delivery";

describe("Telegram delivery", () => {
  it("distinguishes the recorder from the payer and formats kuruş", () => {
    const text = expenseMessage({ creator: "Ece", payer: "Ada", amount: 12990, description: "Market", category: "Gıda" });
    for (const detail of ["Ece bir harcama ekledi", "Ödeyen: Ada", "129,90", "Market", "Gıda"]) expect(text).toContain(detail);
  });
  it("retries temporary failures before the next minute and respects flood limits", () => {
    expect(retryDelay(1)).toBe(5);
    expect(retryDelay(1, 429, 180)).toBe(180);
    expect(retryDelay(99)).toBe(3600);
    expect(retryDelay(1, 403)).toBe(3600);
  });
  it("shows selected participants even when the recorder is the payer", () => {
    expect(expenseMessage({ creator: "Ece", payer: null, participants: ["Ada", "Can"], amount: 10000, description: "Market", category: "Gıda" }))
      .toContain("Paya dahil olanlar: Ada, Can");
  });

  const market = {
    amount: 12000, description: "Market", category: "Gıda", date: "2026-12-20", payer: "Ada",
    shares: [{ id: "1", name: "Ada", amount: 6000 }, { id: "2", name: "Can", amount: 6000 }],
  };

  it("lists only the changed fields of an edited expense", () => {
    const text = notificationMessage("expense_updated", { ...market, actor: "Ece", previous: { ...market, description: "Pazar", payer: "Can" } });
    expect(text.split("\n")).toEqual([
      "Ece bir harcamayı düzenledi.", "Market · ₺120,00", "Açıklama: Pazar → Market", "Ödeyen: Can → Ada",
    ]);
  });
  it("shows the new shares when only the split changes", () => {
    const shares = [{ id: "1", name: "Ada", amount: 9000 }, { id: "2", name: "Can", amount: 3000 }];
    const text = notificationMessage("expense_updated", { ...market, shares, actor: "Ece", previous: market });
    expect(text.split("\n").slice(2)).toEqual(["Yeni paylar: Ada ₺90,00, Can ₺30,00"]);
  });
  it("describes deleted expenses and payments from their snapshot", () => {
    expect(notificationMessage("expense_deleted", { ...market, actor: "Ece" }).split("\n")).toEqual([
      "Ece bir harcamayı sildi.", "Market · ₺120,00", "Tarih: 20 Ara 2026", "Ödeyen: Ada", "Paya dahil olanlar: Ada, Can",
    ]);
    const payment = { actor: "Ece", amount: 5000, date: "2026-12-21", description: "", from: "Ada", to: "Can" };
    expect(notificationMessage("payment_deleted", payment)).toBe("Ece bir ödeme kaydını sildi.\nAda → Can · ₺50,00\nTarih: 21 Ara 2026");
    expect(notificationMessage("payment_deleted", { ...payment, description: "Elden" })).toContain("Not: Elden");
  });
  it("keeps wording jobs queued in the older format", () => {
    expect(notificationMessage("expenses", { creator: "Ece", payer: null, amount: 100, description: "Eski", category: "Genel" })).toContain("Ece bir harcama ekledi");
    for (const kind of ["expenses", "debt_payments", "settlement_runs"]) expect(notificationMessage(kind, null)).toMatch(/\.$/);
  });
  it("stays within the Telegram message limit for very large households", () => {
    const shares = Array.from({ length: 200 }, (_, index) => ({ id: String(index), name: "Ü".repeat(80), amount: 60 }));
    const long = { ...market, shares, description: "a".repeat(160), category: "b".repeat(80), payer: "c".repeat(80) };
    const text = notificationMessage("expense_updated", { ...long, actor: "d".repeat(80), previous: { ...market, description: "e".repeat(160), category: "f".repeat(80), payer: "g".repeat(80) } });
    expect(text.length).toBeLessThan(4096);
    expect(text).toContain("kişi)");
  });
});
