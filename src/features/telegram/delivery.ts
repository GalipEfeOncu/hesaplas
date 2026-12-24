import { formatCurrency } from "../household/calculations";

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
export type PaymentDeletionDetails = { actor: string; amount: number; date: string; description: string; from: string; to: string };

const CALENDAR_DATE = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "UTC" });
const formatDate = (date: string) => CALENDAR_DATE.format(new Date(date));

/** Telegram rejects messages over 4096 characters, so a long list ends with the number of people left out. */
function nameList(label: string, names: string[]) {
  let list = label + ": ";
  for (const [index, name] of names.entries()) {
    if (list.length + name.length > 3100) return list + "… (+" + (names.length - index) + " kişi)";
    list += (index ? ", " : "") + name;
  }
  return list;
}

export function expenseMessage(expense: ExpenseDetails) {
  const lines = [
    expense.creator + " bir harcama ekledi.",
    expense.description + " · " + formatCurrency(expense.amount),
    "Kategori: " + expense.category.slice(0, 120),
  ];
  if (expense.payer) lines.push("Ödeyen: " + expense.payer);
  if (expense.participants?.length) lines.push(nameList("Paya dahil olanlar", expense.participants));
  return lines.join("\n");
}

export function expenseUpdateMessage(expense: ExpenseUpdateDetails) {
  const { previous } = expense;
  const lines = [
    expense.actor + " bir harcamayı düzenledi.",
    expense.description + " · " + formatCurrency(expense.amount),
  ];
  const change = (label: string, before: string, after: string) => {
    if (before !== after) lines.push(label + ": " + before + " → " + after);
  };
  change("Açıklama", previous.description, expense.description);
  change("Tutar", formatCurrency(previous.amount), formatCurrency(expense.amount));
  change("Kategori", previous.category, expense.category);
  change("Tarih", formatDate(previous.date), formatDate(expense.date));
  change("Ödeyen", previous.payer, expense.payer);

  const shareKey = (shares: ExpenseSnapshot["shares"]) => shares.map((share) => share.id + share.amount).join();
  if (shareKey(previous.shares) !== shareKey(expense.shares)) {
    lines.push(nameList("Yeni paylar", expense.shares.map((share) => share.name + " " + formatCurrency(share.amount))));
  }
  return lines.join("\n");
}

export function expenseDeletionMessage(expense: ExpenseDeletionDetails) {
  const lines = [
    expense.actor + " bir harcamayı sildi.",
    expense.description + " · " + formatCurrency(expense.amount),
    "Tarih: " + formatDate(expense.date),
    "Ödeyen: " + expense.payer,
  ];
  if (expense.shares.length) lines.push(nameList("Paya dahil olanlar", expense.shares.map((share) => share.name)));
  return lines.join("\n");
}

export function paymentDeletionMessage(payment: PaymentDeletionDetails) {
  const lines = [
    payment.actor + " bir ödeme kaydını sildi.",
    payment.from + " → " + payment.to + " · " + formatCurrency(payment.amount),
    "Tarih: " + formatDate(payment.date),
  ];
  if (payment.description) lines.push("Not: " + payment.description);
  return lines.join("\n");
}

/** Jobs queued by older database versions carry no details and get the general sentence. */
export function notificationMessage(kind: string, details: unknown) {
  switch (kind) {
    case "expenses":
      return details ? expenseMessage(details as ExpenseDetails) : "Ev hesabına yeni bir harcama eklendi.";
    case "debt_payments":
      return "Ev hesabına bir ödeme kaydedildi.";
    case "settlement_runs":
      return "Hesaplaşma dönemi kapatıldı.";
    case "expense_updated":
      return expenseUpdateMessage(details as ExpenseUpdateDetails);
    case "expense_deleted":
      return expenseDeletionMessage(details as ExpenseDeletionDetails);
    case "payment_deleted":
      return paymentDeletionMessage(details as PaymentDeletionDetails);
    default:
      return "Ev hesabında bir değişiklik yapıldı.";
  }
}

export function retryDelay(attempt: number, status?: number, retryAfter = 0) {
  const needsRepair = status === 400 || status === 403;
  const backoff = needsRepair ? 3600 : Math.min(3600, 5 * 2 ** Math.min(attempt - 1, 10));
  return Math.max(retryAfter, backoff);
}
