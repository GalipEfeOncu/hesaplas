"use client";

import { ChevronDown, History, Pencil, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { matchesSearch } from "@/features/household/activity-search";
import { formatCurrency, splitAmount } from "@/features/household/calculations";
import { localDateInputValue } from "@/features/household/local-date";
import type { DebtPayment, Expense, Member, SettlementRun } from "@/features/household/types";
import { PersonTile } from "../_components/person";
import ShareBand from "../_components/share-band";
import type { OpenRecord } from "./household-writes";

type ActivityHistory = { expenses: Expense[]; payments: DebtPayment[]; runs: SettlementRun[] };
type HistoryState = "idle" | "loading" | "error" | ActivityHistory;

const activityDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });
const settlementDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const activityPageSize = 8;
const emptySearch = { text: "", payer: "", category: "" };

const expenseCategory = (expense: Expense) => expense.category || "Genel";
/** The day the period was closed here. The saved time is in UTC, which can still be the day before. */
const closedOn = (run: SettlementRun) => localDateInputValue(new Date(run.createdAt));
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

/** A quiet list in the heading. The text on top keeps it as narrow as the chosen entry. */
function PeriodSelect({ label, text, value, onSelect, options, className }: {
  label: string;
  text: string;
  value: string;
  onSelect: (value: string) => void;
  options: { value: string; label: string; disabled?: boolean }[];
  className: string;
}) {
  return (
    <span className={`period-select ${className}`}>
      <span aria-hidden="true">{text}<ChevronDown size={16} /></span>
      <select aria-label={label} onChange={(event) => onSelect(event.target.value)} value={value}>
        {options.map((option) => <option disabled={option.disabled} key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </span>
  );
}

export default function ActivityFeed({
  expenses,
  payments,
  runs,
  loadHistory,
  members,
  canEdit,
  tools,
  onEditExpense,
  onDelete,
}: {
  expenses: Expense[];
  payments: DebtPayment[];
  runs: SettlementRun[];
  loadHistory?: () => Promise<ActivityHistory>;
  members: Member[];
  canEdit: boolean;
  /** Shown next to the search button. */
  tools?: ReactNode;
  onEditExpense: (expense: Expense) => void;
  onDelete: (target: OpenRecord) => void;
}) {
  const nameOf = (memberId: string) => members.find((member) => member.id === memberId)?.name ?? "Bilinmeyen";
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

  // Closing a period takes every open record with it. When a housemate closes one, they have to come back as history.
  const openIds = useRef<string[]>([]);
  useEffect(() => {
    const current = [...expenses, ...payments.filter((payment) => !payment.pending)].map((record) => record.id);
    const closed = openIds.current.length > 0 && !openIds.current.some((id) => current.includes(id));
    openIds.current = current;
    if (closed && history && loadHistory) loadHistory().then(setHistoryState, () => setHistoryState("error"));
  }, [expenses, payments, history, loadHistory]);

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
    ...(history?.runs ?? runs).map((run) => closedOn(run).slice(0, 4)),
    ...history?.expenses.map((expense) => expense.expenseDate.slice(0, 4)) ?? [],
    ...history?.payments.map((payment) => payment.paidAt.slice(0, 4)) ?? [],
  ])].sort((a, b) => b.localeCompare(a)), [expenses, payments, runs, history]);
  const periods = [
    { value: "open", label: "Açık" },
    { value: "month", label: "Bu ay" },
    { value: "all", label: "Tümü" },
  ];
  const years = [
    ...availableYears.map((year) => ({ value: year, label: year })),
    ...(loadHistory && !history ? [{ value: "years", label: "Geçmiş yılları yükle", disabled: historyState === "loading" }] : []),
  ];
  function selectPeriod(value: string) {
    if (value === "years") void requestHistory();
    else selectFilter(value || "month");
  }
  const monthKey = localDateInputValue().slice(0, 7);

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
    .filter((run) => filter === "all" || (filter === "month" ? closedOn(run).startsWith(monthKey) : closedOn(run).startsWith(filter)))
    .map((run) => ({ kind: "settlement" as const, date: closedOn(run), createdAt: run.createdAt, run }));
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
        <span className="visually-hidden" aria-live="polite">{!awaitingHistory && `${items.length} hareket`}</span>
        <PeriodSelect className="phone-only" label="Dönem" onSelect={selectPeriod} options={[...periods, ...years]}
          text={[...periods, ...years].find((period) => period.value === filter)?.label ?? filter} value={filter} />
        <div className="choice-row wide-only" role="group" aria-label="Hareketleri filtrele">
          {periods.map(({ value, label }) => (
            <button aria-pressed={filter === value} key={value} onClick={() => selectFilter(value)} type="button">{label}</button>
          ))}
          {years.length > 0 && <PeriodSelect className={availableYears.includes(filter) ? "is-chosen" : ""} label="Yıla göre filtrele" onSelect={selectPeriod}
            options={[{ value: "", label: "Yıl seç" }, ...years]} text={availableYears.includes(filter) ? filter : "Yıl"} value={availableYears.includes(filter) ? filter : ""} />}
        </div>
        {tools}
        <button className="icon-button" aria-expanded={searchOpen} aria-label={searchOpen ? "Aramayı kapat" : "Hareketlerde ara"} onClick={toggleSearch} type="button">
          {searchOpen ? <X aria-hidden="true" size={22} /> : <Search aria-hidden="true" size={22} />}
        </button>
      </header>

      {searchOpen && (
        <form className="activity-search" role="search" aria-label="Hareketlerde ara" onSubmit={(event) => event.preventDefault()}>
          <label className="field-label">Açıklama
            <input autoComplete="off" autoFocus onChange={(event) => updateSearch({ text: event.target.value })} placeholder="Örneğin elektrik" ref={searchInput} type="search" value={search.text} />
          </label>
          <div className="activity-search-choices">
            <label className="field-label">Ödeyen
              <select onChange={(event) => updateSearch({ payer: event.target.value })} value={search.payer}>
                <option value="">Herkes</option>
                {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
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
                <li className="record record--settlement" key={`settlement-${item.run.id}`} {...focusProps}>
                  <span className="person-tile" aria-hidden="true"><History size={20} /></span>
                  <h3>Dönem kapatıldı</h3>
                  <span className="record-note">{item.run.expenseIds.length} harcama, {item.run.paymentIds?.length ?? 0} ödeme</span>
                  <time dateTime={item.run.createdAt}>{dateTimeLabel(item.run.createdAt)}</time>
                </li>
              );
            }
            if (item.kind === "payment") {
              const { payment } = item;
              const from = nameOf(payment.fromMemberId);
              const to = nameOf(payment.toMemberId);
              return (
                <li key={`payment-${payment.id}`} {...focusProps}>
                  <details>
                    <summary className="record">
                      <PersonTile members={members} memberId={payment.fromMemberId} receiverId={payment.toMemberId} />
                      <h3>{from} ödedi, {to} {payment.pending ? "henüz onaylamadı" : "aldı"}</h3>
                      <span className="record-note">{payment.pending ? "Onay bekliyor" : "Ödeme"}{showStatus && payment.settlementRunId && ", geçmişte"}</span>
                      <time dateTime={payment.paidAt}>{dateLabel(payment.paidAt)}</time>
                      <strong>{formatCurrency(payment.amountCents)}</strong>
                    </summary>
                    <div className="record-detail">
                      <div className="record-actions">
                        <span>{payment.note || "Not eklenmemiş"}</span>
                        {canEdit && !payment.settlementRunId && (
                          <button aria-label={`${from} → ${to} ödemesini sil`} onClick={() => onDelete({ kind: "payment", record: payment })} type="button"><Trash2 aria-hidden="true" size={18} />Sil</button>
                        )}
                      </div>
                    </div>
                  </details>
                </li>
              );
            }
            const { expense } = item;
            return (
              <li key={`expense-${expense.id}`} {...focusProps}>
                <details>
                  <summary className="record">
                    <PersonTile members={members} memberId={expense.payerId} />
                    <h3>{expense.description}</h3>
                    <span className="record-note">{nameOf(expense.payerId)} ödedi, {expense.participantIds.length} kişi{showStatus && expense.settlementRunId && ", geçmişte"}</span>
                    <time dateTime={expense.expenseDate}>{dateLabel(expense.expenseDate)}</time>
                    <strong>{formatCurrency(expense.amountCents)}</strong>
                  </summary>
                  <div className="record-detail">
                    <ShareBand label="Paylar" members={members} shares={sharesForExpense(expense)} />
                    <div className="record-actions">
                      <span>{expenseCategory(expense)}</span>
                      {canEdit && !expense.settlementRunId && <>
                        <button aria-label={`${expense.description} harcamasını düzenle`} onClick={() => onEditExpense(expense)} type="button"><Pencil aria-hidden="true" size={18} />Düzenle</button>
                        <button aria-label={`${expense.description} harcamasını sil`} onClick={() => onDelete({ kind: "expense", record: expense })} type="button"><Trash2 aria-hidden="true" size={18} />Sil</button>
                      </>}
                    </div>
                  </div>
                </details>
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
