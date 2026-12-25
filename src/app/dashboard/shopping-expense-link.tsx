import { useCallback, useEffect, useState } from "react";
import { householdErrorMessage } from "@/features/household/errors";
import type { Member } from "@/features/household/types";
import { linkShoppingItems } from "@/features/shopping/data-service";
import { clearShoppingExpense, type ShoppingExpense } from "@/features/shopping/shopping-expense";
import { newExpenseDraft, type ExpenseDraft } from "./expense-draft";

export function shoppingExpenseDraft(shopping: ShoppingExpense, members: Member[], payer: string): ExpenseDraft {
  return {
    ...newExpenseDraft(members, payer),
    description: shopping.description, category: "Market", attempt: { id: shopping.expenseId, unconfirmed: [] },
  };
}

/** Takes the items off the shopping list once their expense is saved. The expense stays either way. */
export default function ShoppingExpenseLink({ shopping, saved }: { shopping: ShoppingExpense; saved: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const link = useCallback(() => linkShoppingItems(shopping.householdId, shopping.expenseId, shopping.itemIds).then(
    () => setError(""),
    (failure) => setError(householdErrorMessage(failure, "Tekrar dene.")),
  ), [shopping]);

  // The form is open now, so opening this page again must not start the same expense twice.
  useEffect(() => clearShoppingExpense(), []);
  useEffect(() => {
    if (saved) void link();
  }, [link, saved]);

  if (!error) return null;
  return (
    <p className="inline-error" role="alert">
      Harcama kaydedildi ama ürünler alışveriş listesinden çıkarılamadı. {error}{" "}
      <button type="button" className="secondary-action" disabled={busy} onClick={() => { setBusy(true); void link().finally(() => setBusy(false)); }}>Tekrar dene</button>
    </p>
  );
}
