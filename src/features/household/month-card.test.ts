import { describe, expect, it } from "vitest";
import { buildMonthCard, CARD_HEIGHT, CARD_WIDTH, layoutMonthCard, wrapText, type MonthCard } from "./month-card";
import type { MonthSummary } from "./month-summary";

const summary: MonthSummary = {
  totalCents: 1845075,
  previousTotalCents: 987654,
  expenseCount: 23,
  categories: [{ category: "Market", totalCents: 1200000 }, { category: "Fatura", totalCents: 645075 }],
  members: [
    { memberId: "a", name: "Ada", active: true, paidCents: 1111111, shareCents: 922538 },
    { memberId: "b", name: "Berk", active: true, paidCents: 733964, shareCents: 922537 },
    { memberId: "c", name: "Cem", active: false, paidCents: 0, shareCents: 0 },
  ],
  months: ["2026-03"],
};
const build = (options: Partial<Parameters<typeof buildMonthCard>[0]> = {}) => buildMonthCard({
  summary, month: "Mart 2026", unfinished: false, sample: false, cleaningCount: 7, householdName: "Moda Evi", showTotal: false, showNames: false, ...options,
});
// Wider than the app's font on average, so the real card has more room.
const layout = (card: MonthCard, letter = .6) => layoutMonthCard(card, "ornek.app", (text, size) => text.length * size * letter);
const shown = (card: MonthCard) => layout(card).texts.map(({ text }) => text);

describe("month card facts", () => {
  it("shows nothing personal by default", () => {
    const card = build();
    expect(card).toEqual({ month: "Mart 2026", unfinished: false, sample: false, expenseCount: 23, topCategory: "Market", cleaningCount: 7 });
    expect(shown(card)).toEqual(["Mart 2026", "23", "harcama", "7", "temizlik", "En çok harcanan kategori", "Market", "ornek.app"]);
    expect(layout(card).description).toBe("Mart 2026. 23 harcama, 7 temizlik. En çok harcanan kategori: Market.");
  });

  it("adds only the total with the first switch", () => {
    const { texts, description } = layout(build({ showTotal: true }));
    expect(texts.map(({ text }) => text)).toContain("₺18.450,75");
    expect(description).toMatch(/Toplam harcama: ₺18\.450,75\.$/);
    expect(description).not.toMatch(/Moda|Ada|Berk/);
  });

  it("adds only the household and its active members with the second switch", () => {
    const card = build({ showNames: true });
    expect(card.household).toEqual({ name: "Moda Evi", members: ["Ada", "Berk"] });
    expect(shown(card)).toEqual(expect.arrayContaining(["Moda Evi", "Ada ve Berk"]));
    expect(layout(card).description).toMatch(/Ev: Moda Evi\. Evdekiler: Ada ve Berk\.$/);
    expect(JSON.stringify([card, layout(card)])).not.toMatch(/₺|Cem|1111111/);
  });

  it("leaves out cleanings when there are none and marks an unfinished month and sample data", () => {
    expect(shown(build({ cleaningCount: 0 }))).not.toContain("temizlik");
    const card = build({ unfinished: true, sample: true });
    expect(shown(card)).toEqual(expect.arrayContaining(["Ay henüz bitmedi", "Örnek veri"]));
    expect(layout(card).description).toMatch(/^Örnek veri\. Mart 2026\. Ay henüz bitmedi\./);
  });
});

describe("month card layout", () => {
  const long = "Muhammed Abdurrahman Büyükkaraosmanoğlu";
  const crowded = (name: string, members: string[]) => ({
    ...build({ showTotal: true, unfinished: true, sample: true }),
    expenseCount: 12345, cleaningCount: 1234, topCategory: name, totalCents: 99999999999999, household: { name, members },
  });

  it.each([
    ["default", build(), .6],
    ["everything on", build({ showTotal: true, showNames: true }), .6],
    ["long names", crowded("Elektrik, su, doğalgaz, internet ve bina aidatı", Array(7).fill(long)), .6],
    ["80 of the widest letter without a space", crowded("W".repeat(80), Array(5).fill("W".repeat(80))), .94],
    ["one member with 80 of the widest letter", crowded("W".repeat(80), ["W".repeat(80)]), .94],
  ])("keeps every line on the card and apart: %s", (_, card, letter) => {
    const { boxes, texts } = layout(card, letter);
    const panel = boxes.find((box) => box.color === "surface")!;
    const lines = texts.map((line) => ({ ...line, top: line.y - line.size * .72, bottom: line.y + line.size * .2, right: line.x + line.text.length * line.size * letter }));
    for (const line of lines) {
      expect(line.right).toBeLessThanOrEqual(CARD_WIDTH - 80 + 1);
      expect(line.bottom).toBeLessThan(CARD_HEIGHT);
      expect(line.size).toBeGreaterThanOrEqual(30);
      for (const other of lines) {
        if (other !== line && line.x < other.right && other.x < line.right) expect(line.top >= other.bottom || other.top >= line.bottom).toBe(true);
      }
    }
    const inside = lines.filter((line) => line.x >= 140 && line.y > panel.y && line.text !== "Örnek veri");
    expect(Math.max(...inside.map((line) => line.bottom))).toBeLessThanOrEqual(panel.y + panel.height);
    expect(panel.y + panel.height).toBeLessThan(lines.at(-1)!.top);
  });

  it("keeps whole names and counts the ones that do not fit", () => {
    const { description } = layout(crowded("Ev", Array(9).fill(long)));
    const [, people] = description.split("Evdekiler: ");
    const count = people.split(long).length - 1;
    expect(count).toBeGreaterThan(0);
    expect(people).toBe(`${Array(count).fill(long).join(", ")} ve ${9 - count} kişi daha.`);
  });

  it("wraps between words and splits only a word wider than the line, never inside a letter", () => {
    const measure = (text: string) => [...text].length * 10;
    expect(wrapText("su ve elektrik", 80, measure)).toEqual(["su ve", "elektrik"]);
    expect(wrapText("ev abcdefghijkl", 50, measure)).toEqual(["ev", "abcde", "fghij", "kl"]);
    expect(wrapText("👩‍👩‍👧👩‍👩‍👧", 50, measure)).toEqual(["👩‍👩‍👧", "👩‍👩‍👧"]);
  });
});
