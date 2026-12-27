"use client";

import { ArrowDown, ArrowUp, Trash2, X } from "lucide-react";
import { useState, type FormEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { saveCleaningRota, type CleaningArea, type CleaningRota } from "@/features/cleaning/data-service";
import { moveMember } from "@/features/cleaning/rota";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import type { Member } from "@/features/household/types";
import DateField from "../_components/date-field";
import DashboardDialog from "../dashboard/dashboard-dialog";
import AreaOptions from "./area-options";

export default function RotaForm({ householdId, rota, members, memberId, areas, areaError, onRetryAreas, onClose, onRemove, onSaved }: {
  householdId: string;
  rota: CleaningRota | undefined;
  members: Member[];
  memberId: string;
  /** Areas that have no rota yet. */
  areas: CleaningArea[] | undefined;
  areaError: string;
  onRetryAreas: () => void;
  onClose: () => void;
  onRemove: (rota: CleaningRota) => void;
  onSaved: () => Promise<void>;
}) {
  const today = localDateInputValue();
  // Kept while the form is open, so saving again after a lost reply cannot add a second rota.
  const [id] = useState(() => rota?.id ?? crypto.randomUUID());
  const [areaId, setAreaId] = useState(rota?.areaId ?? "");
  const [everyDays, setEveryDays] = useState(String(rota?.everyDays ?? 7));
  const [dueOn, setDueOn] = useState(rota?.dueOn ?? today);
  const [paused, setPaused] = useState(rota ? !rota.active : false);
  const [memberIds, setMemberIds] = useState(() => (rota?.members ?? members).map((member) => member.id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [moved, setMoved] = useState("");

  const people = new Map([...(rota?.members ?? []), ...members].map((member) => [member.id, member.name]));
  const rows = [...memberIds, ...[...people.keys()].filter((personId) => !memberIds.includes(personId))];

  function close() {
    if (!saving) onClose();
  }

  function move(event: MouseEvent<HTMLButtonElement>, personId: string, step: -1 | 1) {
    const button = event.currentTarget;
    const next = moveMember(memberIds, personId, step);
    // Moving the row drops focus, so it is given back once the new order is on screen.
    flushSync(() => {
      setMemberIds(next);
      setMoved(`${people.get(personId)}: ${next.indexOf(personId) + 1}. sıra`);
    });
    button.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!memberIds.length) {
      setError("Sıraya en az bir kişi ekle.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await saveCleaningRota({ id, householdId, areaId, everyDays: Number(everyDays), dueOn, active: !paused, memberIds, seen: rota });
      await onSaved();
    } catch (cause) {
      setError(householdErrorMessage(cause, "Temizlik sırası kaydedilemedi. Tekrar dene."));
      setSaving(false);
    }
  }

  return (
    <DashboardDialog className="payment-modal" labelledBy="rota-form-title" onDismiss={close}>
      <header className="modal-header">
        <div><h2 id="rota-form-title">{rota ? `${rota.areaName} sırası` : "Temizlik sırası kur"}</h2></div>
        <button className="icon-button" aria-label="Formu kapat" onClick={close} disabled={saving} data-dialog-focus type="button"><X aria-hidden="true" size={20} /></button>
      </header>
      <form className="payment-modal__body" id="rota-form" onSubmit={submit} onChange={() => setError("")}>
        {!rota && <label className="field-label">Alan
          <select required value={areaId} disabled={!areas} onChange={(event) => setAreaId(event.target.value)}>
            <option value="" disabled>{areas || areaError ? "Alan seç" : "Alan listesi yükleniyor…"}</option>
            <AreaOptions areas={areas ?? []} />
          </select>
          <small>Alan listede yoksa önce temizlik kaydı eklerken evin listesine ekle.</small>
        </label>}
        {!rota && !areas && areaError && <div className="cleaning-load-error inline-error">
          <span role="alert">{areaError}</span>
          <button className="secondary-action" type="button" onClick={onRetryAreas}>Tekrar dene</button>
        </div>}
        <div className="form-two-col">
          <label className="field-label">Kaç günde bir?
            <input type="number" inputMode="numeric" required min={1} max={365} step={1} value={everyDays} onChange={(event) => setEveryDays(event.target.value)} />
          </label>
          <label className="field-label">Sıradaki temizlik
            <DateField required min={rota && rota.dueOn < today ? rota.dueOn : today} max="9999-12-31" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
          </label>
        </div>
        <fieldset className="participants-field" aria-describedby="rota-order-hint">
          <legend>Kişiler</legend>
          <p className="cleaning-rota-hint" id="rota-order-hint">Sıra en üstteki kişide. Temizliği yapınca en sona geçer.</p>
          <ul className="cleaning-rota-order">
            {rows.map((personId) => {
              const position = memberIds.indexOf(personId);
              const name = people.get(personId);
              return <li key={personId}>
                <label className="participant-option">
                  <input type="checkbox" checked={position >= 0} onChange={(event) => setMemberIds(event.target.checked
                    ? [...memberIds, personId]
                    : memberIds.filter((chosen) => chosen !== personId))} />
                  <span>{position >= 0 && `${position + 1}. `}{name}{personId === memberId && " (Sen)"}</span>
                </label>
                {position >= 0 && <>
                  <button className="icon-button" type="button" aria-label={`${name}: yukarı taşı`} aria-disabled={position === 0}
                    onClick={(event) => move(event, personId, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
                  <button className="icon-button" type="button" aria-label={`${name}: aşağı taşı`} aria-disabled={position === memberIds.length - 1}
                    onClick={(event) => move(event, personId, 1)}><ArrowDown size={18} aria-hidden="true" /></button>
                </>}
              </li>;
            })}
          </ul>
          <p className="visually-hidden" role="status">{moved}</p>
        </fieldset>
        {rota && <>
          <label className="cleaning-checkbox">
            <input type="checkbox" checked={paused} onChange={(event) => {
              setPaused(event.target.checked);
              // A rota that starts again should not begin with a date that passed during the pause.
              if (!event.target.checked && dueOn < today) setDueOn(today);
            }} />
            <span>Sırayı duraklat</span>
          </label>
          <p className="cleaning-rota-hint">Duraklatınca temizlik kayıtları sırayı değiştirmez.</p>
          <button className="text-action" type="button" disabled={saving} onClick={() => onRemove(rota)}><Trash2 size={16} aria-hidden="true" /> Sırayı kaldır</button>
        </>}
      </form>
      <footer className="expense-modal__footer">
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-action form-submit" disabled={saving} aria-busy={saving} form="rota-form" type="submit">{saving ? "Kaydediliyor…" : "Sırayı kaydet"}</button>
      </footer>
    </DashboardDialog>
  );
}
