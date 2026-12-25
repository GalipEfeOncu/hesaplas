import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sampleData } from "./demo-store";
import { summarizeMonth } from "./month-summary";

let stored: Record<string, string>;

/** `Object.keys` lists the entries of a real Storage, so the stand-in keeps them as its own properties too. */
function storage() {
  return Object.defineProperties(stored, {
    getItem: { value: (key: string) => stored[key] ?? null },
    setItem: { value: (key: string, value: string) => { stored[key] = value; } },
    removeItem: { value: (key: string) => { delete stored[key]; } },
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date(2026, 1, 10, 12) });
  stored = { "ev-hesap-session": "own session", "ev-hesap-expenses-e2e": "own expenses" };
  vi.stubGlobal("window", { localStorage: storage() });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([new Date(2026, 0, 1, 0, 5), new Date(2026, 1, 28, 12), new Date(2026, 2, 31, 23, 55)])("has expenses this month and last month on %s", (now) => {
  const { members, expenses } = sampleData(now);
  const summary = summarizeMonth(members, expenses, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  expect(summary.totalCents).toBeGreaterThan(0);
  expect(summary.previousTotalCents).toBeGreaterThan(0);
});

it("stores and resets its changes next to the records of others", async () => {
  const { changeDemo, readDemo, resetDemo } = await import("./demo-store");
  const own = { ...stored };
  const sample = readDemo().data;
  expect(stored).toEqual(own);

  changeDemo({ expenses: sample.expenses.slice(1), debtPayments: [] });
  expect(readDemo().data).toEqual({ ...sample, expenses: sample.expenses.slice(1), debtPayments: [] });
  expect(stored).toMatchObject(own);
  expect(Object.keys(stored).filter((key) => !(key in own)).every((key) => key.endsWith("-deneme-evi"))).toBe(true);

  resetDemo();
  expect(readDemo()).toEqual({ data: sample, resets: 1 });
  expect(stored).toEqual(own);
});

it("keeps changes until the month ends, then starts over", async () => {
  const first = await import("./demo-store");
  first.changeDemo({ expenses: [] });
  vi.resetModules();
  expect((await import("./demo-store")).readDemo().data.expenses).toEqual([]);
  vi.setSystemTime(new Date(2026, 2, 1, 12));
  vi.resetModules();
  expect((await import("./demo-store")).readDemo().data.expenses).not.toEqual([]);
});
