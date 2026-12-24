"use client";

import { useState, type FormEvent } from "react";
import DashboardDialog from "../dashboard/dashboard-dialog";
import { householdErrorMessage } from "@/features/household/errors";

export function RevokeInviteDialog({ title, description, onRevoke, onDismiss }: {
  title: string;
  description: string;
  onRevoke: () => Promise<void>;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onRevoke();
    } catch (failure) {
      setError(householdErrorMessage(failure, "Davet iptal edilemedi. Tekrar dene."));
      setBusy(false);
    }
  }

  return (
    <DashboardDialog className="settings-dialog settings-sheet" labelledBy="revoke-title" describedBy="revoke-description" alert onDismiss={() => { if (!busy) onDismiss(); }}>
      <form onSubmit={(event) => void submit(event)}>
        <h2 id="revoke-title">{title}</h2>
        <p id="revoke-description">{description}</p>
        {error && <div className="settings-error" role="alert">{error}</div>}
        <div className="settings-dialog-actions">
          <button className="settings-button" type="button" data-dialog-focus disabled={busy} onClick={onDismiss}>Vazgeç</button>
          <button className="settings-button settings-button--danger" type="submit" disabled={busy}>{busy ? "İşlem sürüyor…" : "Daveti iptal et"}</button>
        </div>
      </form>
    </DashboardDialog>
  );
}
