"use client";

import { useRef, useState, type FormEvent } from "react";
import { Pencil, RefreshCw } from "lucide-react";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";
import { householdErrorMessage, USERNAME_RULES } from "@/features/household/errors";
import { parseUsername, setMyUsername } from "@/features/household/invite-service";
import { useUsername } from "@/features/household/use-household-data";

export function UsernameSetting({ heading: DetailHeading }: { heading: "h2" | "h3" }) {
  const { username, usernameError, refreshUsername, updateUsername } = useUsername();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const rememberFocus = useReturnFocus(open, title);

  async function save(next: string) {
    const saved = await setMyUsername(next);
    updateUsername(saved);
    setNotice(saved === username ? "" : `Yeni kullanıcı adın: @${saved}`);
    setOpen(false);
  }

  return (
    <section className="settings-block" aria-labelledby="username-heading">
      <DetailHeading id="username-heading" ref={title} tabIndex={-1}>Kullanıcı adın</DetailHeading>
      <p className="settings-muted">Ev arkadaşların seni bu adla davet eder. Evde görünen adından ayrıdır.</p>
      {username ? <div className="settings-username">
        <strong translate="no">@{username}</strong>
        <button className="settings-button" type="button" aria-label="Kullanıcı adını değiştir" onClick={() => { rememberFocus(); setNotice(""); setOpen(true); }}><Pencil size={16} aria-hidden="true" />Değiştir</button>
      </div> : usernameError === undefined && <p className="settings-loading" role="status">Kullanıcı adın yükleniyor…</p>}
      {!username && usernameError !== undefined && <div className="settings-error" role="alert"><div>{householdErrorMessage(usernameError, "Kullanıcı adın yüklenemedi.")}</div><button className="settings-button" type="button" onClick={() => void refreshUsername(true)}><RefreshCw size={16} aria-hidden="true" />Tekrar dene</button></div>}
      <p className="settings-inline-notice" role="status">{notice}</p>
      {open && username && <UsernameDialog username={username} onSave={save} onDismiss={() => setOpen(false)} />}
    </section>
  );
}

function UsernameDialog({ username, onSave, onDismiss }: {
  username: string;
  onSave: (username: string) => Promise<void>;
  onDismiss: () => void;
}) {
  const [value, setValue] = useState(username);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const next = parseUsername(value);
    if (!next) {
      setError(USERNAME_RULES);
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(next);
    } catch (failure) {
      setError(householdErrorMessage(failure, "Kullanıcı adın değiştirilemedi. Tekrar dene."));
      setBusy(false);
      input.current?.focus();
    }
  }

  return (
    <DashboardDialog className="settings-dialog settings-sheet" labelledBy="username-dialog-title" describedBy="username-dialog-description" onDismiss={() => { if (!busy) onDismiss(); }}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <h2 id="username-dialog-title">Kullanıcı adını değiştir</h2>
        <p id="username-dialog-description">3 ile 20 karakter: a-z harfleri, rakam ve alt çizgi. Değiştirince eski adını başkası alabilir.</p>
        <label className="settings-field"><span>Kullanıcı adı</span>
          <input ref={input} data-dialog-focus value={value} autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={error ? true : undefined} aria-describedby={error ? "username-dialog-error" : undefined} onChange={(event) => setValue(event.target.value)} />
        </label>
        {error && <div className="settings-error" id="username-dialog-error" role="alert">{error}</div>}
        <div className="settings-dialog-actions">
          <button className="settings-button" type="button" disabled={busy} onClick={onDismiss}>Vazgeç</button>
          <button className="settings-button settings-button--primary" type="submit" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
        </div>
      </form>
    </DashboardDialog>
  );
}
