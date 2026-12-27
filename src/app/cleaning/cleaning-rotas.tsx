"use client";

import { Repeat, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { deleteCleaningRota, loadCleaningRotas, skipCleaningTurn, type CleaningArea, type CleaningRota } from "@/features/cleaning/data-service";
import { rotaDueLabel, rotaFrequencyLabel } from "@/features/cleaning/rota";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import type { Member } from "@/features/household/types";
import { PersonTile } from "../_components/person";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";
import RotaForm from "./rota-form";

type OpenDialog = { kind: "create" } | { kind: "edit" | "remove"; rota: CleaningRota };

/** Without a rota this is only a quiet button that sets one up. */
export default function CleaningRotas({ householdId, memberId, members, everyone, areas, areaError, onRetryAreas, revision, canWrite }: {
  householdId: string;
  memberId: string;
  members: Member[];
  /** For the colours, see `person.tsx`. */
  everyone: Member[];
  areas: CleaningArea[] | undefined;
  areaError: string;
  onRetryAreas: () => void;
  revision: number;
  canWrite: boolean;
}) {
  const [rotas, setRotas] = useState<CleaningRota[]>();
  const [loadError, setLoadError] = useState("");
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const latestLoad = useRef(0);
  const rememberFocus = useReturnFocus(Boolean(dialog), root);

  const load = useCallback(() => {
    const current = ++latestLoad.current;
    return loadCleaningRotas(householdId).then((next) => {
      if (current !== latestLoad.current) return;
      setRotas(next);
      setLoadError("");
    }, (error) => {
      if (current === latestLoad.current) setLoadError(householdErrorMessage(error, "Temizlik sırası alınamadı."));
    });
  }, [householdId]);

  useEffect(() => { void load(); }, [load, revision]);

  function openDialog(next: OpenDialog) {
    rememberFocus();
    setActionError("");
    setNotice("");
    setDialog(next);
  }

  // The list is refreshed before the dialog closes, so focus returns to a button that stays.
  async function finish(message: string) {
    await load();
    setNotice(message);
    setDialog(null);
  }

  async function skip(rota: CleaningRota) {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await skipCleaningTurn(householdId, rota.id, rota.members[0].id);
      setNotice(`${rota.areaName}: sıra sonraki kişiye geçti.`);
    } catch (error) {
      setActionError(householdErrorMessage(error, "Sıra atlanamadı. Tekrar dene."));
    }
    // Also refresh after a failure: another member may have changed the rota already.
    await load();
    setBusy(false);
  }

  async function remove(rota: CleaningRota) {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      await deleteCleaningRota(householdId, rota.id);
      await finish(`${rota.areaName} sırası kaldırıldı.`);
    } catch (error) {
      setActionError(householdErrorMessage(error, "Sıra kaldırılamadı. Tekrar dene."));
      void load();
    } finally {
      setBusy(false);
    }
  }

  const today = localDateInputValue();

  return (
    <div ref={root} className="cleaning-rotas" tabIndex={-1}>
      {loadError && <div className="cleaning-load-error inline-error">
        <span role="alert">{loadError}</span>
        <button className="secondary-action" type="button" onClick={() => { setLoadError(""); void load(); }}>Tekrar dene</button>
      </div>}

      {canWrite && !rotas?.length && !loadError && <button className={`text-action cleaning-rota-setup${rotas ? "" : " is-loading"}`}
        type="button" onClick={() => openDialog({ kind: "create" })}><Repeat size={17} aria-hidden="true" /> Temizlik sırası kur</button>}

      {rotas && rotas.length > 0 && <section className="cleaning-panel" aria-labelledby="cleaning-rotas-title">
        <div className="cleaning-rotas-heading">
          <h2 id="cleaning-rotas-title">Temizlik sırası</h2>
          {canWrite && <button className="secondary-action" type="button" onClick={() => openDialog({ kind: "create" })}>Sıra ekle</button>}
        </div>
        {actionError && !dialog && <p className="inline-error" role="alert">{actionError}</p>}
        <ul>
          {rotas.map((rota) => {
            const [turn, ...others] = rota.members;
            return <li key={rota.id}>
              <PersonTile members={everyone} memberId={turn.id} />
              <div className="cleaning-rota-text">
                <h3>{rota.areaName}</h3>
                {rota.active
                  ? <p className="cleaning-rota-turn">Sırada: <strong>{turn.name}</strong>{turn.id === memberId && " (Sen)"}</p>
                  : <p className="cleaning-rota-turn">Duraklatıldı</p>}
                <p>{rota.active && <><time dateTime={rota.dueOn}>{rotaDueLabel(rota.dueOn, today)}</time>, </>}{rotaFrequencyLabel(rota.everyDays)}</p>
                {rota.active && others.length > 0 && <p>Ardından: {others.map((member) => member.name).join(", ")}</p>}
              </div>
              {canWrite && <div className="cleaning-rota-actions">
                {rota.active && others.length > 0 && <button className="secondary-action" type="button" aria-disabled={busy}
                  aria-label={`${rota.areaName}: Sırayı atla`} onClick={() => void skip(rota)}>Sırayı atla</button>}
                <button className="secondary-action" type="button" aria-label={`${rota.areaName}: Düzenle`}
                  onClick={() => openDialog({ kind: "edit", rota })}>Düzenle</button>
              </div>}
            </li>;
          })}
        </ul>
      </section>}
      <p className="visually-hidden" role="status">{notice}</p>

      {(dialog?.kind === "create" || dialog?.kind === "edit") && <RotaForm
        householdId={householdId}
        rota={dialog.kind === "edit" ? dialog.rota : undefined}
        members={members}
        memberId={memberId}
        areas={areas?.filter((area) => !rotas?.some((rota) => rota.areaId === area.id))}
        areaError={areaError}
        onRetryAreas={onRetryAreas}
        onClose={() => {
          setDialog(null);
          // The save may have been refused because the rota had changed.
          void load();
        }}
        onRemove={(rota) => setDialog({ kind: "remove", rota })}
        onSaved={() => finish("Temizlik sırası kaydedildi.")}
      />}

      {dialog?.kind === "remove" && <DashboardDialog className="delete-modal" alert labelledBy="rota-remove-title"
        describedBy="rota-remove-description" onDismiss={() => { if (!busy) setDialog(null); }}>
        <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
        <h2 id="rota-remove-title">Temizlik sırasını kaldır?</h2>
        <p id="rota-remove-description"><strong>{dialog.rota.areaName}</strong> sırası evdeki herkes için kalkar. Temizlik geçmişi silinmez.</p>
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        <div className="delete-modal-actions">
          <button className="secondary-action" data-dialog-focus disabled={busy} onClick={() => setDialog(null)} type="button">Vazgeç</button>
          <button className="delete-confirm-action" disabled={busy} onClick={() => void remove(dialog.rota)} type="button">{busy ? "Kaldırılıyor…" : "Sırayı kaldır"}</button>
        </div>
      </DashboardDialog>}
    </div>
  );
}
