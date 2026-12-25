import { expect, test } from "@playwright/test";
import { ada, expense, mert, openExampleHousehold, zeynep } from "./example-household";

const everyone = [ada.id, mert.id, zeynep.id];
// Published examples, not real accounts.
const iban = "TR330006100519786457841326";
const spacedIban = "TR33 0006 1005 1978 6457 8413 26";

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
