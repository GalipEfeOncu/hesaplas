import { formatCurrency } from "../household/calculations";
import { bulletList, escapeHtml, formatDate, title, transferLine } from "./format";
import { openTransfers, type OpenBalance } from "./household-state";

export type ExpenseDetails = { creator: string; amount: number; description: string; category: string; payer: string | null; participants?: string[] };

type ExpenseSnapshot = {
  amount: number;
  description: string;
  category: string;
  date: string;
  payer: string;
  shares: Array<{ id: string; name: string; amount: number }>;
};

export type ExpenseUpdateDetails = ExpenseSnapshot & { actor: string; previous: ExpenseSnapshot };
export type ExpenseDeletionDetails = ExpenseSnapshot & { actor: string };
export type PaymentDetails = { actor: string; amount: number; date: string; description: string; from: string; to: string };
type ClosingDetails = { actor: string; balances: OpenBalance[] };
type CleaningDetails = { actor: string; cleaner: string; area: string; date: string; today: boolean; next: { name: string; date: string } | null };
type ShoppingDetails = { items: Array<{ name: string; by: string }> };
type RecurringDetails = { actor: string; description: string; amount: number; category: string; day: number; payer: string };

/** A long list ends with the number of people left out, because Telegram limits the length of a message. */
function nameList(label: string, names: string[]) {
  let list = label + ": ";
  for (const [index, name] of names.entries()) {
    if (list.length + name.length > 3000) return list + "… (+" + (names.length - index) + " kişi)";
    list += (index ? ", " : "") + name;
  }
  return list;
}

/** A bold title, then one plain line per fact. */
const card = (heading: string, lines: Array<string | false | null | undefined>) =>
  [title(heading), ...lines.filter((line): line is string => Boolean(line)).map(escapeHtml)].join("\n");

const amountLine = (label: string, amount: number) => label + ": " + formatCurrency(amount);

export const expenseMessage = (expense: ExpenseDetails) => card("Yeni harcama", [
  amountLine(expense.description, expense.amount),
  "Ekleyen: " + expense.creator,
  expense.payer && "Ödeyen: " + expense.payer,
  "Kategori: " + expense.category.slice(0, 120),
  Boolean(expense.participants?.length) && nameList("Paylaşanlar", expense.participants!),
]);

export function expenseUpdateMessage(expense: ExpenseUpdateDetails) {
  const { previous } = expense;
  const change = (label: string, before: string, after: string) => before !== after && label + ": " + before + " → " + after;
  const shareKey = (shares: ExpenseSnapshot["shares"]) => shares.map((share) => share.id + share.amount).join();
  return card("Harcama düzenlendi", [
    amountLine(expense.description, expense.amount),
    "Düzenleyen: " + expense.actor,
    change("Açıklama", previous.description, expense.description),
    change("Tutar", formatCurrency(previous.amount), formatCurrency(expense.amount)),
    change("Kategori", previous.category, expense.category),
    change("Tarih", formatDate(previous.date), formatDate(expense.date)),
    change("Ödeyen", previous.payer, expense.payer),
    shareKey(previous.shares) !== shareKey(expense.shares)
      && nameList("Yeni paylar", expense.shares.map((share) => share.name + " " + formatCurrency(share.amount))),
  ]);
}

export const expenseDeletionMessage = (expense: ExpenseDeletionDetails) => card("Harcama silindi", [
  amountLine(expense.description, expense.amount),
  "Silen: " + expense.actor,
  "Tarih: " + formatDate(expense.date),
  "Ödeyen: " + expense.payer,
  expense.shares.length > 0 && nameList("Paylaşanlar", expense.shares.map((share) => share.name)),
]);

const paymentMessage = (payment: PaymentDetails) => card("Ödeme yapıldı", [
  transferLine(payment),
  payment.description && "Not: " + payment.description,
]);

export const paymentDeletionMessage = (payment: PaymentDetails) => card("Ödeme kaydı silindi", [
  transferLine(payment),
  "Silen: " + payment.actor,
  "Tarih: " + formatDate(payment.date),
  payment.description && "Not: " + payment.description,
]);

function closingMessage({ actor, balances }: ClosingDetails) {
  const transfers = openTransfers(balances);
  return card("Dönem kapandı", ["Kapatan: " + actor, transfers.length ? "Yapılacak ödemeler:" : "Kimsenin borcu kalmadı."])
    + (transfers.length ? "\n" + bulletList(transfers.map(transferLine), { maxLength: 3000 }) : "");
}

const cleaningMessage = ({ actor, cleaner, area, date, today, next }: CleaningDetails) => card("Temizlik yapıldı", [
  area + ": " + cleaner,
  !today && "Tarih: " + formatDate(date),
  actor !== cleaner && "Kaydeden: " + actor,
  next && "Sıradaki: " + next.name + ", " + formatDate(next.date),
]);

function shoppingMessage({ items }: ShoppingDetails) {
  const people = [...new Set(items.map(({ by }) => by))];
  // One person's items need no name on each row.
  const rows = items.map(({ name, by }) => people.length > 1 ? name + " (" + by + ")" : name);
  return card("Alışveriş listesine eklendi", [people.length === 1 && "Ekleyen: " + people[0]]) + "\n" + bulletList(rows, { maxLength: 3000 });
}

const recurringMessage = ({ actor, description, amount, category, day, payer }: RecurringDetails) => card("Yeni tekrarlayan gider", [
  amountLine(description, amount),
  "Her ayın " + day + ". günü",
  "Ekleyen: " + actor,
  "Ödeyen: " + payer,
  "Kategori: " + category.slice(0, 120),
]);

/** Jobs queued by older database versions carry no details and get the general sentence. */
export function notificationMessage(kind: string, details: unknown) {
  if (!details) {
    return ({
      expenses: "Ev hesabına yeni bir harcama eklendi.",
      debt_payments: "Ev hesabına bir ödeme kaydedildi.",
      settlement_runs: "Hesaplaşma dönemi kapatıldı.",
    } as Record<string, string>)[kind] ?? "Ev hesabında bir değişiklik yapıldı.";
  }
  switch (kind) {
    case "expenses": return expenseMessage(details as ExpenseDetails);
    case "expense_updated": return expenseUpdateMessage(details as ExpenseUpdateDetails);
    case "expense_deleted": return expenseDeletionMessage(details as ExpenseDeletionDetails);
    case "debt_payments": return paymentMessage(details as PaymentDetails);
    case "payment_deleted": return paymentDeletionMessage(details as PaymentDetails);
    case "settlement_runs": return closingMessage(details as ClosingDetails);
    case "cleaning_logs": return cleaningMessage(details as CleaningDetails);
    case "shopping_items": return shoppingMessage(details as ShoppingDetails);
    case "recurring_expenses": return recurringMessage(details as RecurringDetails);
    case "members": return card("Eve yeni biri katıldı", [(details as { name: string }).name]);
    default: return "Ev hesabında bir değişiklik yapıldı.";
  }
}

/** Corrections arrive without a sound. */
export const isSilent = (kind: string) => ["expense_updated", "expense_deleted", "payment_deleted"].includes(kind);

const PAGES: Record<string, { path: string; label: string }> = {
  cleaning_logs: { path: "/cleaning", label: "Temizliği aç" },
  shopping_items: { path: "/shopping", label: "Listeyi aç" },
};

export function openButton(kind: string, householdId: string, origin: string | undefined) {
  const { path, label } = PAGES[kind] ?? { path: "/dashboard", label: "Ev panosunu aç" };
  const url = new URL(path, origin);
  url.searchParams.set("household", householdId);
  return { inline_keyboard: [[{ text: label, url: url.href }]] };
}

export function retryDelay(attempt: number, status?: number, retryAfter = 0) {
  const needsRepair = status === 400 || status === 403;
  const backoff = needsRepair ? 3600 : Math.min(3600, 5 * 2 ** Math.min(attempt - 1, 10));
  return Math.max(retryAfter, backoff);
}
