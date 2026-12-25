"use client";

import { useEffect, useState } from "react";
import DashboardDialog from "../dashboard/dashboard-dialog";
import { inviteLink } from "@/features/household/invite-link";
import { formatInviteExpiry, type HouseholdInvite } from "@/features/household/invite-service";

export function InviteQrDialog({ invite, onDismiss }: {
  invite: Pick<HouseholdInvite, "code" | "expiresAt">;
  onDismiss: () => void;
}) {
  const [qr, setQr] = useState<{ path: string; size: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    import("@/features/household/invite-qr")
      .then(({ qrPath }) => { if (active) setQr(qrPath(inviteLink(invite.code))); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [invite.code]);

  return (
    <DashboardDialog className="settings-dialog settings-sheet" labelledBy="invite-qr-title" describedBy="invite-qr-description" onDismiss={onDismiss}>
      {/* Focus starts at the top: on a short screen, focusing the button would scroll the code out of view. */}
      <h2 id="invite-qr-title" tabIndex={-1} data-dialog-focus>QR kodla davet et</h2>
      <p id="invite-qr-description">Ev arkadaşın telefonunun kamerasını koda tutsun ve çıkan linki açsın.</p>
      {failed
        ? <div className="settings-error" role="alert">QR kod oluşturulamadı. Linki paylaşabilir veya aşağıdaki kodu verebilirsin.</div>
        : <div className="settings-invite-qr">{qr
          // Fixed colors in every theme: scanners expect dark modules on a light background.
          ? <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={`${invite.code} davet linkinin QR kodu`} shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.path} fill="#000" /></svg>
          : <span role="status">QR kod hazırlanıyor…</span>}</div>}
      <div className="settings-invite-qr-code"><strong translate="no">{invite.code}</strong><span>{formatInviteExpiry(invite.expiresAt)} tarihine kadar geçerli</span></div>
      <div className="settings-dialog-actions"><button className="settings-button" type="button" onClick={onDismiss}>Kapat</button></div>
    </DashboardDialog>
  );
}
