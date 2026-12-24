"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Copy, Plus, RefreshCw, Share2, X } from "lucide-react";
import DashboardDialog from "../dashboard/dashboard-dialog";
import { householdErrorMessage } from "@/features/household/errors";
import { inviteLink } from "@/features/household/invite-link";
import { createHouseholdInvite, revokeHouseholdInvite, type HouseholdInvite } from "@/features/household/invite-service";
import type { LocalSession } from "@/features/household/local-store";
import type { useHouseholdData } from "@/features/household/use-household-data";

const expiryDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });

export function HouseholdInvites({ household, session, canManage, heading: DetailHeading }: {
  household: ReturnType<typeof useHouseholdData>;
  session: LocalSession;
  /** False for sample data and for accounts without Google, which the server would reject. */
  canManage: boolean;
  heading: "h2" | "h3";
}) {
  const { invites, invitesError, remote } = household;
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pendingRevoke, setPendingRevoke] = useState<HouseholdInvite | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // Runs after the dialog has closed; the rest of the page cannot take focus before that.
  useEffect(() => {
    const target = trigger.current;
    if (pendingRevoke || !target) return;
    trigger.current = null;
    (target.isConnected ? target : title.current)?.focus({ preventScroll: true });
  }, [pendingRevoke]);

  async function create() {
    setCreating(true);
    setNotice("");
    setError("");
    try {
      const invite = await createHouseholdInvite(session.householdId);
      household.updateInvites((current) => [invite, ...current]);
      setNotice(`Yeni davet hazır: ${invite.code}`);
    } catch (failure) {
      setError(householdErrorMessage(failure, "Davet oluşturulamadı. Tekrar dene."));
    } finally {
      setCreating(false);
    }
  }

  async function copy(text: string, copied: string) {
    setError("");
    try {
      await navigator.clipboard.writeText(text);
      setNotice(copied);
    } catch {
      setNotice("Kopyalama izni alınamadı. Davet kodunu seçip kopyalayabilirsin.");
    }
  }

  async function share({ code }: HouseholdInvite) {
    const url = inviteLink(code);
    if (navigator.share) {
      setNotice("");
      try {
        await navigator.share({ title: "Hesaplaş daveti", text: `${session.householdName} evine katıl:`, url });
        return;
      } catch (failure) {
        if (failure instanceof DOMException && failure.name === "AbortError") return;
      }
    }
    await copy(url, "Davet linki kopyalandı. Ev arkadaşına gönderebilirsin.");
  }

  function askRevoke(invite: HouseholdInvite) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setNotice("");
    setError("");
    setPendingRevoke(invite);
  }

  async function revoke(invite: HouseholdInvite) {
    await revokeHouseholdInvite(invite.id);
    household.updateInvites((current) => current.filter((item) => item.id !== invite.id));
    setNotice(`${invite.code} iptal edildi.`);
    setPendingRevoke(null);
  }

  return (
    <section className="settings-block" aria-labelledby="invite-heading">
      <DetailHeading id="invite-heading" ref={title} tabIndex={-1}>Ev arkadaşını davet et</DetailHeading>
      {session.role !== "owner" ? <p className="settings-muted">Davetleri ev sahibi gönderir.</p>
        : !remote ? <p className="settings-muted">Örnek verilerle davet oluşturulamaz.</p>
        : !canManage ? <p className="settings-muted">Davet oluşturmak için Hesap bölümünden Google hesabını bağla.</p>
        : <>
          <p className="settings-muted">Linki açan veya davet kodunu giren kişi bu eve katılır. Bir davet 7 gün geçerlidir, birden çok kişi kullanabilir.</p>
          {invites ? <>
            {invites.length > 0 && <ul className="settings-invite-list" aria-label="Etkin davetler">{invites.map((invite) => (
              <li key={invite.id}>
                <div><strong translate="no">{invite.code}</strong><span>{expiryDate.format(new Date(invite.expiresAt))} tarihine kadar geçerli</span></div>
                <div className="settings-invite-actions">
                  <button className="settings-button" type="button" aria-label={`Linki paylaş: ${invite.code}`} onClick={() => void share(invite)}><Share2 size={16} aria-hidden="true" />Linki paylaş</button>
                  <button className="settings-button" type="button" aria-label={`Kodu kopyala: ${invite.code}`} onClick={() => void copy(invite.code, "Davet kodu kopyalandı.")}><Copy size={16} aria-hidden="true" />Kodu kopyala</button>
                  <button className="settings-text-button" type="button" aria-label={`İptal et: ${invite.code}`} onClick={() => askRevoke(invite)}><X size={16} aria-hidden="true" />İptal et</button>
                </div>
              </li>
            ))}</ul>}
            <button className={`settings-button settings-block-action${invites.length === 0 ? " settings-button--primary" : ""}`} type="button" disabled={creating} onClick={() => void create()}><Plus size={17} aria-hidden="true" />{creating ? "Davet oluşturuluyor…" : "Yeni davet oluştur"}</button>
          </> : invitesError === undefined && <p className="settings-loading" role="status">Davetler yükleniyor…</p>}
          {invitesError !== undefined && <div className="settings-error" role="alert"><div>{householdErrorMessage(invitesError, "Davetler yüklenemedi.")}</div><button className="settings-button" type="button" onClick={() => void household.retry()}><RefreshCw size={16} aria-hidden="true" />Tekrar dene</button></div>}
          {error && <div className="settings-error" role="alert">{error}</div>}
          <p className="settings-inline-notice" role="status">{notice}</p>
        </>}
      {pendingRevoke && <RevokeDialog invite={pendingRevoke} onRevoke={revoke} onDismiss={() => setPendingRevoke(null)} />}
    </section>
  );
}

function RevokeDialog({ invite, onRevoke, onDismiss }: {
  invite: HouseholdInvite;
  onRevoke: (invite: HouseholdInvite) => Promise<void>;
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
      await onRevoke(invite);
    } catch (failure) {
      setError(householdErrorMessage(failure, "Davet iptal edilemedi. Tekrar dene."));
      setBusy(false);
    }
  }

  return (
    <DashboardDialog className="settings-dialog settings-sheet" labelledBy="revoke-title" describedBy="revoke-description" alert onDismiss={() => { if (!busy) onDismiss(); }}>
      <form onSubmit={(event) => void submit(event)}>
        <h2 id="revoke-title">{invite.code} iptal edilsin mi?</h2>
        <p id="revoke-description">Bu kod ve linki artık çalışmaz. Daha önce katılan ev arkadaşların evde kalır.</p>
        {error && <div className="settings-error" role="alert">{error}</div>}
        <div className="settings-dialog-actions">
          <button className="settings-button" type="button" data-dialog-focus disabled={busy} onClick={onDismiss}>Vazgeç</button>
          <button className="settings-button settings-button--danger" type="submit" disabled={busy}>{busy ? "İşlem sürüyor…" : "Daveti iptal et"}</button>
        </div>
      </form>
    </DashboardDialog>
  );
}
