import jsQR from "jsqr";
import { afterEach, expect, it, vi } from "vitest";
import { inviteLink } from "./invite-link";
import { qrPath } from "./invite-qr";

const SCALE = 4;

afterEach(() => vi.unstubAllGlobals());

/** Paints the path the way the browser does: dark runs on a light square. */
function paint(path: string, size: number) {
  const width = size * SCALE;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let row = Number(y) * SCALE; row < (Number(y) + 1) * SCALE; row += 1) {
      for (let column = Number(x) * SCALE; column < (Number(x) + Number(run)) * SCALE; column += 1) {
        pixels.fill(0, (row * width + column) * 4, (row * width + column) * 4 + 3);
      }
    }
  }
  return { pixels, width };
}

it.each(["https://hesaplas.test", "http://localhost:3000", "https://a-much-longer-preview-address.vercel.app"])("draws a code that reads back as the shared link on %s", (origin) => {
  vi.stubGlobal("window", { location: { origin } });
  const link = inviteLink("EV-7K4P2M9Q");
  const { path, size } = qrPath(link);
  const { pixels, width } = paint(path, size);
  expect(jsQR(pixels, width, width, { inversionAttempts: "dontInvert" })?.data).toBe(link);
});

it("keeps four light modules on every side", () => {
  const { path, size } = qrPath("https://hesaplas.test/start?mode=join#kod=EV-7K4P2M9Q");
  const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)/g)].map((run) => run.slice(1).map(Number));
  expect(Math.min(...runs.map(([x]) => x))).toBe(4);
  expect(Math.min(...runs.map(([, y]) => y))).toBe(4);
  expect(Math.max(...runs.map(([x, , width]) => x + width))).toBe(size - 4);
  expect(Math.max(...runs.map(([, y]) => y + 1))).toBe(size - 4);
});
