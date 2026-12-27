import Link from "next/link";
import type { ReactNode } from "react";
import type { LocalSession } from "@/features/household/local-store";
import type { Member } from "@/features/household/types";
import type { useHouseholdData } from "@/features/household/use-household-data";

/** Shows the page once the household and its members are loaded, for pages that do not work with sample data. */
export default function HouseholdGate({ household, icon, title, loadingText, signInText, unavailableText, children }: {
  household: ReturnType<typeof useHouseholdData>;
  icon: ReactNode;
  title: string;
  loadingText: string;
  signInText: string;
  unavailableText: string;
  children: (session: LocalSession, members: Member[]) => ReactNode;
}) {
  const { session, members } = household;

  if (household.remote && (household.membershipLoading || household.membersLoading)) {
    return <main className="dashboard-shell"><p className="dashboard-loading" role="status">{loadingText}</p></main>;
  }

  // A failed background refresh keeps the last data, so the form being filled in stays open.
  if ((household.membershipError && !session) || (household.membersError && !members)) {
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <h1>Ev bilgileri açılamadı.</h1>
          <p>Bağlantını ve bu eve üyeliğini kontrol et.</p>
          <button className="primary-action" onClick={household.retry} type="button">Tekrar dene</button>
          <Link className="secondary-action" href="/dashboard">Ev hesabına dön</Link>
        </div>
      </main>
    );
  }

  if (!household.remote || !session || !members) {
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <span className="empty-dashboard-icon">{icon}</span>
          <h1>{title}</h1>
          <p>{household.remote ? signInText : unavailableText}</p>
          {household.remote
            ? <Link className="primary-action" href="/start">Ev hesabına git</Link>
            : <Link className="primary-action" href="/dashboard">Ev hesabına dön</Link>}
        </div>
      </main>
    );
  }

  return children(session, members);
}
