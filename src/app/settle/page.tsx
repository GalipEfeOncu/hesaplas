"use client";

import Link from "next/link";
import BrandLink from "../_components/brand-logo";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Home, LockKeyhole, Settings } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { calculateBalances, formatCurrency, simplifyDebts } from "@/features/household/calculations";
import { closeRemoteSettlement } from "@/features/household/data-service";
import { saveLocalExpenses, saveLocalDebtPayments, saveLocalSettlementRuns } from "@/features/household/local-store";
import { useHouseholdData } from "@/features/household/use-household-data";
import type { SettlementRun } from "@/features/household/types";
import "./settle.css";

export default function SettlePage() {
  return <Suspense fallback={<SettlementLoading />}><SettlementRoute /></Suspense>;
}

function SettlementLoading() {
  return <main className="dashboard-shell"><div className="dashboard-loading" role="status">Ev hesabı yükleniyor…</div></main>;
}

function SettlementRoute() {
  const household = useHouseholdData(useSearchParams().get("household"), { members: true, ledger: true, runs: true });
  return <Settlement key={JSON.stringify([household.scope, household.session?.householdId])} household={household} />;
}

function Settlement({ household }: { household: ReturnType<typeof useHouseholdData> }) {
  const { account, ledger, members, remote, runs, session } = household;
  const data = account && session && members && ledger ? { account, session, members, ...ledger, runs } : null;
  const loading = household.membershipLoading || household.membersLoading || household.ledgerLoading;
  const dataError = household.membershipError ?? household.membersError ?? household.ledgerError;
  const [closedRunId, setClosedRunId] = useState<string | null>(null);
  const closedRun = runs.find((run) => run.id === closedRunId);
  const [closeArmed, setCloseArmed] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [closing, setClosing] = useState(false);
  const openConfirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasCloseArmedRef = useRef(false);

  useEffect(() => {
    if (closeArmed) confirmButtonRef.current?.focus();
    else if (wasCloseArmedRef.current) openConfirmButtonRef.current?.focus();
    wasCloseArmedRef.current = closeArmed;
  }, [closeArmed]);

  const openExpenses = useMemo(() => ledger?.expenses.filter((expense) => !expense.settlementRunId) ?? [], [ledger]);
  const openPayments = useMemo(() => ledger?.debtPayments.filter((payment) => !payment.settlementRunId) ?? [], [ledger]);
  const balances = useMemo(() => calculateBalances(members?.filter((member) => member.active) ?? [], openExpenses, openPayments), [members, openExpenses, openPayments]);
  const transfers = useMemo(() => simplifyDebts(balances), [balances]);
  const memberById = new Map((data?.members ?? []).map((member) => [member.id, member]));
  const canWrite = Boolean(data && (!remote || data.account.hasGoogleIdentity));
  const hasOpenItems = openExpenses.length > 0 || openPayments.length > 0;

  async function closeCurrentPeriod() {
    if (!data || !canWrite || !hasOpenItems) return;
    setClosing(true);
    try {
      if (remote) {
        const expenseIds = openExpenses.map((expense) => expense.id);
        const runId = await closeRemoteSettlement(data.session, expenseIds);
        household.refreshAfterWrite({ expenseIds, paymentIds: openPayments.map((payment) => payment.id) });
        setClosedRunId(runId);
      } else {
        const run: SettlementRun = { id: `settlement-${crypto.randomUUID()}`, householdId: data.session.householdId, createdAt: new Date().toISOString(), expenseIds: openExpenses.map((expense) => expense.id), paymentIds: openPayments.map((payment) => payment.id), transfers };
        const expenses = data.expenses.map((expense) => openExpenses.some((openExpense) => openExpense.id === expense.id) ? { ...expense, settlementRunId: run.id } : expense);
        const debtPayments = data.debtPayments.map((payment) => openPayments.some((openPayment) => openPayment.id === payment.id) ? { ...payment, settlementRunId: run.id } : payment);
        const runs = [run, ...data.runs];
        saveLocalExpenses(data.session, expenses);
        saveLocalDebtPayments(data.session, debtPayments);
        saveLocalSettlementRuns(data.session, runs);
        household.updateOpen({ members: data.members, expenses, debtPayments }, runs);
        setClosedRunId(run.id);
      }
    } catch (closeFailure) {
      setLoadError(closeFailure instanceof Error ? closeFailure.message : "Hesap kapatılamadı.");
      setCloseArmed(false);
    } finally {
      setClosing(false);
    }
  }

  if (!data && loading) return <SettlementLoading />;

  if (!data) {
    if (dataError) {
      const message = dataError instanceof Error ? dataError.message : typeof dataError === "object" && "message" in dataError
        ? String(dataError.message) : "Açık hesap yüklenemedi.";
      return <main className="dashboard-shell"><div className="empty-dashboard"><span className="empty-dashboard-icon"><Home size={25} /></span><h1>Açık hesap yüklenemedi.</h1><p>{message}</p><p className="recovery-hint">Bağlantını kontrol edip yeniden deneyebilirsin.</p><Link className="primary-action" href="/start">Google ile devam et <ArrowRight size={17} /></Link><button className="secondary-action" onClick={household.retry} type="button">Tekrar dene</button></div></main>;
    }
    return <main className="dashboard-shell"><div className="empty-dashboard"><span className="empty-dashboard-icon"><Home size={25} /></span><h1>Önce evini aç.</h1><p>Google hesabınla giriş yapınca üyesi olduğun evin açık hesabı görünür.</p><Link className="primary-action" href="/start">Google ile devam et <ArrowRight size={17} /></Link></div></main>;
  }

  const dashboardHref = `/dashboard?household=${encodeURIComponent(data.session.householdId)}`;

  return (
    <main className="settle-shell dashboard-shell">
      <header className="account-header">
        <BrandLink prefetch={false} />
        <div className="account-household">
          <span className="account-household__name" title={data.session.householdName}>{data.session.householdName}</span>
          <span className="account-member-count">{data.members.filter((member) => member.active).length} kişi</span>
        </div>
        <div className="settle-header-tools">
          <Link className="settings-entry" href={`/settings?household=${encodeURIComponent(data.session.householdId)}`} aria-label="Ayarlar"><Settings aria-hidden="true" size={19} /><span>Ayarlar</span></Link>
          <Link className="header-back" href={dashboardHref} aria-label="Ev hesabına dön"><ArrowLeft aria-hidden="true" size={16} /> Ev hesabı</Link>
        </div>
      </header>

      {remote && !data.account.hasGoogleIdentity && (
        <aside className="account-upgrade">
          <p>{data.account.isAnonymous ? "Bu ev anonim oturumda açık." : "Bu hesap Google kimliğine bağlı değil."} Dönemi kapatmak için Google hesabını bağla.</p>
          <Link className="secondary-action google-action" href="/start?mode=create">Google hesabını bağla</Link>
        </aside>
      )}

      <section className="settle-main" aria-labelledby="settle-title">
        <div className="settle-heading">
          <div>
            <h1 id="settle-title">Hesabı birlikte gözden geçirin</h1>
            <p>Açık gider ve ödemelerden çıkan öneriye bakın. Dönemi ne zaman kapatacağınıza ev arkadaşlarınızla birlikte karar verin.</p>
          </div>
          <p className="settle-rule"><LockKeyhole aria-hidden="true" size={17} /> Kapatınca açık giderler ve ödemeler geçmişe eklenir. Para gönderilmez.</p>
        </div>

        {loadError && <p className="inline-error" role="alert">{loadError}</p>}
        {dataError != null && <p className="inline-error" role="alert">Ev verileri güncellenemedi. <button type="button" className="secondary-action" onClick={household.retry}>Tekrar dene</button></p>}

        {closedRunId ? (
          <section className="settle-success" aria-labelledby="settle-success-title" aria-live="polite">
            <span className="success-icon"><CheckCircle2 aria-hidden="true" size={25} /></span>
            <h2 id="settle-success-title">Dönem kapandı.</h2>
            <p>{closedRun ? `${closedRun.expenseIds.length} gider ve ${closedRun.paymentIds?.length ?? 0} ödeme` : "Dönemin giderleri ve ödemeleri"} bu evin hesap geçmişine taşındı. Yeni giderler açık hesapta görünür.</p>
            <p className="settle-success-reassurance">Bu işlem para göndermez; yalnızca kayıtları geçmişe taşır.</p>
            <Link className="primary-action" href={dashboardHref}>Ev hesabına dön <ArrowRight aria-hidden="true" size={17} /></Link>
          </section>
        ) : (
          <>
            <section className="transfer-card" aria-labelledby="transfer-title">
              <div className="transfer-card-head">
                <div><h2 id="transfer-title">Kim kime ödeyecek?</h2><p>{openExpenses.length} açık gider · {openPayments.length} yapılan ödeme · güncel bakiye</p></div>
                <span className="transfer-count">{transfers.length} öneri</span>
              </div>
              {!hasOpenItems ? (
                <div className="settle-empty">
                  <CheckCircle2 aria-hidden="true" size={24} />
                  <h3>Açık hesap yok.</h3>
                  <p>Yeni bir gider veya ödeme kaydedildiğinde öneri burada görünür.</p>
                  <Link className="text-action" href={dashboardHref}>Ev hesabına dön <ArrowRight aria-hidden="true" size={15} /></Link>
                </div>
              ) : transfers.length === 0 ? (
                <div className="settle-empty">
                  <CheckCircle2 aria-hidden="true" size={24} />
                  <h3>Herkes dengede.</h3>
                  <p>Şu anki açık gider ve ödemelere göre kimsenin birbirine ödeme yapması gerekmiyor.</p>
                </div>
              ) : (
                <div className="transfer-list">
                  {transfers.map((transfer) => (
                    <div className="transfer-row" key={`${transfer.fromMemberId}-${transfer.toMemberId}`}>
                      <div className="transfer-person"><span>{memberById.get(transfer.fromMemberId)?.name}</span><small>ödeyecek</small></div>
                      <span className="transfer-arrow" aria-hidden="true"><ArrowRight size={17} /></span>
                      <div className="transfer-person transfer-person--receiver"><span>{memberById.get(transfer.toMemberId)?.name}</span><small>alacak</small></div>
                      <b>{formatCurrency(transfer.amountCents)}</b>
                    </div>
                  ))}
                </div>
              )}

              {hasOpenItems && (
                <div className="settle-card-foot">
                  <p>Bu işlem {openExpenses.length} gider ve {openPayments.length} yapılan ödemeyi geçmişe taşır; para göndermez.</p>
                  {!canWrite ? (
                    <Link className="primary-action" href="/start?mode=create">Google hesabını bağla <ArrowRight aria-hidden="true" size={17} /></Link>
                  ) : !closeArmed ? (
                    <button className="primary-action" disabled={closing} onClick={() => setCloseArmed(true)} ref={openConfirmButtonRef} type="button">Dönemi kapat <CheckCircle2 aria-hidden="true" size={17} /></button>
                  ) : (
                    <div className="settle-confirm" role="group" aria-label="Dönemi kapatma onayı">
                      <p>{openExpenses.length} gider ve {openPayments.length} ödeme geçmişe taşınacak. Para transferi yapılmayacak.</p>
                      <div>
                        <button className="primary-action" disabled={closing} onClick={() => void closeCurrentPeriod()} ref={confirmButtonRef} type="button">{closing ? "Kayıtlar taşınıyor…" : "Evet, dönemi kapat"}</button>
                        <button className="secondary-action" disabled={closing} onClick={() => setCloseArmed(false)} type="button">Geri dön</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="settlement-history" aria-labelledby="history-title">
              <div className="history-heading"><h2 id="history-title">Hesap geçmişi</h2>{!household.runsLoading && !household.runsError && <span>{data.runs.length} kapanış</span>}</div>
              {household.runsError != null && <p className="history-empty" role="alert">Hesap geçmişi güncellenemedi. <button type="button" className="secondary-action" onClick={() => void household.refreshRuns(true)}>Tekrar dene</button></p>}
              {household.runsLoading ? <p className="history-empty" role="status">Hesap geçmişi yükleniyor…</p> : data.runs.length === 0 ? (
                !household.runsError &&
                <p className="history-empty">Kapatılan dönemler burada listelenir.</p>
              ) : (
                data.runs.map((run) => (
                  <div className="settlement-history-row" key={run.id}>
                    <span><CheckCircle2 aria-hidden="true" size={15} /> {new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(run.createdAt))}</span>
                    <b>{run.expenseIds.length} harcama · {run.paymentIds?.length ?? 0} yapılan ödeme</b>
                    <strong>{run.transfers.length} önerilen ödeme</strong>
                  </div>
                ))
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
