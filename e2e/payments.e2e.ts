import { expect, test, type Page } from "@playwright/test";
import { ada, expense, mert, openExampleHousehold, payment, zeynep } from "./example-household";

const everyone = [ada.id, mert.id, zeynep.id];
// Published examples, not real accounts.
const iban = "TR330006100519786457841326";
const spacedIban = "TR33 0006 1005 1978 6457 8413 26";
const balanceOf = (page: Page, name: string) =>
  page.getByRole("list", { name: "Ev arkadaşlarının net bakiyeleri" }).getByRole("listitem").filter({ hasText: name });

test("lets the person who owes copy the recipient's IBAN and the amount", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openExampleHousehold(page, "/settle", { expenses: [expense("e1", mert.id, 450000, everyone, "Kira")], ibans: { [mert.id]: iban } });
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await expect(page.getByText(spacedIban)).toHaveCount(1);
  await page.getByRole("button", { name: "IBAN’ı kopyala" }).click();
  await expect(page.getByText("IBAN kopyalandı.")).toBeVisible();
  expect(await clipboard()).toBe(iban);
  await page.getByRole("button", { name: "Tutarı kopyala" }).click();
  await expect(page.getByText("₺1.500,00 kopyalandı.")).toBeVisible();
  expect(await clipboard()).toBe("1500,00");
});

test("does not show an IBAN to someone who owes nothing", async ({ page }) => {
  await openExampleHousehold(page, "/settle", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")], ibans: { [ada.id]: iban } });
  await expect(page.getByRole("link", { name: "Mert → Ada için ödeme kaydet" })).toBeVisible();
  await expect(page.getByText(spacedIban)).toHaveCount(0);
});

test("adds, checks and removes an own IBAN", async ({ page }) => {
  await openExampleHousehold(page, "/settings?section=household");
  await page.getByRole("button", { name: "IBAN ekle" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("IBAN", { exact: true }).fill("TR33 0006 1005 1978 6457 8413 27");
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog.getByRole("alert")).toContainText("IBAN geçerli değil");
  await dialog.getByLabel("IBAN", { exact: true }).fill(iban.toLowerCase());
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByText(spacedIban)).toBeVisible();
  await page.getByRole("button", { name: "IBAN’ı değiştir" }).click();
  await dialog.getByRole("button", { name: "IBAN’ı kaldır" }).click();
  await expect(page.getByText(spacedIban)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "IBAN ekle" })).toBeFocused();
});

test("counts a pending payment only after its recipient confirms it", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")], payments: [payment("p1", mert.id, ada.id, 10000, true)], paymentConfirmation: true,
  });
  await expect(balanceOf(page, "Mert")).toContainText("−₺300,00");
  await expect(page.getByRole("listitem").filter({ hasText: "Ada henüz onaylamadı" })).toContainText("Onay bekliyor");
  await page.getByRole("button", { name: /^Aldım/ }).click();
  await expect(balanceOf(page, "Mert")).toContainText("−₺200,00");
  await expect(page.getByRole("region", { name: "Ev hesabı" })).toContainText("+₺500,00");
  await expect(page.getByText("Onay bekliyor")).toHaveCount(0);
});

test("removes a payment its recipient did not get, after a second question", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")], payments: [payment("p1", mert.id, ada.id, 10000, true)], paymentConfirmation: true,
  });
  await page.getByRole("button", { name: /^Almadım/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Vazgeç" }).click();
  await expect(page.getByRole("button", { name: /^Almadım/ })).toBeFocused();
  await page.getByRole("button", { name: /^Almadım/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Kaydı kaldır" }).click();
  await expect(page.getByText("Onay bekliyor")).toHaveCount(0);
  await expect(balanceOf(page, "Mert")).toContainText("−₺300,00");
});

test("keeps the period open and the setting on while a payment waits", async ({ page }) => {
  await openExampleHousehold(page, "/settings?section=household", { expenses: [expense("e1", mert.id, 90000, everyone, "Kira")], ibans: { [mert.id]: iban } });
  const confirmation = page.getByRole("switch", { name: "Ödeme onayı" });
  await confirmation.press("Space");
  await expect(confirmation).toBeChecked();

  await page.goto("/settle");
  await page.getByRole("link", { name: "Ada → Mert için ödeme kaydet" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByText("Mert onaylayınca bakiyeler değişir.")).toBeVisible();
  await form.getByLabel("Tutar", { exact: true }).fill("100");
  await form.getByRole("button", { name: "Ödemeyi kaydet" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Mert onaylayınca" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Aldım/ })).toHaveCount(0);

  // The rest of the debt is the most that can still be recorded.
  await page.getByRole("button", { name: "Ödeme kaydet" }).click();
  await expect(form.getByText(/en fazla ₺200,00/)).toBeVisible();
  await form.getByRole("button", { name: "Formu kapat" }).click();

  await page.getByRole("link", { name: "Kim kime ödeyecek?" }).click();
  await expect(page.getByRole("heading", { name: "Dönem şimdi kapatılamaz" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Kapatmayı gözden geçir/ })).toHaveCount(0);
  await expect(page.getByText("kalan tutar: ₺200,00")).toBeVisible();

  await page.goto("/settings?section=household");
  await confirmation.press("Space");
  await expect(page.getByRole("alert").filter({ hasText: "Onay bekleyen bir ödeme var" })).toBeVisible();
  await expect(confirmation).toBeChecked();

  // Deleting is the way out when nobody answers.
  await page.goto("/dashboard");
  await page.getByRole("heading", { name: /^Ada ödedi/ }).click();
  await page.getByRole("button", { name: /ödemesini sil/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Ödemeyi sil" }).click();
  await page.getByRole("link", { name: "Kim kime ödeyecek?" }).click();
  await expect(page.getByRole("button", { name: /Kapatmayı gözden geçir/ })).toBeVisible();
});
