import { createClient } from "@/lib/supabase/client";

export type ShoppingItem = {
  id: string;
  name: string;
  addedBy: string | null;
  checked: boolean;
  checkedBy: string | null;
};

/** Weak shop reception can leave a request hanging. After this long the change counts as not saved. */
const WRITE_TIMEOUT_MS = 15_000;

/** Items on the list, newest first. Items that belong to an expense have left it. */
export async function loadShoppingItems(householdId: string, signal: AbortSignal): Promise<ShoppingItem[]> {
  const { data, error } = await createClient().from("shopping_items")
    .select("id,name,added_by_member_id,checked_at,checked_by_member_id")
    .eq("household_id", householdId).is("expense_id", null)
    .order("created_at", { ascending: false }).order("id")
    .abortSignal(signal);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id, name: row.name, addedBy: row.added_by_member_id, checked: row.checked_at !== null, checkedBy: row.checked_by_member_id,
  }));
}

async function write(rpc: string, params: Record<string, unknown>) {
  const { error } = await createClient().rpc(rpc, params).abortSignal(AbortSignal.timeout(WRITE_TIMEOUT_MS));
  if (error) throw error;
}

/** Repeating the call with the same ID adds nothing. */
export function addShoppingItem(householdId: string, id: string, name: string) {
  return write("add_shopping_item", { p_id: id, p_household_id: householdId, p_name: name });
}

export function setShoppingItemChecked(householdId: string, itemId: string, checked: boolean) {
  return write("set_shopping_item_checked", { p_household_id: householdId, p_item_id: itemId, p_checked: checked });
}

/** With `onlyChecked`, an item someone unchecked meanwhile stays on the list. */
export function deleteShoppingItems(householdId: string, itemIds: string[], onlyChecked: boolean) {
  return write("delete_shopping_items", { p_household_id: householdId, p_item_ids: itemIds, p_only_checked: onlyChecked });
}

/** Takes the items of a saved expense off the list. Safe to repeat. */
export function linkShoppingItems(householdId: string, expenseId: string, itemIds: string[]) {
  return write("link_shopping_items", { p_household_id: householdId, p_expense_id: expenseId, p_item_ids: itemIds });
}
