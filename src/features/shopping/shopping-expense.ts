import type { ShoppingItem } from "./data-service";

/** An expense about to be entered for checked items. Its ID is chosen up front so the items can be linked to it. */
export type ShoppingExpense = { householdId: string; expenseId: string; itemIds: string[]; description: string };

const DESCRIPTION_LIMIT = 160;

/** Lists the names, ending with a count of the ones that do not fit. */
export function describeItems(names: string[]) {
  const all = names.join(", ");
  if (all.length <= DESCRIPTION_LIMIT) return all;
  for (let count = names.length - 1; count > 0; count -= 1) {
    const text = `${names.slice(0, count).join(", ")} ve ${names.length - count} ürün daha`;
    if (text.length <= DESCRIPTION_LIMIT) return text;
  }
  return `${names.length} ürün`;
}

// Kept in memory on the way from the list to the expense form, so item names never reach the address bar or its logs.
let pending: ShoppingExpense | null = null;

export function startShoppingExpense(householdId: string, items: ShoppingItem[]) {
  pending = {
    householdId, expenseId: crypto.randomUUID(), itemIds: items.map((item) => item.id), description: describeItems(items.map((item) => item.name)),
  };
}

export function pendingShoppingExpense(householdId: string) {
  return pending?.householdId === householdId ? pending : null;
}

export function clearShoppingExpense() {
  pending = null;
}
