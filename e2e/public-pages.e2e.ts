import { expect, test } from "@playwright/test";
import { SITE_URL } from "../src/lib/brand";

test("links the privacy page from the landing page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /gizlilik/i }).click();
  await expect(page).toHaveURL(/\/gizlilik$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("takes the invite code from the link and clears the address", async ({ page }) => {
  await page.goto("/start#kod=EV-7K4P2M9Q");
  await expect(page.getByText("EV-7K4P2M9Q")).toBeVisible();
  await expect(page).toHaveURL(/\/start\?mode=join$/);

  await page.reload();
  await expect(page.getByText("EV-7K4P2M9Q")).toBeVisible();
  await page.getByRole("button", { name: "Yeni ev oluştur" }).click();
  await page.getByRole("button", { name: "Davet koduyla katıl" }).click();
  await expect(page.getByText("EV-7K4P2M9Q")).toHaveCount(0);
});

test("answers unknown addresses in Turkish", async ({ page }) => {
  const response = await page.goto("/boyle-bir-sayfa-yok");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/bulunamadı|bulamadık|yok/i);
});

test("lists only public pages for search engines", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/gizlilik");
  expect(sitemap).toContain(`${SITE_URL}/ogrenci<`);
  expect(sitemap).not.toMatch(/homes|dashboard|settings|admin/);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /dashboard");
});

test("leads students from the landing page to the sample household", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Öğrenci evleri" }).click();
  await expect(page).toHaveURL(/\/ogrenci$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE_URL}/ogrenci`);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);

  const intro = page.getByRole("region", { name: "Öğrenci evinde hesap karışmasın." });
  await expect(intro.getByText("Örnek hesap", { exact: true })).toBeVisible();
  await expect(intro.getByRole("link", { name: "Ev oluştur" })).toHaveAttribute("href", "/start?mode=create");
  await intro.getByRole("link", { name: "Örnek evi dene" }).click();
  await expect(page).toHaveURL(/\/deneme$/);
});
