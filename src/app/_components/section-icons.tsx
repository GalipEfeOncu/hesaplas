import type { ReactNode } from "react";

/** The app's own icon set. The fill shows only where the section is open, see `household-navigation.css`. */
function SectionIcon({ fill, children }: { fill?: string; children: ReactNode }) {
  return (
    <svg className="section-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {fill && <path className="section-icon__fill" d={fill} />}
      {children}
    </svg>
  );
}

/** A house whose accounts are even. */
export function AccountIcon() {
  return (
    <SectionIcon fill="M5 10v8a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-8l-5.7-5a2 2 0 0 0-2.6 0z">
      <path d="M2.8 11.8 10.7 5a2 2 0 0 1 2.6 0l7.9 6.8" />
      <path d="M5 10v8a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-8M9.3 12.9h5.4M9.3 16.2h5.4" />
    </SectionIcon>
  );
}

/** A bag with a ticked item. */
export function ShoppingIcon() {
  const bag = "M4.6 9h14.8l-1 9.4a2.4 2.4 0 0 1-2.4 2.1H8a2.4 2.4 0 0 1-2.4-2.1z";
  return (
    <SectionIcon fill={bag}>
      <path d={bag} />
      <path d="M8.4 9V7.1a3.6 3.6 0 0 1 7.2 0V9M9.3 14.6l1.9 1.9 3.6-3.7" />
    </SectionIcon>
  );
}

/** A bucket full of foam. */
export function CleaningIcon() {
  const bucket = "M4.5 10.5h15l-1.3 8a2.4 2.4 0 0 1-2.4 2H8.2a2.4 2.4 0 0 1-2.4-2z";
  return (
    <SectionIcon fill={bucket}>
      <path d={bucket} />
      <path d="M6.5 10.5a2.7 2.7 0 0 1 3.2-3.6 3.3 3.3 0 0 1 6-.5 2.7 2.7 0 0 1 2.3 4.1M9 14.5V17M15 14.5V17M7 3.5h.01" />
    </SectionIcon>
  );
}

/** A calendar page with a chart on it. */
export function SummaryIcon() {
  return (
    <SectionIcon fill="M4 9.5h16V18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18z">
      <rect x="4" y="5" width="16" height="15.5" rx="2.5" />
      <path d="M8.5 3v3.6M15.5 3v3.6M8.5 16.7v-2M12 16.7v-5.5M15.5 16.7V13" />
    </SectionIcon>
  );
}

export function SettingsIcon() {
  return (
    <SectionIcon>
      <path d="M10.7 3.7a2.6 2.6 0 0 1 2.6 0l5 2.9a2.6 2.6 0 0 1 1.3 2.25v5.8a2.6 2.6 0 0 1-1.3 2.25l-5 2.9a2.6 2.6 0 0 1-2.6 0l-5-2.9a2.6 2.6 0 0 1-1.3-2.25v-5.8a2.6 2.6 0 0 1 1.3-2.25z" />
      <circle cx="12" cy="11.75" r="3" />
    </SectionIcon>
  );
}

/** A receipt with a plus. */
export function AddExpenseIcon() {
  return (
    <SectionIcon>
      <path d="M5 20.8V5.7A2.7 2.7 0 0 1 7.7 3h8.6A2.7 2.7 0 0 1 19 5.7v15.1l-2.33-1.7-2.33 1.7L12 19.1l-2.33 1.7-2.34-1.7z" />
      <path d="M12 7.8v6.6M8.7 11.1h6.6" />
    </SectionIcon>
  );
}
