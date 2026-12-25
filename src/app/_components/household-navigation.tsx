import { ArrowLeft, ChartNoAxesColumn, ChevronsUpDown, House, Mail, Settings, ShoppingBasket, Sparkles } from "lucide-react";
import Link from "next/link";
import { useReceivedInvites } from "@/features/household/use-household-data";
import BrandLink from "./brand-logo";
import "./household-navigation.css";

type HouseholdHeaderProps = {
  householdId: string;
  householdName: string;
  memberCount: number;
};

export function HouseholdHeader({ householdId, householdName, memberCount, backHref }: HouseholdHeaderProps & { backHref?: string }) {
  // Waiting invites are only a hint here, so a failed request shows nothing.
  const inviteCount = useReceivedInvites().receivedInvites?.length ?? 0;
  return (
    <header className="account-header">
      <BrandLink href="/homes" label="Evlerim" />
      <Link className="account-household" href="/homes" title={householdName}>
        <span className="account-household__name">{householdName}</span>
        <span className="account-member-count">{memberCount} kişi</span>
        <span className="account-household__switch"><ChevronsUpDown aria-hidden="true" size={16} /><span>Ev değiştir</span></span>
        {inviteCount > 0 && <span className="account-household__invites"><Mail aria-hidden="true" size={14} /><span>{inviteCount}<span> davetin var</span></span></span>}
      </Link>
      <div className="account-tools">
        <Link className="settings-entry" href={`/settings?household=${encodeURIComponent(householdId)}`} aria-label="Ayarlar">
          <Settings aria-hidden="true" size={19} /><span>Ayarlar</span>
        </Link>
        {backHref && <Link className="header-back account-header-back" href={backHref} aria-label="Ev hesabına dön">
          <ArrowLeft aria-hidden="true" size={17} /><span>Ev hesabı</span>
        </Link>}
      </div>
    </header>
  );
}

export default function HouseholdNavigation({ householdId, householdName, memberCount, current }: HouseholdHeaderProps & { current: "account" | "shopping" | "cleaning" | "summary" }) {
  const query = `?household=${encodeURIComponent(householdId)}`;
  return (
    <>
      <HouseholdHeader householdId={householdId} householdName={householdName} memberCount={memberCount} />
      <nav className="household-navigation" aria-label="Ev bölümleri">
        <Link href={`/dashboard${query}`} aria-current={current === "account" ? "page" : undefined}>
          <House size={17} aria-hidden="true" /> Ev hesabı
        </Link>
        <Link href={`/shopping${query}`} aria-current={current === "shopping" ? "page" : undefined}>
          <ShoppingBasket size={17} aria-hidden="true" /> Alışveriş
        </Link>
        <Link href={`/cleaning${query}`} aria-current={current === "cleaning" ? "page" : undefined}>
          <Sparkles size={17} aria-hidden="true" /> Temizlik
        </Link>
        <Link href={`/summary${query}`} aria-current={current === "summary" ? "page" : undefined}>
          <ChartNoAxesColumn size={17} aria-hidden="true" /> Özet
        </Link>
      </nav>
    </>
  );
}
