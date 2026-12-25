import { expect, test, type Page } from "@playwright/test";
import { ada, expense, mert, openExampleHousehold, payment, zeynep } from "./example-household";

const everyone = [ada.id, mert.id, zeynep.id];
const balances = (page: Page) => page.getByRole("list", { name: "Ev arkadaşlarının net bakiyeleri" });
const balanceOf = (page: Page, name: string) => balances(page).getByRole("listitem").filter({ hasText: name });

async function openExpenseForm(page: Page) {
  await page.getByRole("button", { name: /harcama(yı)? ekle/i }).first().click();
  return page.getByRole("dialog");
}

test("lists the household with its balance and reopens it", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
  await page.getByRole("link", { name: "Evlerim", exact: true }).click();
  await expect(page).toHaveURL(/\/homes$/);
  await expect(page.getByRole("heading", { level: 1, name: "Evlerim" })).toBeVisible();

  const card = page.getByRole("link", { name: /Örnek Ev/ });
  await expect(card).toContainText("3 kişi");
  await expect(card).toContainText("alacaklı");
  await expect(card).toContainText("+₺600,00");
  await card.click();
  await expect(page).toHaveURL(/\/dashboard\?household=e2e-household$/);

  await page.getByRole("link", { name: /Ev değiştir/ }).click();
  await expect(page).toHaveURL(/\/homes$/);
});

test("shows a new expense in the household list right away", async ({ page }) => {
  await openExampleHousehold(page, "/homes");
  await page.getByRole("link", { name: /Örnek Ev/ }).click();
  const form = await openExpenseForm(page);
  await form.getByLabel("Toplam tutar (TL)").fill("100");
  await form.getByLabel("Açıklama").fill("Market");
  await form.locator("button[type=submit]").click();
  await expect(form).toBeHidden();
  await page.getByRole("link", { name: "Evlerim", exact: true }).click();
  await expect(page.getByRole("link", { name: /Örnek Ev/ })).toContainText("+₺66,66");
});

test("suggests inviting someone only while the owner lives alone", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", { inactiveIds: [mert.id, zeynep.id] });
  await page.getByRole("complementary", { name: "Davet" }).getByRole("link", { name: "Davet et" }).click();
  await expect(page.getByRole("heading", { name: "Ev arkadaşını davet et" })).toBeVisible();

  await openExampleHousehold(page, "/dashboard");
  await expect(balanceOf(page, "Mert")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Davet" })).toHaveCount(0);
});

test("splits a new expense equally", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard");
  const form = await openExpenseForm(page);
  await form.getByLabel("Toplam tutar (TL)").fill("100");
  await form.getByLabel("Açıklama").fill("Haftalık market");
  await form.locator("button[type=submit]").click();

  await expect(form).toBeHidden();
  await expect(page.getByText("Haftalık market").first()).toBeVisible();
  await expect(balanceOf(page, "Ada")).toContainText("+₺66,66");
  await expect(balanceOf(page, "Zeynep")).toContainText("−₺33,33");
});

test("keeps the total and manual shares while distributing the rest", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard");
  const form = await openExpenseForm(page);
  await form.getByLabel("Toplam tutar (TL)").fill("100");
  await form.getByLabel("Açıklama").fill("Pizza");
  await form.locator("details summary").first().click();
  await form.locator(".split-mode button, [aria-pressed]").filter({ hasText: /tutar|özel|kişiye/i }).first().click();
  const shares = form.locator(".share-amount-row");
  await shares.filter({ hasText: "Mert" }).getByRole("textbox").fill("50");
  await form.locator("button[type=submit]").click();

  await expect(form).toBeHidden();
  await expect(balanceOf(page, "Mert")).toContainText("−₺50,00");
  await expect(balanceOf(page, "Zeynep")).toContainText("−₺25,00");
  await expect(balanceOf(page, "Ada")).toContainText("+₺75,00");
});

test("opens while a former member still has an open balance", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")], inactiveIds: [zeynep.id],
  });
  await expect(balanceOf(page, "Zeynep")).toContainText("−₺300,00");
  await expect(balanceOf(page, "Zeynep")).toContainText(/ayrıldı/i);
  await expect(balanceOf(page, "Ada")).toContainText("+₺600,00");
});

test("deletes a mistaken payment after confirmation", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")],
    payments: [payment("p1", mert.id, ada.id, 10000)],
  });
  await expect(balanceOf(page, "Mert")).toContainText("−₺200,00");
  await page.getByRole("button", { name: /ödeme.*sil/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: /sil/i }).click();
  await expect(balanceOf(page, "Mert")).toContainText("−₺300,00");
});

test("closes the period and keeps it in the history", async ({ page }) => {
  await openExampleHousehold(page, "/settle", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
  await page.getByRole("button", { name: /Kapatmayı gözden geçir/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dönemi kapat" }).click();
  await expect(page.getByRole("heading", { name: "Dönem kapandı" })).toBeVisible();
  await expect(page.getByText("1 kapanış")).toBeVisible();
});

for (const { path, ready } of [
  { path: "/dashboard", ready: "Ev arkadaşlarının net bakiyeleri" },
  { path: "/settle", ready: "Kapatmayı gözden geçir" },
  { path: "/settings?section=household", ready: "Örnek Ev" },
]) {
  test(`opens ${path} with a stored household without a hydration error`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await openExampleHousehold(page, path, { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
    await expect(page.getByLabel(ready).or(page.getByText(ready)).first()).toBeVisible();
    expect(errors.filter((error) => /hydrat/i.test(error))).toEqual([]);
  });
}
