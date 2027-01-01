import { expect, test, type Page } from "@playwright/test";
import { ada, expense, mert, openExampleHousehold, payment, zeynep } from "./example-household";

const everyone = [ada.id, mert.id, zeynep.id];
const balances = (page: Page) => page.getByRole("list", { name: "Ev arkadaşlarının net bakiyeleri" });
const balanceOf = (page: Page, name: string) => balances(page).getByRole("listitem").filter({ hasText: name });
/** Ada is the viewer, whose balance stands above the list. */
const ownBalance = (page: Page) => page.getByRole("region", { name: "Ev hesabı" });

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
  await expect(card).toContainText("Alacaklısın");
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
  const status = page.getByRole("status").filter({ hasText: "Harcama eklendi." });
  await expect(status).toBeVisible();
  await expect(status).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText("Haftalık market").first()).toBeVisible();
  await expect(ownBalance(page)).toContainText("+₺66,66");
  await expect(balanceOf(page, "Zeynep")).toContainText("−₺33,33");
});

test("keeps the total and manual shares while distributing the rest", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard");
  const form = await openExpenseForm(page);
  await form.getByLabel("Toplam tutar (TL)").fill("100");
  await form.getByLabel("Açıklama").fill("Pizza");
  await form.locator(".split-mode button, [aria-pressed]").filter({ hasText: /tutar|özel|kişiye/i }).first().click();
  const shares = form.locator(".share-amount-row");
  await shares.filter({ hasText: "Mert" }).getByRole("textbox").fill("50");
  await form.locator("button[type=submit]").click();

  await expect(form).toBeHidden();
  await expect(balanceOf(page, "Mert")).toContainText("−₺50,00");
  await expect(balanceOf(page, "Zeynep")).toContainText("−₺25,00");
  await expect(ownBalance(page)).toContainText("+₺75,00");
});

test("keeps an unsaved expense until the form is started over", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard");
  const form = await openExpenseForm(page);
  const close = form.getByRole("button", { name: /formu kapat/ });
  await close.click();
  await openExpenseForm(page);
  await expect(form.getByText("Kaydetmediğin bilgiler duruyor.")).toHaveCount(0);

  await form.getByLabel("Açıklama").fill("Pizza");
  await form.getByRole("checkbox", { name: "Mert" }).uncheck();
  await close.click();
  await openExpenseForm(page);
  await expect(form.getByLabel("Açıklama")).toHaveValue("Pizza");
  await expect(form.getByRole("checkbox", { name: "Mert" })).not.toBeChecked();

  await form.getByRole("button", { name: "Baştan başla" }).click();
  await expect(form.getByLabel("Açıklama")).toHaveValue("");
  await expect(form.getByRole("checkbox", { name: "Mert" })).toBeChecked();
  await expect(form.getByText("Kaydetmediğin bilgiler duruyor.")).toHaveCount(0);
});

test("opens while a former member still has an open balance", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")], inactiveIds: [zeynep.id],
  });
  await expect(balanceOf(page, "Zeynep")).toContainText("−₺300,00");
  await expect(balanceOf(page, "Zeynep")).toContainText(/ayrıldı/i);
  await expect(ownBalance(page)).toContainText("+₺600,00");
});

test("keeps a long name on one line and leaves the amount and “ayrıldı” whole", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const name = "Muhammed Eren Yaprakcı";
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 900000, everyone, "Kira")], names: { [zeynep.id]: name }, inactiveIds: [zeynep.id],
  });
  const row = balanceOf(page, name);
  await expect(row).toContainText("borçlu");
  const cut = (text: string) => row.getByText(text, { exact: true }).evaluate((node) => ({
    lines: Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)),
    cut: node.scrollWidth > node.clientWidth && getComputedStyle(node).overflow === "hidden",
  }));
  expect(await cut(name)).toEqual({ lines: 1, cut: true });
  expect(await cut("ayrıldı")).toMatchObject({ cut: false });
  expect(await cut("−₺3.000,00")).toEqual({ lines: 1, cut: false });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("says under the balance who pays whom, without repeating the amount", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const names = { [mert.id]: "Muhammed Eren Yaprakcı" };
  const line = ownBalance(page).getByRole("paragraph");
  const cases = [
    { text: "Muhammed Eren Yaprakcı sana ödeyecek", expenses: [expense("e1", ada.id, 10000, [ada.id, mert.id], "Market")] },
    { text: "2 kişi sana ödeyecek", expenses: [expense("e1", ada.id, 90000, everyone, "Market")] },
    { text: "Ödeyeceğin kişi: Muhammed Eren Yaprakcı", expenses: [expense("e1", mert.id, 10000, [ada.id, mert.id], "Market")] },
    { text: "2 kişiye ödeyeceksin", expenses: [expense("e1", mert.id, 6000, [ada.id], "Market"), expense("e2", zeynep.id, 6000, [ada.id], "Fatura")] },
  ];
  for (const { text, expenses } of cases) {
    await openExampleHousehold(page, "/dashboard", { expenses, names });
    await expect(line).toHaveText(text, { useInnerText: true });
    expect(await line.evaluate((node) => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)))).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(ownBalance(page).getByText("Borçlusun")).toBeVisible();
  await expect(ownBalance(page).getByText("2 kişiye ödeyeceksin")).toBeHidden();
});

test("deletes a mistaken payment after confirmation", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")],
    payments: [payment("p1", mert.id, ada.id, 10000)],
  });
  await expect(balanceOf(page, "Mert")).toContainText("−₺200,00");
  await page.getByRole("heading", { name: /^Mert ödedi/ }).click();
  await page.getByRole("button", { name: /ödeme.*sil/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: /sil/i }).click();
  await expect(balanceOf(page, "Mert")).toContainText("−₺300,00");
});

test("opens a record for its shares and actions on a phone and on a wide screen", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
  const record = page.getByRole("region", { name: "Hareketler" }).getByRole("listitem");
  const edit = record.getByRole("button", { name: "Elektrik harcamasını düzenle" });
  await expect(record).toContainText("Ada ödedi, 3 kişi");
  await expect(edit).toBeHidden();
  await record.getByRole("heading", { name: "Elektrik" }).click();
  await expect(record.getByText("₺300,00")).toHaveCount(3);
  await expect(record.getByText("₺300,00").first()).toBeVisible();
  await edit.click();
  await expect(page.getByRole("dialog").getByLabel("Açıklama")).toHaveValue("Elektrik");
  await page.getByRole("dialog").getByRole("button", { name: /formu kapat/i }).click();

  await record.getByRole("heading", { name: "Elektrik" }).click();
  await expect(edit).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(edit).toBeHidden();
  await record.getByRole("heading", { name: "Elektrik" }).click();
  await expect(edit).toBeVisible();
  await expect(record.getByText("₺300,00").first()).toBeVisible();
});

test("closes the period and keeps it in the history", async ({ page }) => {
  await openExampleHousehold(page, "/settle", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
  await page.getByRole("button", { name: "Dönemi kapat" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dönemi kapat" }).click();
  await expect(page.getByRole("heading", { name: "Dönem kapandı" })).toBeVisible();
  await expect(page.getByText("1 kapanış")).toBeVisible();
});

test("sums up a chosen month with what each person paid and their share", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-02-10T12:00:00+03:00"));
  await openExampleHousehold(page, "/dashboard", {
    inactiveIds: [zeynep.id],
    expenses: [
      { ...expense("e1", ada.id, 90000, everyone, "Elektrik"), category: "Fatura", settlementRunId: "run" },
      expense("e2", mert.id, 1001, [ada.id, mert.id], "Süt"),
      { ...expense("e3", mert.id, 5000, [ada.id, mert.id], "Ekmek"), expenseDate: "2026-02-01" },
    ],
    payments: [payment("p1", mert.id, ada.id, 500)],
  });
  await page.getByRole("link", { name: "Özet", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Aylık özet" })).toBeVisible();
  const total = page.getByRole("region", { name: "Toplam harcama" });
  await expect(total).toContainText("₺50,00");
  await expect(total).toContainText("Ocak 2026 toplamından ₺860,01 az. Bu ay henüz bitmedi.");
  await expect(page.getByText("Zeynep")).toHaveCount(0);

  await page.getByRole("button", { name: "Önceki kayıtlı ay" }).click();
  await expect(page.getByLabel("Ay", { exact: true })).toHaveValue("2026-01");
  await expect(total).toContainText("₺910,01");
  await expect(total).toContainText("2 harcama");
  await expect(page.getByRole("region", { name: "Neye harcandı?" }).getByRole("listitem")).toHaveText(["Fatura₺900,00", "Market₺10,01"]);
  // Each row starts with the initial in the person's colour.
  await expect(page.getByRole("region", { name: "Kim ne kadar?" }).getByRole("listitem")).toHaveText([
    "AAdaÖdediği₺900,00Payına düşen₺305,01",
    "MMertÖdediği₺10,01Payına düşen₺305,00",
    "ZZeynep ayrıldıÖdediği₺0,00Payına düşen₺300,00",
  ]);
});

test("previews the month card and shares exactly that image", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-02-10T12:00:00+03:00"));
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    Object.assign(navigator, {
      canShare: () => true,
      share: async (data: ShareData) => {
        shared.push(Object.keys(data).join(), data.files![0].name, URL.createObjectURL(data.files![0]));
        throw new DOMException("closed", "AbortError");
      },
    });
  });
  await openExampleHousehold(page, "/summary", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik"), expense("e2", mert.id, 1001, everyone, "Süt")] });
  await expect(page.getByRole("region", { name: "Toplam harcama" })).toContainText("0 harcama");
  const action = page.getByRole("button", { name: "Ay kartını paylaş" });
  await expect(action).toHaveCount(0);

  await page.getByRole("button", { name: "Önceki kayıtlı ay" }).click();
  await action.click();
  const dialog = page.getByRole("dialog", { name: "Ocak 2026 kartı" });
  const preview = dialog.getByRole("img");
  const plain = "Ocak 2026. 2 harcama. En çok harcanan kategori: Market.";
  await expect(preview).toHaveAccessibleName(plain);
  await dialog.getByRole("switch", { name: "Toplam tutarı göster" }).click();
  await expect(preview).toHaveAccessibleName(`${plain} Toplam harcama: ₺910,01.`);
  await dialog.getByRole("switch", { name: "Ev adını ve kişileri göster" }).click();
  await expect(preview).toHaveAccessibleName(`${plain} Toplam harcama: ₺910,01. Ev: Örnek Ev. Evdekiler: Ada, Mert ve Zeynep.`);

  await dialog.getByRole("button", { name: "Görseli paylaş" }).click();
  const sameImage = await preview.evaluate(async (image: HTMLImageElement) => {
    const [fields, name, url] = (window as unknown as { shared: string[] }).shared;
    const read = async (address: string) => new Uint8Array(await (await fetch(address)).arrayBuffer()).join();
    return { fields, name, same: await read(url) === await read(image.src), size: [image.naturalWidth, image.naturalHeight] };
  });
  expect(sameImage).toEqual({ fields: "files", name: "hesaplas-2026-01.png", same: true, size: [1080, 1350] });
  await expect(dialog.getByRole("alert")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Kartı kapat" }).click();
  await expect(action).toBeFocused();
  await action.click();
  await expect(preview).toHaveAccessibleName(plain);
  for (const option of await dialog.getByRole("switch").all()) await expect(option).not.toBeChecked();
});

test("searches closed records too and clears the filters", async ({ page }) => {
  await openExampleHousehold(page, "/dashboard", {
    expenses: [
      { ...expense("e1", ada.id, 90000, everyone, "Isıtıcı"), category: "Ev", settlementRunId: "run" },
      expense("e2", mert.id, 1000, everyone, "İnternet"),
    ],
    payments: [payment("p1", mert.id, ada.id, 500)],
  });
  const feed = page.getByRole("region", { name: "Hareketler" });
  const records = feed.locator(".activity-list").getByRole("heading");
  await feed.getByRole("button", { name: "Hareketlerde ara" }).click();
  const text = feed.getByLabel("Açıklama");
  await expect(text).toBeFocused();
  await text.fill("ISITICI");
  await expect(records).toHaveText(["Isıtıcı"]);
  await text.fill("internet");
  await expect(records).toHaveText(["İnternet"]);

  await feed.getByLabel("Kategori").selectOption("Ev");
  await expect(feed.getByText("Aramana uyan hareket yok.")).toBeVisible();
  await feed.getByRole("button", { name: "Filtreleri temizle" }).click();
  await expect(text).toBeFocused();
  await expect(records).toHaveCount(3);
  await feed.getByLabel("Ödeyen").selectOption("Mert");
  await expect(records).toHaveText([/Mert ödedi/, "İnternet"]);

  await feed.getByRole("button", { name: "Aramayı kapat" }).click();
  await expect(feed.getByLabel("Dönem", { exact: true })).toHaveValue("open");
  await expect(records).toHaveCount(2);
});

test("returns from a settings section to the list and on to the household", async ({ page }) => {
  await openExampleHousehold(page, "/settings", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
  await page.getByRole("button", { name: /^İşlem geçmişi/ }).click();
  await expect(page.getByRole("heading", { name: "İşlem geçmişi", exact: true })).toBeFocused();
  await page.getByRole("link", { name: "Tüm ayarlar" }).click();
  await expect(page.getByRole("button", { name: /^İşlem geçmişi/ })).toBeFocused();
  await page.getByRole("link", { name: "Özet" }).click();
  await expect(page.getByRole("heading", { name: "Aylık özet" })).toBeVisible();
});

test("offers ten palettes and keeps the picked one after a reload", async ({ page }) => {
  await openExampleHousehold(page, "/settings?section=appearance");
  await expect(page.getByRole("group", { name: "Açık temalar" }).getByRole("button")).toHaveCount(5);
  const dark = page.getByRole("group", { name: "Koyu temalar" });
  await expect(dark.getByRole("button")).toHaveCount(5);
  await dark.getByRole("button", { name: "Çam Ormanı" }).click();
  await page.reload();
  await expect(dark.getByRole("button", { name: "Çam Ormanı" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("keeps the arrows of all transfers in one line", async ({ page }) => {
  await openExampleHousehold(page, "/settle", { expenses: [expense("e1", ada.id, 90000, everyone, "Elektrik")] });
  const arrows = page.getByRole("img", { name: "öder" });
  await expect(arrows).toHaveCount(2);
  const left = await arrows.evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().left)));
  expect(new Set(left).size).toBe(1);
});

for (const { path, ready } of [
  { path: "/dashboard", ready: "Ev arkadaşlarının net bakiyeleri" },
  { path: "/settle", ready: "Dönemi kapat" },
  { path: "/summary", ready: "Toplam harcama" },
  { path: "/settings?section=household", ready: "Ev üyeleri" },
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
