"use client";

import Link from "next/link";
import { HouseholdHeader } from "../_components/household-navigation";
import DemoNavigation from "../deneme/demo-navigation";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, ChevronDown, Clock, Home } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { calculateBalances, formatCurrency, payableBalances, simplifyDebts } from "@/features/household/calculations";
import { closeRemoteSettlement } from "@/features/household/data-service";
import { householdErrorMessage } from "@/features/household/errors";
import { saveLocalExpenses, saveLocalDebtPayments, saveLocalSettlementRuns } from "@/features/household/local-store";
import { useHouseholdData } from "@/features/household/use-household-data";
import type { Balance, Member, SettlementRun, Transfer } from "@/features/household/types";
import { pushConfigured } from "@/features/push/device";
import { PaymentDetails } from "./payment-details";
import { PaymentReminder } from "./payment-reminder";
import "./settle.css";

const settlementDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });

function transferTotal(transfers: Transfer[]) {
  return transfers.reduce((total, transfer) => total + transfer.amountCents, 0);
}

function TransferList({ transfers, memberById, paymentHref, viewerId, reminderHouseholdId, payable = [] }: {
  transfers: Transfer[];
  memberById: Map<string, Member>;
  paymentHref?: string;
  /** Set for open transfers. Payment details appear on the ones this member owes. */
  viewerId?: string;
  /** Set when this member can remind the ones who owe them. */
  reminderHouseholdId?: string;
  /** Balances without the amounts that pending payments already cover. */
  payable?: Balance[];
}) {
  const payableCents = (memberId: string) => Math.abs(payable.find((balance) => balance.memberId === memberId)?.amountCents ?? 0);
  return (
    <ul className="transfer-list">
      {transfers.map((transfer) => {
        const sender = memberById.get(transfer.fromMemberId);
        const recipient = memberById.get(transfer.toMemberId);
        const from = sender?.name ?? "Eski üye";
        const to = recipient?.name ?? "Eski üye";
        const remainingCents = Math.min(transfer.amountCents, payableCents(transfer.fromMemberId), payableCents(transfer.toMemberId));
        const paymentParams = new URLSearchParams({ payFrom: transfer.fromMemberId, payTo: transfer.toMemberId });
        return (
          <li className="transfer-row" key={`${transfer.fromMemberId}-${transfer.toMemberId}`}>
            <div className="transfer-person"><strong>{from}</strong><small>Ödeyecek{sender?.active === false && " · ayrıldı"}</small></div>
            <span className="transfer-arrow" aria-hidden="true"><ArrowRight size={17} /></span>
            <div className="transfer-person"><strong>{to}</strong><small>Alacak{recipient?.active === false && " · ayrıldı"}</small></div>
            <strong className="transfer-amount">{formatCurrency(transfer.amountCents)}</strong>
            {paymentHref && remainingCents > 0 && <Link className="text-action transfer-payment" href={`${paymentHref}&${paymentParams}`} aria-label={`${from} → ${to} için ödeme kaydet`}>Ödeme kaydet <ArrowRight aria-hidden="true" size={15} /></Link>}
            {recipient?.active && transfer.fromMemberId === viewerId && remainingCents > 0 && (
              <PaymentDetails recipient={to} iban={recipient.iban} amountCents={remainingCents} reduced={remainingCents < transfer.amountCents} />
            )}
            {reminderHouseholdId && sender?.active && transfer.toMemberId === viewerId && remainingCents > 0 && (
              <PaymentReminder householdId={reminderHouseholdId} memberId={sender.id} memberName={from} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** `/deneme/kapat` passes its sample household as `demo`, and then nothing here reads the session or the database. */
export default function SettlePage({ demo }: { demo?: ReturnType<typeof useHouseholdData> }) {
  return <Suspense fallback={<SettlementLoading />}>{demo ? <Settlement key={demo.scope} household={demo} /> : <SettlementRoute />}</Suspense>;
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
  const [closeError, setCloseError] = useState(false);
  const [reviewedLedger, setReviewedLedger] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [retryingLedger, setRetryingLedger] = useState(false);
  const [retryingHistory, setRetryingHistory] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const successTitle = useRef<HTMLHeadingElement>(null);
  const closingRef = useRef(false);
  const isCurrent = !dataError && !retryingLedger;

  useEffect(() => {
    if (closedRunId) successTitle.current?.focus();
  }, [closedRunId]);

  const openExpenses = useMemo(() => ledger?.expenses.filter((expense) => !expense.settlementRunId) ?? [], [ledger]);
  const openPayments = useMemo(() => ledger?.debtPayments.filter((payment) => !payment.settlementRunId && !payment.pending) ?? [], [ledger]);
  const pendingPayments = ledger?.debtPayments.filter((payment) => payment.pending) ?? [];
  const balances = useMemo(() => members && ledger
    ? calculateBalances(members, openExpenses, openPayments)
    : [], [members, ledger, openExpenses, openPayments]);
  const transfers = useMemo(() => simplifyDebts(balances), [balances]);
  const memberById = new Map((data?.members ?? []).map((member) => [member.id, member]));
  const canWrite = Boolean(data && (!remote || data.account.hasGoogleIdentity));
  const hasOpenItems = openExpenses.length > 0 || openPayments.length > 0;
  const expenseIds = openExpenses.map((expense) => expense.id);
  const paymentIds = openPayments.map((payment) => payment.id);
  const expenseTotal = openExpenses.reduce((sum, expense) => sum + expense.amountCents, 0);
  const paymentTotal = openPayments.reduce((sum, payment) => sum + payment.amountCents, 0);
  const suggestedTotal = transferTotal(transfers);
  const ledgerVersion = JSON.stringify([expenseIds.slice().sort(), paymentIds.slice().sort(), pendingPayments.map((payment) => payment.id).sort(), expenseTotal, paymentTotal, transfers]);
  const confirmationChanged = reviewedLedger !== null && reviewedLedger !== ledgerVersion;

  async function retryLedger() {
    if (retryingLedger) return;
    setRetryingLedger(true);
    try {
      await household.retry();
    } finally {
      setRetryingLedger(false);
    }
  }

  async function retryHistory() {
    if (retryingHistory) return;
    setRetryingHistory(true);
    try {
      await household.refreshRuns(true);
    } finally {
      setRetryingHistory(false);
    }
  }

  function openConfirmation() {
    if (!isCurrent || closingRef.current) return;
    setReviewedLedger(ledgerVersion);
    dialog.current?.showModal();
    cancelButton.current?.focus();
  }

  async function closeCurrentPeriod() {
    if (!data || !canWrite || !hasOpenItems || pendingPayments.length > 0 || !isCurrent || confirmationChanged || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setCloseError(false);
    try {
      let runId;
      if (remote) {
        runId = await closeRemoteSettlement(data.session, expenseIds);
        household.refreshAfterWrite({ expenseIds, paymentIds });
      } else {
        runId = `settlement-${crypto.randomUUID()}`;
        const run: SettlementRun = { id: runId, householdId: data.session.householdId, createdAt: new Date().toISOString(), expenseIds, paymentIds, transfers };
        const expenseIdSet = new Set(expenseIds);
        const paymentIdSet = new Set(paymentIds);
        const expenses = data.expenses.map((expense) => expenseIdSet.has(expense.id) ? { ...expense, settlementRunId: run.id } : expense);
        const debtPayments = data.debtPayments.map((payment) => paymentIdSet.has(payment.id) ? { ...payment, settlementRunId: run.id } : payment);
        const runs = [run, ...data.runs];
        saveLocalExpenses(data.session, expenses);
        saveLocalDebtPayments(data.session, debtPayments);
        saveLocalSettlementRuns(data.session, runs);
        household.updateOpen({ members: data.members, expenses, debtPayments }, runs);
      }
      dialog.current?.close();
      setClosedRunId(runId);
    } catch {
      setCloseError(true);
      dialog.current?.close();
      void retryLedger();
    } finally {
      closingRef.current = false;
      setClosing(false);
    }
  }

  if (!data && loading) return <SettlementLoading />;

  if (!data) {
    if (dataError) {
      return <main className="dashboard-shell"><div className="empty-dashboard"><span className="empty-dashboard-icon"><Home size={25} /></span><h1>Açık hesap yüklenemedi.</h1><p>{householdErrorMessage(dataError, "Kayıtlar şu anda alınamıyor.")}</p><p className="recovery-hint">Bağlantını kontrol edip yeniden deneyebilirsin.</p><Link className="primary-action" href="/start">Google ile devam et <ArrowRight size={17} /></Link><button className="secondary-action" onClick={household.retry} type="button">Tekrar dene</button></div></main>;
    }
    return <main className="dashboard-shell"><div className="empty-dashboard"><span className="empty-dashboard-icon"><Home size={25} /></span><h1>Önce evini aç.</h1><p>Google hesabınla giriş yapınca üyesi olduğun evin açık hesabı görünür.</p><Link className="primary-action" href="/start">Google ile devam et <ArrowRight size={17} /></Link></div></main>;
  }

  const dashboardHref = `${household.demo ? "/deneme" : "/dashboard"}?household=${encodeURIComponent(data.session.householdId)}`;

  return (
    <main className="settle-shell dashboard-shell">
      {household.demo ? <DemoNavigation householdName={data.session.householdName} memberCount={data.members.length} />
        : <HouseholdHeader householdId={data.session.householdId} householdName={data.session.householdName} memberCount={data.members.filter((member) => member.active).length} backHref={dashboardHref} />}

      {remote && !data.account.hasGoogleIdentity && (
        <aside className="account-upgrade">
          <p>{data.account.isAnonymous ? "Bu ev anonim oturumda açık." : "Bu hesap Google kimliğine bağlı değil."} Dönemi kapatmak için Google hesabını bağla.</p>
          <Link className="secondary-action google-action" href="/start?mode=create">Google hesabını bağla</Link>
        </aside>
      )}

      <section className="settle-main" aria-labelledby="settle-title">
        <div className="settle-heading">
          <h1 id="settle-title">Dönem hesabı</h1>
          <p>Ev arkadaşlarınla açık bakiyeleri gözden geçir. Yapılan ödemeleri kaydedebilir veya dönemi kapatabilirsin.</p>
        </div>

        {(dataError != null || retryingLedger) && (
          <div className="settle-feedback inline-error">
            {retryingLedger ? <p role="status">Açık hesap güncelleniyor…</p> : <p role="alert">Açık hesap güncellenemedi. Son yüklenen kayıtları görüyorsun.</p>}
            <button type="button" className="secondary-action" aria-disabled={retryingLedger} onClick={() => void retryLedger()}>Açık hesabı yenile</button>
          </div>
        )}

        {closeError && (
          <p className="inline-error" role="alert">Kapatma sonucu doğrulanamadı. Hesap yenilendikten sonra açık kayıtları ve geçmişi kontrol et.</p>
        )}

        {closedRunId && (
          <section className="settle-success" aria-labelledby="settle-success-title">
            <span className="success-icon"><CheckCircle2 aria-hidden="true" size={25} /></span>
            <div>
              <h2 id="settle-success-title" tabIndex={-1} ref={successTitle}>Dönem kapandı</h2>
              <p>{closedRun ? `${closedRun.expenseIds.length} harcama ve ${closedRun.paymentIds?.length ?? 0} kayıtlı ödeme` : "Dönemin kayıtları"} hesap geçmişine taşındı. Bu işlem para göndermez.</p>
              <a className="text-action" href="#history-title">Hesap geçmişini gör <ArrowRight aria-hidden="true" size={16} /></a>
            </div>
          </section>
        )}

        {(!closedRunId || hasOpenItems) && (
          <section className="transfer-card" aria-labelledby="transfer-title">
            <div className="transfer-card-head">
              <h2 id="transfer-title">Kim kime ödeyecek?</h2>
              <p>Öneriler açık harcamalar ve kayıtlı ödemeler üzerinden hesaplanır.</p>
            </div>

            {hasOpenItems && (
              <dl className="settle-totals">
                <div><dt>{openExpenses.length} açık harcama</dt><dd>{formatCurrency(expenseTotal)}</dd></div>
                <div><dt>{openPayments.length} kayıtlı ödeme</dt><dd>{formatCurrency(paymentTotal)}</dd></div>
                <div><dt>Kalan transfer toplamı</dt><dd>{formatCurrency(suggestedTotal)}</dd></div>
              </dl>
            )}

            {transfers.length > 0 ? (
              <TransferList transfers={transfers} memberById={memberById} paymentHref={canWrite && isCurrent ? dashboardHref : undefined} viewerId={household.demo ? undefined : data.session.memberId} reminderHouseholdId={pushConfigured && remote && canWrite && isCurrent ? data.session.householdId : undefined} payable={payableBalances(balances, pendingPayments)} />
            ) : (
              <div className="settle-empty">
                <CheckCircle2 aria-hidden="true" size={22} />
                <div>
                  <h3>{hasOpenItems ? "Bakiye dengede" : "Açık hesap yok"}</h3>
                  <p>{hasOpenItems ? "Açık kayıtlara göre ödeme önerisi yok." : "Yeni harcamalar ve ödemeler açık hesaba eklenir."}</p>
                </div>
              </div>
            )}

            {pendingPayments.length > 0 && (
              <section className="settle-pending" aria-labelledby="settle-pending-title">
                <h3 id="settle-pending-title"><Clock aria-hidden="true" size={17} /> Dönem şimdi kapatılamaz</h3>
                <p>Şu ödemeler onay bekliyor. Parayı alan kişi ev hesabında onaylayınca veya ödeme silinince dönemi kapatabilirsin.</p>
                <ul>
                  {pendingPayments.map((payment) => (
                    <li key={payment.id}>
                      <span>{memberById.get(payment.fromMemberId)?.name ?? "Eski üye"} → {memberById.get(payment.toMemberId)?.name ?? "Eski üye"}</span>
                      <strong>{formatCurrency(payment.amountCents)}</strong>
                    </li>
                  ))}
                </ul>
                <Link className="text-action" href={dashboardHref}>Ev hesabında gör <ArrowRight aria-hidden="true" size={16} /></Link>
              </section>
            )}

            {hasOpenItems && pendingPayments.length === 0 && (
              <div className="settle-card-foot">
                <p>Dönemi kapatınca açık kayıtlar geçmişe taşınır ve bu kayıtlardan doğan bakiyeler açık hesaptan düşer.</p>
                {canWrite && <button className="secondary-action" aria-disabled={!isCurrent || closing} onClick={openConfirmation} type="button">Kapatmayı gözden geçir <ArrowRight aria-hidden="true" size={17} /></button>}
              </div>
            )}
          </section>
        )}

        <section className="settlement-history" aria-labelledby="history-title">
          <div className="history-heading">
            <h2 id="history-title" tabIndex={-1}>Hesap geçmişi</h2>
            {data.runs.length > 0 && <span>{data.runs.length} kapanış</span>}
          </div>
          {(household.runsError != null || retryingHistory) ? (
            <div className="settle-feedback inline-error">
              {retryingHistory ? <p role="status">Hesap geçmişi yenileniyor…</p> : (
                <p role="alert">{data.runs.length ? "Hesap geçmişi güncellenemedi. Son yüklenen kapanışları görüyorsun." : "Hesap geçmişi yüklenemedi."}</p>
              )}
              <button type="button" className="secondary-action" aria-disabled={retryingHistory} onClick={() => void retryHistory()}>Geçmişi yenile</button>
            </div>
          ) : household.runsLoading && <p className="history-empty" role="status">Hesap geçmişi yükleniyor…</p>}
          {!retryingHistory && !household.runsLoading && !household.runsError && data.runs.length === 0 && (
            <p className="history-empty">Kapatılan dönemler burada listelenir.</p>
          )}
          {data.runs.map((run) => (
            <details className="settlement-history-row" key={run.id}>
              <summary>
                <time dateTime={run.createdAt}>{settlementDate.format(new Date(run.createdAt))}</time>
                <span className="history-records">{run.expenseIds.length} harcama · {run.paymentIds?.length ?? 0} kayıtlı ödeme</span>
                <span className="history-total">{formatCurrency(transferTotal(run.transfers))}<small>Önerilen transfer toplamı</small></span>
                <ChevronDown className="history-chevron" aria-hidden="true" size={18} />
              </summary>
              <div className="history-detail">
                {run.transfers.length > 0 ? (
                  <>
                    <h3>Kapanışta önerilen transferler</h3>
                    <p>Bu öneriler kapanış anındaki bakiyeyi gösterir. Gerçekleşen ödemeler ayrı kaydedilir.</p>
                    <TransferList transfers={run.transfers} memberById={memberById} />
                  </>
                ) : <p>Kapanışta ödeme önerisi yoktu.</p>}
              </div>
            </details>
          ))}
        </section>

        <dialog
          className="settle-dialog"
          ref={dialog}
          role="alertdialog"
          aria-labelledby="settle-confirm-title"
          aria-describedby="settle-confirm-impact"
          onCancel={(event) => { if (closingRef.current) event.preventDefault(); }}
        >
          <h2 id="settle-confirm-title">Dönemi kapat?</h2>
          <div id="settle-confirm-impact">
            <p>{openExpenses.length} harcama ve {openPayments.length} kayıtlı ödeme geçmişe taşınacak. Bu kayıtlardan doğan bakiyeler açık hesaptan düşecek.</p>
            {suggestedTotal > 0 && <p><strong>{formatCurrency(suggestedTotal)} tutarında önerilen transfer var.</strong> Kapatırsan bu öneriler geçmişte kalır.</p>}
            <p>Bu işlem para göndermez ve geri alınamaz.</p>
          </div>
          {!closing && (!isCurrent || confirmationChanged) && (
            <p className="inline-error" role="alert">Açık hesap değişmiş olabilir. Vazgeçip güncel bakiyeyi gözden geçir.</p>
          )}
          {closing && <p className="settle-update" role="status">Dönem kapatılıyor…</p>}
          <div className="settle-dialog-actions">
            <button className="secondary-action" aria-disabled={closing} onClick={() => { if (!closingRef.current) dialog.current?.close(); }} ref={cancelButton} type="button">Vazgeç</button>
            <button className="secondary-action settle-danger-action" aria-disabled={closing || !isCurrent || confirmationChanged || !hasOpenItems || !canWrite} onClick={() => void closeCurrentPeriod()} type="button">Dönemi kapat</button>
          </div>
        </dialog>
      </section>
    </main>
  );
}
