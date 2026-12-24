"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type RefObject } from "react";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";
import { householdErrorMessage } from "@/features/household/errors";
import {
  acceptReceivedInvite, declineReceivedInvite, formatInviteExpiry, type ReceivedInvite,
} from "@/features/household/invite-service";
import { invalidateLatestHousehold, type useReceivedInvites } from "@/features/household/use-household-data";

type Answer = { kind: "accept" | "decline"; invite: ReceivedInvite };

export function ReceivedInvites({ received, displayName, pageTitle }: {
  received: ReturnType<typeof useReceivedInvites>;
  displayName: string;
  /** Takes the focus when the answered invite leaves the page. */
  pageTitle: RefObject<HTMLElement | null>;
}) {
  const { receivedInvites = [], receivedInvitesError, refreshReceivedInvites, removeReceivedInvite } = received;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [notice, setNotice] = useState("");
  const rememberFocus = useReturnFocus(answer !== null, pageTitle);

  function ask(kind: Answer["kind"], invite: ReceivedInvite) {
    rememberFocus();
    setNotice("");
    setAnswer({ kind, invite });
  }

  function declined(invite: ReceivedInvite) {
    removeReceivedInvite(invite.id);
    setNotice(`${invite.householdName} davetini reddettin.`);
    setAnswer(null);
  }

  return <>
    {receivedInvites.length > 0 && <section className="homes-invites" aria-labelledby="homes-invites-title">
      <h2 id="homes-invites-title">Gelen davetler</h2>
      <ul>{receivedInvites.map((invite) => <li key={invite.id}>
        <div>
          <strong className="homes-invite__name">{invite.householdName}</strong>
          <p><Inviter invite={invite} /> davet etti</p>
          <p>{invite.memberCount} kişi · {formatInviteExpiry(invite.expiresAt)} tarihine kadar geçerli</p>
        </div>
        <div className="homes-invite__actions">
          <button className="primary-action" type="button" aria-label={`Katıl: ${invite.householdName}`} onClick={() => ask("accept", invite)}>Katıl</button>
          <button className="secondary-action" type="button" aria-label={`Reddet: ${invite.householdName}`} onClick={() => ask("decline", invite)}>Reddet</button>
        </div>
      </li>)}</ul>
    </section>}
    {receivedInvitesError !== undefined && <div className="inline-error homes-error" role="alert">
      <p>{householdErrorMessage(receivedInvitesError, "Gelen davetlerin yüklenemedi.")}</p>
      <button className="secondary-action" onClick={() => void refreshReceivedInvites(true)} type="button">Tekrar dene</button>
    </div>}
    <p className="homes-notice" role="status">{notice}</p>
    {answer && <AnswerDialog {...answer} displayName={displayName} onDeclined={() => declined(answer.invite)} onFailed={() => void refreshReceivedInvites(true)} onDismiss={() => setAnswer(null)} />}
  </>;
}

function Inviter({ invite: { invitedByName, invitedByUsername } }: { invite: ReceivedInvite }) {
  const username = invitedByUsername && <span translate="no">@{invitedByUsername}</span>;
  if (invitedByName && username) return <>{invitedByName} ({username})</>;
  return invitedByName || username || "Ev sahibi";
}

function AnswerDialog({ kind, invite, displayName, onDeclined, onFailed, onDismiss }: Answer & {
  displayName: string;
  onDeclined: () => void;
  onFailed: () => void;
  onDismiss: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const accepting = kind === "accept";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const memberName = name.trim();
    if (accepting && (memberName.length < 2 || memberName.length > 80)) {
      setError("Ad 2 ile 80 karakter arasında olmalı.");
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!accepting) {
        await declineReceivedInvite(invite.id);
        onDeclined();
        return;
      }
      const { householdId } = await acceptReceivedInvite(invite.id, memberName);
      invalidateLatestHousehold();
      router.push(`/dashboard?household=${encodeURIComponent(householdId)}`);
    } catch (failure) {
      setError(householdErrorMessage(failure, accepting ? "Eve katılamadın. Tekrar dene." : "Davet reddedilemedi. Tekrar dene."));
      setBusy(false);
      // The invite may have been cancelled or expired since the list was loaded.
      onFailed();
    }
  }

  return (
    <DashboardDialog className="homes-dialog" labelledBy="homes-answer-title" describedBy="homes-answer-description" alert={!accepting} onDismiss={() => { if (!busy) onDismiss(); }}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <h2 id="homes-answer-title">{accepting ? `${invite.householdName} evine katıl` : `${invite.householdName} daveti reddedilsin mi?`}</h2>
        <p id="homes-answer-description">{accepting
          ? "Ev arkadaşların harcama ve temizlik kayıtlarında bu adı görür."
          : `Ev sahibi reddettiğini görür. Kullanıcı adınla bu eve ${formatInviteExpiry(invite.expiresAt)} tarihine kadar, yani en çok bir hafta, yeniden davet edilemezsin.`}</p>
        {accepting && <label className="field-label">Evde görünecek adın
          <input ref={input} data-dialog-focus value={name} maxLength={80} autoComplete="name" aria-invalid={error ? true : undefined} aria-describedby={error ? "homes-answer-error" : undefined} onChange={(event) => setName(event.target.value)} />
        </label>}
        {error && <p className="form-error" id="homes-answer-error" role="alert">{error}</p>}
        <div className="homes-dialog__actions">
          <button className="secondary-action" type="button" data-dialog-focus={accepting ? undefined : true} disabled={busy} onClick={onDismiss}>Vazgeç</button>
          <button className={accepting ? "primary-action" : "secondary-action homes-dialog__decline"} type="submit" disabled={busy}>{accepting ? busy ? "Katılıyorsun…" : "Eve katıl" : busy ? "Reddediliyor…" : "Daveti reddet"}</button>
        </div>
      </form>
    </DashboardDialog>
  );
}
