import { Calendar } from "lucide-react";
import type { ComponentProps } from "react";

/** Always shows the date as numbers, 26.12.2026. The browser's own field writes it differently on each device, so it lies invisibly on top and only does the work. */
export default function DateField({ value, ...props }: Omit<ComponentProps<"input">, "type" | "value"> & { value: string }) {
  return (
    <span className="date-field">
      <span aria-hidden="true">{value ? value.split("-").reverse().join(".") : "Tarih seç"}<Calendar size={18} /></span>
      <input {...props} type="date" value={value} />
    </span>
  );
}
