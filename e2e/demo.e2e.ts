import { expect, test } from "@playwright/test";
import { ada, expense, openExampleHousehold } from "./example-household";

test("tries the sample household without an account", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Örnek evi dene" }).click();
  await expect(page).toHaveURL(/\/deneme$/);
  await expect(page.getByRole("heading", { level: 1, name: "Ev hesabı" })).toBeVisible();
  await expect(page.getByRole("link", { name: /ayarlar|temizlik|evlerim|ev değiştir/i })).toHaveCount(0);

  await page.getByRole("button", { name: "Harcama ekle" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Toplam tutar (TL)").fill("250");
  await form.getByLabel("Açıklama").fill("Pizza");
  await form.locator("button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Pizza" })).toBeVisible();

  await page.getByRole("link", { name: "Özet", exact: true }).click();
  await expect(page).toHaveURL(/\/deneme\/ozet$/);
  await expect(page.getByRole("region", { name: "Toplam harcama" })).not.toContainText("₺0,00");
  await page.reload();
  await page.getByRole("link", { name: "Ev hesabı" }).last().click();
  await expect(page.getByRole("heading", { name: "Pizza" })).toBeVisible();

  await page.getByRole("link", { name: "Kim kime ödeyecek?" }).click();
  await expect(page).toHaveURL(/\/deneme\/kapat$/);
  await page.getByRole("link", { name: /için ödeme kaydet/ }).first().click();
  await expect(page).toHaveURL(/\/deneme\?/);
  await form.getByLabel("Tutar", { exact: true }).fill("10");
  await form.getByRole("button", { name: "Ödemeyi kaydet" }).click();
  await expect(page.getByText("Yapılan ödeme kaydedildi.")).toBeVisible();

  await page.getByRole("link", { name: "Kim kime ödeyecek?" }).click();
  await page.getByRole("button", { name: /Kapatmayı gözden geçir/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dönemi kapat" }).click();
  await expect(page.getByText("2 kapanış")).toBeVisible();
  await expect(page.getByText("Örnek veri", { exact: true })).toBeInViewport();

  await page.getByRole("button", { name: "Sıfırla" }).click();
  await expect(page.getByText("1 kapanış")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dönem kapandı" })).toHaveCount(0);

  await page.getByRole("link", { name: "Kendi evini oluştur" }).click();
  await expect(page).toHaveURL(/\/start\?mode=create$/);
});

test("leaves the household opened in this browser alone", async ({ page }) => {
  await openExampleHousehold(page, "/deneme", { expenses: [expense("e1", ada.id, 90000, [ada.id], "Elektrik")] });
  const own = () => page.evaluate(() => Object.entries(window.localStorage).filter(([key]) => !key.endsWith("-deneme-evi")).sort());
  const before = await own();
  await page.getByRole("region", { name: "Hareketler" }).locator("summary", { hasText: "kişi" }).first().click();
  await page.getByRole("button", { name: /harcama.*sil/i }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: /sil/i }).click();
  await expect(page.getByText("Harcama silindi.")).toBeVisible();
  expect(await own()).toEqual(before);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Elektrik", exact: true })).toBeVisible();
  await expect(page.getByText("Örnek veri", { exact: true })).toHaveCount(0);
});

test("offers only the first demo page to search engines", async ({ request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toMatch(/\/deneme</);
  expect(await (await request.get("/deneme")).text()).not.toContain("noindex");
  for (const path of ["/deneme/kapat", "/deneme/ozet"]) expect(await (await request.get(path)).text()).toContain("noindex");
});

test("downloads the month card of the sample household without sending it anywhere", async ({ page }) => {
  await page.addInitScript(() => Object.assign(navigator, { canShare: undefined }));
  const sent: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET" || /\/(rest|auth)\/v1\//.test(request.url())) sent.push(request.url()); });
  await page.goto("/deneme/ozet");
  await page.getByRole("button", { name: "Ay kartını paylaş" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img")).toHaveAccessibleName(/^Örnek veri\. .+ Ay henüz bitmedi\. \d+ harcama\. En çok harcanan kategori: [^.]+\.$/);
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Görseli indir" }).click();
  expect((await download).suggestedFilename()).toMatch(/^hesaplas-\d{4}-\d{2}\.png$/);
  await expect(dialog.getByRole("status")).toHaveText("Görsel indirildi.");
  expect(sent).toEqual([]);
});
