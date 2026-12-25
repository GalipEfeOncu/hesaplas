"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, ArrowUpRight, Home, Plus, UserPlus } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import GoogleMark from "@/features/auth/google-mark";
import HouseholdNavigation from "../_components/household-navigation";
import DemoNavigation from "../deneme/demo-navigation";
import ActivityFeed from "./activity-feed";
import DeleteDialog from "./delete-dialog";
import ExpenseForm from "./expense-form";
import MemberBalances from "./member-balances";
import PaymentForm, { type PaymentIntent } from "./payment-form";
import PendingPayments from "./pending-payments";
import RecurringExpenses from "./recurring-expenses";
import { beginGoogleSignIn, type AccountSnapshot } from "@/features/auth/client";
import { balanceState, formatCurrency, formatSignedCurrency } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import { useHouseholdData } from "@/features/household/use-household-data";
import { pendingShoppingExpense } from "@/features/shopping/shopping-expense";
import type { SettlementRun } from "@/features/household/types";
import { draftFromExpense, newExpenseDraft, type ExpenseDraft } from "./expense-draft";
import { savedEarlier, type OpenData, type OpenRecord } from "./household-writes";
import { openAccount } from "./open-account";
import ShoppingExpenseLink, { shoppingExpenseDraft } from "./shopping-expense-link";
import "./dashboard.css";

type Household = ReturnType<typeof useHouseholdData>;
type DashboardData = OpenData & { account: AccountSnapshot; runs: SettlementRun[] };

/** `/deneme` passes its sample household as `demo`, and then nothing here reads the session or the database. */
export default function DashboardPage({ demo }: { demo?: Household }) {
  return <Suspense fallback={<DashboardLoading />}>{demo ? <DashboardView household={demo} /> : <DashboardRoute />}</Suspense>;
}

function DashboardLoading() {
  return <main className="dashboard-shell"><div className="dashboard-loading" role="status">Ev hesabı hazırlanıyor…</div></main>;
}

function DashboardRoute() {
  return <DashboardView household={useHouseholdData(useSearchParams().get("household"), { members: true, ledger: true, runs: "local", recurring: true })} />;
}

function DashboardView({ household }: { household: Household }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get("payFrom");
  const to = searchParams.get("payTo");
  const paymentIntent = from && to && from !== to ? { from, to } : null;
  const { account, ledger, members, runs, session } = household;
  const withoutHome = household.remote && Boolean(account)
    && !household.membershipLoading && !household.membershipError && !session;

  useEffect(() => {
    if (household.signedOut) window.location.replace("/");
    else if (withoutHome) router.replace("/homes");
  }, [withoutHome, household.signedOut, router]);

  if (withoutHome || household.signedOut) return <DashboardLoading />;
  if (account && session && members && ledger) {
    return <Dashboard
      key={JSON.stringify([household.scope, session.householdId])}
      household={household}
      data={{ account, session, members, ...ledger, runs }}
      paymentIntent={paymentIntent}
    />;
  }
  if (household.membershipLoading || household.membersLoading || household.ledgerLoading) return <DashboardLoading />;
  return <DashboardUnavailable error={household.membershipError ?? household.membersError ?? household.ledgerError} onRetry={household.retry} />;
}

function DashboardUnavailable({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error) {
    return <main className="dashboard-shell"><div className="empty-dashboard"><span className="empty-dashboard-icon"><Home size={25} /></span><h1>Ev hesabı açılamadı.</h1><p>{householdErrorMessage(error, "Ev verileri yüklenemedi.")}</p><p className="recovery-hint">Bağlantını kontrol edip yeniden deneyebilirsin.</p><Link className="primary-action" href="/homes">Evlerime git</Link><button className="secondary-action" onClick={onRetry} type="button">Tekrar dene</button></div></main>;
  }
  return (
    <main className="dashboard-shell">
      <div className="empty-dashboard">
        <span className="empty-dashboard-icon"><Home size={25} /></span>
        <h1>Ev hesabına giriş yap.</h1>
        <p>Google hesabınla giriş yapınca üyesi olduğun ev doğrudan açılır. Henüz bir evin yoksa oluşturabilir veya davet koduyla katılabilirsin.</p>
        <Link className="primary-action" href="/start">Google ile devam et</Link>
      </div>
    </main>
  );
}

function Dashboard({ household, data, paymentIntent }: { household: Household; data: DashboardData; paymentIntent: PaymentIntent | null }) {
  const { ledger, members, remote } = household;
  const { account, session } = data;
  const dataError = household.membershipError ?? household.membersError ?? household.ledgerError ?? household.recurringError;
  const [loadError, setLoadError] = useState("");
  const [actionStatus, setActionStatus] = useState("");
  const [shopping] = useState(() => pendingShoppingExpense(session.householdId));
  const [expenseForm, setExpenseForm] = useState<{ id: string | null; draft: ExpenseDraft; fresh: ExpenseDraft; kept: boolean } | null>(() =>
    shopping && { id: null, draft: shoppingExpenseDraft(shopping, data.members, session.memberId), fresh: newExpenseDraft(data.members, session.memberId), kept: false });
  const [savedExpenseId, setSavedExpenseId] = useState<string | null>(null);
  const [paymentFormOpen, setPaymentFormOpen] = useState(Boolean(paymentIntent));
  const [pendingDelete, setPendingDelete] = useState<OpenRecord | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const expenseDrafts = useRef(new Map<string | null, ExpenseDraft>());

  useEffect(() => {
    if (!paymentIntent) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("payFrom") && !url.searchParams.has("payTo")) return;
    url.searchParams.delete("payFrom");
    url.searchParams.delete("payTo");
    window.history.replaceState(window.history.state, "", url);
  }, [paymentIntent]);

  const open = useMemo(() => openAccount(members ?? [], ledger ?? { expenses: [], debtPayments: [] }), [members, ledger]);
  const memberNames = Object.fromEntries(data.members.map((member) => [member.id, member.name]));
  const activeMemberCount = data.members.filter((member) => member.active).length;
  const currentBalance = open.balances.find((balance) => balance.memberId === session.memberId)?.amountCents ?? 0;
  const canWrite = !remote || account.hasGoogleIdentity;
  const canRecordPayment = canWrite && open.payable.some((balance) => balance.amountCents < 0);

  function captureDialogTrigger() {
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActionStatus("");
  }

  function restoreDialogFocus() {
    const trigger = dialogReturnFocusRef.current;
    window.requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else document.getElementById("account-title")?.focus({ preventScroll: true });
    });
  }

  function openExpenseForm(id: string | null, fresh: ExpenseDraft) {
    captureDialogTrigger();
    const kept = expenseDrafts.current.get(id);
    setExpenseForm({ id, draft: kept ?? fresh, fresh, kept: Boolean(kept) });
  }

  function addExpense() {
    const drafts = expenseDrafts.current;
    const draft = drafts.get(null);
    if (draft?.attempt && savedEarlier(draft.attempt, data.expenses)) {
      // The failed save did reach the server. Keep later changes as a draft of that expense and start a new one.
      drafts.set(draft.attempt.id, { ...draft, attempt: null });
      drafts.delete(null);
    }
    openExpenseForm(null, newExpenseDraft(data.members, session.memberId));
  }

  function closeExpenseForm(draft: ExpenseDraft | null) {
    if (!expenseForm) return;
    if (draft) expenseDrafts.current.set(expenseForm.id, draft);
    else expenseDrafts.current.delete(expenseForm.id);
    setExpenseForm(null);
    restoreDialogFocus();
  }

  function openPaymentForm() {
    captureDialogTrigger();
    setPaymentFormOpen(true);
  }

  function closePaymentForm() {
    setPaymentFormOpen(false);
    restoreDialogFocus();
  }

  function requestDelete(target: OpenRecord) {
    captureDialogTrigger();
    setPendingDelete(target);
  }

  function finishDelete({ kind, record }: OpenRecord) {
    if (kind === "expense") expenseDrafts.current.delete(record.id);
    setPendingDelete(null);
    setActionStatus({ expense: "Harcama silindi.", payment: "Ödeme silindi.", rejection: "Ödeme kaydı kaldırıldı." }[kind]);
    window.requestAnimationFrame(() => document.getElementById("activity-title")?.focus());
  }

  async function linkGoogleAccount() {
    if (account.hasGoogleIdentity) return;
    setLinkingGoogle(true);
    setLoadError("");
    try {
      await beginGoogleSignIn(`/dashboard?household=${encodeURIComponent(session.householdId)}`, true);
    } catch (linkFailure) {
      setLoadError(householdErrorMessage(linkFailure, "Google hesabı bağlanamadı."));
      setLinkingGoogle(false);
    }
  }

  return (
    <main className="dashboard-shell dashboard-shell--with-actionbar">
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      {household.demo ? <DemoNavigation current="account" householdName={session.householdName} memberCount={activeMemberCount} /> : <HouseholdNavigation
        current="account"
        householdId={session.householdId}
        householdName={session.householdName}
        memberCount={activeMemberCount}
      />}

      {remote && !account.hasGoogleIdentity && (
        <aside className="account-upgrade" aria-label="Google hesabını bağla">
          <p>{account.isAnonymous ? "Bu ev anonim oturumda açık." : "Bu hesap Google kimliğine bağlı değil."} Kayıtları ve üyeliği korumak için Google hesabını bağla.</p>
          <button className="secondary-action google-action" disabled={linkingGoogle} onClick={() => void linkGoogleAccount()} type="button">
            <GoogleMark />{linkingGoogle ? "Google açılıyor…" : "Google hesabını bağla"}
          </button>
        </aside>
      )}

      {canWrite && session.role === "owner" && activeMemberCount === 1 && (
        <aside className="account-upgrade" aria-label="Davet">
          <p><strong>Ev arkadaşını davet et.</strong> Şimdilik evde yalnız sen varsın. Onu kullanıcı adıyla, linkle veya kodla çağırabilirsin.</p>
          <Link className="secondary-action" href={`/settings?household=${encodeURIComponent(session.householdId)}&section=household`}>
            <UserPlus aria-hidden="true" size={18} /> Davet et
          </Link>
        </aside>
      )}

      {loadError && <p className="inline-error" role="alert">{loadError}</p>}
      {dataError != null && <p className="inline-error" role="alert">Ev verileri güncellenemedi. <button type="button" className="secondary-action" onClick={household.retry}>Tekrar dene</button></p>}

      {shopping && <ShoppingExpenseLink shopping={shopping}
        saved={savedExpenseId === shopping.expenseId || data.expenses.some((expense) => expense.id === shopping.expenseId)} />}

      <div className="dashboard-action-status" role="status" aria-atomic="true">{actionStatus}</div>

      <div className="dashboard-main" id="main-content" tabIndex={-1}>
        <div className="dashboard-sidebar">
          <section className="account-overview" aria-labelledby="account-title">
            <h1 id="account-title" tabIndex={-1}>Ev hesabı</h1>
            <div className="account-net">
              <span>Senin bakiyen · {balanceState(currentBalance)}</span>
              <strong className={currentBalance > 0 ? "balance-positive" : currentBalance < 0 ? "balance-negative" : "balance-even"}>{formatSignedCurrency(currentBalance)}</strong>
            </div>
            <div className="account-total">
              <span>Açık gider toplamı</span>
              <strong>{formatCurrency(open.totalCents)}</strong>
              <small>{open.expenses.length} harcama · {open.payments.length} yapılan ödeme</small>
            </div>
            <div className="account-actions">
              <Link className="secondary-action account-settlement-action" href={household.demo ? "/deneme/kapat" : `/settle?household=${encodeURIComponent(session.householdId)}`}>
                <span>Kim kime ödeyecek?</span><ArrowRight aria-hidden="true" size={17} />
              </Link>
              {canRecordPayment && <button className="text-action account-payment-action" onClick={openPaymentForm} type="button"><ArrowUpRight aria-hidden="true" size={17} /> Yapılan ödemeyi kaydet</button>}
            </div>
          </section>

          {canWrite && household.recurring && (
            <RecurringExpenses household={household} data={data} memberNames={memberNames} recurring={household.recurring} onStatus={setActionStatus} />
          )}

          <div className="desktop-dashboard-actions">
            {canWrite ? <button className="primary-action" onClick={addExpense} type="button"><Plus aria-hidden="true" size={18} /> Harcama ekle</button>
              : <Link className="primary-action" href="/start?mode=create">Google hesabını bağla</Link>}
          </div>
          <a className="text-action mobile-member-link" href="#member-balances-title">Ev arkadaşlarının bakiyeleri <ArrowRight aria-hidden="true" size={16} /></a>
        </div>

        <div className="dashboard-content">
          <PendingPayments
            canAnswer={canWrite}
            household={household}
            data={data}
            payments={open.pendingPayments}
            memberNames={memberNames}
            onConfirmed={() => {
              setActionStatus("Ödeme onaylandı. Bakiyeler güncellendi.");
              window.requestAnimationFrame(() => document.getElementById("activity-title")?.focus());
            }}
            onReject={(record) => requestDelete({ kind: "rejection", record })}
          />
          <ActivityFeed
            canEdit={canWrite}
            expenses={data.expenses}
            loadHistory={remote ? household.loadHistory : undefined}
            memberNames={memberNames}
            onDelete={requestDelete}
            onEditExpense={(expense) => openExpenseForm(expense.id, draftFromExpense(expense))}
            payments={data.debtPayments}
            runs={data.runs}
          />
        </div>

        <section className="member-balances-section" aria-labelledby="member-balances-title">
          <header><h2 id="member-balances-title" tabIndex={-1}>Ev arkadaşları</h2><span>{activeMemberCount} kişi</span></header>
          <MemberBalances members={open.members} balances={open.balances} currentMemberId={session.memberId} />
        </section>
      </div>

      <div className="mobile-actionbar" aria-label="Ana işlemler">
        {canWrite ? <button className="primary-action" onClick={addExpense} type="button"><Plus aria-hidden="true" size={18} /> Harcama ekle</button> : <Link className="primary-action" href="/start?mode=create">Google hesabını bağla</Link>}
      </div>

      {pendingDelete && (
        <DeleteDialog
          household={household}
          data={data}
          target={pendingDelete}
          memberNames={memberNames}
          onClose={() => { setPendingDelete(null); restoreDialogFocus(); }}
          onDeleted={() => finishDelete(pendingDelete)}
        />
      )}

      <PaymentForm
        open={paymentFormOpen && canWrite}
        household={household}
        data={data}
        balances={open.payable}
        intent={paymentIntent}
        onClose={closePaymentForm}
        onSaved={(message) => { setActionStatus(message); closePaymentForm(); }}
      />

      {expenseForm && (
        <ExpenseForm
          key={expenseForm.kept ? "kept" : "fresh"}
          household={household}
          data={data}
          expenseId={expenseForm.id}
          initialDraft={expenseForm.draft}
          freshDraft={expenseForm.fresh}
          kept={expenseForm.kept}
          onClose={closeExpenseForm}
          onRestart={() => setExpenseForm({ ...expenseForm, draft: expenseForm.fresh, kept: false })}
          onSaved={() => { setSavedExpenseId(expenseForm.id ?? expenseForm.draft.attempt?.id ?? null); setActionStatus(expenseForm.id ? "Harcama güncellendi." : "Harcama eklendi."); closeExpenseForm(null); }}
        />
      )}
    </main>
  );
}
