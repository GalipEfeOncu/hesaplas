"use client";

import { ArrowRightLeft, Check, Edit2, History, ReceiptText, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { formatCurrency, splitAmount } from "@/features/household/calculations";
import type { DebtPayment, Expense, SettlementRun } from "@/features/household/types";
import type { OpenRecord } from "./household-writes";

type ActivityHistory = { expenses: Expense[]; payments: DebtPayment[]; runs: SettlementRun[] };
type HistoryState = "idle" | "loading" | "error" | ActivityHistory;

const activityDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });
const settlementDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const activityPageSize = 8;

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

export default function ActivityFeed({
  expenses,
  payments,
  runs,
  loadHistory,
  memberNames,
  canEdit,
  onEditExpense,
  onDelete,
}: {
  expenses: Expense[];
  payments: DebtPayment[];
  runs: SettlementRun[];
  loadHistory?: () => Promise<ActivityHistory>;
  memberNames: Record<string, string>;
  canEdit: boolean;
  onEditExpense: (expense: Expense) => void;
  onDelete: (target: OpenRecord) => void;
}) {
  const [filter, setFilter] = useState("open");
  const [historyState, setHistoryState] = useState<HistoryState>("idle");
  const [visibleCount, setVisibleCount] = useState(activityPageSize);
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
    .map((expense) => ({ kind: "expense" as const, date: expense.expenseDate, createdAt: expense.createdAt, expense }));
  const paymentItems = visiblePayments
    .filter((payment) => filter === "all"
      || (filter === "open" ? !payment.settlementRunId : filter === "month"
        ? payment.paidAt.startsWith(monthKey)
        : payment.paidAt.startsWith(filter)))
    .map((payment) => ({ kind: "payment" as const, date: payment.paidAt, createdAt: payment.createdAt, payment }));
  const settlementItems = !showStatus ? [] : (history?.runs ?? runs)
    .filter((run) => filter === "all" || (filter === "month" ? run.createdAt.startsWith(monthKey) : run.createdAt.startsWith(filter)))
    .map((run) => ({ kind: "settlement" as const, date: run.createdAt, createdAt: run.createdAt, run }));
  const items = [...expenseItems, ...paymentItems, ...settlementItems].sort((a, b) =>
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );

  const emptyText = filter === "open"
    ? "Açık hareket yok. Yeni bir gider veya ödeme eklendiğinde burada görünür."
    : filter === "month"
      ? "Bu ay henüz hareket yok. Yeni bir kayıt eklediğinde burada görünür."
      : "Bu dönemde kayıtlı hareket yok.";
  return (
    <section className="activity-section" aria-labelledby="activity-title">
      <header className="activity-heading">
        <div>
          <h2 id="activity-title" tabIndex={-1}>Hareketler</h2>
        </div>
        {!awaitingHistory && <span className="activity-count">{items.length} hareket</span>}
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

      {showStatus && historyState === "loading" && <p className="activity-history-status" role="status">Eski kayıtlar yükleniyor…</p>}
      {showStatus && historyState === "error" && (
        <div className="activity-history-status">
          <p role="alert">Hareket geçmişi yüklenemedi.</p>
          <button className="secondary-action" onClick={() => void requestHistory()} type="button">Tekrar dene</button>
        </div>
      )}
      {items.length === 0 ? (!awaitingHistory && (
        <div className="activity-empty">
          <ReceiptText aria-hidden="true" size={21} />
          <p>{emptyText}</p>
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
            return item.kind === "expense" ? (
            <li className="activity-item" key={`expense-${item.expense.id}`} {...focusProps}>
              <article>
                <div className="activity-item-main">
                  <span className="activity-kind"><ReceiptText aria-hidden="true" size={15} /> Harcama</span>
                  {showStatus && (
                    <span className={`activity-status ${item.expense.settlementRunId ? "is-settled" : "is-open"}`}>
                      {item.expense.settlementRunId ? <><History aria-hidden="true" size={14} /> Geçmişte</> : <><Check aria-hidden="true" size={14} /> Açık</>}
                    </span>
                  )}
                  <h3>{item.expense.description}</h3>
                  <p className="activity-meta">
                    {dateLabel(item.expense.expenseDate)} · {item.expense.category || "Genel"} · {memberNames[item.expense.payerId] ?? "Bilinmeyen"} ödedi · {item.expense.participantIds.length} kişi paylaştı
                  </p>
                  {item.expense.participantShares && (
                    <details className="activity-shares">
                      <summary>Pay dağılımını gör</summary>
                      <ul>
                        {sharesForExpense(item.expense).map((share) => (
                          <li key={share.memberId}>
                            <span>{memberNames[share.memberId] ?? "Bilinmeyen"}</span>
                            <strong>{formatCurrency(share.amountCents)}</strong>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
                <strong className="activity-amount">{formatCurrency(item.expense.amountCents)}</strong>
                {canEdit && !item.expense.settlementRunId && (
                  <div className="activity-actions" aria-label={`${item.expense.description} harcama işlemleri`}>
                    <button className="activity-action-edit" aria-label={`${item.expense.description} harcamasını düzenle`} onClick={() => onEditExpense(item.expense)} type="button"><Edit2 aria-hidden="true" size={17} /><span>Düzenle</span></button>
                    <button className="activity-action-delete" aria-label={`${item.expense.description} harcamasını sil`} onClick={() => onDelete({ kind: "expense", record: item.expense })} type="button"><Trash2 aria-hidden="true" size={17} /><span>Sil</span></button>
                  </div>
                )}
              </article>
            </li>
          ) : item.kind === "payment" ? (
            <li className="activity-item" key={`payment-${item.payment.id}`} {...focusProps}>
              <article>
                <div className="activity-item-main">
                  <span className="activity-kind"><ArrowRightLeft aria-hidden="true" size={15} /> Yapılan ödeme</span>
                  {showStatus && (
                    <span className={`activity-status ${item.payment.settlementRunId ? "is-settled" : "is-open"}`}>
                      {item.payment.settlementRunId ? <><History aria-hidden="true" size={14} /> Geçmişte</> : <><Check aria-hidden="true" size={14} /> Açık</>}
                    </span>
                  )}
                  <h3>{memberNames[item.payment.fromMemberId] ?? "Bilinmeyen"} ödedi <span>· {memberNames[item.payment.toMemberId] ?? "Bilinmeyen"} aldı</span></h3>
                  <p className="activity-meta">{dateLabel(item.payment.paidAt)} · {item.payment.note || "Yapılan ödeme"}</p>
                </div>
                <strong className="activity-amount">{formatCurrency(item.payment.amountCents)}</strong>
                {canEdit && !item.payment.settlementRunId && (
                  <div className="activity-actions">
                    <button className="activity-action-delete" aria-label={`${memberNames[item.payment.fromMemberId] ?? "Bilinmeyen"} → ${memberNames[item.payment.toMemberId] ?? "Bilinmeyen"} ödemesini sil`} onClick={() => onDelete({ kind: "payment", record: item.payment })} type="button"><Trash2 aria-hidden="true" size={17} /><span>Sil</span></button>
                  </div>
                )}
              </article>
            </li>
          ) : (
            <li className="activity-item activity-item--settlement" key={`settlement-${item.run.id}`} {...focusProps}>
              <article>
                <div className="activity-item-main">
                  <span className="activity-kind"><History aria-hidden="true" size={15} /> Dönem kapatıldı</span>
                  <h3>Hesap dönemi geçmişe taşındı</h3>
                  <p className="activity-meta">{dateTimeLabel(item.run.createdAt)} · {item.run.expenseIds.length} harcama · {item.run.paymentIds?.length ?? 0} yapılan ödeme</p>
                </div>
              </article>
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
