import { formatCurrency } from "../household/calculations";
import { openTransfers, type HouseholdState } from "./household-state";

/** Messages use Telegram's HTML. Everything people typed goes through here first. */
export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const title = (text: string) => "<b>" + escapeHtml(text) + "</b>";

const CALENDAR_DATE = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "UTC" });
export const formatDate = (date: string) => CALENDAR_DATE.format(new Date(date));

export const transferLine = ({ from, to, amount }: { from: string; to: string; amount: number }) =>
  from + " → " + to + ": " + formatCurrency(amount);

/** Telegram rejects messages over 4096 characters, so a long list ends with the number of rows left out. */
export function bulletList(rows: string[], { maxRows = 30, maxLength = 1000 } = {}) {
  const lines: string[] = [];
  let length = 0;
  for (const row of rows) {
    length += row.length + 3;
    if (lines.length === maxRows || length > maxLength) {
      lines.push("… ve " + (rows.length - lines.length) + " tane daha");
      break;
    }
    lines.push("• " + escapeHtml(row));
  }
  return lines.join("\n");
}

const section = (heading: string, body: string) => title(heading) + "\n" + body;

export function debtSection({ balances, pending }: Pick<HouseholdState, "balances" | "pending">) {
  const transfers = openTransfers(balances, pending);
  const body = [transfers.length ? bulletList(transfers.map(transferLine))
    : pending.length ? "Onay bekleyenler dışında borç yok." : "Kimsenin borcu yok."];
  if (pending.length) body.push("Onay bekleyen ödemeler:", bulletList(pending.map(transferLine), { maxLength: 500 }));
  return section("Kim kime ödeyecek?", body.join("\n"));
}

export const shoppingSection = (items: string[]) =>
  section("Alınacaklar", items.length ? bulletList(items) : "Listede alınacak bir şey yok.");

export const weekSection = ({ week }: Pick<HouseholdState, "week">) => section("Son 7 gün", [
  "Harcama: " + formatCurrency(week.expense_total) + " (" + week.expense_count + " kayıt)",
  "Temizlik: " + week.cleaning_count + " kayıt",
].join("\n"));

/** Null when a weekday has nothing to remind of. The weekly message always goes out. */
export function digestMessage(state: HouseholdState, weekly: boolean) {
  const sections: string[] = [];
  if (weekly) sections.push(debtSection(state), weekSection(state));
  if (state.shopping.length) sections.push(shoppingSection(state.shopping));
  const turns = state.cleaning.filter(({ date }) => date === state.today);
  if (turns.length) sections.push(section("Bugünkü temizlik", bulletList(turns.map(({ area, name }) => area + ": " + name), { maxLength: 500 })));
  const due = state.recurring.filter(({ due_today }) => due_today);
  if (due.length) sections.push(section("Bugün günü gelen giderler", bulletList(due.map(({ description, amount }) => description + ": " + formatCurrency(amount)), { maxLength: 500 })));
  if (!sections.length) return null;
  return [title(weekly ? "Haftalık özet" : "Günaydın"), ...sections].join("\n\n");
}
