import { ChartNoAxesColumn, House } from "lucide-react";
import Link from "next/link";
import BrandLink from "../_components/brand-logo";
import "../_components/household-navigation.css";

/** The demo lists its own sections: a section that needs an account must not appear here by accident. */
export default function DemoNavigation({ householdName, memberCount, current }: {
  householdName: string;
  memberCount: number;
  current?: "account" | "summary";
}) {
  return (
    <>
      <header className="account-header">
        <BrandLink href="/deneme" label="Örnek ev hesabı" />
        <div className="demo-household">
          <span className="account-household__name">{householdName}</span>
          <span className="account-member-count">{memberCount} kişi</span>
        </div>
      </header>
      <nav className="household-navigation" aria-label="Örnek evin bölümleri">
        <Link href="/deneme" aria-current={current === "account" ? "page" : undefined}><House size={17} aria-hidden="true" /> Ev hesabı</Link>
        <Link href="/deneme/ozet" aria-current={current === "summary" ? "page" : undefined}><ChartNoAxesColumn size={17} aria-hidden="true" /> Özet</Link>
      </nav>
    </>
  );
}
