"use client";

import { useRef, useState, type FormEvent } from "react";
import { Pencil, Plus } from "lucide-react";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";
import { householdErrorMessage, IBAN_RULES } from "@/features/household/errors";
import { formatIban, parseIban } from "@/features/household/iban";
import { saveLocalMembers, type LocalSession } from "@/features/household/local-store";
import { setMyIban } from "@/features/household/membership-service";
import type { Member } from "@/features/household/types";
import type { useHouseholdData } from "@/features/household/use-household-data";

export function IbanSetting({ household, session, members, canManage, heading: DetailHeading }: {
  household: ReturnType<typeof useHouseholdData>;
  session: LocalSession;
  members: Member[];
  /** False for sample data and for accounts without Google, which the server would reject. */
  canManage: boolean;
  heading: "h2" | "h3";
}) {
  const iban = members.find((member) => member.id === session.memberId)?.iban;
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const rememberFocus = useReturnFocus(open, title);

  async function save(next: string | null) {
    const update = (current: Member[]) => current.map((member) =>
      member.id === session.memberId ? { ...member, iban: next ?? undefined } : member);
    if (household.remote) await setMyIban(session.householdId, next);
    else saveLocalMembers(session, update(members));
    household.updateMembers(update);
    setNotice(next ? "IBAN’ın kaydedildi." : "IBAN’ın kaldırıldı.");
    setOpen(false);
  }

  return (
    <section className="settings-block" aria-labelledby="iban-heading">
      <DetailHeading id="iban-heading" ref={title} tabIndex={-1}>IBAN’ın</DetailHeading>
      <p className="settings-muted">İstersen ekle: sana borcu olan ev arkadaşın “Kim kime ödeyecek?” ekranından kopyalar. Bu evdeki herkes görebilir, evden ayrılınca silinir. Hesaplaş para göndermez.</p>
      {household.remote && !canManage ? <p className="settings-footnote">IBAN eklemek için Hesap bölümünden Google hesabını bağla.</p> : <div className="settings-iban">
        {iban && <strong translate="no">{formatIban(iban)}</strong>}
        <button className="settings-button" type="button" aria-label={iban ? "IBAN’ı değiştir" : undefined} onClick={() => { rememberFocus(); setNotice(""); setOpen(true); }}>
          {iban ? <><Pencil size={16} aria-hidden="true" />Değiştir</> : <><Plus size={17} aria-hidden="true" />IBAN ekle</>}
        </button>
      </div>}
      <p className="settings-inline-notice" role="status">{notice}</p>
      {open && <IbanDialog iban={iban} onSave={save} onDismiss={() => setOpen(false)} />}
    </section>
  );
}

function IbanDialog({ iban, onSave, onDismiss }: {
  iban?: string;
  onSave: (iban: string | null) => Promise<void>;
  onDismiss: () => void;
}) {
  const [value, setValue] = useState(iban ? formatIban(iban) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function save(next: string | null) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(next);
    } catch (failure) {
      setError(householdErrorMessage(failure, "IBAN kaydedilemedi. Tekrar dene."));
      setBusy(false);
      input.current?.focus();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = parseIban(value);
    if (next) {
      void save(next);
      return;
    }
    setError(IBAN_RULES);
    input.current?.focus();
  }

  return (
    <DashboardDialog className="settings-dialog settings-sheet" labelledBy="iban-dialog-title" describedBy="iban-dialog-description" onDismiss={() => { if (!busy) onDismiss(); }}>
      <form noValidate onSubmit={submit}>
        <h2 id="iban-dialog-title">{iban ? "IBAN’ını değiştir" : "IBAN ekle"}</h2>
        <p id="iban-dialog-description">Kendi hesabının IBAN’ını yaz. Yazım hatası yakalanır, ama hesabın sana ait olduğu kontrol edilmez.</p>
        <label className="settings-field"><span>IBAN</span>
          <input ref={input} data-dialog-focus value={value} placeholder="TR…" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={error ? true : undefined} aria-describedby={error ? "iban-dialog-error" : undefined} onChange={(event) => setValue(event.target.value)} />
        </label>
        {error && <div className="settings-error" id="iban-dialog-error" role="alert">{error}</div>}
        <div className="settings-dialog-actions">
          {iban && <button className="settings-text-button settings-iban-remove" type="button" disabled={busy} onClick={() => void save(null)}>IBAN’ı kaldır</button>}
          <button className="settings-button" type="button" disabled={busy} onClick={onDismiss}>Vazgeç</button>
          <button className="settings-button settings-button--primary" type="submit" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
        </div>
      </form>
    </DashboardDialog>
  );
}
