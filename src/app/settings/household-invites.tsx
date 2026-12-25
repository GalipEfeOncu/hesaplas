"use client";

import { useRef, useState } from "react";
import { Copy, Plus, QrCode, RefreshCw, Share2, X } from "lucide-react";
import { useReturnFocus } from "../dashboard/dashboard-dialog";
import { householdErrorMessage } from "@/features/household/errors";
import { inviteLink } from "@/features/household/invite-link";
import { createHouseholdInvite, formatInviteExpiry, revokeHouseholdInvite, type HouseholdInvite } from "@/features/household/invite-service";
import type { LocalSession } from "@/features/household/local-store";
import type { useHouseholdData } from "@/features/household/use-household-data";
import { InviteQrDialog } from "./invite-qr-dialog";
import { MemberInvites } from "./member-invites";
import { RevokeInviteDialog } from "./revoke-invite-dialog";

type Props = {
  household: ReturnType<typeof useHouseholdData>;
  session: LocalSession;
  heading: "h2" | "h3";
};

export function HouseholdInvites({ canManage, ...props }: Props & {
  /** False for sample data and for accounts without Google, which the server would reject. */
  canManage: boolean;
}) {
  const { household, session, heading: DetailHeading } = props;
  if (session.role === "owner" && canManage) return <><MemberInvites {...props} /><LinkInvites {...props} /></>;
  return (
    <section className="settings-block" aria-labelledby="invite-heading">
      <DetailHeading id="invite-heading">Ev arkadaşını davet et</DetailHeading>
      <p className="settings-muted">{session.role !== "owner" ? "Davetleri ev sahibi gönderir."
        : !household.remote ? "Örnek verilerle davet oluşturulamaz."
        : "Davet oluşturmak için Hesap bölümünden Google hesabını bağla."}</p>
    </section>
  );
}

function LinkInvites({ household, session, heading: DetailHeading }: Props) {
  const { invites, invitesError } = household;
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pendingRevoke, setPendingRevoke] = useState<HouseholdInvite | null>(null);
  const [shownQr, setShownQr] = useState<HouseholdInvite | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const rememberFocus = useReturnFocus(pendingRevoke !== null || shownQr !== null, title);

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
    rememberFocus();
    setNotice("");
    setError("");
    setPendingRevoke(invite);
  }

  function showQr(invite: HouseholdInvite) {
    rememberFocus();
    setNotice("");
    setError("");
    setShownQr(invite);
  }

  async function revoke(invite: HouseholdInvite) {
    await revokeHouseholdInvite(invite.id);
    household.updateInvites((current) => current.filter((item) => item.id !== invite.id));
    setNotice(`${invite.code} iptal edildi.`);
    setPendingRevoke(null);
  }

  return (
    <section className="settings-block" aria-labelledby="invite-link-heading">
      <DetailHeading id="invite-link-heading" ref={title} tabIndex={-1}>Davet linki ve kodu</DetailHeading>
      <p className="settings-muted">Linki açan veya davet kodunu giren kişi bu eve katılır. Bir davet 7 gün geçerlidir, birden çok kişi kullanabilir.</p>
      {invites ? <>
        {invites.length > 0 && <ul className="settings-invite-list" aria-label="Etkin davetler">{invites.map((invite) => (
          <li key={invite.id}>
            <div><strong translate="no">{invite.code}</strong><span>{formatInviteExpiry(invite.expiresAt)} tarihine kadar geçerli</span></div>
            <div className="settings-invite-actions">
              <button className="settings-button" type="button" aria-label={`Linki paylaş: ${invite.code}`} onClick={() => void share(invite)}><Share2 size={16} aria-hidden="true" />Linki paylaş</button>
              <button className="settings-button" type="button" aria-label={`QR göster: ${invite.code}`} onClick={() => showQr(invite)}><QrCode size={16} aria-hidden="true" />QR göster</button>
              <button className="settings-button" type="button" aria-label={`Kodu kopyala: ${invite.code}`} onClick={() => void copy(invite.code, "Davet kodu kopyalandı.")}><Copy size={16} aria-hidden="true" />Kodu kopyala</button>
              <button className="settings-text-button" type="button" aria-label={`İptal et: ${invite.code}`} onClick={() => askRevoke(invite)}><X size={16} aria-hidden="true" />İptal et</button>
            </div>
          </li>
        ))}</ul>}
        <button className="settings-button settings-block-action" type="button" disabled={creating} onClick={() => void create()}><Plus size={17} aria-hidden="true" />{creating ? "Davet oluşturuluyor…" : "Yeni davet oluştur"}</button>
      </> : invitesError === undefined && <p className="settings-loading" role="status">Davetler yükleniyor…</p>}
      {invitesError !== undefined && <div className="settings-error" role="alert"><div>{householdErrorMessage(invitesError, "Davetler yüklenemedi.")}</div><button className="settings-button" type="button" onClick={() => void household.retry()}><RefreshCw size={16} aria-hidden="true" />Tekrar dene</button></div>}
      {error && <div className="settings-error" role="alert">{error}</div>}
      <p className="settings-inline-notice" role="status">{notice}</p>
      {shownQr && <InviteQrDialog invite={shownQr} onDismiss={() => setShownQr(null)} />}
      {pendingRevoke && <RevokeInviteDialog
        title={`${pendingRevoke.code} iptal edilsin mi?`}
        description="Bu kod ve linki artık çalışmaz. Daha önce katılan ev arkadaşların evde kalır."
        onRevoke={() => revoke(pendingRevoke)}
        onDismiss={() => setPendingRevoke(null)}
      />}
    </section>
  );
}
