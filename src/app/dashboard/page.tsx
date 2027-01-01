"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Home, UserPlus } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import GoogleMark from "@/features/auth/google-mark";
import HouseholdNavigation from "../_components/household-navigation";
import TransferPeople from "../_components/transfer-people";
import { AddExpenseIcon } from "../_components/section-icons";
import DemoNavigation from "../deneme/demo-navigation";
import ActivityFeed from "./activity-feed";
import DeleteDialog from "./delete-dialog";
import ExpenseForm from "./expense-form";
import MemberBalances from "./member-balances";
import PaymentForm, { type PaymentIntent } from "./payment-form";
import PendingPayments from "./pending-payments";
import AddressNoteDialog from "./address-note-dialog";
import PushQuestionDialog from "./push-question";
import RecurringExpenses from "./recurring-expenses";
import { beginGoogleSignIn, type AccountSnapshot } from "@/features/auth/client";
import { formatCurrency, formatSignedCurrency, simplifyDebts } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import { addressNote } from "@/features/appearance/address-note";
import { shouldSuggestPush } from "@/features/push/device";
import { useHouseholdData } from "@/features/household/use-household-data";
import { pendingShoppingExpense } from "@/features/shopping/shopping-expense";
import type { SettlementRun } from "@/features/household/types";
import { draftFromExpense, newExpenseDraft, type ExpenseDraft } from "./expense-draft";
import { saveNewExpense } from "./new-expense";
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
  const addsExpense = searchParams.get("add") === "expense";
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
      addsExpense={addsExpense}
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

function Dashboard({ household, data, paymentIntent, addsExpense }: {
  household: Household;
  data: DashboardData;
  paymentIntent: PaymentIntent | null;
  /** Someone tapped "Harcama ekle" on another page. */
  addsExpense: boolean;
}) {
  const { ledger, members, remote } = household;
  const { account, session } = data;
  const dataError = household.membershipError ?? household.membersError ?? household.ledgerError ?? household.recurringError;
  const [loadError, setLoadError] = useState("");
  const [actionStatus, setActionStatus] = useState("");
  const [shopping] = useState(() => pendingShoppingExpense(session.householdId));
  const canWrite = !remote || account.hasGoogleIdentity;
  const [expenseForm, setExpenseForm] = useState<{ id: string | null; draft: ExpenseDraft; fresh: ExpenseDraft; kept: boolean } | null>(() => {
    if (!shopping && !(addsExpense && canWrite)) return null;
    const fresh = newExpenseDraft(data.members, session.memberId);
    return { id: null, draft: shopping ? shoppingExpenseDraft(shopping, data.members, session.memberId) : fresh, fresh, kept: false };
  });
  const [savedExpenseId, setSavedExpenseId] = useState<string | null>(null);
  const [paymentFormOpen, setPaymentFormOpen] = useState(Boolean(paymentIntent));
  // Someone who came to record something is not interrupted.
  const canInterrupt = remote && !expenseForm && !paymentIntent;
  const [movedNote, setMovedNote] = useState(() => canInterrupt ? addressNote(account.createdAt) : null);
  // One question per visit. Adding the app again also turns its notifications off, so the icon comes first.
  const [pushAsk, setPushAsk] = useState(() => canInterrupt && !movedNote && shouldSuggestPush());
  const [pendingDelete, setPendingDelete] = useState<OpenRecord | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const expenseDrafts = useRef(new Map<string | null, ExpenseDraft>());

  useEffect(() => {
    if (!paymentIntent && !addsExpense) return;
    const url = new URL(window.location.href);
    const intents = ["payFrom", "payTo", "add"].filter((name) => url.searchParams.has(name));
    if (intents.length === 0) return;
    for (const name of intents) url.searchParams.delete(name);
    window.history.replaceState(window.history.state, "", url);
  }, [addsExpense, paymentIntent]);

  useEffect(() => {
    if (!actionStatus) return;
    const timer = window.setTimeout(() => setActionStatus(""), 6000);
    return () => window.clearTimeout(timer);
  }, [actionStatus]);

  const open = useMemo(() => openAccount(members ?? [], ledger ?? { expenses: [], debtPayments: [] }), [members, ledger]);
  const memberNames = Object.fromEntries(data.members.map((member) => [member.id, member.name]));
  const activeMemberCount = data.members.filter((member) => member.active).length;
  const currentBalance = open.balances.find((balance) => balance.memberId === session.memberId)?.amountCents ?? 0;
  const transfers = simplifyDebts(open.balances);
  /** Who pays the viewer, or whom the viewer pays. */
  const ownPeople = transfers.flatMap(({ fromMemberId, toMemberId }) =>
    toMemberId === session.memberId ? [fromMemberId] : fromMemberId === session.memberId ? [toMemberId] : []);
  const hasOpenRecords = open.expenses.length > 0 || open.payments.length > 0;
  const settleHref = household.demo ? "/deneme/kapat" : `/settle?household=${encodeURIComponent(session.householdId)}`;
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
    <main className="dashboard-shell">
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      {household.demo ? <DemoNavigation current="account" householdName={session.householdName} memberCount={activeMemberCount} onAddExpense={addExpense} /> : <HouseholdNavigation
        current="account"
        onAddExpense={canWrite ? addExpense : null}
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

      <div className="home" id="main-content" tabIndex={-1}>
        <div className="home-account">
          <section className="home-balance" aria-labelledby="account-title">
            <h1 className="visually-hidden" id="account-title" tabIndex={-1}>Ev hesabı</h1>
            <strong className="home-balance__amount" style={{ "--characters": formatSignedCurrency(currentBalance).length } as CSSProperties}>{formatSignedCurrency(currentBalance)}</strong>
            <p>
              {currentBalance !== 0 ? <>
                <span className="wide-only">{currentBalance > 0 ? "Alacaklısın" : "Borçlusun"}</span>
                <span className="home-balance__people phone-only">
                  {ownPeople.length > 1 ? (currentBalance > 0 ? `${ownPeople.length} kişi sana ödeyecek` : `${ownPeople.length} kişiye ödeyeceksin`)
                    : currentBalance > 0 ? <><span>{memberNames[ownPeople[0]]}</span> sana ödeyecek</>
                      : <>Ödeyeceğin kişi: <span>{memberNames[ownPeople[0]]}</span></>}
                </span>
              </>
                : !hasOpenRecords ? "Açık harcama yok." : transfers.length === 0 ? "Evde herkes ödeşti." : "Ödeştin. Borcun da alacağın da yok."}
            </p>
            <div className="home-actions phone-only">
              <Link className={`secondary-action${hasOpenRecords && transfers.length === 0 ? " outline-action" : ""}`} href={settleHref}>
                {transfers.length > 0 ? "Kim kime ödeyecek?" : hasOpenRecords ? "Dönemi kapat" : "Hesap geçmişi"}
              </Link>
              {canRecordPayment && <button className="secondary-action" onClick={openPaymentForm} type="button">Ödeme kaydet</button>}
            </div>
            {canWrite ? <button className="primary-action wide-only" onClick={addExpense} type="button"><AddExpenseIcon /> Harcama ekle</button>
              : <Link className="primary-action wide-only" href="/start?mode=create">Google hesabını bağla</Link>}
          </section>

          <MemberBalances members={open.members} everyone={data.members} balances={open.balances} currentMemberId={session.memberId} />

          <section className="home-transfers wide-only" aria-labelledby="transfers-title">
            {transfers.length > 0 && <>
              <h2 id="transfers-title"><Link href={settleHref}>Kim kime ödeyecek?<ChevronRight aria-hidden="true" size={18} /></Link></h2>
              <ul className="transfer-columns">
                {transfers.map((transfer) => (
                  <li key={`${transfer.fromMemberId}-${transfer.toMemberId}`}>
                    <TransferPeople members={data.members} transfer={transfer} />
                    <strong>{formatCurrency(transfer.amountCents)}</strong>
                  </li>
                ))}
              </ul>
            </>}
            <div className="home-actions">
              {canRecordPayment && <button className="secondary-action" onClick={openPaymentForm} type="button">Ödeme kaydet</button>}
              <Link className="secondary-action outline-action" href={settleHref}>{hasOpenRecords ? "Dönemi kapat" : "Hesap geçmişi"}</Link>
            </div>
          </section>
        </div>

        <div className="home-records">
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
          <RecurringExpenses household={household} data={data} memberNames={memberNames} recurring={canWrite ? household.recurring : undefined} onStatus={setActionStatus}>
            {(recurringEntry) => (
              <ActivityFeed
                tools={recurringEntry}
                canEdit={canWrite}
                expenses={data.expenses}
                loadHistory={remote ? household.loadHistory : undefined}
                members={data.members}
                onDelete={requestDelete}
                onEditExpense={(expense) => openExpenseForm(expense.id, draftFromExpense(expense))}
                payments={data.debtPayments}
                runs={data.runs}
              />
            )}
          </RecurringExpenses>
        </div>
      </div>

      {movedNote && <AddressNoteDialog note={movedNote} onClose={() => { setMovedNote(null); restoreDialogFocus(); }} />}
      {pushAsk && <PushQuestionDialog onClose={(message) => { setPushAsk(false); setActionStatus(message); restoreDialogFocus(); }} />}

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
          canRepeat={!expenseForm.id && canWrite && Boolean(household.recurring)}
          save={expenseForm.id ? undefined : (input, draft) => saveNewExpense(household, data, input, draft)}
          onClose={closeExpenseForm}
          onRestart={() => setExpenseForm({ ...expenseForm, draft: expenseForm.fresh, kept: false })}
          onSaved={(repeats) => {
            setSavedExpenseId(expenseForm.id ?? expenseForm.draft.attempt?.id ?? null);
            setActionStatus(expenseForm.id ? "Harcama güncellendi." : repeats ? "Harcama eklendi. Her ay hatırlatılacak." : "Harcama eklendi.");
            closeExpenseForm(null);
          }}
        />
      )}
    </main>
  );
}
