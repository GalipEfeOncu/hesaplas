import type { ComponentProps } from "react";
import { formatAmountInput, isAmountExpression, parseAmountToCents } from "@/features/household/calculations";

type AmountInputProps = Pick<ComponentProps<"input">, "id" | "name" | "aria-label" | "aria-describedby" | "aria-invalid" | "placeholder" | "required"> & {
  formula?: boolean;
  initialFocus?: boolean;
  allowZero?: boolean;
  onValueChange: (value: string) => void;
  value: string;
};

export default function AmountInput({ allowZero, formula, initialFocus, onValueChange, value, ...props }: AmountInputProps) {
  function showCalculatedAmount() {
    if (!isAmountExpression(value)) return;
    const cents = parseAmountToCents(value, allowZero);
    if (cents !== null) onValueChange(formatAmountInput(cents));
  }

  return (
    <input
      {...props}
      name={props.name ?? props.id}
      autoComplete="off"
      className="amount-input"
      data-dialog-focus={initialFocus || undefined}
      inputMode={formula ? "text" : "decimal"}
      onBlur={showCalculatedAmount}
      onChange={(event) => onValueChange(event.target.value)}
      spellCheck={false}
      value={value}
    />
  );
}
