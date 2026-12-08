import { House, Settings, Sparkles } from "lucide-react";
import Link from "next/link";
import "./household-navigation.css";

export default function HouseholdNavigation({ householdId, householdName, memberCount, current }: {
  householdId: string;
  householdName: string;
  memberCount: number;
  current: "account" | "cleaning";
}) {
  const query = `?household=${encodeURIComponent(householdId)}`;

  return (
    <>
      <header className="account-header">
        <Link className="dashboard-wordmark" href="/" prefetch={false} aria-label="Ev Hesap ana sayfa">Ev Hesap</Link>
        <div className="account-household">
          <span className="account-household__name" title={householdName}>{householdName}</span>
          <span className="account-member-count">{memberCount} kişi</span>
        </div>
        <div className="account-tools">
          <Link className="settings-entry" href={`/settings${query}`} aria-label="Ayarlar">
            <Settings aria-hidden="true" size={19} /><span>Ayarlar</span>
          </Link>
        </div>
      </header>
      <nav className="household-navigation" aria-label="Ev bölümleri">
        <Link href={`/dashboard${query}`} aria-current={current === "account" ? "page" : undefined}>
          <House size={17} aria-hidden="true" /> Ev hesabı
        </Link>
        <Link href={`/cleaning${query}`} aria-current={current === "cleaning" ? "page" : undefined}>
          <Sparkles size={17} aria-hidden="true" /> Temizlik
        </Link>
      </nav>
    </>
  );
}
