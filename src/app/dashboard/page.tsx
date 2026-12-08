"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Home,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent } from "react";
import GoogleMark from "@/features/auth/google-mark";
import HouseholdNavigation from "../_components/household-navigation";
import ActivityFeed from "./activity-feed";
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

type AmountInputProps = Pick<ComponentProps<"input">, "aria-label" | "placeholder" | "required"> & {
  allowZero?: boolean;
  onValueChange: (value: string) => void;
  value: string;
};

function AmountInput({ allowZero, onValueChange, value, ...props }: AmountInputProps) {
  function showCalculatedAmount() {
    if (!isAmountExpression(value)) return;
    const cents = parseAmountToCents(value, allowZero);
    if (cents !== null) onValueChange(formatAmountInput(cents));
  }

  return (
    <input
      {...props}
      autoComplete="off"
      inputMode="text"
      onBlur={showCalculatedAmount}
      onChange={(event) => onValueChange(event.target.value)}
      spellCheck={false}
      value={value}
    />
  );
}

export default function DashboardPage() {
  return <Suspense fallback={<DashboardLoading />}><DashboardRoute /></Suspense>;
}

function DashboardLoading() {
  return <main className="dashboard-shell"><div className="dashboard-loading" role="status">Ev hesabı hazırlanıyor…</div></main>;
}

function DashboardRoute() {
  const router = useRouter();
  const searchParams = useSearchParams();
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
  return <Dashboard key={JSON.stringify([household.scope, household.session?.householdId])} household={household} />;
}

function Dashboard({ household }: { household: ReturnType<typeof useHouseholdData> }) {
  const { account, ledger, members, remote, runs, session } = household;
  const data = account && session && members && ledger ? { account, session, members, ...ledger, runs } : null;
  const loading = household.membershipLoading || household.membersLoading || household.ledgerLoading;
  const dataError = household.membershipError ?? household.membersError ?? household.ledgerError;
  const [loadError, setLoadError] = useState("");
  const [isExpenseFormOpen, setExpenseFormOpen] = useState(false);
  const [isPaymentFormOpen, setPaymentFormOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [manualShareAmounts, setManualShareAmounts] = useState<Record<string, string>>({});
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
  const [paymentFromId, setPaymentFromId] = useState("");
  const [paymentToId, setPaymentToId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [actionStatus, setActionStatus] = useState("");
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const cancelDeleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const isBlockingDialogOpen = isExpenseFormOpen || isPaymentFormOpen || pendingDeleteExpense !== null;

  useEffect(() => {
    if (!isBlockingDialogOpen) return;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";

    return () => {
      body.style.overflow = previousOverflow;
    };
  }, [isBlockingDialogOpen]);

  useEffect(() => {
    if (!isExpenseFormOpen) return;
    const dialog = document.querySelector<HTMLElement>(".expense-modal");
    if (!dialog) return;
    const activeDialog = dialog;
    dialog.querySelector<HTMLElement>(
      'input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    )?.focus();

    function handleDialogKeys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setFormError("");
        setExpenseFormOpen(false);
        window.requestAnimationFrame(() => dialogReturnFocusRef.current?.focus());
        return;
      }
      if (event.key !== "Tab") return;
      const currentFocusable = Array.from(activeDialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (currentFocusable.length === 0) return;
      const first = currentFocusable[0];
      const last = currentFocusable[currentFocusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKeys);
    return () => document.removeEventListener("keydown", handleDialogKeys);
  }, [isExpenseFormOpen]);

  useEffect(() => {
    if (!isPaymentFormOpen) return;
    const dialog = document.querySelector<HTMLElement>(".payment-modal");
    if (!dialog) return;
    const activeDialog = dialog;
    dialog.querySelector<HTMLElement>(
      'input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    )?.focus();

    function handleDialogKeys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closePaymentForm();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(activeDialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKeys);
    return () => document.removeEventListener("keydown", handleDialogKeys);
  }, [isPaymentFormOpen]);

  useEffect(() => {
    if (!pendingDeleteExpense) return;
    const dialog = document.querySelector<HTMLElement>(".delete-modal");
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ));

    function handleDialogKeys(event: KeyboardEvent) {
      if (event.key === "Escape" && !deletingExpense) {
        event.preventDefault();
        setPendingDeleteExpense(null);
        setDeleteError("");
        window.requestAnimationFrame(() => dialogReturnFocusRef.current?.focus());
        return;
      }
      if (event.key !== "Tab" || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKeys);
    return () => document.removeEventListener("keydown", handleDialogKeys);
  }, [pendingDeleteExpense, deletingExpense]);

  useEffect(() => {
    if (pendingDeleteExpense) cancelDeleteButtonRef.current?.focus();
  }, [pendingDeleteExpense]);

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
  const balances = useMemo(() => calculateBalances(activeMembers, openExpenses, openPayments), [activeMembers, openExpenses, openPayments]);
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
  const memberById = new Map((data?.members ?? []).map((member) => [member.id, member]));
  const currentBalance = balances.find((balance) => balance.memberId === data?.session.memberId)?.amountCents ?? 0;
  const memberNames = Object.fromEntries((data?.members ?? []).map((member) => [member.id, member.name]));

  function openExpenseForm() {
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFormError("");
    setEditingExpenseId(null);
    setAmount("");
    setSplitMode("equal");
    setManualShareAmounts({});
    setDescription("");
    setCategory("Genel");
    setExpenseDate(localDateInputValue());
    setPayerId(data?.session.memberId ?? "");
    setParticipantIds(activeMembers.map((member) => member.id));
    setExpenseFormOpen(true);
  }

  function openEditExpense(expense: Expense) {
    if (expense.settlementRunId) {
      setLoadError("Kapanmış dönemdeki harcamalar düzenlenemez.");
      return;
    }
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingExpenseId(expense.id);
    setAmount(formatAmountInput(expense.amountCents));
    setDescription(expense.description);
    setCategory(expense.category ?? "Genel");
    setExpenseDate(expense.expenseDate);
    setPayerId(expense.payerId);
    setParticipantIds(expense.participantIds);
    const equalShares = splitAmount(expense.amountCents, expense.participantIds);
    const wasEqualSplit = !expense.participantShares
      || expense.participantShares.every(({ memberId, amountCents }) => equalShares.get(memberId) === amountCents);
    setManualShareAmounts({});
    setSplitMode(wasEqualSplit ? "equal" : "custom");
    setFormError("");
    setExpenseFormOpen(true);
  }

  function closeExpenseForm() {
    setFormError("");
    setExpenseFormOpen(false);
    window.requestAnimationFrame(() => dialogReturnFocusRef.current?.focus());
  }

  function openPaymentForm() {
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPaymentError("");
    setPaymentAmount("");
    setPaymentNote("");
    setPaymentDate(localDateInputValue());
    setPaymentFormOpen(true);
  }

  function closePaymentForm() {
    setPaymentError("");
    setPaymentFormOpen(false);
    window.requestAnimationFrame(() => dialogReturnFocusRef.current?.focus());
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
    if (!data) return;
    if (editingExpense?.settlementRunId) {
      setFormError("Kapanmış dönemdeki harcamalar düzenlenemez.");
      return;
    }

    if (!payerId || participantIds.length === 0) {
      setFormError("Ödeyen kişiyi ve en az bir katılımcıyı seç.");
      return;
    }
    if (description.trim().length < 2) {
      setFormError("Harcamaya kısa bir açıklama ekle.");
      return;
    }
    if (!amountCents) {
      setFormError("Geçerli bir toplam tutar gir.");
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
      setAmount("");
      setManualShareAmounts({});
      setSplitMode("equal");
      setDescription("");
      setCategory("Genel");
      setExpenseDate(localDateInputValue());
      closeExpenseForm();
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
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDeleteError("");
    setPendingDeleteExpense(expense);
  }

  function closeDeleteDialog() {
    if (deletingExpense) return;
    setPendingDeleteExpense(null);
    setDeleteError("");
    window.requestAnimationFrame(() => dialogReturnFocusRef.current?.focus());
  }

  async function confirmDeleteExpense() {
    if (!data || !pendingDeleteExpense) return;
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
    if (!data) return;
    const amountCents = parseAmountToCents(paymentAmount);
    if (!amountCents) {
      setPaymentError("Geçerli bir tutar gir.");
      return;
    }
    if (!selectedPaymentFromId || !selectedPaymentToId || maxPaymentCents <= 0) {
      setPaymentError("Bu açık hesapta kaydedilebilecek bir ödeme yok.");
      return;
    }
    if (amountCents > maxPaymentCents) {
      setPaymentError(`Bu kişiler arasında en fazla ${formatCurrency(maxPaymentCents)} kaydedebilirsin.`);
      return;
    }

    setSavingPayment(true);
    setPaymentError("");
    try {
      const input = {
        fromMemberId: selectedPaymentFromId,
        toMemberId: selectedPaymentToId,
        amountCents,
        paidAt: paymentDate,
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
      closePaymentForm();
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
    <main className="dashboard-shell dashboard-shell--with-actionbar" id="main-content" tabIndex={-1}>
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{actionStatus}</p>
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

      <section className="dashboard-main">
        <aside className="dashboard-sidebar">
          <section className="account-overview" aria-labelledby="account-title">
            <div className="account-heading">
              <h1 id="account-title">Ev hesabı</h1>
              <p className="account-period">Bu evin açık giderleri</p>
            </div>
            <div className="account-total">
              <span>Açık gider toplamı</span>
              <strong>{formatCurrency(openTotal)}</strong>
              <small>{openExpenses.length} harcama · {openPayments.length} yapılan ödeme</small>
            </div>
            <div className="account-net">
              <span>Senin net bakiyen · {balanceState(currentBalance)}</span>
              <strong className={currentBalance > 0 ? "balance-positive" : currentBalance < 0 ? "balance-negative" : "balance-even"}>{signedCurrency(currentBalance)}</strong>
            </div>
            <Link className="secondary-action account-settlement-action" href={`/settle?household=${encodeURIComponent(data.session.householdId)}`}>
              <span>Kim kime ödeyecek?</span><ArrowRight aria-hidden="true" size={17} />
            </Link>
          </section>

          <section className="member-balances-section" aria-labelledby="member-balances-title">
            <header><h2 id="member-balances-title">Ev arkadaşları</h2><span>{activeMembers.length} kişi</span></header>
            <MemberBalances members={activeMembers} balances={balances} currentMemberId={data.session.memberId} />
          </section>

          <div className="desktop-dashboard-actions">
            {canWrite ? (
              <button className="primary-action" onClick={openExpenseForm} type="button"><Plus aria-hidden="true" size={18} /> Harcama ekle</button>
            ) : <Link className="primary-action" href="/start?mode=create">Google hesabını bağla</Link>}
            {canWrite && <button className="secondary-action" onClick={openPaymentForm} type="button"><ArrowUpRight aria-hidden="true" size={17} /> Ödeme kaydet</button>}
          </div>
        </aside>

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
      </section>

      <div className="mobile-actionbar" aria-label="Ana işlemler">
        {canWrite ? <button className="primary-action" onClick={openExpenseForm} type="button"><Plus aria-hidden="true" size={18} /> Harcama ekle</button> : <Link className="primary-action" href="/start?mode=create">Google hesabını bağla</Link>}
        {canWrite ? <button className="secondary-action" onClick={openPaymentForm} type="button"><ArrowUpRight aria-hidden="true" size={17} /> Ödeme kaydet</button> : <Link className="secondary-action" href={`/settle?household=${encodeURIComponent(data.session.householdId)}`}>Ödeme listesine bak</Link>}
      </div>

      {pendingDeleteExpense && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDeleteDialog(); }}>
          <section className="delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-modal-title" aria-describedby="delete-modal-description">
            <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
            <h2 id="delete-modal-title">Harcamayı sil?</h2>
            <p id="delete-modal-description"><strong>“{pendingDeleteExpense.description}”</strong> kaydı ev hesabından kaldırılacak. Bu kayda bağlı açık bakiyeler yeniden hesaplanır.</p>
            {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
            <div className="delete-modal-actions">
              <button className="secondary-action" disabled={deletingExpense} onClick={closeDeleteDialog} ref={cancelDeleteButtonRef} type="button">Vazgeç</button>
              <button className="delete-confirm-action" disabled={deletingExpense} onClick={() => void confirmDeleteExpense()} type="button">
                {deletingExpense ? "Siliniyor…" : "Harcamayı sil"}
              </button>
            </div>
          </section>
        </div>
      )}

      {isPaymentFormOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePaymentForm(); }}>
          <section className="payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-modal-title" aria-describedby={paymentError ? "payment-form-error" : undefined}>
            <header className="modal-header">
              <div><h2 id="payment-modal-title">Yapılan ödeme kaydet</h2><p>Kısmi ödemeyi açık bakiyeden düş.</p></div>
              <button className="icon-button" aria-label="Formu kapat" onClick={closePaymentForm} type="button"><X aria-hidden="true" size={20} /></button>
            </header>
            <form className="payment-modal__body" onSubmit={handleDebtPaymentSubmit}>
              {debtors.length === 0 || creditors.length === 0 ? (
                <p className="debt-payment-empty">Şu anda kaydedilecek açık bir ödeme eşleşmesi yok.</p>
              ) : (
                <>
                  <div className="form-two-col">
                    <label className="field-label">Kim ödedi?
                      <select onChange={(event) => { setPaymentFromId(event.target.value); setPaymentToId(""); setPaymentError(""); }} value={selectedPaymentFromId}>
                        {debtors.map((balance) => <option key={balance.memberId} value={balance.memberId}>{memberById.get(balance.memberId)?.name} · borçlu</option>)}
                      </select>
                    </label>
                    <label className="field-label">Kime ödedi?
                      <select onChange={(event) => setPaymentToId(event.target.value)} value={selectedPaymentToId}>
                        {availablePaymentRecipients.map((balance) => <option key={balance.memberId} value={balance.memberId}>{memberById.get(balance.memberId)?.name} · alacaklı</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="form-two-col">
                    <label className="field-label">Tutar
                      <AmountInput
                        onValueChange={(value) => {
                          setPaymentAmount(value);
                          setPaymentError("");
                        }}
                        placeholder="50+25"
                        required
                        value={paymentAmount}
                      />
                    </label>
                    <label className="field-label">Tarih
                      <input onChange={(event) => setPaymentDate(event.target.value)} required type="date" value={paymentDate} />
                    </label>
                  </div>
                  <label className="field-label">Not <span>(isteğe bağlı)</span>
                    <input maxLength={160} onChange={(event) => setPaymentNote(event.target.value)} placeholder="Örn. Borcun bir kısmını ödedi" value={paymentNote} />
                  </label>
                  <p className="debt-payment-hint">Bu ödeme için en fazla {formatCurrency(maxPaymentCents)} kaydedebilirsin.</p>
                  {paymentError && <p className="form-error" id="payment-form-error" role="alert">{paymentError}</p>}
                  <button className="primary-action form-submit" disabled={savingPayment || maxPaymentCents <= 0} type="submit">{savingPayment ? "Kaydediliyor…" : "Ödemeyi kaydet"}</button>
                </>
              )}
            </form>
          </section>
        </div>
      )}

      {isExpenseFormOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeExpenseForm(); }}>
          <section className="expense-modal" role="dialog" aria-modal="true" aria-labelledby="expense-modal-title" aria-describedby={formError ? "expense-form-error" : undefined}>
            <header className="modal-header">
              <div><h2 id="expense-modal-title">{editingExpenseId ? "Harcamayı düzenle" : "Harcama ekle"}</h2><p>Ev hesabına yeni bir kayıt ekle.</p></div>
              <button className="icon-button" aria-label="Formu kapat" onClick={closeExpenseForm} type="button"><X aria-hidden="true" size={20} /></button>
            </header>

            <form id="expense-form" className="expense-modal__body" onSubmit={handleExpenseSubmit}>
              <section className="expense-form-group" aria-labelledby="expense-group-title">
                <h3 id="expense-group-title">Harcama</h3>
                <label className="field-label">Toplam tutar
                  <AmountInput
                    onValueChange={(value) => {
                      setAmount(value);
                      setFormError("");
                    }}
                    placeholder="150+27+85"
                    required
                    value={amount}
                  />
                </label>
                <label className="field-label">Açıklama
                  <input onChange={(event) => setDescription(event.target.value)} placeholder="Örn. Market alışverişi" required value={description} />
                </label>
                <div className="form-two-col">
                  <label className="field-label">Kategori
                    <select onChange={(event) => setCategory(event.target.value)} value={category}><option>Genel</option><option>Market</option><option>Fatura</option><option>Ev</option><option>Ulaşım</option><option>Dışarıda yemek</option></select>
                  </label>
                  <label className="field-label">Tarih
                    <input onChange={(event) => setExpenseDate(event.target.value)} required type="date" value={expenseDate} />
                  </label>
                </div>
              </section>

              <section className="expense-form-group" aria-labelledby="people-group-title">
                <h3 id="people-group-title">Kimler</h3>
                <label className="field-label">Toplamı kim ödedi?
                  <select onChange={(event) => setPayerId(event.target.value)} value={payerId}>{activeMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select>
                </label>
                <fieldset className="participants-field">
                  <legend>Harcamaya kimler katılıyor?</legend>
                  {activeMembers.map((member) => <label className="participant-option" key={member.id}><input checked={participantIds.includes(member.id)} onChange={() => toggleParticipant(member.id)} type="checkbox" /><span>{member.name}</span><small>{participantIds.includes(member.id) ? "Dahil" : "Hariç"}</small></label>)}
                </fieldset>
              </section>

              <section className="expense-form-group" aria-labelledby="split-group-title">
                <h3 id="split-group-title">Paylaşım</h3>
                <fieldset className="share-mode-fieldset">
                  <legend>Paylaşım şekli</legend>
                  <div className="share-mode-switch" role="group" aria-label="Harcama paylaşım şekli">
                    <button aria-pressed={splitMode === "equal"} className={splitMode === "equal" ? "is-selected" : ""} onClick={() => changeSplitMode("equal")} type="button">Eşit paylaş</button>
                    <button aria-pressed={splitMode === "custom"} className={splitMode === "custom" ? "is-selected" : ""} onClick={() => changeSplitMode("custom")} type="button">Kişi başı tutar</button>
                  </div>
                </fieldset>
                {splitMode === "custom" && (
                  <section className="share-amount-section" aria-labelledby="share-amount-title">
                    <h4 id="share-amount-title">Kişi payları</h4>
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
                          <div className="share-total">
                            <span>Harcama toplamı</span>
                            <strong>₺{formatAmountInput(amountCents)}</strong>
                          </div>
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
              {formError && <p className="form-error" id="expense-form-error" role="alert">{formError}</p>}
              <div className="expense-modal__actions">
                <button className="secondary-action" disabled={savingExpense} onClick={closeExpenseForm} type="button">Vazgeç</button>
                <button className="primary-action" disabled={savingExpense || Boolean(shareError)} form="expense-form" type="submit" aria-busy={savingExpense}>
                  {savingExpense ? "Kaydediliyor…" : editingExpenseId ? "Değişiklikleri kaydet" : "Harcamayı kaydet"}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
