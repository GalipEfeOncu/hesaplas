"use client";

import { ArrowRightLeft, Check, ChevronDown, Clock, Edit2, History, ReceiptText, Search, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { matchesSearch } from "@/features/household/activity-search";
import { formatCurrency, splitAmount } from "@/features/household/calculations";
import type { DebtPayment, Expense, SettlementRun } from "@/features/household/types";
import type { OpenRecord } from "./household-writes";

type ActivityHistory = { expenses: Expense[]; payments: DebtPayment[]; runs: SettlementRun[] };
type HistoryState = "idle" | "loading" | "error" | ActivityHistory;

const activityDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });
const settlementDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const activityPageSize = 8;
const emptySearch = { text: "", payer: "", category: "" };

const expenseCategory = (expense: Expense) => expense.category || "Genel";
const paymentNote = (payment: DebtPayment) => payment.note || "Yapılan ödeme";

function dateLabel(date: string) {
  return activityDate.format(new Date(`${date}T12:00:00`));
}

function dateTimeLabel(date: string) {
  return settlementDate.format(new Date(date));
}

function sharesForExpense(expense: Expense) {
  return expense.participantShares
    ?? [...splitAmount(expense.amountCents, expense.participantIds)].map(([memberId, amountCents]) => ({ memberId, amountCents }));
}

function includeArchived<T extends { id: string }>(current: T[], archived: T[]) {
  // An item may have moved to history since the dashboard loaded.
  const archivedIds = new Set(archived.map((item) => item.id));
  return [...current.filter((item) => !archivedIds.has(item.id)), ...archived];
}

function PeriodStatus({ closed }: { closed: boolean }) {
  return closed
    ? <span className="activity-status is-settled"><History aria-hidden="true" size={14} /> Geçmişte</span>
    : <span className="activity-status is-open"><Check aria-hidden="true" size={14} /> Açık</span>;
}

export default function ActivityFeed({
  expenses,
  payments,
  runs,
  loadHistory,
  memberNames,
  canEdit,
  tools,
  onEditExpense,
  onDelete,
}: {
  expenses: Expense[];
  payments: DebtPayment[];
  runs: SettlementRun[];
  loadHistory?: () => Promise<ActivityHistory>;
  memberNames: Record<string, string>;
  canEdit: boolean;
  /** Shown next to the search button. */
  tools?: ReactNode;
  onEditExpense: (expense: Expense) => void;
  onDelete: (target: OpenRecord) => void;
}) {
  const [filter, setFilter] = useState("open");
  const [historyState, setHistoryState] = useState<HistoryState>("idle");
  const [visibleCount, setVisibleCount] = useState(activityPageSize);
  // The period to return to when the search closes. Null while it is closed.
  const [periodBeforeSearch, setPeriodBeforeSearch] = useState<string | null>(null);
  const [search, setSearch] = useState(emptySearch);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchOpen = periodBeforeSearch !== null;
  const searching = Boolean(search.text.trim() || search.payer || search.category);
  const itemRefs = useRef(new Map<number, HTMLLIElement>());
  const history = typeof historyState === "string" ? null : historyState;
  const showStatus = filter !== "open";
  const awaitingHistory = showStatus && Boolean(loadHistory) && !history;

  async function requestHistory() {
    if (!loadHistory || history || historyState === "loading") return;
    setHistoryState("loading");
    try {
      setHistoryState(await loadHistory());
    } catch {
      setHistoryState("error");
    }
  }

  function selectFilter(value: string) {
    setFilter(value);
    setVisibleCount(activityPageSize);
    if (value !== "open") void requestHistory();
  }

  function toggleSearch() {
    if (searchOpen) {
      setPeriodBeforeSearch(null);
      setSearch(emptySearch);
      selectFilter(periodBeforeSearch);
    } else {
      setPeriodBeforeSearch(filter);
      // People search for old records, so closed periods are included from the start.
      if (filter === "open") selectFilter("all");
    }
  }

  function updateSearch(changes: Partial<typeof emptySearch>) {
    setSearch({ ...search, ...changes });
    setVisibleCount(activityPageSize);
  }

  function clearSearch() {
    updateSearch(emptySearch);
    searchInput.current?.focus();
  }

  const availableYears = useMemo(() => [...new Set([
    ...expenses.map((expense) => expense.expenseDate.slice(0, 4)),
    ...payments.map((payment) => payment.paidAt.slice(0, 4)),
    ...(history?.runs ?? runs).map((run) => run.createdAt.slice(0, 4)),
    ...history?.expenses.map((expense) => expense.expenseDate.slice(0, 4)) ?? [],
    ...history?.payments.map((payment) => payment.paidAt.slice(0, 4)) ?? [],
  ])].sort((a, b) => b.localeCompare(a)), [expenses, payments, runs, history]);
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const visibleExpenses = showStatus && history ? includeArchived(expenses, history.expenses) : expenses;
  const visiblePayments = showStatus && history ? includeArchived(payments, history.payments) : payments;
  const expenseItems = visibleExpenses
    .filter((expense) => filter === "all"
      || (filter === "open" ? !expense.settlementRunId : filter === "month"
        ? expense.expenseDate.startsWith(monthKey)
        : expense.expenseDate.startsWith(filter)))
    .filter((expense) => (!search.payer || expense.payerId === search.payer)
      && (!search.category || expenseCategory(expense) === search.category)
      && matchesSearch(expense.description, search.text))
    .map((expense) => ({ kind: "expense" as const, date: expense.expenseDate, createdAt: expense.createdAt, expense }));
  const paymentItems = visiblePayments
    .filter((payment) => filter === "all"
      || (filter === "open" ? !payment.settlementRunId : filter === "month"
        ? payment.paidAt.startsWith(monthKey)
        : payment.paidAt.startsWith(filter)))
    .filter((payment) => (!search.payer || payment.fromMemberId === search.payer)
      && !search.category
      && matchesSearch(paymentNote(payment), search.text))
    .map((payment) => ({ kind: "payment" as const, date: payment.paidAt, createdAt: payment.createdAt, payment }));
  const settlementItems = !showStatus || searching ? [] : (history?.runs ?? runs)
    .filter((run) => filter === "all" || (filter === "month" ? run.createdAt.startsWith(monthKey) : run.createdAt.startsWith(filter)))
    .map((run) => ({ kind: "settlement" as const, date: run.createdAt, createdAt: run.createdAt, run }));
  const items = [...expenseItems, ...paymentItems, ...settlementItems].sort((a, b) =>
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );

  const categories = [...new Set([
    ...visibleExpenses.map(expenseCategory), ...(search.category ? [search.category] : []),
  ])].sort((a, b) => a.localeCompare(b, "tr"));

  const emptyText = searching ? filter === "all" ? "Aramana uyan hareket yok." : "Seçili dönemde aramana uyan hareket yok." : filter === "open"
    ? "Açık hareket yok. Yeni bir gider veya ödeme eklendiğinde burada görünür."
    : filter === "month"
      ? "Bu ay henüz hareket yok. Yeni bir kayıt eklediğinde burada görünür."
      : "Bu dönemde kayıtlı hareket yok.";
  return (
    <section className="activity-section" aria-labelledby="activity-title">
      <header className="activity-heading">
        <h2 id="activity-title" tabIndex={-1}>Hareketler</h2>
        <div className="activity-heading-tools">
          <span className="activity-count" aria-live="polite">{!awaitingHistory && `${items.length} hareket`}</span>
          {tools}
          <button className="text-action activity-search-toggle" aria-expanded={searchOpen} aria-label={searchOpen ? "Aramayı kapat" : undefined} onClick={toggleSearch} type="button">
            {searchOpen ? <><X aria-hidden="true" size={17} /> Kapat</> : <><Search aria-hidden="true" size={17} /> Ara</>}
          </button>
        </div>
      </header>

      <div className="activity-filters" role="group" aria-label="Hareketleri filtrele">
        {([
          ["open", "Açık"],
          ["month", "Bu ay"],
          ["all", "Tümü"],
        ] as const).map(([value, label]) => (
          <button
            aria-pressed={filter === value}
            key={value}
            onClick={() => selectFilter(value)}
            type="button"
          >
            {filter === value && <Check className="segment-check" size={14} aria-hidden="true" />}
            {label}
          </button>
        ))}
        {(availableYears.length > 0 || (loadHistory && !history)) && (
          <label className="activity-year-filter">
            <span className="visually-hidden">Yıla göre filtrele</span>
            <select aria-label="Yıla göre filtrele" onChange={(event) => {
              const value = event.target.value;
              if (value === "years") void requestHistory();
              else selectFilter(value || "month");
            }} value={availableYears.includes(filter) ? filter : ""}>
              <option value="">Yıl seç</option>
              {availableYears.map((year) => <option key={year} value={year}>{year}</option>)}
              {loadHistory && !history && <option value="years" disabled={historyState === "loading"}>Geçmiş yılları yükle</option>}
            </select>
          </label>
        )}
      </div>

      {searchOpen && (
        <form className="activity-search" role="search" aria-label="Hareketlerde ara" onSubmit={(event) => event.preventDefault()}>
          <label className="field-label">Açıklama
            <input autoComplete="off" autoFocus onChange={(event) => updateSearch({ text: event.target.value })} placeholder="Örneğin elektrik" ref={searchInput} type="search" value={search.text} />
          </label>
          <div className="activity-search-choices">
            <label className="field-label">Ödeyen
              <select onChange={(event) => updateSearch({ payer: event.target.value })} value={search.payer}>
                <option value="">Herkes</option>
                {Object.entries(memberNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="field-label">Kategori
              <select onChange={(event) => updateSearch({ category: event.target.value })} value={search.category}>
                <option value="">Tümü</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
          </div>
          {searching && items.length > 0 && <button className="text-action" onClick={clearSearch} type="button">Filtreleri temizle</button>}
        </form>
      )}

      {showStatus && historyState === "loading" && <p className="activity-history-status" role="status">Eski kayıtlar yükleniyor…</p>}
      {showStatus && historyState === "error" && (
        <div className="activity-history-status">
          <p role="alert">Hareket geçmişi yüklenemedi.{searching && " Şu an yalnız açık kayıtlarda aranıyor."}</p>
          <button className="secondary-action" onClick={() => void requestHistory()} type="button">Tekrar dene</button>
        </div>
      )}
      {items.length === 0 ? (!awaitingHistory && (
        <div className="activity-empty">
          <ReceiptText aria-hidden="true" size={21} />
          <p>{emptyText}</p>
          {searching && <button className="secondary-action" onClick={clearSearch} type="button">Filtreleri temizle</button>}
          {searching && filter !== "all" && <button className="text-action" onClick={() => selectFilter("all")} type="button">Tüm kayıtlarda ara</button>}
        </div>
      )) : (
        <ul className="activity-list">
          {items.slice(0, visibleCount).map((item, index) => {
            const focusProps = {
              tabIndex: -1,
              ref: (element: HTMLLIElement | null) => {
                if (element) itemRefs.current.set(index, element);
                else itemRefs.current.delete(index);
              },
            };
            if (item.kind === "settlement") {
              return (
                <li className="activity-item activity-item--settlement" key={`settlement-${item.run.id}`} {...focusProps}>
                  <h3><History aria-hidden="true" size={16} /> Dönem kapatıldı</h3>
                  <p className="activity-meta">{dateTimeLabel(item.run.createdAt)} · {item.run.expenseIds.length} harcama · {item.run.paymentIds?.length ?? 0} yapılan ödeme</p>
                </li>
              );
            }
            if (item.kind === "payment") {
              const { payment } = item;
              const from = memberNames[payment.fromMemberId] ?? "Bilinmeyen";
              const to = memberNames[payment.toMemberId] ?? "Bilinmeyen";
              return (
                <li className="activity-item" key={`payment-${payment.id}`} {...focusProps}>
                  <details className="activity-row">
                    <summary>
                      <h3><ArrowRightLeft aria-hidden="true" size={16} /> {from} ödedi <span>· {to} {payment.pending ? "henüz onaylamadı" : "aldı"}</span></h3>
                      <span className="activity-meta">
                        <time dateTime={payment.paidAt}>{dateLabel(payment.paidAt)}</time>
                        <span className="activity-who">Yapılan ödeme</span>
                        {payment.pending ? <span className="activity-status is-pending"><Clock aria-hidden="true" size={14} /> Onay bekliyor</span> : showStatus && <PeriodStatus closed={Boolean(payment.settlementRunId)} />}
                      </span>
                      <strong className="activity-amount">{formatCurrency(payment.amountCents)}</strong>
                      <ChevronDown aria-hidden="true" className="activity-chevron" size={18} />
                    </summary>
                    <dl className="activity-detail">
                      <div><dt>Gönderen</dt><dd>{from}</dd></div>
                      <div><dt>Alan</dt><dd>{to}</dd></div>
                      {payment.note && <div><dt>Not</dt><dd>{payment.note}</dd></div>}
                    </dl>
                  </details>
                  {canEdit && !payment.settlementRunId && (
                    <div className="activity-actions">
                      <button className="activity-action-delete" aria-label={`${from} → ${to} ödemesini sil`} onClick={() => onDelete({ kind: "payment", record: payment })} title="Sil" type="button"><Trash2 aria-hidden="true" size={17} /><span>Sil</span></button>
                    </div>
                  )}
                </li>
              );
            }
            const { expense } = item;
            return (
              <li className="activity-item" key={`expense-${expense.id}`} {...focusProps}>
                <details className="activity-row">
                  <summary>
                    <h3>{expense.description}</h3>
                    <span className="activity-meta">
                      <time dateTime={expense.expenseDate}>{dateLabel(expense.expenseDate)}</time>
                      <span className="activity-who">{memberNames[expense.payerId] ?? "Bilinmeyen"} ödedi · {expense.participantIds.length} kişi</span>
                      {showStatus && <PeriodStatus closed={Boolean(expense.settlementRunId)} />}
                    </span>
                    <strong className="activity-amount">{formatCurrency(expense.amountCents)}</strong>
                    <ChevronDown aria-hidden="true" className="activity-chevron" size={18} />
                  </summary>
                  <dl className="activity-detail">
                    <div><dt>Kategori</dt><dd>{expenseCategory(expense)}</dd></div>
                    {sharesForExpense(expense).map((share) => (
                      <div key={share.memberId}><dt>{memberNames[share.memberId] ?? "Bilinmeyen"}</dt><dd>{formatCurrency(share.amountCents)}</dd></div>
                    ))}
                  </dl>
                </details>
                {canEdit && !expense.settlementRunId && (
                  <div className="activity-actions">
                    <button className="activity-action-edit" aria-label={`${expense.description} harcamasını düzenle`} onClick={() => onEditExpense(expense)} title="Düzenle" type="button"><Edit2 aria-hidden="true" size={17} /><span>Düzenle</span></button>
                    <button className="activity-action-delete" aria-label={`${expense.description} harcamasını sil`} onClick={() => onDelete({ kind: "expense", record: expense })} title="Sil" type="button"><Trash2 aria-hidden="true" size={17} /><span>Sil</span></button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > visibleCount && <button className="secondary-action activity-more" type="button" onClick={() => {
        setVisibleCount(visibleCount + activityPageSize);
        window.requestAnimationFrame(() => itemRefs.current.get(visibleCount)?.focus());
      }}>Daha fazla hareket göster</button>}
    </section>
  );
}
