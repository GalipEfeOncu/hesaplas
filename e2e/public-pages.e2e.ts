import { expect, test } from "@playwright/test";

test("links the privacy page from the landing page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /gizlilik/i }).click();
  await expect(page).toHaveURL(/\/gizlilik$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("answers unknown addresses in Turkish", async ({ page }) => {
  const response = await page.goto("/boyle-bir-sayfa-yok");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/bulunamadı|bulamadık|yok/i);
});

test("lists only public pages for search engines", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/gizlilik");
  expect(sitemap).not.toMatch(/dashboard|settings|admin/);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /dashboard");
});
