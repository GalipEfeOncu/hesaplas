import { ArrowLeft, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";
import { useReceivedInvites } from "@/features/household/use-household-data";
import BrandLink from "./brand-logo";
import { AccountIcon, AddExpenseIcon, CleaningIcon, SettingsIcon, ShoppingIcon, SummaryIcon } from "./section-icons";
import "./household-navigation.css";

const sections = {
  account: { label: "Ev hesabı", icon: AccountIcon },
  shopping: { label: "Alışveriş", icon: ShoppingIcon },
  cleaning: { label: "Temizlik", icon: CleaningIcon },
  summary: { label: "Özet", icon: SummaryIcon },
};
export type Section = keyof typeof sections;

type NavigationProps = {
  current?: Section | "settings";
  /** The page adds the expense itself. Elsewhere the button leads to the household account. Null hides it. */
  onAddExpense?: (() => void) | null;
  /** On a phone this takes the place of the header, for a page inside a section. */
  back?: { href: string; label: string; onClick?: MouseEventHandler<HTMLAnchorElement> };
};

/** A header and a bottom bar on a phone, one rail at the side of a wide screen. */
export function NavigationFrame({ label, brand, household, links, settingsHref, addHref, current, onAddExpense, back }: NavigationProps & {
  label: string;
  brand: { href: string; label: string };
  household: ReactNode;
  links: { section: Section; href: string }[];
  settingsHref?: string;
  addHref: string;
}) {
  const middle = Math.floor(links.length / 2);
  const section = ({ section, href }: typeof links[number]) => {
    const { label, icon: Icon } = sections[section];
    return <Link href={href} key={section} aria-current={current === section ? "page" : undefined}><Icon />{label}</Link>;
  };
  const settingsCurrent = current === "settings" ? "page" : undefined;
  const add = <><span className="app-nav__add-mark"><AddExpenseIcon /></span>Harcama ekle</>;
  return (
    <div className={`app-nav${back ? " app-nav--inner" : ""}${links.length === 0 ? " app-nav--bare" : ""}`}>
      {back && <Link className="icon-button app-nav__back" href={back.href} aria-label={back.label} onClick={back.onClick}><ArrowLeft aria-hidden="true" size={22} /></Link>}
      <header className="app-nav__header">
        <BrandLink href={brand.href} label={brand.label} />
        {household}
        {settingsHref && <Link className="icon-button app-nav__settings" href={settingsHref} aria-label="Ayarlar" aria-current={settingsCurrent}><SettingsIcon /></Link>}
      </header>
      <nav className="app-nav__sections" aria-label={label}>
        {links.slice(0, middle).map(section)}
        {onAddExpense ? <button className="app-nav__add" onClick={onAddExpense} type="button">{add}</button>
          : onAddExpense === undefined && <Link className="app-nav__add" href={addHref}>{add}</Link>}
        {links.slice(middle).map(section)}
        {settingsHref && <Link className="app-nav__rail-settings" href={settingsHref} aria-current={settingsCurrent}><SettingsIcon />Ayarlar</Link>}
      </nav>
    </div>
  );
}

export default function HouseholdNavigation({ householdId, householdName, memberCount, ...navigation }: NavigationProps & {
  householdId: string;
  householdName: string;
  memberCount?: number;
}) {
  // Waiting invites are only a hint here, so a failed request shows nothing.
  const inviteCount = useReceivedInvites().receivedInvites?.length ?? 0;
  const query = `?household=${encodeURIComponent(householdId)}`;
  return (
    <NavigationFrame
      {...navigation}
      label="Ev bölümleri"
      brand={{ href: "/homes", label: "Evlerim" }}
      household={
        <Link className="app-nav__household" href="/homes" title={householdName}>
          <span className="app-nav__household-name">{householdName}</span>
          <span className="visually-hidden">{memberCount === undefined ? "." : `, ${memberCount} kişi.`} Ev değiştir</span>
          <ChevronsUpDown aria-hidden="true" size={16} />
          {inviteCount > 0 && <span className="app-nav__invites">{inviteCount}<span> davet</span><span className="visually-hidden">in var</span></span>}
        </Link>
      }
      links={[
        { section: "account", href: `/dashboard${query}` },
        { section: "shopping", href: `/shopping${query}` },
        { section: "cleaning", href: `/cleaning${query}` },
        { section: "summary", href: `/summary${query}` },
      ]}
      settingsHref={`/settings${query}`}
      addHref={`/dashboard${query}&add=expense`}
    />
  );
}
