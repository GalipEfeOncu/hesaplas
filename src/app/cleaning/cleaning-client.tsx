"use client";

import { Check, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { deleteCleaningLog, loadCleaningAreas, loadCleaningHistory, recordCleaning, type CleaningArea, type CleaningInput, type CleaningLog } from "@/features/cleaning/data-service";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import type { LocalSession } from "@/features/household/local-store";
import type { Member } from "@/features/household/types";
import { useHouseholdData } from "@/features/household/use-household-data";
import { useRefreshOnReturn } from "@/features/household/use-refresh-on-return";
import DateField from "../_components/date-field";
import HouseholdGate from "../_components/household-gate";
import HouseholdNavigation from "../_components/household-navigation";
import { CleaningIcon } from "../_components/section-icons";
import DashboardDialog from "../dashboard/dashboard-dialog";
import AreaOptions from "./area-options";
import CleaningRotas from "./cleaning-rotas";

const CUSTOM_AREA = "custom";
const HISTORY_BATCH = 15;
const FRESH_FOR = 60_000;
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "UTC" });

export default function CleaningClient() {
  const household = useHouseholdData(useSearchParams().get("household"), { members: true });

  return (
    <HouseholdGate household={household} icon={<CleaningIcon />} title="Temizlik kayıtları"
      loadingText="Temizlik kayıtları açılıyor…"
      signInText="Ortak temizlik geçmişini kullanmak için Google ile giriş yap ve bir eve katıl veya ev oluştur."
      unavailableText="Ortak temizlik kayıtları için Supabase bağlantısı gerekiyor.">
      {(session, members) => <CleaningWorkspace
        key={`${household.scope}:${session.householdId}`}
        session={session}
        members={members.filter((member) => member.active)}
        everyone={members}
        canWrite={Boolean(household.account?.hasGoogleIdentity)}
      />}
    </HouseholdGate>
  );
}

function CleaningWorkspace({ session, members, everyone, canWrite }: {
  session: LocalSession;
  members: Member[];
  /** With the people who left, because the colours follow the full list. */
  everyone: Member[];
  canWrite: boolean;
}) {
  const { householdId, householdName, memberId } = session;
  const [revision, setRevision] = useState(0);
  const [areas, setAreas] = useState<CleaningArea[]>();
  const [areaError, setAreaError] = useState("");
  const [areaRetry, setAreaRetry] = useState(0);
  const [entryOpen, setEntryOpen] = useState(false);
  const [areaId, setAreaId] = useState("");
  const [areaName, setAreaName] = useState("");
  const [saveArea, setSaveArea] = useState(false);
  const [cleanerId, setCleanerId] = useState(memberId);
  const [cleanedOn, setCleanedOn] = useState(localDateInputValue);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const request = useRef<{ id: string; value: string; sending: boolean } | null>(null);
  const today = localDateInputValue();

  useEffect(() => {
    if (!canWrite) return;
    const controller = new AbortController();
    void loadCleaningAreas(householdId, controller.signal).then((nextAreas) => {
      if (controller.signal.aborted) return;
      setAreas(nextAreas);
      setAreaError("");
    }, (error) => {
      if (!controller.signal.aborted) setAreaError(householdErrorMessage(error, "Alan listesi alınamadı."));
    });
    return () => controller.abort();
  }, [householdId, canWrite, revision, areaRetry]);

  const refresh = useCallback(() => setRevision((current) => current + 1), []);
  useRefreshOnReturn(refresh, FRESH_FOR);

  function retryAreas() {
    setAreaError("");
    setAreaRetry((current) => current + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || request.current?.sending) return;
    setSaved(false);
    setSaveError("");
    const other = areaId === CUSTOM_AREA;
    const name = areaName.trim();
    if (other && !name) {
      setSaveError("Temizlenen alanın adını yaz.");
      return;
    }

    const input: CleaningInput = {
      householdId, cleanerId, cleanedOn,
      areaId: other ? null : areaId,
      areaName: other ? name : null,
      saveArea: other && saveArea,
    };
    const value = JSON.stringify(input);
    setSaving(true);
    try {
      const id = request.current?.value === value ? request.current.id : crypto.randomUUID();
      request.current = { id, value, sending: true };
      await recordCleaning(id, input);
      request.current = null;
      setAreaId("");
      setAreaName("");
      setSaveArea(false);
      setCleanerId(memberId);
      setCleanedOn(localDateInputValue());
      setSaved(true);
      refresh();
    } catch (error) {
      if (request.current) request.current.sending = false;
      setSaveError(householdErrorMessage(error, "Kayıt eklenemedi. Bilgileri ve bağlantını kontrol edip tekrar dene."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="dashboard-shell cleaning-shell">
      <a className="skip-link" href="#cleaning-main">İçeriğe geç</a>
      <HouseholdNavigation current="cleaning" householdId={householdId} householdName={householdName} memberCount={members.length} />

      <div id="cleaning-main" tabIndex={-1}>
        <h1 className="page-title">Temizlik</h1>

        <button className="secondary-action cleaning-entry-toggle" type="button" aria-controls="cleaning-entry"
          aria-expanded={entryOpen} onClick={() => setEntryOpen(!entryOpen)}>
          {!entryOpen && <Plus size={18} aria-hidden="true" />}
          {entryOpen ? "Kayıt formunu kapat" : "Kayıt ekle"}
        </button>

        <div className="cleaning-layout">
          <section id="cleaning-entry" className={`cleaning-panel cleaning-entry${entryOpen ? " is-open" : ""}`} aria-labelledby="cleaning-entry-title">
            <h2 id="cleaning-entry-title">Kayıt ekle</h2>
            {!canWrite ? (
              <div className="cleaning-form-message">
                <p>Kayıt eklemek için Google hesabını bağla.</p>
                <Link className="secondary-action" href={`/dashboard?household=${encodeURIComponent(householdId)}`}>Ev hesabına dön</Link>
              </div>
            ) : (
              <form onSubmit={save} onChange={() => { setSaved(false); setSaveError(""); }}>
                {areaError && <div className="cleaning-load-error inline-error">
                  <span role="alert">{areaError} Alanı elle yazabilirsin.</span>
                  <button className="secondary-action" type="button" onClick={retryAreas}>Tekrar dene</button>
                </div>}
                {!areas && !areaError && <p className="cleaning-form-message" role="status">Alan listesi yükleniyor…</p>}
                <fieldset className="cleaning-fields" disabled={saving}>
                  <label className="field-label">
                    <span>Temizlenen alan</span>
                    <select required value={areaId} onChange={(event) => setAreaId(event.target.value)}>
                      <option value="" disabled>Alan seç</option>
                      <option value={CUSTOM_AREA}>Listede olmayan bir alan yaz</option>
                      <AreaOptions areas={areas ?? []} />
                    </select>
                  </label>
                  {areaId === CUSTOM_AREA && <div className="cleaning-custom-area">
                    <label className="field-label">
                      <span>Alan adı</span>
                      <input type="text" value={areaName} required maxLength={80} onChange={(event) => setAreaName(event.target.value)} />
                    </label>
                    <label className="cleaning-checkbox">
                      <input type="checkbox" checked={saveArea} onChange={(event) => setSaveArea(event.target.checked)} />
                      <span>Evin alan listesine ekle</span>
                    </label>
                  </div>}
                  <label className="field-label">
                    <span>Temizleyen kişi</span>
                    <select required value={cleanerId} onChange={(event) => setCleanerId(event.target.value)}>
                      {members.map((member) => <option key={member.id} value={member.id}>{member.name}{member.id === memberId ? " (Sen)" : ""}</option>)}
                    </select>
                  </label>
                  <div className="field-label">
                    <label htmlFor="cleaned-on">Temizlik tarihi</label>
                    <DateField id="cleaned-on" required max={today} value={cleanedOn} onChange={(event) => setCleanedOn(event.target.value)} />
                  </div>
                  <button className="primary-action cleaning-submit" type="submit">{saving ? "Kaydediliyor…" : "Temizliği kaydet"}</button>
                </fieldset>
                {saveError && <p className="inline-error" role="alert">{saveError}</p>}
                <p className="cleaning-status" role="status">{saved && <><Check size={17} aria-hidden="true" /> Temizlik kaydedildi.</>}</p>
              </form>
            )}
          </section>

          <div className="cleaning-records">
            <CleaningRotas householdId={householdId} memberId={memberId} members={members} everyone={everyone} areas={areas} areaError={areaError}
              onRetryAreas={retryAreas} revision={revision} canWrite={canWrite} />
            <CleaningHistory householdId={householdId} revision={revision} canWrite={canWrite} />
          </div>
        </div>
      </div>
    </main>
  );
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date);
}

function CleaningHistory({ householdId, revision, canWrite }: { householdId: string; revision: number; canWrite: boolean }) {
  const [visible, setVisible] = useState(HISTORY_BATCH);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadCleaningHistory>>>();
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [pendingDelete, setPendingDelete] = useState<CleaningLog | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleted, setDeleted] = useState(false);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadCleaningHistory(householdId, visible, controller.signal).then((nextData) => {
      if (controller.signal.aborted) return;
      if (!nextData.hasMore && document.activeElement === moreButton.current) heading.current?.focus();
      setData(nextData);
      setLoadError("");
      setLoadingMore(false);
    }, (error) => {
      if (controller.signal.aborted) return;
      setLoadError(householdErrorMessage(error, "Temizlik geçmişi güncellenemedi."));
      setLoadingMore(false);
    });
    return () => controller.abort();
  }, [householdId, revision, retry, visible]);

  // Runs after the dialog has closed; the rest of the page cannot take focus before that.
  useEffect(() => {
    const trigger = deleteTrigger.current;
    if (pendingDelete || !trigger) return;
    deleteTrigger.current = null;
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
    else heading.current?.focus();
  }, [pendingDelete]);

  function closeDeleteDialog() {
    if (deleting) return;
    setPendingDelete(null);
    setDeleteError("");
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    const { id } = pendingDelete;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteCleaningLog(householdId, id);
      setData((current) => current && { ...current, logs: current.logs.filter((log) => log.id !== id) });
      setDeleted(true);
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(householdErrorMessage(error, "Kayıt silinemedi. Tekrar dene."));
    } finally {
      setDeleting(false);
      // Also refresh after a failure: another member may have deleted the record already.
      setRetry((current) => current + 1);
    }
  }

  const logs = data?.logs;
  const byDate = new Map<string, CleaningLog[]>();
  for (const log of logs ?? []) {
    const group = byDate.get(log.cleaned_on);
    if (group) group.push(log);
    else byDate.set(log.cleaned_on, [log]);
  }

  return (
    <section className="cleaning-panel cleaning-history" aria-labelledby="cleaning-history-title">
      <h2 ref={heading} id="cleaning-history-title" tabIndex={-1}>Temizlik geçmişi</h2>
      {loadError && <div className="cleaning-load-error inline-error">
        <span role="alert">{loadError}</span>
        <button className="secondary-action" type="button" onClick={() => {
          if (!data) setLoadError("");
          setRetry((current) => current + 1);
        }}>Tekrar dene</button>
      </div>}
      {logs?.length === 0 && <div className="cleaning-empty">
        <CleaningIcon />
        <div><h3>Henüz temizlik kaydı yok.</h3><p>Bir alan seçip ilk temizliği kaydet.</p></div>
      </div>}
      {!logs && !loadError && <p className="cleaning-form-message" role="status">Geçmiş yükleniyor…</p>}
      {[...byDate].map(([date, entries]) => <div className="cleaning-day" key={date}>
        <h3><time dateTime={date}>{formatDate(date)}</time></h3>
        <ul>
          {entries.map((log) => <li key={log.id}>
            <strong>{log.area_name}</strong>
            <span className="cleaning-people">
              {log.cleaner_name}
              {log.recorded_by_name && log.recorded_by_name !== log.cleaner_name && <small>Kaydeden: {log.recorded_by_name}</small>}
            </span>
            {canWrite && <button className="icon-button cleaning-delete" type="button"
              aria-label={`${log.area_name}, ${log.cleaner_name}, ${formatDate(date)} kaydını sil`}
              onClick={(event) => {
                deleteTrigger.current = event.currentTarget;
                setDeleted(false);
                setPendingDelete(log);
              }}><Trash2 size={17} aria-hidden="true" /></button>}
          </li>)}
        </ul>
      </div>)}
      {data?.hasMore && <button ref={moreButton} className="secondary-action cleaning-older" type="button"
        aria-disabled={loadingMore || Boolean(loadError)} onClick={() => {
          if (loadingMore || loadError) return;
          setLoadingMore(true);
          setVisible((current) => current + HISTORY_BATCH);
        }}>{loadingMore ? "Geçmiş yükleniyor…" : "Daha eski kayıtları göster"}</button>}
      {logs && <p className="visually-hidden" role="status">{deleted && "Temizlik kaydı silindi. "}{logs.length} temizlik kaydı gösteriliyor.</p>}

      {pendingDelete && <DashboardDialog className="delete-modal" alert labelledBy="cleaning-delete-title"
        describedBy="cleaning-delete-description" onDismiss={closeDeleteDialog}>
        <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
        <h2 id="cleaning-delete-title">Temizlik kaydını sil?</h2>
        <p id="cleaning-delete-description"><strong>{pendingDelete.area_name}</strong> · {pendingDelete.cleaner_name} · {formatDate(pendingDelete.cleaned_on)}. Bu kayıt evdeki herkes için silinir ve geri alınamaz.</p>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        <div className="delete-modal-actions">
          <button className="secondary-action" data-dialog-focus disabled={deleting} onClick={closeDeleteDialog} type="button">Vazgeç</button>
          <button className="delete-confirm-action" disabled={deleting} onClick={() => void confirmDelete()} type="button">{deleting ? "Siliniyor…" : "Kaydı sil"}</button>
        </div>
      </DashboardDialog>}
    </section>
  );
}
