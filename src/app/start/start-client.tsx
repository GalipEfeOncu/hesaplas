"use client";

import {
  ArrowLeft,
  ArrowRight,
  Home,
  KeyRound,
  LockKeyhole,
  Users,
} from "lucide-react";
import Link from "next/link";
import BrandLink from "../_components/brand-logo";
import SettingsLink from "@/features/appearance/settings-link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { beginGoogleSignIn, getAccountSnapshot } from "@/features/auth/client";
import GoogleMark from "@/features/auth/google-mark";
import { createRemoteHousehold } from "@/features/household/data-service";
import { householdErrorMessage } from "@/features/household/errors";
import { forgetInviteCode, parseInviteCode, receiveInviteCode } from "@/features/household/invite-link";
import { acceptHouseholdInvite } from "@/features/household/invite-service";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { saveLocalSession, type LocalSession } from "@/features/household/local-store";
import { invalidateLatestHousehold } from "@/features/household/use-household-data";
import { describeSetupError, type SetupField } from "./setup-error";

type Mode = "create" | "join";
type AuthState = "checking" | "unavailable" | "signed-out" | "anonymous" | "unlinked" | "account";

function hasValidNameLength(name: string) {
  const { length } = name.trim();
  return length >= 2 && length <= 80;
}

const dashboardHref = (session: LocalSession) => `/dashboard?household=${encodeURIComponent(session.householdId)}`;

export default function StartPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const supabaseConfigured = isSupabaseConfigured();
  const authFailed = searchParams.get("auth") === "failed";
  const requestedMode = searchParams.get("mode");
  const [mode, setMode] = useState<Mode>(requestedMode === "join" ? "join" : "create");
  const [householdName, setHouseholdName] = useState("");
  const [memberName, setMemberName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<SetupField | null>(null);
  const [authState, setAuthState] = useState<AuthState>(supabaseConfigured ? "checking" : "unavailable");
  const [authBusy, setAuthBusy] = useState(false);
  const [codeFromLink, setCodeFromLink] = useState(false);
  const [existingSession, setExistingSession] = useState<LocalSession | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const existingTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (existingSession) existingTitle.current?.focus();
  }, [existingSession]);

  useEffect(() => {
    function receive() {
      const code = receiveInviteCode();
      if (!code) return;
      setMode("join");
      setInviteCode(code);
      setCodeFromLink(true);
      setError("");
      setInvalidField(null);
      setExistingSession(null);
    }
    receive();
    // Opening another invite link in this tab only changes the part after `#`.
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;

    let active = true;
    void getAccountSnapshot().then((account) => {
      if (!active) return;
      setAuthState(!account ? "signed-out" : account.hasGoogleIdentity ? "account" : account.isAnonymous ? "anonymous" : "unlinked");
      if (account?.displayName) setMemberName((current) => current || account.displayName);
    }).catch(() => {
      if (active) setError("Oturum kontrol edilemedi. Bağlantını kontrol edip yeniden dene.");
    });

    return () => { active = false; };
  }, [supabaseConfigured]);

  function switchMode(nextMode: Mode) {
    if (nextMode === mode) return;
    forgetInviteCode();
    setMode(nextMode);
    setInviteCode("");
    setCodeFromLink(false);
    setError("");
    setInvalidField(null);
    router.replace(`/start?mode=${nextMode}`, { scroll: false });
  }

  async function continueWithGoogle() {
    setError("");
    setAuthBusy(true);
    try {
      const linkCurrentAccount = authState === "anonymous" || authState === "unlinked";
      const nextPath = linkCurrentAccount && !inviteCode ? "/" : `/start?mode=${mode}`;
      await beginGoogleSignIn(nextPath, linkCurrentAccount);
    } catch (signInFailure) {
      setError(householdErrorMessage(signInFailure, "Google girişi başlatılamadı. Yeniden dene."));
      setAuthBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setInvalidField(null);

    function showFieldError(field: SetupField, message: string) {
      setInvalidField(field);
      setError(message);
      document.getElementById(`setup-${field}`)?.focus();
    }

    if (authState !== "account") {
      setError("Ev oluşturmak veya katılmak için önce Google hesabıyla giriş yap.");
      return;
    }

    if (mode === "create" && !hasValidNameLength(householdName)) {
      showFieldError("household", "Ev adı 2 ile 80 karakter arasında olmalı.");
      return;
    }

    const code = mode === "join" ? parseInviteCode(inviteCode) : null;
    if (mode === "join" && !code) {
      showFieldError("code", "EV-XXXXXXXX biçiminde bir davet kodu gir.");
      return;
    }

    if (!hasValidNameLength(memberName)) {
      showFieldError("member", "Görünen adın 2 ile 80 karakter arasında olmalı.");
      return;
    }

    setSubmitting(true);
    try {
      const { session, alreadyMember } = code
        ? await acceptHouseholdInvite(code, memberName.trim())
        : { session: await createRemoteHousehold(householdName.trim(), memberName.trim()), alreadyMember: false };

      forgetInviteCode();
      saveLocalSession(session);
      invalidateLatestHousehold();
      if (alreadyMember) setExistingSession(session);
      else router.replace(dashboardHref(session));
    } catch (submissionError) {
      const { message, field, signedOut } = describeSetupError(submissionError);
      if (field) showFieldError(field, message);
      else setError(message);
      if (signedOut) setAuthState("signed-out");
    } finally {
      setSubmitting(false);
    }
  }

  function errorProps(field: SetupField, hint?: string) {
    return {
      id: `setup-${field}`,
      "aria-invalid": invalidField === field || undefined,
      "aria-describedby": [hint, invalidField === field ? "setup-error" : null].filter(Boolean).join(" ") || undefined,
    };
  }

  const home = authState === "account" ? { href: "/homes", label: "Evlerim" } : { href: "/", label: "Ana sayfa" };
  const linkingAccount = authState === "anonymous" || authState === "unlinked";
  const authError = error || (authFailed ? "Google girişi tamamlanmadı. Yeniden deneyebilirsin." : "");

  return (
    <main className="onboarding-shell">
      <header className="public-header onboarding-header">
        <BrandLink href={home.href} label={home.label} />
        <div className="header-tools">
          <SettingsLink />
          <Link className="header-back" href={home.href}><ArrowLeft aria-hidden="true" size={16} /> {home.label}</Link>
        </div>
      </header>

      <section className="onboarding-layout" aria-label="Ev hesabı kurulumu">
        <div className="onboarding-intro">
          <h1>Önce aynı evde buluşun.</h1>
          <p className="onboarding-lede">Ev arkadaşlarınla açık giderleri ve kişi paylarını tek yerde takip et.</p>
        </div>

        <section className="onboarding-panel" aria-label="Ev oluştur veya katıl">
          {!existingSession ? (
            <>
              <div className="mode-switch" role="group" aria-label="Ev işlemi">
                <button aria-pressed={mode === "create"} className={mode === "create" ? "active" : ""} disabled={submitting || authBusy || authState === "checking"} onClick={() => switchMode("create")} type="button">Yeni ev oluştur</button>
                <button aria-pressed={mode === "join"} className={mode === "join" ? "active" : ""} disabled={submitting || authBusy || authState === "checking"} onClick={() => switchMode("join")} type="button">Davet koduyla katıl</button>
              </div>
              {authState === "checking" ? (
                error ? (
                  <div>
                    <p className="form-error" id="setup-check-error" role="alert">{error}</p>
                    <button aria-describedby="setup-check-error" className="secondary-action" onClick={() => window.location.reload()} type="button">Yeniden dene</button>
                  </div>
                ) : <p className="form-footnote" role="status">Hesap kontrol ediliyor…</p>
              ) : authState !== "account" ? (
                <div className="google-sign-in">
                  <div className="form-heading">
                    <span className="form-heading__icon" aria-hidden="true"><LockKeyhole size={20} /></span>
                    <h2>{linkingAccount ? "Mevcut evini koru." : "Google hesabınla devam et."}</h2>
                  </div>
                  {linkingAccount ? (
                    <p className="google-sign-in__copy">Bu cihazdaki mevcut ev üyeliğini ve kayıtlarını korumak için Google hesabını aynı oturuma bağla.</p>
                  ) : authState === "unavailable" ? (
                    <p className="google-sign-in__copy">Google girişi şu anda kullanılamıyor. Daha sonra yeniden deneyebilirsin.</p>
                  ) : !inviteCode && (
                    <p className="google-sign-in__copy">{mode === "create" ? "Girişten sonra evinin adını belirleyip ev arkadaşlarını davet edebilirsin." : "Davet kodunu girişten sonra yazabilirsin."}</p>
                  )}
                  {inviteCode && <p className="google-sign-in__copy">Davet kodun <strong translate="no">{inviteCode}</strong> hazır. Girişten sonra adını onaylayıp eve katılabilirsin.</p>}
                  {authError && <p className="form-error" id="setup-auth-error" role="alert">{authError}</p>}
                  <button aria-describedby={authError ? "setup-auth-error" : undefined} className="secondary-action google-action" disabled={authBusy || authState === "unavailable"} onClick={() => void continueWithGoogle()} type="button">
                    <GoogleMark />
                    {authBusy ? "Google açılıyor…" : linkingAccount ? "Google hesabını bağla" : "Google ile devam et"}
                  </button>
                  <p className="form-footnote"><span>Google’dan adını, e-posta adresini ve temel profil bilgilerini alırız. <Link className="underline underline-offset-4" href="/gizlilik">Hangi bilgileri neden sakladığımız</Link></span></p>
                </div>
              ) : (
                <>
                  <div className="form-heading">
                    <span className="form-heading__icon" aria-hidden="true">{mode === "create" ? <Home size={20} /> : <KeyRound size={20} />}</span>
                    <h2 id="setup-title">{mode === "create" ? "Yeni bir ev hesabı aç." : "Arkadaşının evine katıl."}</h2>
                  </div>

                  <div className="setup-panel">
                    <form aria-labelledby="setup-title" onSubmit={handleSubmit} noValidate>
                      {mode === "create" ? (
                        <div className="field-label">
                          <label htmlFor="setup-household">Ev adı</label>
                          <input {...errorProps("household")} autoComplete="organization" onChange={(event) => setHouseholdName(event.target.value)} placeholder="Örn. Çamlık Ev" required value={householdName} />
                        </div>
                      ) : (
                        <div className="field-label">
                          <label htmlFor="setup-code">Davet kodu</label>
                          <input {...errorProps("code", "setup-code-hint")} autoCapitalize="characters" autoComplete="off" maxLength={11} onChange={(event) => { setInviteCode(event.target.value.toUpperCase()); setCodeFromLink(false); }} placeholder="EV-7K4P2M9Q" required spellCheck={false} value={inviteCode} />
                          <small id="setup-code-hint">{codeFromLink ? "Kod, açtığın davet linkinden geldi." : "Ev sahibinin gönderdiği EV-XXXXXXXX kodunu gir."}</small>
                        </div>
                      )}
                      <div className="field-label">
                        <label htmlFor="setup-member">Görünen adın</label>
                        <input {...errorProps("member", "setup-member-hint")} autoComplete="name" onChange={(event) => setMemberName(event.target.value)} placeholder="Örn. Ece" required value={memberName} />
                        <small id="setup-member-hint">Ev arkadaşların harcama kayıtlarında bu adı görür.</small>
                      </div>

                      {error && <p className="form-error" id="setup-error" role="alert">{error}</p>}
                      <button className="primary-action form-submit" disabled={submitting} type="submit">
                        {submitting ? "Hazırlanıyor…" : mode === "create" ? "Evi oluştur" : "Eve katıl"}
                        <ArrowRight aria-hidden="true" size={17} />
                      </button>
                    </form>
                    <p className="form-footnote"><ArrowRight aria-hidden="true" size={14} /> Giriş tamamlandı. Ev hesabına geçip açık giderleri inceleyebilirsin.</p>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="form-heading">
                <span className="form-heading__icon" aria-hidden="true"><Home size={20} /></span>
                <h2 ref={existingTitle} tabIndex={-1}>Zaten bu evdesin.</h2>
              </div>
              <p className="google-sign-in__copy"><strong>{existingSession.householdName}</strong> evinde <strong>{existingSession.memberName}</strong> adıyla kayıtlısın. Adın değişmedi.</p>
              <Link className="primary-action form-submit" href={dashboardHref(existingSession)}>Evi aç <ArrowRight aria-hidden="true" size={17} /></Link>
            </>
          )}
        </section>
        <ul className="onboarding-points">
          <li><KeyRound aria-hidden="true" size={18} /><span><strong>Davet</strong><small>Ev sahibinin gönderdiği linki aç veya davet kodunu gir.</small></span></li>
          <li><Users aria-hidden="true" size={18} /><span><strong>Kişi ve pay</strong><small>Gideri kimin ödediğini ve kimin ne kadar pay aldığını kaydet.</small></span></li>
        </ul>
      </section>
    </main>
  );
}
