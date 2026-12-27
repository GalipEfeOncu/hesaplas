import { describe, expect, it } from "vitest";
import { expenseMessage, isSilent, notificationMessage, openButton, retryDelay } from "./delivery";

describe("Telegram delivery", () => {
  it("distinguishes the recorder from the payer and formats kuruş", () => {
    const text = expenseMessage({ creator: "Ece", payer: "Ada", amount: 12990, description: "Market", category: "Gıda" });
    for (const detail of ["Ekleyen: Ece", "Ödeyen: Ada", "129,90", "Market", "Gıda"]) expect(text).toContain(detail);
  });
  it("retries temporary failures before the next minute and respects flood limits", () => {
    expect(retryDelay(1)).toBe(5);
    expect(retryDelay(1, 429, 180)).toBe(180);
    expect(retryDelay(99)).toBe(3600);
    expect(retryDelay(1, 403)).toBe(3600);
  });
  it("shows selected participants even when the recorder is the payer", () => {
    expect(expenseMessage({ creator: "Ece", payer: null, participants: ["Ada", "Can"], amount: 10000, description: "Market", category: "Gıda" }))
      .toContain("Paylaşanlar: Ada, Can");
  });

  const market = {
    amount: 12000, description: "Market", category: "Gıda", date: "2026-12-20", payer: "Ada",
    shares: [{ id: "1", name: "Ada", amount: 6000 }, { id: "2", name: "Can", amount: 6000 }],
  };

  it("lists only the changed fields of an edited expense", () => {
    const text = notificationMessage("expense_updated", { ...market, actor: "Ece", previous: { ...market, description: "Pazar", payer: "Can" } });
    expect(text.split("\n")).toEqual([
      "<b>Harcama düzenlendi</b>", "Market: ₺120,00", "Düzenleyen: Ece", "Açıklama: Pazar → Market", "Ödeyen: Can → Ada",
    ]);
  });
  it("shows the new shares when only the split changes", () => {
    const shares = [{ id: "1", name: "Ada", amount: 9000 }, { id: "2", name: "Can", amount: 3000 }];
    const text = notificationMessage("expense_updated", { ...market, shares, actor: "Ece", previous: market });
    expect(text.split("\n").slice(3)).toEqual(["Yeni paylar: Ada ₺90,00, Can ₺30,00"]);
  });
  it("describes deleted expenses and payments from their snapshot", () => {
    expect(notificationMessage("expense_deleted", { ...market, actor: "Ece" }).split("\n")).toEqual([
      "<b>Harcama silindi</b>", "Market: ₺120,00", "Silen: Ece", "Tarih: 20 Ara 2026", "Ödeyen: Ada", "Paylaşanlar: Ada, Can",
    ]);
    const payment = { actor: "Ece", amount: 5000, date: "2026-12-21", description: "", from: "Ada", to: "Can" };
    expect(notificationMessage("payment_deleted", payment)).toBe("<b>Ödeme kaydı silindi</b>\nAda → Can: ₺50,00\nSilen: Ece\nTarih: 21 Ara 2026");
    expect(notificationMessage("payment_deleted", { ...payment, description: "Elden" })).toContain("Not: Elden");
  });
  it("keeps wording jobs queued in the older format", () => {
    expect(notificationMessage("expenses", { creator: "Ece", payer: null, amount: 100, description: "Eski", category: "Genel" })).toContain("Ekleyen: Ece");
    for (const kind of ["expenses", "debt_payments", "settlement_runs"]) expect(notificationMessage(kind, null)).toMatch(/\.$/);
  });
  it("says who paid whom, and what is left to pay when a period closes", () => {
    const payment = { actor: "Ece", amount: 5000, date: "2026-12-21", description: "Elden", from: "Ada", to: "Can" };
    expect(notificationMessage("debt_payments", payment)).toBe("<b>Ödeme yapıldı</b>\nAda → Can: ₺50,00\nNot: Elden");
    const balances = [{ id: "1", name: "Ada", amount: 5000 }, { id: "2", name: "Can", amount: -5000 }];
    expect(notificationMessage("settlement_runs", { actor: "Ece", balances })).toBe("<b>Dönem kapandı</b>\nKapatan: Ece\nYapılacak ödemeler:\n• Can → Ada: ₺50,00");
    expect(notificationMessage("settlement_runs", { actor: "Ece", balances: [] })).toContain("Kimsenin borcu kalmadı.");
  });
  it("announces cleanings, shopping items, recurring expenses and new members", () => {
    const cleaning = { actor: "Ece", cleaner: "Ece", area: "Mutfak", date: "2026-12-27", today: true, next: { name: "Ada", date: "2027-01-03" } };
    expect(notificationMessage("cleaning_logs", cleaning)).toBe("<b>Temizlik yapıldı</b>\nMutfak: Ece\nSıradaki: Ada, 3 Oca 2027");
    expect(notificationMessage("cleaning_logs", { ...cleaning, actor: "Can", today: false, next: null })).toBe("<b>Temizlik yapıldı</b>\nMutfak: Ece\nTarih: 27 Ara 2026\nKaydeden: Can");
    expect(notificationMessage("shopping_items", { items: [{ name: "Süt", by: "Ece" }, { name: "Ekmek", by: "Ece" }] })).toBe("<b>Alışveriş listesine eklendi</b>\nEkleyen: Ece\n• Süt\n• Ekmek");
    expect(notificationMessage("shopping_items", { items: [{ name: "Süt", by: "Ece" }, { name: "Ekmek", by: "Ada" }] })).toBe("<b>Alışveriş listesine eklendi</b>\n• Süt (Ece)\n• Ekmek (Ada)");
    expect(notificationMessage("recurring_expenses", { actor: "Ece", description: "Kira", amount: 900000, category: "Ev", day: 5, payer: "Ada" })).toContain("Kira: ₺9.000,00\nHer ayın 5. günü");
    expect(notificationMessage("members", { actor: "Can", name: "Can" })).toBe("<b>Eve yeni biri katıldı</b>\nCan");
  });
  it("keeps typed text from being read as formatting", () => {
    expect(expenseMessage({ creator: "<b>Ece</b>", payer: null, amount: 100, description: "Tuz & biber", category: "Gıda" }))
      .toBe("<b>Yeni harcama</b>\nTuz &amp; biber: ₺1,00\nEkleyen: &lt;b&gt;Ece&lt;/b&gt;\nKategori: Gıda");
  });
  it("opens the page the message is about and sends corrections silently", () => {
    const url = (kind: string) => openButton(kind, "home", "https://example.com").inline_keyboard[0][0].url;
    expect(url("shopping_items")).toBe("https://example.com/shopping?household=home");
    expect(url("cleaning_logs")).toBe("https://example.com/cleaning?household=home");
    expect(url("daily_digest")).toBe("https://example.com/dashboard?household=home");
    expect(isSilent("expense_deleted")).toBe(true);
    expect(isSilent("expenses")).toBe(false);
  });
  it("stays within the Telegram message limit for very large households", () => {
    const shares = Array.from({ length: 200 }, (_, index) => ({ id: String(index), name: "Ü".repeat(80), amount: 60 }));
    const long = { ...market, shares, description: "a".repeat(160), category: "b".repeat(80), payer: "c".repeat(80) };
    const text = notificationMessage("expense_updated", { ...long, actor: "d".repeat(80), previous: { ...market, description: "e".repeat(160), category: "f".repeat(80), payer: "g".repeat(80) } });
    expect(text.length).toBeLessThan(4096);
    expect(text).toContain("kişi)");
  });
});
