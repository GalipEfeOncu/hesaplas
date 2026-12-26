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
  const nut = "M10.7 3.7a2.6 2.6 0 0 1 2.6 0l5 2.9a2.6 2.6 0 0 1 1.3 2.25v5.8a2.6 2.6 0 0 1-1.3 2.25l-5 2.9a2.6 2.6 0 0 1-2.6 0l-5-2.9a2.6 2.6 0 0 1-1.3-2.25v-5.8a2.6 2.6 0 0 1 1.3-2.25z";
  return (
    <SectionIcon fill={nut}>
      <path d={nut} />
      <circle cx="12" cy="11.75" r="3" />
    </SectionIcon>
  );
}

/** A paint roller for the walls. */
export function AppearanceIcon() {
  const roller = "M5.8 3.8h9.9a1.8 1.8 0 0 1 1.8 1.8v2.2a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 7.8V5.6a1.8 1.8 0 0 1 1.8-1.8z";
  return (
    <SectionIcon fill={roller}>
      <path d={roller} />
      <path d="M17.5 6.7h.9A1.6 1.6 0 0 1 20 8.3v2.4a1.6 1.6 0 0 1-1.6 1.6h-6a1.6 1.6 0 0 0-1.6 1.6v1" />
      <path d="M10.4 14.9h.8a1.2 1.2 0 0 1 1.2 1.2v3.2a1.2 1.2 0 0 1-1.2 1.2h-.8a1.2 1.2 0 0 1-1.2-1.2v-3.2a1.2 1.2 0 0 1 1.2-1.2z" />
    </SectionIcon>
  );
}

/** Two sliders. */
export function InterfaceIcon() {
  const knobs = "M11.7 8a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0M6.7 16a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0";
  return (
    <SectionIcon fill={knobs}>
      <path d={knobs} />
      <path d="M3.5 8h8.2M17.3 8h3.2M3.5 16h3.2M12.3 16h8.2" />
    </SectionIcon>
  );
}

/** Two people under one roof. */
export function HousematesIcon() {
  return (
    <SectionIcon fill="M4.6 20.5a3.7 3.7 0 0 1 7.4 0zM12 20.5a3.7 3.7 0 0 1 7.4 0z">
      <path d="m2.8 10.6 7.9-6.3a2 2 0 0 1 2.6 0l7.9 6.3" />
      <circle cx="8.3" cy="12.7" r="1.9" />
      <circle cx="15.7" cy="12.7" r="1.9" />
      <path d="M4.6 20.5a3.7 3.7 0 0 1 7.4 0 3.7 3.7 0 0 1 7.4 0" />
    </SectionIcon>
  );
}

/** A page of records with a clock. */
export function HistoryIcon() {
  const clock = "M11.9 16.3a4.4 4.4 0 1 0 8.8 0 4.4 4.4 0 1 0-8.8 0";
  return (
    <SectionIcon fill={clock}>
      <path d={clock} />
      <path d="M18.4 9V5.7A2.7 2.7 0 0 0 15.7 3H6.9a2.7 2.7 0 0 0-2.7 2.7v12.6A2.7 2.7 0 0 0 6.9 21h2.6M8 7.8h6.6M8 11.6h2.8M16.3 14.2v2.3l1.5.9" />
    </SectionIcon>
  );
}

/** A phone that rings. */
export function PhoneBellIcon() {
  const bell = "M12 17.8c1.1-1 1.1-2.2 1.1-3.5a3.2 3.2 0 0 1 6.4 0c0 1.3 0 2.5 1.1 3.5z";
  return (
    <SectionIcon fill={bell}>
      <path d={bell} />
      <path d="M17.2 8V5.7A2.7 2.7 0 0 0 14.5 3H7.2a2.7 2.7 0 0 0-2.7 2.7v12.6A2.7 2.7 0 0 0 7.2 21h4M9.4 6.2h2.9M15.5 20.7h1.6" />
    </SectionIcon>
  );
}

/** A paper plane. */
export function TelegramIcon() {
  const plane = "M20.6 4.1 3.8 10.6a.7.7 0 0 0 0 1.3l4.5 1.7 1.9 5.6a.7.7 0 0 0 1.2.2l2.4-2.8 4.2 3.1a.7.7 0 0 0 1.1-.4z";
  return (
    <SectionIcon fill={plane}>
      <path d={plane} />
      <path d="m8.3 13.6 7.4-5" />
    </SectionIcon>
  );
}

/** A card with someone's name on it. */
export function ProfileIcon() {
  return (
    <SectionIcon fill="M5.8 16.4a3.4 3.4 0 0 1 6.6 0z">
      <rect x="3" y="4.8" width="18" height="14.4" rx="2.7" />
      <circle cx="9.1" cy="10.2" r="2.1" />
      <path d="M5.8 16.4a3.4 3.4 0 0 1 6.6 0M15.4 10h2.4M15.4 13.6h2.4" />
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
