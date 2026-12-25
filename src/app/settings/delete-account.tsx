"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import DashboardDialog from "../dashboard/dashboard-dialog";
import { householdErrorMessage } from "@/features/household/errors";
import { SESSION_KEY } from "@/features/household/local-store";
import { forgetPushDevice } from "@/features/push/device";
import { createClient } from "@/lib/supabase/client";

const CONFIRMATION = "SİL";

function isConfirmed(value: string) {
  const typed = value.trim();
  // Keyboards without a Turkish layout produce a dotless capital.
  return typed.toLocaleUpperCase("tr") === CONFIRMATION || typed === "SIL";
}

async function deleteAccount() {
  const response = await fetch("/api/account", { method: "DELETE", cache: "no-store" });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: undefined }));
    throw new Error(error || "Hesabın silinemedi. Biraz sonra tekrar dene.");
  }
  // The account is gone, so a failed sign-out request must not look like a failed deletion.
  await createClient().auth.signOut({ scope: "local" }).catch(() => undefined);
  await forgetPushDevice();
  window.localStorage.removeItem(SESSION_KEY);
  window.location.replace("/");
}

export function DeleteAccount({ heading: DetailHeading, householdName, hasGoogleIdentity, onOpenHousehold }: {
  heading: "h2" | "h3";
  /** Set while the account still belongs to a household, which blocks the deletion. */
  householdName: string | undefined;
  /** Leaving a household needs a linked Google account. */
  hasGoogleIdentity: boolean;
  onOpenHousehold: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // Runs after the dialog has closed; the rest of the page cannot take focus before that.
  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    trigger.current?.focus({ preventScroll: true });
  }, [open]);

  function close() {
    if (busy) return;
    restoreFocus.current = true;
    setOpen(false);
    setTyped("");
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !isConfirmed(typed)) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccount();
    } catch (failure) {
      setError(householdErrorMessage(failure, "Hesabın silinemedi. Biraz sonra tekrar dene."));
      setBusy(false);
    }
  }

  return (
    <section className="settings-block" aria-labelledby="delete-account-heading">
      <DetailHeading id="delete-account-heading">Hesabı sil</DetailHeading>
      {householdName ? <>
        <p className="settings-muted">Hesabını silmek için önce bütün evlerinden ayrılmalısın. Şu an {householdName} evindesin.{!hasGoogleIdentity && " Evden ayrılabilmek için önce yukarıdan Google hesabını bağla."}</p>
        {hasGoogleIdentity && <button className="settings-button" type="button" onClick={onOpenHousehold}>Ev ve üyeler bölümünü aç</button>}
      </> : <>
        <p className="settings-muted">Hesabın kalıcı olarak silinir. Eski evlerindeki ortak kayıtlar kalır.</p>
        <button ref={trigger} className="settings-button settings-button--danger" type="button" onClick={() => setOpen(true)}><Trash2 size={17} aria-hidden="true" />Hesabımı sil</button>
      </>}
      {open && <DashboardDialog className="settings-dialog settings-sheet" labelledBy="delete-account-title" describedBy="delete-account-description" alert onDismiss={close}>
        <form onSubmit={(event) => void submit(event)}>
          <h2 id="delete-account-title">Hesabın kalıcı olarak silinsin mi?</h2>
          <div id="delete-account-description">
            <p><strong>Silinir:</strong> Hesaplaş hesabın, kullanıcı adın, e-posta adresin, bekleyen davetlerin, görünüm ve bildirim tercihlerin, bildirim açtığın cihazların kaydı ve varsa hesabına bağlı Telegram kurulumu.</p>
            <p><strong>“Ayrılan üye” olur:</strong> Eski evlerindeki üyelik adın, işlem geçmişindeki adın ve hesabına bağlı temizlik kayıtlarındaki adın.</p>
            <p><strong>Evde kalır:</strong> Tutarlar, tarihler, paylar, eski temizlik kayıtlarındaki adın, açıklama ve notlara yazılmış adlar ve gönderilmiş Telegram mesajları.</p>
            <p>Bu işlem geri alınamaz.</p>
          </div>
          <label className="settings-field"><span>Onaylamak için {CONFIRMATION} yaz</span>
            <input data-dialog-focus value={typed} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(event) => setTyped(event.target.value)} />
          </label>
          {error && <div className="settings-error" role="alert">{error}</div>}
          <div className="settings-dialog-actions">
            <button className="settings-button" type="button" disabled={busy} onClick={close}>Vazgeç</button>
            <button className="settings-button settings-button--danger" type="submit" disabled={busy || !isConfirmed(typed)}>{busy ? "Hesabın siliniyor…" : "Hesabımı kalıcı olarak sil"}</button>
          </div>
        </form>
      </DashboardDialog>}
    </section>
  );
}
