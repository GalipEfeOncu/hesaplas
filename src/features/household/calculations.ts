import type { Balance, DebtPayment, Expense, Member, Transfer } from "./types";

export function splitAmount(amountCents: number, participantIds: string[]) {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new Error("Amount must be a non-negative integer in cents.");
  }

  if (participantIds.length === 0) {
    throw new Error("An expense needs at least one participant.");
  }

  const uniqueParticipantIds = new Set(participantIds);
  if (uniqueParticipantIds.size !== participantIds.length) {
    throw new Error("An expense cannot contain duplicate participants.");
  }

  const baseShare = Math.floor(amountCents / participantIds.length);
  const remainder = amountCents % participantIds.length;

  return new Map(
    participantIds.map((memberId, index) => [
      memberId,
      baseShare + (index < remainder ? 1 : 0),
    ]),
  );
}

/** Mirrors `open_ledger_balances` in SQL. Pending payments change nothing. */
export function calculateBalances(
  members: Member[],
  expenses: Expense[],
  payments: DebtPayment[] = [],
): Balance[] {
  const balances = new Map(members.map((member) => [member.id, 0]));

  for (const expense of expenses) {
    if (!balances.has(expense.payerId)) {
      throw new Error(`Unknown payer: ${expense.payerId}`);
    }

    balances.set(
      expense.payerId,
      (balances.get(expense.payerId) ?? 0) + expense.amountCents,
    );

    const shares = expense.participantShares
      ? new Map(expense.participantShares.map((share) => [share.memberId, share.amountCents]))
      : splitAmount(expense.amountCents, expense.participantIds);
    const participantTotal = [...shares.values()].reduce((sum, shareCents) => sum + shareCents, 0);
    if (
      shares.size !== expense.participantIds.length
      || expense.participantIds.some((memberId) => !shares.has(memberId))
      || [...shares.values()].some((shareCents) => !Number.isSafeInteger(shareCents) || shareCents < 0)
      || participantTotal !== expense.amountCents
    ) {
      throw new Error(`Expense has invalid participant shares: ${expense.id}`);
    }

    for (const [memberId, shareCents] of shares) {
      if (!balances.has(memberId)) {
        throw new Error(`Unknown participant: ${memberId}`);
      }

      balances.set(memberId, (balances.get(memberId) ?? 0) - shareCents);
    }
  }

  for (const payment of payments) {
    if (!balances.has(payment.fromMemberId)) {
      throw new Error(`Unknown payment sender: ${payment.fromMemberId}`);
    }
    if (!balances.has(payment.toMemberId)) {
      throw new Error(`Unknown payment recipient: ${payment.toMemberId}`);
    }
    if (payment.pending) continue;

    balances.set(payment.fromMemberId, (balances.get(payment.fromMemberId) ?? 0) + payment.amountCents);
    balances.set(payment.toMemberId, (balances.get(payment.toMemberId) ?? 0) - payment.amountCents);
  }

  return members.map((member) => ({
    memberId: member.id,
    amountCents: balances.get(member.id) ?? 0,
  }));
}

type PaymentParties = Pick<DebtPayment, "fromMemberId" | "toMemberId" | "amountCents">;

/** What can still be recorded: a pending payment uses up its sender's debt and its recipient's credit. Same limit as in SQL. */
export function payableBalances(balances: Balance[], pendingPayments: PaymentParties[]): Balance[] {
  const total = (payments: PaymentParties[]) => payments.reduce((sum, payment) => sum + payment.amountCents, 0);
  return balances.map(({ memberId, amountCents }) => ({
    memberId,
    amountCents: amountCents < 0
      ? Math.min(0, amountCents + total(pendingPayments.filter((payment) => payment.fromMemberId === memberId)))
      : Math.max(0, amountCents - total(pendingPayments.filter((payment) => payment.toMemberId === memberId))),
  }));
}

/** Largest amount first. Equal amounts go by member ID, as in `close_settlement_atomic` in SQL, so the saved period matches the screen. */
const byAmount = (a: Balance, b: Balance) => b.amountCents - a.amountCents || (a.memberId < b.memberId ? -1 : 1);

export function simplifyDebts(balances: Balance[]): Transfer[] {
  const creditors = balances
    .filter((balance) => balance.amountCents > 0)
    .map((balance) => ({ ...balance }))
    .sort(byAmount);
  const debtors = balances
    .filter((balance) => balance.amountCents < 0)
    .map((balance) => ({ ...balance, amountCents: Math.abs(balance.amountCents) }))
    .sort(byAmount);

  const transfers: Transfer[] = [];
  let creditorIndex = 0;
  let debtorIndex = 0;

  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex];
    const debtor = debtors[debtorIndex];
    const amountCents = Math.min(creditor.amountCents, debtor.amountCents);

    if (amountCents > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountCents,
      });
    }

    creditor.amountCents -= amountCents;
    debtor.amountCents -= amountCents;

    if (creditor.amountCents === 0) creditorIndex += 1;
    if (debtor.amountCents === 0) debtorIndex += 1;
  }

  return transfers;
}

export function formatCurrency(amountCents: number) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function formatSignedCurrency(amountCents: number) {
  const sign = amountCents > 0 ? "+" : amountCents < 0 ? "−" : "";
  return `${sign}${formatCurrency(Math.abs(amountCents))}`;
}

export function balanceState(amountCents: number) {
  return amountCents > 0 ? "alacaklı" : amountCents < 0 ? "borçlu" : "ödeşti";
}

export function formatAmountInput(amountCents: number) {
  const fraction = amountCents % 100;
  const whole = (amountCents - fraction) / 100;
  return `${whole.toLocaleString("tr-TR")},${String(fraction).padStart(2, "0")}`;
}

const amountExpressionToken = /([+\-−*/×÷()])/;

export function isAmountExpression(value: string) {
  return amountExpressionToken.test(value);
}

export function parseAmountToCents(value: string, allowZero = false) {
  const cents = isAmountExpression(value) ? evaluateAmountExpression(value) : parseAmountLiteral(value);
  return cents !== null && Number.isSafeInteger(cents) && cents >= (allowZero ? 0 : 1) ? cents : null;
}

function parseAmountLiteral(value: string) {
  const normalized = value.trim().replace(/[₺\s]/g, "");
  if (!normalized || !/^\d+(?:[.,]\d+)*$/.test(normalized)) return null;

  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  let decimalSeparator: "," | "." | null = null;
  let groupingSeparator: "," | "." | null = null;

  if (hasComma && hasDot) {
    decimalSeparator = normalized.lastIndexOf(",") > normalized.lastIndexOf(".") ? "," : ".";
    groupingSeparator = decimalSeparator === "," ? "." : ",";
  } else if (hasComma) {
    decimalSeparator = ",";
  } else if (hasDot) {
    const dotCount = normalized.length - normalized.replace(/\./g, "").length;
    if (dotCount > 1) {
      groupingSeparator = ".";
    } else {
      const [whole, fraction = ""] = normalized.split(".");
      const looksLikeTurkishThousands = fraction.length === 3 && /^[1-9]\d{0,2}$/.test(whole);
      if (looksLikeTurkishThousands) groupingSeparator = ".";
      else if (fraction.length <= 2) decimalSeparator = ".";
      else return null;
    }
  }

  let whole = normalized;
  let fraction = "";

  if (decimalSeparator) {
    const decimalParts = normalized.split(decimalSeparator);
    if (decimalParts.length !== 2) return null;
    [whole, fraction] = decimalParts;
    if (fraction.length < 1 || fraction.length > 2) return null;
  }

  if (groupingSeparator) {
    const groups = whole.split(groupingSeparator);
    if (groups.length < 2 || !/^\d{1,3}$/.test(groups[0]) || groups.slice(1).some((group) => !/^\d{3}$/.test(group))) {
      return null;
    }
    whole = groups.join("");
  } else if (!/^\d+$/.test(whole)) {
    return null;
  }

  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

type Fraction = { numerator: bigint; denominator: bigint };

function evaluateAmountExpression(value: string) {
  // Bound the depth of nested expressions and the cost of exact arithmetic.
  if (value.length > 256) return null;
  const tokens = value.split(amountExpressionToken).map((token) => token.trim()).filter(Boolean);
  const zero = BigInt(0);
  const hundred = BigInt(100);
  let index = 0;

  function parseOperand(): Fraction | null {
    const token = tokens[index++];
    if (token === undefined) return null;
    if (token === "(") {
      const result = parseSum();
      return tokens[index++] === ")" ? result : null;
    }
    const cents = parseAmountLiteral(token);
    return cents === null ? null : { numerator: BigInt(cents), denominator: hundred };
  }

  function parseProduct(): Fraction | null {
    let result = parseOperand();
    while (result) {
      const operator = tokens[index];
      const multiply = operator === "*" || operator === "×";
      if (!multiply && operator !== "/" && operator !== "÷") break;
      index += 1;
      const operand = parseOperand();
      if (!operand || (!multiply && operand.numerator === zero)) return null;
      result = {
        numerator: result.numerator * (multiply ? operand.numerator : operand.denominator),
        denominator: result.denominator * (multiply ? operand.denominator : operand.numerator),
      };
    }
    return result;
  }

  function parseSum(): Fraction | null {
    let result = parseProduct();
    while (result) {
      const operator = tokens[index];
      if (operator !== "+" && operator !== "-" && operator !== "−") break;
      index += 1;
      const operand = parseProduct();
      if (!operand) return null;
      const left = result.numerator * operand.denominator;
      const right = operand.numerator * result.denominator;
      result = {
        numerator: operator === "+" ? left + right : left - right,
        denominator: result.denominator * operand.denominator,
      };
    }
    return result;
  }

  const result = parseSum();
  if (!result || index !== tokens.length) return null;
  let { numerator, denominator } = result;
  if (denominator < zero) {
    numerator = -numerator;
    denominator = -denominator;
  }
  if (numerator < zero) return null;

  // Round once, after all operations, to the nearest cent.
  return Number((numerator * hundred + denominator / BigInt(2)) / denominator);
}
