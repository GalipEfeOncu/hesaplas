"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Check, Home, LogOut, Pencil, RefreshCw } from "lucide-react";
import DashboardDialog from "../dashboard/dashboard-dialog";
import { householdErrorMessage } from "@/features/household/errors";
import type { LocalSession } from "@/features/household/local-store";
import {
  leaveRemoteHousehold, removeRemoteMember, renameRemoteHousehold, renameRemoteMember, transferRemoteHousehold,
} from "@/features/household/membership-service";
import type { Member } from "@/features/household/types";
import { forgetHousehold, type useHouseholdData } from "@/features/household/use-household-data";

type Household = ReturnType<typeof useHouseholdData>;
type Heading = "h2" | "h3";
type Change =
  | { kind: "rename-household" | "rename-member" | "leave" }
  | { kind: "transfer" | "remove"; member: Member };

function describeChange(change: Change, session: LocalSession, alone: boolean) {
  switch (change.kind) {
    case "rename-household":
      return { title: "Evin adını değiştir", description: "Yeni adı evdeki herkes görür.", action: "Kaydet" };
    case "rename-member":
      return { title: "Adını değiştir", description: "Ev arkadaşların kayıtlarda bu adı görür.", action: "Kaydet" };
    case "transfer":
      return {
        title: "Ev sahipliği devredilsin mi?",
        description: `Yeni ev sahibi ${change.member.name} olur. Evin adını, üyeleri, davet kodunu ve Telegram bağlantısını artık sen yönetemezsin. Geri almak için onun sana devretmesi gerekir.`,
        action: "Ev sahipliğini devret",
      };
    case "remove":
      return {
        title: `${change.member.name} evden çıkarılsın mı?`,
        description: "Ev hesabını artık göremez, eski kayıtları evde kalır. Davet kodu da yenilenir ve eski kod çalışmaz. Açık borcu veya alacağı varsa çıkarılamaz.",
        action: "Evden çıkar",
      };
    case "leave":
      return {
        title: `${session.householdName} evinden ayrılıyor musun?`,
        description: alone
          ? "Evde başka üye yok. Ayrılırsan ev kapanır ve bu geri alınamaz: davet kodu çalışmaz, eve dönemez ve kayıtlarına ulaşamazsın. Telegram bağlantısı da kaldırılır. Açık borcun veya alacağın varsa ayrılamazsın."
          : "Ev hesabını artık göremezsin, eski kayıtların evde kalır. Açık borcun veya alacağın varsa ayrılamazsın. Geri dönmek için güncel davet kodu gerekir.",
        action: alone ? "Ayrıl ve evi kapat" : "Evden ayrıl",
      };
  }
}

function ChangeDialog({ change, session, alone, onApply, onDismiss }: {
  change: Change;
  session: LocalSession;
  /** The last member closes the household by leaving. */
  alone: boolean;
  onApply: (change: Change, name: string) => Promise<void>;
  onDismiss: () => void;
}) {
  const [name, setName] = useState(change.kind === "rename-household" ? session.householdName : session.memberName);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const renaming = change.kind === "rename-household" || change.kind === "rename-member";
  const destructive = change.kind === "remove" || change.kind === "leave";
  const { title, description, action } = describeChange(change, session, alone);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const nextName = name.trim();
    if (renaming && (nextName.length < 2 || nextName.length > 80)) {
      setError("Ad 2 ile 80 karakter arasında olmalı.");
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onApply(change, nextName);
    } catch (failure) {
      setError(householdErrorMessage(failure, "İşlem tamamlanamadı. Tekrar dene."));
      setBusy(false);
    }
  }

  return (
    <DashboardDialog className="settings-dialog settings-sheet" labelledBy="household-change-title" describedBy="household-change-description" alert={!renaming} onDismiss={() => { if (!busy) onDismiss(); }}>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <h2 id="household-change-title">{title}</h2>
        <p id="household-change-description">{description}</p>
        {renaming && <label className="settings-field"><span>{change.kind === "rename-household" ? "Ev adı" : "Görünen adın"}</span>
          <input ref={input} data-dialog-focus value={name} maxLength={80} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={error ? "household-change-error" : undefined} onChange={(event) => setName(event.target.value)} />
        </label>}
        {error && <div className="settings-error" id="household-change-error" role="alert">{error}</div>}
        <div className="settings-dialog-actions">
          <button className="settings-button" type="button" data-dialog-focus={renaming ? undefined : true} disabled={busy} onClick={onDismiss}>Vazgeç</button>
          <button className={`settings-button ${destructive ? "settings-button--danger" : "settings-button--primary"}`} type="submit" disabled={busy}>{busy ? "İşlem sürüyor…" : action}</button>
        </div>
      </form>
    </DashboardDialog>
  );
}

export function HouseholdManagement({ household, session, members, canManage, heading: DetailHeading, children }: {
  household: Household;
  session: LocalSession;
  members: Member[];
  /** False for sample data and for accounts without Google, which the server would reject. */
  canManage: boolean;
  heading: Heading;
  children: ReactNode;
}) {
  const [change, setChange] = useState<Change | null>(null);
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLElement | null>(null);
  const membersTitle = useRef<HTMLHeadingElement>(null);
  const owner = session.role === "owner";
  const activeMembers = members.filter((member) => member.active);
  const alone = activeMembers.length === 1;
  const canLeave = !owner || alone;

  // Runs after the dialog has closed; the rest of the page cannot take focus before that.
  useEffect(() => {
    const target = trigger.current;
    if (change || !target) return;
    trigger.current = null;
    // The control that opened the dialog can disappear with the change.
    (target.isConnected ? target : membersTitle.current)?.focus({ preventScroll: true });
  }, [change]);

  function open(next: Change) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setNotice("");
    setChange(next);
  }

  async function apply(requested: Change, name: string) {
    const { householdId, memberId } = session;
    switch (requested.kind) {
      case "rename-household":
        await renameRemoteHousehold(householdId, name);
        household.updateSession({ ...session, householdName: name });
        setNotice("Evin adı değiştirildi.");
        break;
      case "rename-member":
        await renameRemoteMember(householdId, name);
        household.updateSession({ ...session, memberName: name });
        household.updateMembers((current) => current.map((member) => member.id === memberId ? { ...member, name } : member));
        setNotice("Adın değiştirildi.");
        break;
      case "transfer":
        await transferRemoteHousehold(householdId, requested.member.id);
        household.updateSession({ ...session, role: "member" });
        household.updateMembers((current) => current.map((member) =>
          member.id === memberId ? { ...member, role: "member" }
            : member.id === requested.member.id ? { ...member, role: "owner" } : member));
        setNotice(`Yeni ev sahibi: ${requested.member.name}.`);
        break;
      case "remove": {
        const joinCode = await removeRemoteMember(householdId, requested.member.id);
        household.updateSession({ ...session, joinCode });
        household.updateMembers((current) => current.map((member) =>
          member.id === requested.member.id ? { ...member, active: false } : member));
        setNotice(`${requested.member.name} evden çıkarıldı. Yeni davet kodu: ${joinCode}`);
        break;
      }
      case "leave":
        await leaveRemoteHousehold(householdId);
        forgetHousehold(householdId);
        // Opens the newest remaining household, or setup when there is none.
        window.location.replace("/dashboard?entry=home");
        return;
    }
    setChange(null);
  }

  return <>
    <div className="settings-block settings-block--first settings-home-heading">
      <span className="settings-home-icon"><Home size={24} aria-hidden="true" /></span>
      <div><strong>{session.householdName}</strong><p>{activeMembers.length} aktif üye{!household.remote ? " · Bu cihazdaki örnek oturum" : ""}</p></div>
      {canManage && owner && <button className="settings-text-button settings-home-rename" type="button" onClick={() => open({ kind: "rename-household" })}><Pencil size={16} aria-hidden="true" />Adını değiştir</button>}
    </div>
    {children}
    <section className="settings-block" aria-labelledby="members-heading">
      <DetailHeading id="members-heading" ref={membersTitle} tabIndex={-1}>Ev üyeleri</DetailHeading>
      <ul className="settings-member-list">{activeMembers.map((member) => {
        const self = member.id === session.memberId;
        return <li key={member.id}>
          <span className="settings-member-avatar" aria-hidden="true">{member.name.charAt(0).toLocaleUpperCase("tr")}</span>
          <div><strong>{member.name}{self && <span className="settings-you">Sen</span>}</strong><span>{member.role === "owner" ? "Ev sahibi" : "Ev üyesi"}</span></div>
          {canManage && (self || owner) && <div className="settings-member-actions">
            {self ? <button className="settings-text-button" type="button" onClick={() => open({ kind: "rename-member" })}>Adımı değiştir</button> : <>
              <button className="settings-text-button" type="button" aria-label={`Ev sahibi yap: ${member.name}`} onClick={() => open({ kind: "transfer", member })}>Ev sahibi yap</button>
              <button className="settings-text-button" type="button" aria-label={`Çıkar: ${member.name}`} onClick={() => open({ kind: "remove", member })}>Çıkar</button>
            </>}
          </div>}
        </li>;
      })}</ul>
      {activeMembers.length === 0 && <p className="settings-muted">Bu evde gösterilecek aktif üye bulunamadı.</p>}
      <p className="settings-inline-notice" role="status">{notice}</p>
      {canManage && activeMembers.length > 0 && (canLeave
        ? <button className="settings-button settings-button--danger" type="button" onClick={() => open({ kind: "leave" })}><LogOut size={17} aria-hidden="true" />Evden ayrıl</button>
        : <p className="settings-footnote">Evden ayrılmak için önce ev sahipliğini başka bir üyeye devret.</p>)}
      {household.remote && !canManage && <p className="settings-footnote">Üyelik işlemleri için Hesap bölümünden Google hesabını bağla.</p>}
    </section>
    {change && <ChangeDialog change={change} session={session} alone={alone} onApply={apply} onDismiss={() => setChange(null)} />}
  </>;
}

export function HouseholdList({ household, heading: DetailHeading }: { household: Household; heading: Heading }) {
  const { households = [], householdsError, session } = household;
  return (
    <section className="settings-block" aria-labelledby="households-heading">
      <DetailHeading id="households-heading">{households.length > 1 ? "Evlerin" : "Başka bir ev"}</DetailHeading>
      <p className="settings-muted">{households.length > 1 ? "Açtığın ev, bu tarayıcıda sonraki girişlerinde de karşına gelir." : "Birden fazla evin olabilir. Ev koduyla katıl veya yeni bir ev kur."}</p>
      {(households.length > 1 || (!session && households.length > 0)) && <ul className="settings-member-list">{households.map((item) => (
        <li key={item.householdId}>
          <span className="settings-member-avatar" aria-hidden="true"><Home size={18} /></span>
          <div><strong>{item.householdName}</strong><span>{item.role === "owner" ? "Ev sahibi" : "Ev üyesi"}</span></div>
          <div className="settings-member-actions">{item.householdId === session?.householdId
            ? <span className="settings-household-current"><Check size={16} aria-hidden="true" />Şu an açık</span>
            : <Link className="settings-button" href={`/dashboard?household=${encodeURIComponent(item.householdId)}`} aria-label={`Bu evi aç: ${item.householdName}`}>Bu evi aç<ArrowRight size={16} aria-hidden="true" /></Link>}</div>
        </li>
      ))}</ul>}
      {householdsError !== undefined && <div className="settings-error" role="alert"><div>Evlerinin listesi yüklenemedi.</div><button className="settings-button" type="button" onClick={() => void household.retry()}><RefreshCw size={16} aria-hidden="true" />Tekrar dene</button></div>}
      <div className="settings-household-links">
        <Link className="settings-button" href="/start?mode=join">Ev koduyla katıl</Link>
        <Link className="settings-button" href="/start?mode=create">Yeni ev kur</Link>
      </div>
    </section>
  );
}
