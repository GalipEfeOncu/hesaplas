import { payableBalances, simplifyDebts } from "../household/calculations";

export type OpenBalance = { id: string; name: string; amount: number };

/** What `telegram_household_state` returns. */
export type HouseholdState = {
  today: string;
  balances: OpenBalance[];
  pending: Array<{ from_id: string; to_id: string; from: string; to: string; amount: number }>;
  shopping: string[];
  cleaning: Array<{ area: string; name: string; date: string }>;
  recurring: Array<{ description: string; amount: number; day: number; waiting: boolean; due_today: boolean }>;
  week: { expense_total: number; expense_count: number; cleaning_count: number };
};

/** The same list as "Kim kime ödeyecek?" on the screen. */
export function openTransfers(balances: OpenBalance[], pending: HouseholdState["pending"] = []) {
  const names = new Map(balances.map(({ id, name }) => [id, name]));
  const payable = payableBalances(
    balances.map(({ id, amount }) => ({ memberId: id, amountCents: amount })),
    pending.map(({ from_id, to_id, amount }) => ({ fromMemberId: from_id, toMemberId: to_id, amountCents: amount })),
  );
  return simplifyDebts(payable).map(({ fromMemberId, toMemberId, amountCents }) => ({
    from: names.get(fromMemberId)!, to: names.get(toMemberId)!, amount: amountCents,
  }));
}
