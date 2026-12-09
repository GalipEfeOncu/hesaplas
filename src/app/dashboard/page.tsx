"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Check,
  Home,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent } from "react";
import GoogleMark from "@/features/auth/google-mark";
import HouseholdNavigation from "../_components/household-navigation";
import ActivityFeed from "./activity-feed";
import DashboardDialog from "./dashboard-dialog";
import MemberBalances from "./member-balances";
import { beginGoogleSignIn } from "@/features/auth/client";
import { calculateBalances, formatCurrency, isAmountExpression, parseAmountToCents, splitAmount } from "@/features/household/calculations";
import { allocateExpenseShares } from "@/features/household/expense-shares";
import { localDateInputValue } from "@/features/household/local-date";
import { createRemoteDebtPayment, createRemoteExpense, deleteRemoteExpense, updateRemoteExpense } from "@/features/household/data-service";
import { saveLocalExpenses, saveLocalDebtPayments } from "@/features/household/local-store";
import { useHouseholdData } from "@/features/household/use-household-data";
import type { DebtPayment, Expense, ExpenseShare } from "@/features/household/types";
import "./dashboard.css";

const shareErrors = {
  "invalid-share": "Geçerli bir kişi payı gir. Payı olmayan kişiye 0 yazabilirsin.",
  "over-total": "Sabit paylar toplam tutarı aşıyor. Bir veya daha fazla payı azalt.",
  unallocated: "Tüm paylar sabit ve toplam tutarın altında. Kalan tutarı sabit paylara ekle.",
};
const shortDate = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" });

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function balanceState(amountCents: number) {
  return amountCents > 0 ? "alacaklı" : amountCents < 0 ? "borçlu" : "dengede";
}

function signedCurrency(amountCents: number) {
  const sign = amountCents > 0 ? "+" : amountCents < 0 ? "−" : "";
  return `${sign}${formatCurrency(Math.abs(amountCents))}`;
}

function formatAmountInput(amountCents: number) {
  const fraction = amountCents % 100;
  const whole = (amountCents - fraction) / 100;
  return `${whole.toLocaleString("tr-TR")},${String(fraction).padStart(2, "0")}`;
}

type AmountInputProps = Pick<ComponentProps<"input">, "id" | "name" | "aria-label" | "aria-describedby" | "aria-invalid" | "placeholder" | "required"> & {
  formula?: boolean;
  initialFocus?: boolean;
  allowZero?: boolean;
  onValueChange: (value: string) => void;
  value: string;
};

function AmountInput({ allowZero, formula, initialFocus, onValueChange, value, ...props }: AmountInputProps) {
  function showCalculatedAmount() {
    if (!isAmountExpression(value)) return;
    const cents = parseAmountToCents(value, allowZero);
    if (cents !== null) onValueChange(formatAmountInput(cents));
  }

  return (
    <input
      {...props}
      name={props.name ?? props.id}
      autoComplete="off"
      className="amount-input"
      data-dialog-focus={initialFocus || undefined}
      inputMode={formula ? "text" : "decimal"}
      onBlur={showCalculatedAmount}
      onChange={(event) => onValueChange(event.target.value)}
      spellCheck={false}
      value={value}
    />
  );
}

type PaymentIntent = { from: string; to: string };

type ExpenseDraft = {
  amount: string;
  description: string;
  category: string;
  date: string;
  payer: string;
  participants: string[];
  splitMode: "equal" | "custom";
  manualShares: Record<string, string>;
};

export default function DashboardPage() {
  return <Suspense fallback={<DashboardLoading />}><DashboardRoute /></Suspense>;
}

function DashboardLoading() {
  return <main className="dashboard-shell"><div className="dashboard-loading" role="status">Ev hesabı hazırlanıyor…</div></main>;
}

function DashboardRoute() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get("payFrom");
  const to = searchParams.get("payTo");
  const paymentIntent = from && to && from !== to ? { from, to } : null;
  const enteredFromHome = searchParams.get("entry") === "home";
  const household = useHouseholdData(searchParams.get("household"), {
    latest: true,
    members: true,
    ledger: true,
    runs: "local",
  });
  const needsSetup = enteredFromHome && household.remote && Boolean(household.account)
    && !household.membershipLoading && !household.membershipError && !household.session;

  useEffect(() => {
    if (household.signedOut) window.location.replace("/");
    else if (needsSetup) router.replace("/start");
  }, [household.signedOut, needsSetup, router]);

  if (needsSetup || household.signedOut) return <DashboardLoading />;
  return <Dashboard key={JSON.stringify([household.scope, household.session?.householdId])} household={household} paymentIntent={paymentIntent} />;
}

function Dashboard({ household, paymentIntent }: { household: ReturnType<typeof useHouseholdData>; paymentIntent: PaymentIntent | null }) {
  const { account, ledger, members, remote, runs, session } = household;
  const data = account && session && members && ledger ? { account, session, members, ...ledger, runs } : null;
  const loading = household.membershipLoading || household.membersLoading || household.ledgerLoading;
  const dataError = household.membershipError ?? household.membersError ?? household.ledgerError;
  const [loadError, setLoadError] = useState("");
  const [isExpenseFormOpen, setExpenseFormOpen] = useState(false);
  const [isPaymentFormOpen, setPaymentFormOpen] = useState(Boolean(paymentIntent));
  const [requestedPayment, setRequestedPayment] = useState(paymentIntent);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [manualShareAmounts, setManualShareAmounts] = useState<Record<string, string>>({});
  const [expenseFormula, setExpenseFormula] = useState(false);
  const [shareFormula, setShareFormula] = useState(false);
  const [paymentFormula, setPaymentFormula] = useState(false);
  const [expenseErrorField, setExpenseErrorField] = useState("");
  const [paymentAmountInvalid, setPaymentAmountInvalid] = useState(false);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Genel");
  const [expenseDate, setExpenseDate] = useState("");
  const [payerId, setPayerId] = useState("");
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const [savingExpense, setSavingExpense] = useState(false);
  const [pendingDeleteExpense, setPendingDeleteExpense] = useState<Expense | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [paymentFromId, setPaymentFromId] = useState(paymentIntent?.from ?? "");
  const [paymentToId, setPaymentToId] = useState(paymentIntent?.to ?? "");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState<string | null>(null);
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [actionStatus, setActionStatus] = useState("");
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const expenseDrafts = useRef(new Map<string | null, ExpenseDraft>());
  const paymentRequestAvailable = Boolean(data);

  useEffect(() => {
    if (!paymentRequestAvailable || !paymentIntent) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("payFrom") && !url.searchParams.has("payTo")) return;
    url.searchParams.delete("payFrom");
    url.searchParams.delete("payTo");
    window.history.replaceState(window.history.state, "", url);
  }, [paymentRequestAvailable, paymentIntent]);

  const activeMembers = useMemo(() => members?.filter((member) => member.active) ?? [], [members]);
  const amountCents = parseAmountToCents(amount);
  const editingExpense = data?.expenses.find((expense) => expense.id === editingExpenseId);
  const savedShares = splitMode === "custom"
    && editingExpense?.amountCents === amountCents
    && Object.keys(manualShareAmounts).length === 0
    && editingExpense.participantShares?.length === participantIds.length
    && editingExpense.participantShares.every(({ memberId }) => participantIds.includes(memberId))
    ? new Map(editingExpense.participantShares.map(({ memberId, amountCents }) => [memberId, amountCents]))
    : null;
  const shareAllocation = splitMode === "custom" && !savedShares && amountCents && participantIds.length > 0
    ? allocateExpenseShares(amountCents, participantIds, manualShareAmounts)
    : null;
  const customShares = savedShares ?? (shareAllocation?.status === "ready" ? shareAllocation.shares : null);
  const shareError = shareAllocation && shareAllocation.status !== "ready" ? shareErrors[shareAllocation.status] : "";
  const openExpenses = useMemo(() => (ledger?.expenses.filter((expense) => !expense.settlementRunId) ?? [])
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)), [ledger]);
  const openPayments = useMemo(() => (ledger?.debtPayments.filter((payment) => !payment.settlementRunId) ?? [])
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.createdAt.localeCompare(a.createdAt)), [ledger]);
  const openTotal = useMemo(() => openExpenses.reduce((sum, expense) => sum + expense.amountCents, 0), [openExpenses]);
  const balances = useMemo(() => members && ledger
    ? calculateBalances(activeMembers, openExpenses, openPayments)
    : [], [members, ledger, activeMembers, openExpenses, openPayments]);
  const debtors = balances.filter((balance) => balance.amountCents < 0);
  const creditors = balances.filter((balance) => balance.amountCents > 0);
  const selectedPaymentFromId = debtors.some((balance) => balance.memberId === paymentFromId)
    ? paymentFromId
    : debtors[0]?.memberId ?? "";
  const availablePaymentRecipients = creditors.filter((balance) => balance.memberId !== selectedPaymentFromId);
  const selectedPaymentToId = availablePaymentRecipients.some((balance) => balance.memberId === paymentToId)
    ? paymentToId
    : availablePaymentRecipients[0]?.memberId ?? "";
  const maxPaymentCents = Math.min(
    Math.abs(balances.find((balance) => balance.memberId === selectedPaymentFromId)?.amountCents ?? 0),
    balances.find((balance) => balance.memberId === selectedPaymentToId)?.amountCents ?? 0,
  );
  const canWrite = Boolean(data && (!remote || data.account.hasGoogleIdentity));
  const requestedPairUnavailable = Boolean(requestedPayment && (
    requestedPayment.from !== selectedPaymentFromId || requestedPayment.to !== selectedPaymentToId
  ));
  const canRecordPayment = canWrite && debtors.length > 0 && creditors.length > 0;
  const automatedShareCents = customShares && !savedShares
    ? participantIds.reduce((sum, id) => sum + (Object.hasOwn(manualShareAmounts, id) ? 0 : customShares.get(id) ?? 0), 0)
    : null;
  const memberById = new Map((data?.members ?? []).map((member) => [member.id, member]));
  const currentBalance = balances.find((balance) => balance.memberId === data?.session.memberId)?.amountCents ?? 0;
  const memberNames = Object.fromEntries((data?.members ?? []).map((member) => [member.id, member.name]));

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

  function fillExpenseDraft(id: string | null, defaults: ExpenseDraft) {
    const draft = expenseDrafts.current.get(id) ?? defaults;
    captureDialogTrigger();
    setEditingExpenseId(id);
    setFormError("");
    setExpenseErrorField("");
    setAmount(draft.amount);
    setDescription(draft.description);
    setCategory(draft.category);
    setExpenseDate(draft.date);
    setPayerId(draft.payer);
    setParticipantIds(draft.participants);
    setSplitMode(draft.splitMode);
    setManualShareAmounts(draft.manualShares);
    setExpenseFormula(false);
    setShareFormula(false);
    setExpenseFormOpen(true);
  }

  function openExpenseForm() {
    fillExpenseDraft(null, {
      amount: "", description: "", category: "Genel", date: localDateInputValue(),
      payer: data?.session.memberId ?? "", participants: activeMembers.map((member) => member.id),
      splitMode: "equal", manualShares: {},
    });
  }

  function openEditExpense(expense: Expense) {
    if (expense.settlementRunId) {
      setLoadError("Kapanmış dönemdeki harcamalar düzenlenemez.");
      return;
    }
    const equalShares = splitAmount(expense.amountCents, expense.participantIds);
    const wasEqualSplit = !expense.participantShares
      || expense.participantShares.every(({ memberId, amountCents }) => equalShares.get(memberId) === amountCents);
    fillExpenseDraft(expense.id, {
      amount: formatAmountInput(expense.amountCents), description: expense.description,
      category: expense.category ?? "Genel", date: expense.expenseDate, payer: expense.payerId,
      participants: expense.participantIds, splitMode: wasEqualSplit ? "equal" : "custom", manualShares: {},
    });
  }

  function closeExpenseForm(discard = false) {
    if (savingExpense) return;
    if (discard) expenseDrafts.current.delete(editingExpenseId);
    else expenseDrafts.current.set(editingExpenseId, {
      amount, description, category, date: expenseDate, payer: payerId,
      participants: participantIds, splitMode, manualShares: manualShareAmounts,
    });
    setExpenseFormOpen(false);
    restoreDialogFocus();
  }

  function openPaymentForm() {
    captureDialogTrigger();
    setRequestedPayment(null);
    setPaymentError("");
    setPaymentAmountInvalid(false);
    setPaymentFormOpen(true);
  }

  function closePaymentForm() {
    if (savingPayment) return;
    setPaymentFormOpen(false);
    restoreDialogFocus();
  }

  function expenseFieldError(field: string, message: string) {
    setExpenseErrorField(field);
    setFormError(message);
    document.getElementById(field)?.focus();
  }

  function toggleParticipant(memberId: string) {
    if (participantIds.includes(memberId)) {
      setParticipantIds((current) => current.filter((id) => id !== memberId));
      setManualShareAmounts((current) => {
        const next = { ...current };
        delete next[memberId];
        return next;
      });
    } else {
      setParticipantIds((current) => [...current, memberId]);
    }
    setFormError("");
  }

  function changeSplitMode(nextMode: "equal" | "custom") {
    setSplitMode(nextMode);
    setFormError("");
  }

  async function handleExpenseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || savingExpense) return;
    setExpenseErrorField("");
    if (editingExpense?.settlementRunId) {
      setFormError("Kapanmış dönemdeki harcamalar düzenlenemez.");
      return;
    }

    if (!amountCents) {
      expenseFieldError("expense-amount", "Geçerli bir toplam tutar gir.");
      return;
    }
    if (description.trim().length < 2 || description.trim().length > 160) {
      expenseFieldError("expense-description", "2 ile 160 karakter arasında bir açıklama gir.");
      return;
    }
    if (!payerId || participantIds.length === 0) {
      setFormError("Ödeyen kişiyi ve en az bir katılımcıyı seç.");
      const details = document.getElementById("expense-details");
      if (details instanceof HTMLDetailsElement) details.open = true;
      document.getElementById("expense-people")?.focus();
      return;
    }
    const shares = splitMode === "equal" ? splitAmount(amountCents, participantIds) : customShares;
    if (!shares) {
      return;
    }
    const participantShares: ExpenseShare[] = [...shares].map(([memberId, amountCents]) => ({ memberId, amountCents }));
    setSavingExpense(true);
    try {
      const input = { payerId, amountCents, description: description.trim(), category, expenseDate, participantIds, participantShares };
      if (remote) {
        if (editingExpenseId) await updateRemoteExpense(data.session, editingExpenseId, input);
        else await createRemoteExpense(data.session, input);
        household.refreshAfterWrite();
      } else {
        const now = new Date().toISOString();
        const expenses = editingExpenseId
          ? data.expenses.map((expense) => expense.id === editingExpenseId ? { ...expense, ...input, updatedAt: now } : expense)
          : [{ id: createId("expense"), householdId: data.session.householdId, ...input, createdAt: now, updatedAt: now }, ...data.expenses];
        saveLocalExpenses(data.session, expenses);
        household.updateOpen({ members: data.members, expenses, debtPayments: data.debtPayments });
      }
      setActionStatus(editingExpenseId ? "Harcama güncellendi." : "Harcama eklendi.");
      expenseDrafts.current.delete(editingExpenseId);
      setExpenseFormOpen(false);
      restoreDialogFocus();
    } catch (saveFailure) {
      setFormError(saveFailure instanceof Error ? saveFailure.message : "Harcama kaydedilemedi.");
    } finally {
      setSavingExpense(false);
    }
  }

  async function linkGoogleAccount() {
    if (!data || data.account.hasGoogleIdentity) return;
    setLinkingGoogle(true);
    setLoadError("");
    try {
      await beginGoogleSignIn(`/dashboard?household=${encodeURIComponent(data.session.householdId)}`, true);
    } catch (linkFailure) {
      setLoadError(linkFailure instanceof Error ? linkFailure.message : "Google hesabı bağlanamadı.");
      setLinkingGoogle(false);
    }
  }

  function requestDeleteExpense(expense: Expense) {
    if (expense.settlementRunId) {
      setLoadError("Kapanmış dönemdeki harcamalar silinemez.");
      return;
    }
    captureDialogTrigger();
    setDeleteError("");
    setPendingDeleteExpense(expense);
  }

  function closeDeleteDialog() {
    if (deletingExpense) return;
    setPendingDeleteExpense(null);
    setDeleteError("");
    restoreDialogFocus();
  }

  async function confirmDeleteExpense() {
    if (!data || !pendingDeleteExpense || deletingExpense) return;
    if (data.expenses.find((expense) => expense.id === pendingDeleteExpense.id)?.settlementRunId) {
      setDeleteError("Kapanmış dönemdeki harcamalar silinemez.");
      return;
    }

    setDeletingExpense(true);
    setDeleteError("");
    try {
      if (remote) {
        await deleteRemoteExpense(data.session, pendingDeleteExpense.id);
        household.refreshAfterWrite();
      } else {
        const expenses = data.expenses.filter((item) => item.id !== pendingDeleteExpense.id);
        saveLocalExpenses(data.session, expenses);
        household.updateOpen({ members: data.members, expenses, debtPayments: data.debtPayments });
      }
      expenseDrafts.current.delete(pendingDeleteExpense.id);
      setPendingDeleteExpense(null);
      setActionStatus("Harcama silindi.");
      window.requestAnimationFrame(() => document.getElementById("activity-title")?.focus());
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : "Harcama silinemedi.");
    } finally {
      setDeletingExpense(false);
    }
  }

  async function handleDebtPaymentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || savingPayment) return;
    setPaymentAmountInvalid(false);
    const amountCents = parseAmountToCents(paymentAmount);
    if (!amountCents) {
      setPaymentAmountInvalid(true);
      setPaymentError("Geçerli bir tutar gir.");
      document.getElementById("payment-amount")?.focus();
      return;
    }
    if (!canRecordPayment || requestedPairUnavailable || !selectedPaymentFromId || !selectedPaymentToId || maxPaymentCents <= 0) {
      setPaymentError("Bu açık hesapta kaydedilebilecek bir ödeme yok.");
      return;
    }
    if (amountCents > maxPaymentCents) {
      setPaymentAmountInvalid(true);
      setPaymentError(`Bu kişiler arasında en fazla ${formatCurrency(maxPaymentCents)} kaydedebilirsin.`);
      document.getElementById("payment-amount")?.focus();
      return;
    }

    setSavingPayment(true);
    setPaymentError("");
    try {
      const input = {
        fromMemberId: selectedPaymentFromId,
        toMemberId: selectedPaymentToId,
        amountCents,
        paidAt: paymentDate ?? localDateInputValue(),
        note: paymentNote.trim(),
      };
      if (remote) {
        await createRemoteDebtPayment(data.session, input);
        household.refreshAfterWrite();
      } else {
        const payment: DebtPayment = {
          id: createId("payment"),
          householdId: data.session.householdId,
          ...input,
          createdAt: new Date().toISOString(),
        };
        const debtPayments = [payment, ...data.debtPayments];
        saveLocalDebtPayments(data.session, debtPayments);
        household.updateOpen({ members: data.members, expenses: data.expenses, debtPayments });
      }
      setActionStatus("Yapılan ödeme kaydedildi.");
      setPaymentAmount("");
      setPaymentNote("");
      setPaymentDate(null);
      setPaymentFormOpen(false);
      restoreDialogFocus();
    } catch (saveFailure) {
      setPaymentError(saveFailure instanceof Error ? saveFailure.message : "Ödeme kaydedilemedi.");
    } finally {
      setSavingPayment(false);
    }
  }

  if (!data && loading) return <DashboardLoading />;

  if (!data) {
    if (dataError) {
      const message = dataError instanceof Error ? dataError.message : typeof dataError === "object" && "message" in dataError
        ? String(dataError.message) : "Ev verileri yüklenemedi.";
      return <main className="dashboard-shell"><div className="empty-dashboard"><span className="empty-dashboard-icon"><Home size={25} /></span><h1>Ev hesabı açılamadı.</h1><p>{message}</p><p className="recovery-hint">Bağlantını kontrol edip yeniden deneyebilirsin.</p><Link className="primary-action" href="/start">Google ile devam et</Link><button className="secondary-action" onClick={household.retry} type="button">Tekrar dene</button></div></main>;
    }
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <span className="empty-dashboard-icon"><Home size={25} /></span>
          <h1>Ev hesabına giriş yap.</h1>
          <p>Google hesabınla giriş yapınca üyesi olduğun ev doğrudan açılır. Henüz bir evin yoksa oluşturabilir veya kodla katılabilirsin.</p>
          <Link className="primary-action" href="/start">Google ile devam et</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="dashboard-shell dashboard-shell--with-actionbar">
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      <HouseholdNavigation
        current="account"
        householdId={data.session.householdId}
        householdName={data.session.householdName}
        memberCount={activeMembers.length}
      />

      {remote && !data.account.hasGoogleIdentity && (
        <aside className="account-upgrade" aria-label="Google hesabını bağla">
          <p>{data.account.isAnonymous ? "Bu ev anonim oturumda açık." : "Bu hesap Google kimliğine bağlı değil."} Kayıtları ve üyeliği korumak için Google hesabını bağla.</p>
          <button className="secondary-action google-action" disabled={linkingGoogle} onClick={() => void linkGoogleAccount()} type="button">
            <GoogleMark />{linkingGoogle ? "Google açılıyor…" : "Google hesabını bağla"}
          </button>
        </aside>
      )}

      {loadError && <p className="inline-error" role="alert">{loadError}</p>}
      {dataError != null && <p className="inline-error" role="alert">Ev verileri güncellenemedi. <button type="button" className="secondary-action" onClick={household.retry}>Tekrar dene</button></p>}

      <div className="dashboard-action-status" role="status" aria-atomic="true">{actionStatus}</div>

      <div className="dashboard-main" id="main-content" tabIndex={-1}>
        <div className="dashboard-sidebar">
          <section className="account-overview" aria-labelledby="account-title">
            <h1 id="account-title" tabIndex={-1}>Ev hesabı</h1>
            <div className="account-net">
              <span>Senin bakiyen · {balanceState(currentBalance)}</span>
              <strong className={currentBalance > 0 ? "balance-positive" : currentBalance < 0 ? "balance-negative" : "balance-even"}>{signedCurrency(currentBalance)}</strong>
            </div>
            <div className="account-total">
              <span>Açık gider toplamı</span>
              <strong>{formatCurrency(openTotal)}</strong>
              <small>{openExpenses.length} harcama · {openPayments.length} yapılan ödeme</small>
            </div>
            <div className="account-actions">
              <Link className="secondary-action account-settlement-action" href={`/settle?household=${encodeURIComponent(data.session.householdId)}`}>
                <span>Kim kime ödeyecek?</span><ArrowRight aria-hidden="true" size={17} />
              </Link>
              {canRecordPayment && <button className="text-action account-payment-action" onClick={openPaymentForm} type="button"><ArrowUpRight aria-hidden="true" size={17} /> Yapılan ödemeyi kaydet</button>}
            </div>
          </section>

          <div className="desktop-dashboard-actions">
            {canWrite ? <button className="primary-action" onClick={openExpenseForm} type="button"><Plus aria-hidden="true" size={18} /> Harcama ekle</button>
              : <Link className="primary-action" href="/start?mode=create">Google hesabını bağla</Link>}
          </div>
          <a className="text-action mobile-member-link" href="#member-balances-title">Ev arkadaşlarının bakiyeleri <ArrowRight aria-hidden="true" size={16} /></a>
        </div>

        <div className="dashboard-content">
          <ActivityFeed
            key={data.session.householdId}
            canEdit={canWrite}
            expenses={data.expenses}
            loadHistory={remote ? household.loadHistory : undefined}
            memberNames={memberNames}
            onDeleteExpense={requestDeleteExpense}
            onEditExpense={openEditExpense}
            payments={data.debtPayments}
            runs={data.runs}
          />
        </div>

        <section className="member-balances-section" aria-labelledby="member-balances-title">
          <header><h2 id="member-balances-title" tabIndex={-1}>Ev arkadaşları</h2><span>{activeMembers.length} kişi</span></header>
          <MemberBalances members={activeMembers} balances={balances} currentMemberId={data.session.memberId} />
        </section>
      </div>

      <div className="mobile-actionbar" aria-label="Ana işlemler">
        {canWrite ? <button className="primary-action" onClick={openExpenseForm} type="button"><Plus aria-hidden="true" size={18} /> Harcama ekle</button> : <Link className="primary-action" href="/start?mode=create">Google hesabını bağla</Link>}
      </div>

      {pendingDeleteExpense && (
        <DashboardDialog className="delete-modal" alert labelledBy="delete-modal-title" describedBy="delete-modal-description" onDismiss={closeDeleteDialog}>
            <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
            <h2 id="delete-modal-title">Harcamayı sil?</h2>
            <p id="delete-modal-description"><strong>“{pendingDeleteExpense.description}”</strong> kaydı ev hesabından kaldırılacak. Bu kayda bağlı açık bakiyeler yeniden hesaplanır.</p>
            {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
            <div className="delete-modal-actions">
              <button className="secondary-action" disabled={deletingExpense} onClick={closeDeleteDialog} data-dialog-focus type="button">Vazgeç</button>
              <button className="delete-confirm-action" disabled={deletingExpense} onClick={() => void confirmDeleteExpense()} type="button">
                {deletingExpense ? "Siliniyor…" : "Harcamayı sil"}
              </button>
            </div>
        </DashboardDialog>
      )}

      {isPaymentFormOpen && canWrite && (
        <DashboardDialog className="payment-modal" labelledBy="payment-modal-title" onDismiss={closePaymentForm}>
            <header className="modal-header">
              <div><h2 id="payment-modal-title">Yapılan ödeme kaydet</h2><p>Kısmi ödemeyi açık bakiyeden düş.</p></div>
              <button className="icon-button" aria-label="Formu kapat" onClick={closePaymentForm} disabled={savingPayment} data-dialog-focus={!canRecordPayment || requestedPairUnavailable || undefined} type="button"><X aria-hidden="true" size={20} /></button>
            </header>
            <form className="payment-modal__body" id="payment-form" onSubmit={handleDebtPaymentSubmit}>
              {!canRecordPayment || requestedPairUnavailable ? (
                <div>
                  <p className="debt-payment-empty">{requestedPairUnavailable ? "Bu kişilerin açık bakiyeleri değişti. Güncel hesap üzerinden ödeme kaydedebilirsin." : "Şu anda kaydedilecek açık bir ödeme eşleşmesi yok."}</p>
                  {canRecordPayment && <button className="secondary-action" onClick={() => setRequestedPayment(null)} type="button">Güncel bakiyelerden seç</button>}
                </div>
              ) : (
                <>
                  <div className="form-two-col">
                    <label className="field-label">Kim ödedi?
                      <select data-dialog-focus={!requestedPayment || undefined} onChange={(event) => { setRequestedPayment(null); setPaymentFromId(event.target.value); setPaymentToId(""); setPaymentError(""); setPaymentAmountInvalid(false); }} value={selectedPaymentFromId}>
                        {debtors.map((balance) => <option key={balance.memberId} value={balance.memberId}>{memberById.get(balance.memberId)?.name} · borçlu</option>)}
                      </select>
                    </label>
                    <label className="field-label">Kime ödedi?
                      <select onChange={(event) => { setRequestedPayment(null); setPaymentToId(event.target.value); setPaymentError(""); setPaymentAmountInvalid(false); }} value={selectedPaymentToId}>
                        {availablePaymentRecipients.map((balance) => <option key={balance.memberId} value={balance.memberId}>{memberById.get(balance.memberId)?.name} · alacaklı</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="form-two-col">
                    <div className="field-label">
                      <label htmlFor="payment-amount">Tutar</label>
                      <AmountInput
                        id="payment-amount"
                        initialFocus={Boolean(requestedPayment)}
                        formula={paymentFormula}
                        aria-describedby={paymentAmountInvalid ? "payment-form-error" : "payment-limit"}
                        aria-invalid={paymentAmountInvalid || undefined}
                        onValueChange={(value) => {
                          setPaymentAmount(value);
                          setPaymentError("");
                          setPaymentAmountInvalid(false);
                        }}
                        placeholder="0,00"
                        required
                        value={paymentAmount}
                      />
                      {paymentAmountInvalid && <span className="form-error" id="payment-form-error" role="alert">{paymentError}</span>}
                    </div>
                    <label className="field-label">Tarih
                      <input name="payment-date" onChange={(event) => setPaymentDate(event.target.value)} required type="date" value={paymentDate ?? localDateInputValue()} />
                    </label>
                  </div>
                  <button className="text-action amount-formula-toggle" type="button" aria-pressed={paymentFormula} aria-controls="payment-amount" onClick={() => setPaymentFormula(!paymentFormula)}><Calculator size={16} aria-hidden="true" /> {paymentFormula ? "Tutar gir" : "Tutarı hesapla"}</button>
                  {paymentFormula && <p className="debt-payment-hint">Örneğin 50+25 yaz. Alanı bıraktığında sonuç görünür.</p>}
                  <label className="field-label">Not <span>(isteğe bağlı)</span>
                    <input maxLength={160} onChange={(event) => setPaymentNote(event.target.value)} placeholder="Örn. Borcun bir kısmını ödedi" value={paymentNote} />
                  </label>
                  <p className="debt-payment-hint" id="payment-limit">Bu ödeme için en fazla {formatCurrency(maxPaymentCents)} kaydedebilirsin.</p>
                  {paymentError && !paymentAmountInvalid && <p className="form-error" role="alert">{paymentError}</p>}
                </>
              )}
            </form>
            {canRecordPayment && !requestedPairUnavailable && <footer className="expense-modal__footer">
              <button className="primary-action form-submit" disabled={savingPayment || maxPaymentCents <= 0} aria-busy={savingPayment} form="payment-form" type="submit">{savingPayment ? "Kaydediliyor…" : "Ödemeyi kaydet"}</button>
            </footer>}
        </DashboardDialog>
      )}

      {isExpenseFormOpen && (
        <DashboardDialog className="expense-modal" labelledBy="expense-modal-title" onDismiss={() => closeExpenseForm()}>
            <header className="modal-header">
              <div><h2 id="expense-modal-title">{editingExpenseId ? "Harcamayı düzenle" : "Harcama ekle"}</h2></div>
              <button className="icon-button" aria-label="Taslağı sakla ve formu kapat" disabled={savingExpense} onClick={() => closeExpenseForm()} type="button"><X aria-hidden="true" size={20} /></button>
            </header>

            <form id="expense-form" className="expense-modal__body" onSubmit={handleExpenseSubmit} onInvalidCapture={(event) => {
              const details = event.target instanceof HTMLElement ? event.target.closest("details") : null;
              if (details instanceof HTMLDetailsElement) details.open = true;
            }}>
              <div className="expense-form-group">
                <div className="expense-amount-heading">
                  <label htmlFor="expense-amount">Toplam tutar (TL)</label>
                  <button className="text-action amount-formula-toggle" type="button" aria-pressed={expenseFormula} aria-controls="expense-amount" onClick={() => setExpenseFormula(!expenseFormula)}><Calculator size={16} aria-hidden="true" /> {expenseFormula ? "Tutar gir" : "Hesapla"}</button>
                </div>
                <div className="field-label">
                  <AmountInput
                    id="expense-amount"
                    initialFocus
                    formula={expenseFormula}
                    aria-invalid={expenseErrorField === "expense-amount" || undefined}
                    aria-describedby={expenseErrorField === "expense-amount" ? "expense-form-error" : expenseFormula ? "expense-formula-hint" : undefined}
                    onValueChange={(value) => {
                      setAmount(value);
                      setFormError("");
                      setExpenseErrorField("");
                    }}
                    placeholder="0,00"
                    required
                    value={amount}
                  />
                  {expenseErrorField === "expense-amount" && <span className="form-error" id="expense-form-error" role="alert">{formError}</span>}
                  {expenseFormula && <p className="debt-payment-hint" id="expense-formula-hint">Örneğin 150+27 yaz. Alanı bıraktığında sonuç görünür.</p>}
                </div>
                <div className="field-label">
                  <label htmlFor="expense-description">Açıklama</label>
                  <input id="expense-description" name="description" aria-invalid={expenseErrorField === "expense-description" || undefined} aria-describedby={expenseErrorField === "expense-description" ? "expense-form-error" : undefined} onChange={(event) => { setDescription(event.target.value); if (expenseErrorField === "expense-description") { setExpenseErrorField(""); setFormError(""); } }} placeholder="Örn. Market alışverişi" required maxLength={160} value={description} />
                  {expenseErrorField === "expense-description" && <span className="form-error" id="expense-form-error" role="alert">{formError}</span>}
                </div>
              </div>
              <details className="expense-details" id="expense-details">
                <summary>
                  <span>Harcama ayrıntıları</span>
                  <small>{expenseDate === localDateInputValue() ? "Bugün" : expenseDate ? shortDate.format(new Date(`${expenseDate}T12:00:00`)) : "Tarih seç"} · {payerId === data.session.memberId ? "Sen ödedin" : memberNames[payerId] || "Ödeyen seç"} · {participantIds.length} kişi</small>
                </summary>
                <div className="expense-details-body">
                <div className="form-two-col">
                  <label className="field-label">Kategori
                    <select onChange={(event) => setCategory(event.target.value)} value={category}><option>Genel</option><option>Market</option><option>Fatura</option><option>Ev</option><option>Ulaşım</option><option>Dışarıda yemek</option></select>
                  </label>
                  <label className="field-label">Tarih
                    <input onChange={(event) => setExpenseDate(event.target.value)} required type="date" value={expenseDate} />
                  </label>
                </div>
                <label className="field-label">Toplamı kim ödedi?
                  <select id="expense-people" onChange={(event) => setPayerId(event.target.value)} value={payerId}>{activeMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select>
                </label>
                <fieldset className="participants-field">
                  <legend>Harcamaya kimler katılıyor?</legend>
                  {activeMembers.map((member) => <label className="participant-option" key={member.id}><input checked={participantIds.includes(member.id)} onChange={() => toggleParticipant(member.id)} type="checkbox" /><span>{member.name}</span><small>{participantIds.includes(member.id) ? "Dahil" : "Hariç"}</small></label>)}
                </fieldset>
                </div>
              </details>

              <section className="expense-form-group" aria-label="Paylaşım">
                <fieldset className="share-mode-fieldset">
                  <legend>Paylaşım şekli</legend>
                  <div className="share-mode-switch" role="group" aria-label="Harcama paylaşım şekli">
                    <button aria-pressed={splitMode === "equal"} onClick={() => changeSplitMode("equal")} type="button">{splitMode === "equal" && <Check className="segment-check" size={14} aria-hidden="true" />}Eşit paylaş</button>
                    <button aria-pressed={splitMode === "custom"} onClick={() => changeSplitMode("custom")} type="button">{splitMode === "custom" && <Check className="segment-check" size={14} aria-hidden="true" />}Kişi başı tutar</button>
                  </div>
                </fieldset>
                {splitMode === "custom" && (
                  <section className="share-amount-section" aria-labelledby="share-amount-title">
                    <div className="expense-amount-heading">
                      <h3 id="share-amount-title">Kişi payları</h3>
                      <button className="text-action amount-formula-toggle" aria-pressed={shareFormula} onClick={() => setShareFormula(!shareFormula)} type="button"><Calculator size={16} aria-hidden="true" /> {shareFormula ? "Tutar gir" : "Payları hesapla"}</button>
                    </div>
                    {shareFormula && <p className="share-amount-hint">Örneğin 50+25 yaz. Alanı bıraktığında sonuç görünür.</p>}
                    {participantIds.length === 0 ? (
                      <p className="share-amount-hint">Önce harcamaya katılacak kişileri seç.</p>
                    ) : (
                      <div className="share-amount-list">
                        {activeMembers.filter((member) => participantIds.includes(member.id)).map((member) => {
                          const isManual = Object.hasOwn(manualShareAmounts, member.id);
                          const shareCents = customShares?.get(member.id);
                          return (
                            <label className="share-amount-row" key={member.id}>
                              <span>{member.name}<small>{isManual ? "Sabit pay" : savedShares ? "Kayıtlı pay" : "Otomatik pay"}</small></span>
                              <span className="share-input-wrap">
                                <AmountInput
                                  allowZero
                                  formula={shareFormula}
                                  name={`share-${member.id}`}
                                  aria-label={`${member.name} payı`}
                                  onValueChange={(value) => {
                                    setManualShareAmounts((current) => ({ ...current, [member.id]: value }));
                                    setFormError("");
                                  }}
                                  value={isManual ? manualShareAmounts[member.id] : shareCents === undefined ? "" : formatAmountInput(shareCents)}
                                />
                                <span aria-hidden="true">₺</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    {participantIds.length > 0 && (
                      <>
                        {amountCents && (
                          <dl className="share-totals">
                            <div><dt>Harcama toplamı</dt><dd>{formatCurrency(amountCents)}</dd></div>
                            {automatedShareCents !== null && <div><dt>Otomatik dağıtılan</dt><dd>{formatCurrency(automatedShareCents)}</dd></div>}
                          </dl>
                        )}
                        <p className="share-amount-hint">
                          {amountCents
                            ? "Elle girdiğin paylar sabit kalır. Kalan tutar diğer katılımcılara eşit dağılır."
                            : "Payları hesaplamak için toplam tutarı gir."}
                        </p>
                      </>
                    )}
                    <div aria-live="polite">
                      {shareError && <p className="form-error">{shareError}</p>}
                    </div>
                  </section>
                )}
              </section>
            </form>

            <footer className="expense-modal__footer">
              {formError && !expenseErrorField && <p className="form-error" id="expense-form-error" role="alert">{formError}</p>}
              <div className="expense-modal__actions">
                <button className="secondary-action" disabled={savingExpense} onClick={() => closeExpenseForm(true)} type="button">Vazgeç</button>
                <button className="primary-action" disabled={savingExpense || Boolean(shareError)} form="expense-form" type="submit" aria-busy={savingExpense}>
                  {savingExpense ? "Kaydediliyor…" : editingExpenseId ? "Değişiklikleri kaydet" : "Harcamayı kaydet"}
                </button>
              </div>
            </footer>
        </DashboardDialog>
      )}
    </main>
  );
}
