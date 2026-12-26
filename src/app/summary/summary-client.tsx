"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { formatCurrency } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import { previousMonth, type MonthSummary } from "@/features/household/month-summary";
import type { Member } from "@/features/household/types";
import { useHouseholdData } from "@/features/household/use-household-data";
import MonthCardAction from "./month-card";
import HouseholdNavigation from "../_components/household-navigation";
import { PersonTile } from "../_components/person";
import DemoNavigation from "../deneme/demo-navigation";

const monthFormat = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
const monthLabel = (month: string) => monthFormat.format(new Date(`${month}-01T12:00:00Z`));

export function SummaryLoading() {
  return <main className="dashboard-shell"><div className="dashboard-loading" role="status">Aylık özet hazırlanıyor…</div></main>;
}

export default function SummaryClient() {
  const [month, setMonth] = useState(() => localDateInputValue().slice(0, 7));
  const household = useHouseholdData(useSearchParams().get("household"), { members: true, summaryMonth: month });
  return <SummaryView household={household} month={month} onMonthChange={setMonth} />;
}

/** Also shows the sample household at `/deneme/ozet`, so it must read the data only from `household`. */
export function SummaryView({ household, month, onMonthChange: setMonth }: {
  household: ReturnType<typeof useHouseholdData>;
  month: string;
  onMonthChange: (month: string) => void;
}) {
  const router = useRouter();
  const currentMonth = localDateInputValue().slice(0, 7);
  const { members, session, summary } = household;
  const [recordedMonths, setRecordedMonths] = useState<string[]>([]);
  // The month list stays in place while another month loads.
  if (summary && summary.months !== recordedMonths) setRecordedMonths(summary.months);
  const withoutHome = household.remote && Boolean(household.account)
    && !household.membershipLoading && !household.membershipError && !session;

  useEffect(() => {
    if (household.signedOut) window.location.replace("/");
    else if (withoutHome) router.replace("/homes");
  }, [withoutHome, household.signedOut, router]);

  if (withoutHome || household.signedOut || household.membershipLoading || household.membersLoading) return <SummaryLoading />;
  if (!session || !members) {
    const error = household.membershipError ?? household.membersError;
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <h1>Aylık özet açılamadı.</h1>
          <p>{error ? householdErrorMessage(error, "Ev bilgileri yüklenemedi.") : "Önce bir eve giriş yapmalısın."}</p>
          {error != null && <button className="primary-action" onClick={household.retry} type="button">Tekrar dene</button>}
          <Link className="secondary-action" href="/homes">Evlerime git</Link>
        </div>
      </main>
    );
  }

  const months = [...new Set([...recordedMonths, currentMonth, month])].sort().reverse();
  const position = months.indexOf(month);
  const error = household.membershipError ?? household.membersError ?? household.summaryError;

  return (
    <main className="dashboard-shell">
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      {household.demo ? <DemoNavigation current="summary" householdName={session.householdName} memberCount={members.length} /> : <HouseholdNavigation
        current="summary"
        householdId={session.householdId}
        householdName={session.householdName}
        memberCount={members.filter((member) => member.active).length}
      />}
      <div className="summary-main" id="main-content" tabIndex={-1}>
        <header className="summary-heading">
          <h1 className="page-title">Aylık özet</h1>
          <div className="summary-months" role="group" aria-label="Ay seç">
            <button className="icon-button" aria-label="Önceki kayıtlı ay" disabled={position === months.length - 1} onClick={() => setMonth(months[position + 1])} type="button"><ChevronLeft aria-hidden="true" size={20} /></button>
            <select className="select-field" aria-label="Ay" onChange={(event) => setMonth(event.target.value)} value={month}>
              {months.map((value) => <option key={value} value={value}>{monthLabel(value)}</option>)}
            </select>
            <button className="icon-button" aria-label="Sonraki kayıtlı ay" disabled={position === 0} onClick={() => setMonth(months[position - 1])} type="button"><ChevronRight aria-hidden="true" size={20} /></button>
          </div>
        </header>
        {error != null && (
          <p className="inline-error" role="alert">
            {householdErrorMessage(error, "Aylık özet yüklenemedi.")} <button className="secondary-action" onClick={household.retry} type="button">Tekrar dene</button>
          </p>
        )}
        {summary
          ? <Summary members={members} summary={summary} month={month} unfinished={month === currentMonth} accountHref={household.demo ? "/deneme" : `/dashboard?household=${encodeURIComponent(session.householdId)}`}
              card={summary.expenseCount > 0 && <MonthCardAction key={month} summary={summary} month={month} monthName={monthLabel(month)} unfinished={month === currentMonth} householdName={session.householdName} sample={household.demo} cleaningHouseholdId={household.remote ? session.householdId : undefined} />} />
          : household.summaryLoading && <p className="summary-panel" role="status">Aylık özet hazırlanıyor…</p>}
      </div>
    </main>
  );
}

function comparison({ totalCents, previousTotalCents }: MonthSummary, month: string) {
  const previous = monthLabel(previousMonth(month));
  if (previousTotalCents === 0) return `${previous} için harcama kaydı yok.`;
  const difference = totalCents - previousTotalCents;
  if (difference === 0) return `${previous} ile aynı.`;
  return `${previous} toplamından ${formatCurrency(Math.abs(difference))} ${difference > 0 ? "fazla" : "az"}.`;
}

function Summary({ members, summary, month, unfinished, accountHref, card }: { members: Member[]; summary: MonthSummary; month: string; unfinished: boolean; accountHref: string; card: ReactNode }) {
  const largest = summary.categories[0]?.totalCents ?? 0;
  return (
    <>
      <div className="summary-overview">
        <section className="summary-panel summary-total" aria-labelledby="summary-total-title">
          <h2 id="summary-total-title">Toplam harcama</h2>
          <strong>{formatCurrency(summary.totalCents)}</strong>
          <p>{summary.expenseCount} harcama</p>
          <p>{comparison(summary, month)}{unfinished && " Bu ay henüz bitmedi."}</p>
          {card}
        </section>

        <section className="summary-panel summary-categories" aria-labelledby="summary-categories-title">
          <h2 id="summary-categories-title">Neye harcandı?</h2>
          {summary.categories.length === 0 ? <p>Bu ay için harcama kaydı yok.</p> : (
            <ul>
              {summary.categories.map(({ category, totalCents }) => (
                <li key={category}>
                  <span>{category}</span>
                  <strong>{formatCurrency(totalCents)}</strong>
                  <span className="summary-bar" aria-hidden="true"><span style={{ width: `${(totalCents / largest) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="summary-panel summary-people" aria-labelledby="summary-people-title">
        <h2 id="summary-people-title">Kim ne kadar?</h2>
        <p><strong>Ödediği</strong>, harcama yapılırken kendi cebinden çıkan tutar. <strong>Payına düşen</strong>, bütün harcamalardan ona ait kısım.</p>
        <ul>
          {summary.members.map((member) => (
            <li key={member.memberId}>
              <PersonTile members={members} memberId={member.memberId} />
              <h3>{member.name}{!member.active && <small> ayrıldı</small>}</h3>
              <dl>
                <div><dt>Ödediği</dt><dd>{formatCurrency(member.paidCents)}</dd></div>
                <div><dt>Payına düşen</dt><dd>{formatCurrency(member.shareCents)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
        <p>Bu liste borcu göstermez; ev arkadaşlarının birbirine yaptığı ödemeler dahil değildir. Güncel borç ve alacak <Link href={accountHref}>Ev hesabı</Link> sayfasında.</p>
      </section>
    </>
  );
}
