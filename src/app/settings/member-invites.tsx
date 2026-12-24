"use client";

import { useRef, useState, type FormEvent } from "react";
import { RefreshCw, UserPlus, X } from "lucide-react";
import { useReturnFocus } from "../dashboard/dashboard-dialog";
import { householdErrorMessage, USERNAME_RULES } from "@/features/household/errors";
import {
  formatInviteExpiry, inviteMember, parseUsername, revokeMemberInvite, type MemberInvite,
} from "@/features/household/invite-service";
import type { LocalSession } from "@/features/household/local-store";
import type { useHouseholdData } from "@/features/household/use-household-data";
import { RevokeInviteDialog } from "./revoke-invite-dialog";

export function MemberInvites({ household, session, heading: DetailHeading }: {
  household: ReturnType<typeof useHouseholdData>;
  session: LocalSession;
  heading: "h2" | "h3";
}) {
  const { memberInvites, memberInvitesError } = household;
  const [username, setUsername] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pendingRevoke, setPendingRevoke] = useState<MemberInvite | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const rememberFocus = useReturnFocus(pendingRevoke !== null, title);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setNotice("");
    setError("");
    const target = parseUsername(username);
    if (!target) {
      setError(username.trim() ? USERNAME_RULES : "Ev arkadaşının kullanıcı adını yaz.");
      input.current?.focus();
      return;
    }
    setSending(true);
    try {
      const invite = await inviteMember(session.householdId, target);
      household.updateMemberInvites((current) => [invite, ...current]);
      setUsername("");
      setNotice(`@${invite.username} davet edildi. Daveti Evlerim sayfasında görecek.`);
    } catch (failure) {
      setError(householdErrorMessage(failure, "Davet gönderilemedi. Tekrar dene."));
      input.current?.focus();
      // The invited person may have answered since the list was loaded.
      void household.refreshMemberInvites(true);
    } finally {
      setSending(false);
    }
  }

  function askRevoke(invite: MemberInvite) {
    rememberFocus();
    setNotice("");
    setError("");
    setPendingRevoke(invite);
  }

  async function revoke(invite: MemberInvite) {
    try {
      await revokeMemberInvite(invite.id);
    } catch (failure) {
      void household.refreshMemberInvites(true);
      throw failure;
    }
    household.updateMemberInvites((current) => current.filter((item) => item.id !== invite.id));
    setNotice(`@${invite.username} için davet iptal edildi.`);
    setPendingRevoke(null);
  }

  return (
    <section className="settings-block" aria-labelledby="invite-heading">
      <DetailHeading id="invite-heading" ref={title} tabIndex={-1}>Ev arkadaşını davet et</DetailHeading>
      <p className="settings-muted" id="invite-username-hint">Ev arkadaşın kendi kullanıcı adını Evlerim sayfasında bulur. Davet 7 gün geçerlidir.</p>
      <form className="settings-invite-form" noValidate onSubmit={(event) => void send(event)}>
        <label className="settings-field"><span>Kullanıcı adıyla davet et</span>
          <input ref={input} value={username} placeholder="örn. ece_isik" autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={error ? true : undefined} aria-describedby={error ? "invite-username-hint invite-username-error" : "invite-username-hint"} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <button className="settings-button settings-button--primary" type="submit" disabled={sending}><UserPlus size={17} aria-hidden="true" />{sending ? "Gönderiliyor…" : "Davet et"}</button>
      </form>
      {error && <div className="settings-error" id="invite-username-error" role="alert">{error}</div>}
      {memberInvites && memberInvites.length > 0 && <ul className="settings-invite-list" aria-label="Kullanıcı adıyla gönderilen davetler">{memberInvites.map((invite) => (
        <li key={invite.id}>
          <div><strong translate="no">@{invite.username}</strong><span>{invite.status === "pending"
            ? `Yanıt bekleniyor · ${formatInviteExpiry(invite.expiresAt)} tarihine kadar geçerli`
            : `Reddetti · ${formatInviteExpiry(invite.expiresAt)} tarihine kadar yeniden davet edilemez`}</span></div>
          {invite.status === "pending" && <div className="settings-invite-actions">
            <button className="settings-text-button" type="button" aria-label={`İptal et: @${invite.username}`} onClick={() => askRevoke(invite)}><X size={16} aria-hidden="true" />İptal et</button>
          </div>}
        </li>
      ))}</ul>}
      {memberInvitesError !== undefined && <div className="settings-error" role="alert"><div>{householdErrorMessage(memberInvitesError, "Gönderdiğin davetler yüklenemedi.")}</div><button className="settings-button" type="button" onClick={() => void household.refreshMemberInvites(true)}><RefreshCw size={16} aria-hidden="true" />Tekrar dene</button></div>}
      <p className="settings-inline-notice" role="status">{notice}</p>
      {pendingRevoke && <RevokeInviteDialog
        title={`@${pendingRevoke.username} için davet iptal edilsin mi?`}
        description="Daveti artık göremez ve kabul edemez. İstersen sonra yeniden davet edebilirsin."
        onRevoke={() => revoke(pendingRevoke)}
        onDismiss={() => setPendingRevoke(null)}
      />}
    </section>
  );
}
