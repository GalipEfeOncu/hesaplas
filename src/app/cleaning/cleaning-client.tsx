"use client";

import { CalendarDays, Check, ClipboardList, Plus, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { deleteCleaningLog, loadCleaningAreas, loadCleaningHistory, recordCleaning, type CleaningArea, type CleaningInput, type CleaningLog } from "@/features/cleaning/data-service";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import type { LocalSession } from "@/features/household/local-store";
import type { Member } from "@/features/household/types";
import { useHouseholdData } from "@/features/household/use-household-data";
import HouseholdNavigation from "../_components/household-navigation";
import DashboardDialog from "../dashboard/dashboard-dialog";

const CUSTOM_AREA = "custom";
const AREA_GROUPS = ["Mutfak", "Banyo ve tuvalet", "Ortak alanlar", null];
const HISTORY_BATCH = 15;
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "UTC" });

export default function CleaningClient() {
  const requestedId = useSearchParams().get("household");
  const household = useHouseholdData(requestedId, { members: true });
  const { session, members } = household;

  if (household.remote && (household.membershipLoading || household.membersLoading)) {
    return <main className="dashboard-shell"><p className="dashboard-loading" role="status">Temizlik kayıtları açılıyor…</p></main>;
  }

  // A failed background refresh keeps the last data, so the form being filled in stays open.
  if ((household.membershipError && !session) || (household.membersError && !members)) {
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <h1>Ev bilgileri açılamadı.</h1>
          <p>Bağlantını ve bu eve üyeliğini kontrol et.</p>
          <button className="primary-action" onClick={household.retry} type="button">Tekrar dene</button>
          <Link className="secondary-action" href="/dashboard">Ev hesabına dön</Link>
        </div>
      </main>
    );
  }

  if (!household.remote || !session || !members) {
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <span className="empty-dashboard-icon"><Sparkles size={24} aria-hidden="true" /></span>
          <h1>Temizlik kayıtları</h1>
          {household.remote ? (
            <>
              <p>Ortak temizlik geçmişini kullanmak için Google ile giriş yap ve bir eve katıl veya ev oluştur.</p>
              <Link className="primary-action" href="/start">Ev hesabına git</Link>
            </>
          ) : (
            <>
              <p>Ortak temizlik kayıtları için Supabase bağlantısı gerekiyor.</p>
              <Link className="primary-action" href="/dashboard">Ev hesabına dön</Link>
            </>
          )}
        </div>
      </main>
    );
  }

  return <CleaningWorkspace
    key={`${household.scope}:${session.householdId}`}
    session={session}
    members={members.filter((member) => member.active)}
    canWrite={Boolean(household.account?.hasGoogleIdentity)}
  />;
}

function CleaningWorkspace({ session, members, canWrite }: { session: LocalSession; members: Member[]; canWrite: boolean }) {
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

  useEffect(() => {
    const refresh = () => setRevision((current) => current + 1);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);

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
      setRevision((current) => current + 1);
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
        <header className="cleaning-heading">
          <h1>Temizlik</h1>
          <p>Evde kimin nereyi ne zaman temizlediğini gör.</p>
        </header>

        <button className="primary-action cleaning-entry-toggle" type="button" aria-controls="cleaning-entry"
          aria-expanded={entryOpen} onClick={() => setEntryOpen(!entryOpen)}>
          {!entryOpen && <Plus size={18} aria-hidden="true" />}
          {entryOpen ? "Kayıt formunu kapat" : "Kayıt ekle"}
        </button>

        <div className="cleaning-layout">
          <section id="cleaning-entry" className={`cleaning-panel cleaning-entry${entryOpen ? " is-open" : ""}`} aria-labelledby="cleaning-entry-title">
            <h2 id="cleaning-entry-title"><Plus size={20} aria-hidden="true" /> Kayıt ekle</h2>
            {!canWrite ? (
              <div className="cleaning-form-message">
                <p>Kayıt eklemek için Google hesabını bağla.</p>
                <Link className="secondary-action" href={`/dashboard?household=${encodeURIComponent(householdId)}`}>Ev hesabına dön</Link>
              </div>
            ) : (
              <form onSubmit={save} onChange={() => { setSaved(false); setSaveError(""); }}>
                {areaError && <div className="cleaning-load-error inline-error">
                  <span role="alert">{areaError} Alanı elle yazabilirsin.</span>
                  <button className="secondary-action" type="button" onClick={() => {
                    setAreaError("");
                    setAreaRetry((current) => current + 1);
                  }}>Tekrar dene</button>
                </div>}
                {!areas && !areaError && <p className="cleaning-form-message" role="status">Alan listesi yükleniyor…</p>}
                <fieldset className="cleaning-fields" disabled={saving}>
                  <label className="cleaning-field">
                    <span>Temizlenen alan</span>
                    <select required value={areaId} onChange={(event) => setAreaId(event.target.value)}>
                      <option value="" disabled>Alan seç</option>
                      <option value={CUSTOM_AREA}>Listede olmayan bir alan yaz</option>
                      {AREA_GROUPS.map((group) => {
                        const options = areas?.filter((area) => area.preset_group === group)
                          .sort((left, right) => left.name.localeCompare(right.name, "tr"));
                        if (!options?.length) return null;
                        return <optgroup key={group ?? "custom"} label={group ?? "Eve özel alanlar"}>
                          {options.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}
                        </optgroup>;
                      })}
                    </select>
                  </label>
                  {areaId === CUSTOM_AREA && <div className="cleaning-custom-area">
                    <label className="cleaning-field">
                      <span>Alan adı</span>
                      <input type="text" value={areaName} required maxLength={80} onChange={(event) => setAreaName(event.target.value)} />
                    </label>
                    <label className="cleaning-checkbox">
                      <input type="checkbox" checked={saveArea} onChange={(event) => setSaveArea(event.target.checked)} />
                      <span>Evin alan listesine ekle</span>
                    </label>
                  </div>}
                  <label className="cleaning-field">
                    <span>Temizleyen kişi</span>
                    <select required value={cleanerId} onChange={(event) => setCleanerId(event.target.value)}>
                      {members.map((member) => <option key={member.id} value={member.id}>{member.name}{member.id === memberId ? " (Sen)" : ""}</option>)}
                    </select>
                  </label>
                  <div className="cleaning-field">
                    <label htmlFor="cleaned-on">Temizlik tarihi</label>
                    <div className="cleaning-date-control">
                      <input id="cleaned-on" type="date" required max={today} value={cleanedOn}
                        aria-describedby={cleanedOn ? "cleaned-on-readable" : undefined} onChange={(event) => setCleanedOn(event.target.value)} />
                      <CalendarDays size={17} aria-hidden="true" />
                    </div>
                    {cleanedOn && <time className="cleaning-date-readable" id="cleaned-on-readable" dateTime={cleanedOn}>{formatDate(cleanedOn)}</time>}
                  </div>
                  <button className="primary-action cleaning-submit" type="submit">{saving ? "Kaydediliyor…" : "Temizliği kaydet"}</button>
                </fieldset>
                {saveError && <p className="inline-error" role="alert">{saveError}</p>}
                <p className="cleaning-status" role="status">{saved && <><Check size={17} aria-hidden="true" /> Temizlik kaydedildi.</>}</p>
              </form>
            )}
          </section>

          <CleaningHistory householdId={householdId} revision={revision} canWrite={canWrite} />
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
      <h2 ref={heading} id="cleaning-history-title" tabIndex={-1}><ClipboardList size={21} aria-hidden="true" /> Temizlik geçmişi</h2>
      {loadError && <div className="cleaning-load-error inline-error">
        <span role="alert">{loadError}</span>
        <button className="secondary-action" type="button" onClick={() => {
          if (!data) setLoadError("");
          setRetry((current) => current + 1);
        }}>Tekrar dene</button>
      </div>}
      {logs?.length === 0 && <div className="cleaning-empty">
        <Sparkles size={25} aria-hidden="true" />
        <div><h3>Henüz temizlik kaydı yok.</h3><p>Bir alan seçip ilk temizliği kaydet.</p></div>
      </div>}
      {!logs && !loadError && <p className="cleaning-form-message" role="status">Geçmiş yükleniyor…</p>}
      {[...byDate].map(([date, entries]) => <div className="cleaning-day" key={date}>
        <h3><CalendarDays size={16} aria-hidden="true" /><time dateTime={date}>{formatDate(date)}</time></h3>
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
