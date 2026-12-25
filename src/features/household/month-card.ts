import { formatCurrency } from "./calculations";
import type { MonthSummary } from "./month-summary";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

/** Everything the image can show. Balances, transfers and what one person paid have no field here on purpose. */
export type MonthCard = {
  month: string;
  unfinished: boolean;
  sample: boolean;
  expenseCount: number;
  topCategory: string;
  cleaningCount: number;
  totalCents?: number;
  household?: { name: string; members: string[] };
};

export function buildMonthCard({ summary, month, unfinished, sample, cleaningCount, householdName, showTotal, showNames }: {
  summary: MonthSummary;
  month: string;
  unfinished: boolean;
  sample: boolean;
  cleaningCount: number;
  householdName: string;
  showTotal: boolean;
  showNames: boolean;
}): MonthCard {
  return {
    month, unfinished, sample, cleaningCount,
    expenseCount: summary.expenseCount,
    topCategory: summary.categories[0].category,
    ...(showTotal && { totalCents: summary.totalCents }),
    ...(showNames && { household: { name: householdName, members: summary.members.filter((member) => member.active).map((member) => member.name) } }),
  };
}

export type CardColor = "text" | "muted" | "accent" | "onAccent";
export type CardText = { text: string; x: number; y: number; size: number; weight: number; color: CardColor };
export type CardBox = { x: number; y: number; width: number; height: number; radius: number; color: "surface" | "border" | "accentFill" };
export type CardLayout = { boxes: CardBox[]; texts: CardText[]; description: string };
/** Width in pixels of one line of text. */
export type Measure = (text: string, size: number, weight: number) => number;

const MARGIN = 80;
const PADDING = 60;
const WIDTH = CARD_WIDTH - 2 * MARGIN;
const INNER = WIDTH - 2 * PADDING;
const BOLD = 750;

const names = new Intl.ListFormat("tr-TR");
const letters = new Intl.Segmenter("tr-TR", { granularity: "grapheme" });

/** Breaks between words; only a word wider than the line itself is split, always between two letters. */
export function wrapText(text: string, width: number, measure: (text: string) => number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= width) { line = joined; continue; }
    if (line) lines.push(line);
    line = "";
    for (const { segment } of letters.segment(word)) {
      if (line && measure(line + segment) > width) { lines.push(line); line = ""; }
      line += segment;
    }
  }
  return [...lines, line];
}

/** All names on up to three lines, in smaller letters if needed; otherwise as many as fit and "ve 3 kişi daha". */
function memberText(members: string[], measure: Measure) {
  const lines = (shown: number, size: number) => {
    const rest = members.length - shown;
    const text = names.format([...members.slice(0, shown), ...(rest ? [`${rest} kişi daha`] : [])]);
    return wrapText(text, INNER, (value) => measure(value, size, 650));
  };
  for (const size of [46, 40, 34]) {
    if (lines(members.length, size).length <= 3) return { size, lines: lines(members.length, size) };
  }
  let shown = Math.max(1, members.length - 1);
  while (shown > 1 && lines(shown, 34).length > 3) shown--;
  return { size: 34, lines: lines(shown, 34) };
}

/** `leading` is the line height as a share of the size. */
type Line = Omit<CardText, "x" | "y"> & { leading?: number };
type Row = Line[][];

const lineHeight = ({ size, leading = 1.16 }: Line) => size * leading;
const heightOf = (lines: Line[]) => lines.reduce((sum, line) => sum + lineHeight(line), 0);

export function layoutMonthCard(card: MonthCard, address: string, measure: Measure): CardLayout {
  const boxes: CardBox[] = [];
  const texts: CardText[] = [];

  /** The largest size up to `size` that keeps the text on one line. */
  const fit = (text: string, size: number, width: number, weight = BOLD) => Math.min(size, Math.floor(size * width / measure(text, size, weight)));
  /** Shrinks for a long word before splitting it. */
  const wrap = (text: string, size: number, minimum: number, width: number, weight: number, color: CardColor): Line[] => {
    const longest = Math.min(...text.trim().split(/\s+/).map((word) => fit(word, size, width, weight)));
    const fitted = Math.max(longest, Math.min(size, minimum));
    return wrapText(text, width, (value) => measure(value, fitted, weight)).map((line) => ({ text: line, size: fitted, weight, color }));
  };
  const label = (text: string, size = 38): Line => ({ text, size, weight: 500, color: "muted" });
  const place = (lines: Line[], x: number, top: number) => {
    for (const line of lines) {
      const { text, size, weight, color } = line;
      texts.push({ text, size, weight, color, x, y: Math.round(top + lineHeight(line) / 2 + size * .3) });
      top += lineHeight(line);
    }
    return top;
  };

  if (card.sample) {
    const width = Math.ceil(measure("Örnek veri", 36, 700)) + 56;
    boxes.push({ x: CARD_WIDTH - MARGIN - width, y: 88, width, height: 68, radius: 34, color: "accentFill" });
    texts.push({ text: "Örnek veri", x: CARD_WIDTH - MARGIN - width + 28, y: 134, size: 36, weight: 700, color: "onAccent" });
  }
  let top = 208;
  if (card.household) top = place(wrap(card.household.name, 52, 34, WIDTH, 650, "accent"), MARGIN, top);
  top = place([{ text: card.month, size: fit(card.month, card.household ? 104 : 136, WIDTH), weight: BOLD, color: "text" }], MARGIN, top);
  if (card.unfinished) top = place([label("Ay henüz bitmedi")], MARGIN, top);

  const members = card.household && memberText(card.household.members, measure);
  const counts = [{ count: card.expenseCount, name: "harcama" }, ...(card.cleaningCount > 0 ? [{ count: card.cleaningCount, name: "temizlik" }] : [])]
    .map(({ count, name }) => ({ count: count.toLocaleString("tr-TR"), name }));
  const total = card.totalCents === undefined ? undefined : formatCurrency(card.totalCents);
  const rows = (scale: number): Row[] => {
    const small = Math.round(Math.max(30, Math.min(38, 50 * scale)));
    return [
      counts.map(({ count, name }): Line[] => [
        { text: count, size: fit(count, 150 * scale, INNER / counts.length - 24), weight: BOLD, color: "text", leading: .98 }, label(name, small),
      ]),
      [[label("En çok harcanan kategori", small), ...wrap(card.topCategory, 92 * scale, 36, INNER, BOLD, "accent")]],
      ...(total ? [[[label("Toplam harcama", small), { text: total, size: fit(total, 92 * scale, INNER), weight: BOLD, color: "text" } satisfies Line]]] : []),
      ...(members ? [[[label("Evdekiler", small), ...members.lines.map((text): Line => ({ text, size: members.size, weight: 650, color: "text" }))]]] : []),
    ];
  };

  // The panel always fills the card: few facts are written large, many or long ones smaller.
  const panel = { x: MARGIN, y: Math.round(top + 36), width: WIDTH, radius: 48, color: "surface" as const };
  const height = CARD_HEIGHT - 138 - panel.y;
  const rowHeight = (row: Row) => Math.max(...row.map(heightOf));
  let chosen: Row[];
  let free: number;
  let scale = 1.5;
  do {
    chosen = rows(scale);
    free = height - chosen.reduce((sum, row) => sum + rowHeight(row), 0);
    scale -= .05;
  } while (free < chosen.length * 52 && scale > .4);
  boxes.push({ ...panel, height });
  const space = free / chosen.length;
  let rowTop = panel.y;
  chosen.forEach((row, index) => {
    if (index > 0) boxes.push({ x: MARGIN + PADDING, y: Math.round(rowTop) - 1, width: INNER, height: 2, radius: 0, color: "border" });
    row.forEach((lines, column) => place(lines, MARGIN + PADDING + column * (INNER / row.length), rowTop + space / 2));
    rowTop += rowHeight(row) + space;
  });

  texts.push({ text: address, x: MARGIN, y: CARD_HEIGHT - 70, size: fit(address, 34, WIDTH, 500), weight: 500, color: "muted" });

  const description = [
    card.sample ? `Örnek veri. ${card.month}` : card.month,
    card.unfinished && "Ay henüz bitmedi",
    counts.map(({ count, name }) => `${count} ${name}`).join(", "),
    `En çok harcanan kategori: ${card.topCategory}`,
    total && `Toplam harcama: ${total}`,
    card.household && members && `Ev: ${card.household.name}. Evdekiler: ${members.lines.join(" ")}`,
  ].filter(Boolean).join(". ") + ".";
  return { boxes, texts, description };
}
