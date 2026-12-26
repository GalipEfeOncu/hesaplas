"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, History, RefreshCw } from "lucide-react";
import { formatCurrency } from "@/features/household/calculations";
import { loadHouseholdAuditPage, type HouseholdAuditAction, type HouseholdAuditEntry } from "@/features/household/data-service";
import { auditFields, displayText, entryLabel, entryTitle, fieldLabel, formatTimestamp } from "./household-history-format";

type ShareSnapshot = { member_id: string; name: string; share_cents: number };

function displayValue(field: string, value: unknown, entry: HouseholdAuditEntry) {
  if (field !== "participants" || !Array.isArray(value)) return displayText(field, value, entry);
  return value.length ? (
    <ul className="household-history-shares">
      {value.map((share: ShareSnapshot) => (
        <li key={share.member_id}>{share.name} · {formatCurrency(share.share_cents)}</li>
      ))}
    </ul>
  ) : "—";
}

function ShareDetails({ before, after }: { before: ShareSnapshot[] | null; after: ShareSnapshot[] }) {
  const previous = new Map(before?.map((share) => [share.member_id, share.share_cents]));
  const current = new Map(after.map((share) => [share.member_id, share.share_cents]));
  const names = new Map([...(before ?? []), ...after].map((share) => [share.member_id, share.name]));
  const members = [...names].sort(([, left], [, right]) => left.localeCompare(right, "tr"));
  const showShare = (cents: number | undefined) => cents === undefined ? "Pay yok" : formatCurrency(cents);

  return (
    <table className="household-history-values household-history-share-values">
      <thead>
        <tr>
          <th scope="col">Ev üyesi</th>
          {before && <th scope="col">Önceki pay</th>}
          <th scope="col">{before ? "Yeni pay" : "Pay"}</th>
        </tr>
      </thead>
      <tbody>
        {members.map(([id, name]) => (
          <tr key={id}>
            <th scope="row">{name}</th>
            {before && <td>{showShare(previous.get(id))}</td>}
            <td>{showShare(current.get(id))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AuditDetails({ entry }: { entry: HouseholdAuditEntry }) {
  const before = entry.before_values;
  const after = entry.after_values;
  if (entry.entity === "expense_participants" && Array.isArray(after?.participants)) {
    return <ShareDetails before={Array.isArray(before?.participants) ? before.participants : null} after={after.participants} />;
  }
  const fields = auditFields(entry);
  if (fields.length === 0) return <p className="settings-muted household-history-empty">Bu işlem için gösterilecek başka ayrıntı yok.</p>;
  return (
    <table className="household-history-values">
      <thead>
        <tr>
          <th scope="col">Alan</th>
          {before && <th scope="col">{after ? "Önceki değer" : "Silinen değer"}</th>}
          {after && <th scope="col">{before ? "Yeni değer" : "Eklenen değer"}</th>}
        </tr>
      </thead>
      <tbody>
        {fields.map((field) => (
          <tr key={field}>
            <th scope="row">{fieldLabel(entry, field)}</th>
            {before && <td>{displayValue(field, before[field], entry)}</td>}
            {after && <td>{displayValue(field, after[field], entry)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HistoryEntries({ householdId, action }: { householdId: string; action: HouseholdAuditAction | "" }) {
  const [entries, setEntries] = useState<HouseholdAuditEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const focusEntry = useRef<HouseholdAuditEntry["id"] | null>(null);
  const feedback = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const requests = new AbortController();
    request.current = requests;
    loadHouseholdAuditPage(householdId, action, undefined, requests.signal).then((page) => {
      if (requests.signal.aborted) return;
      setEntries(page.entries);
      setHasMore(page.hasMore);
    }).catch(() => {
      if (!requests.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!requests.signal.aborted) setLoading(false);
    });
    return () => requests.abort();
  }, [householdId, action]);

  async function loadMore() {
    const signal = request.current?.signal;
    if (loading || !signal || signal.aborted) return;
    const trigger = document.activeElement;
    setLoading(true);
    try {
      const page = await loadHouseholdAuditPage(householdId, action, entries.at(-1)?.id, signal);
      if (signal.aborted) return;
      if (trigger === document.activeElement) {
        focusEntry.current = page.entries[0]?.id ?? null;
        if (!focusEntry.current) feedback.current?.focus();
      }
      setEntries((current) => [...current, ...page.entries]);
      setHasMore(page.hasMore);
      setFailed(false);
    } catch {
      if (!signal.aborted) {
        if (!failed && trigger === document.activeElement) feedback.current?.focus();
        setFailed(true);
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }

  return (
    <>
      <p ref={feedback} className="household-history-results settings-muted" role="status" tabIndex={-1}>
        {loading ? "Geçmiş yükleniyor…" : failed ? "İşlem geçmişi güncellenemedi." : `${entries.length} işlem gösteriliyor.`}
      </p>
      {entries.length > 0 && <ol className="household-history-list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <details>
              <summary ref={(node) => {
                if (node && focusEntry.current === entry.id) {
                  focusEntry.current = null;
                  node.focus();
                }
              }}>
                <span className="household-history-entry">
                  <strong>{entryTitle(entry)}</strong>
                  {entryLabel(entry) && <span>{entryLabel(entry)}</span>}
                </span>
                <span className="household-history-meta">
                  <strong>{entry.actor_name}</strong>
                  <time dateTime={entry.occurred_at}>{formatTimestamp(entry.occurred_at)}</time>
                </span>
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <AuditDetails entry={entry} />
            </details>
          </li>
        ))}
      </ol>}
      {failed && <div className="settings-error">
        <strong>İşlem geçmişi yüklenemedi.</strong>
        <button className="settings-button" type="button" aria-disabled={loading} onClick={() => void loadMore()}>
          <RefreshCw size={16} aria-hidden="true" /> Tekrar dene
        </button>
      </div>}
      {!loading && !failed && entries.length === 0 && <div className="settings-empty">
        <History size={26} aria-hidden="true" />
        <h3>{action ? "Bu türde işlem bulunamadı." : "Henüz kayıtlı işlem yok."}</h3>
        <p>{action ? "Diğer işlemleri görmek için filtreyi değiştir." : "Evde bir değişiklik yapıldığında burada görünecek."}</p>
      </div>}
      {!failed && hasMore && <button className="settings-button household-history-more" type="button" aria-disabled={loading} onClick={() => void loadMore()}>
        {loading ? "Yükleniyor…" : "Daha eski işlemleri göster"}
      </button>}
    </>
  );
}

export function HouseholdHistory({ householdId, householdName }: { householdId: string; householdName: string }) {
  const [action, setAction] = useState<HouseholdAuditAction | "">("");
  return (
    <section className="settings-block settings-block--first" aria-label={`${householdName} işlem geçmişi`}>
      <div className="household-history-toolbar">
        <h2>{householdName}</h2>
        <select className="select-field" aria-label="İşlem türü" value={action} onChange={(event) => setAction(event.target.value as HouseholdAuditAction | "")}>
          <option value="">Tüm işlemler</option>
          <option value="insert">Eklemeler</option>
          <option value="update">Düzenlemeler</option>
          <option value="delete">Silmeler</option>
        </select>
      </div>
      <HistoryEntries key={action} householdId={householdId} action={action} />
    </section>
  );
}
