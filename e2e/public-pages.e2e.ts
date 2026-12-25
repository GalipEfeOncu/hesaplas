import { expect, test } from "@playwright/test";
import jsQR from "jsqr";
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
  expect(sitemap).not.toContain("/afis");
  expect(sitemap).not.toMatch(/homes|dashboard|settings|admin/);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /dashboard");
});

test("leads students from the landing page to the sample household and the poster", async ({ page }) => {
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

  await page.goBack();
  await page.getByRole("link", { name: "Yurt panosu için afiş" }).click();
  await expect(page).toHaveURL(/\/ogrenci\/afis$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("prints the poster on one A4 page with a code that opens the student page", async ({ page }) => {
  // A4 at 96 pixels per inch, so the printed layout fits the screen.
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.goto("/ogrenci/afis");
  await expect(page.getByRole("button", { name: "Yazdır" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("kalıcı alan adı");

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Yazdır" })).toBeHidden();
  await expect(page.getByRole("note")).toBeHidden();
  await expect(page.getByText(`${SITE_URL}/ogrenci`.replace("https://", ""), { exact: true })).toBeVisible();

  const shot = await page.getByRole("img", { name: /QR kodu/ }).screenshot({ scale: "css" });
  const { data, width, height } = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return { data: [...context.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height };
  }, shot.toString("base64"));
  expect(jsQR(Uint8ClampedArray.from(data), width, height)?.data).toBe(`${SITE_URL}/ogrenci`);

  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  const [pageWidth, pageHeight] = pdf.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/)!.slice(1).map(Number);
  // A4 in points.
  expect(Math.abs(pageWidth - 595)).toBeLessThan(2);
  expect(Math.abs(pageHeight - 842)).toBeLessThan(2);
});
