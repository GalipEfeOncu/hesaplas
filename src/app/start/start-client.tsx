"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clipboard,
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
import { createRemoteHousehold, joinRemoteHousehold } from "@/features/household/data-service";
import { householdErrorMessage } from "@/features/household/errors";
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

export default function StartPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const supabaseConfigured = isSupabaseConfigured();
  const authFailed = searchParams.get("auth") === "failed";
  const requestedMode = searchParams.get("mode");
  const [mode, setMode] = useState<Mode>(requestedMode === "join" ? "join" : "create");
  const [householdName, setHouseholdName] = useState("");
  const [memberName, setMemberName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<SetupField | null>(null);
  const [authState, setAuthState] = useState<AuthState>(supabaseConfigured ? "checking" : "unavailable");
  const [authBusy, setAuthBusy] = useState(false);
  const [session, setSession] = useState<LocalSession | null>(null);
  const [copyStatus, setCopyStatus] = useState<"copied" | "manual" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const successTitle = useRef<HTMLHeadingElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (session) successTitle.current?.focus();
  }, [session]);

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
    setMode(nextMode);
    setError("");
    setInvalidField(null);
    setSession(null);
    router.replace(`/start?mode=${nextMode}`, { scroll: false });
  }

  async function continueWithGoogle() {
    setError("");
    setAuthBusy(true);
    try {
      const linkCurrentAccount = authState === "anonymous" || authState === "unlinked";
      const nextPath = linkCurrentAccount ? "/" : `/start?mode=${mode}`;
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

    if (mode === "join" && !/^EV-[A-Z0-9]{8}$/.test(joinCode.trim().toUpperCase())) {
      showFieldError("code", "EV-XXXXXXXX biçiminde bir ev kodu gir.");
      return;
    }

    if (!hasValidNameLength(memberName)) {
      showFieldError("member", "Görünen adın 2 ile 80 karakter arasında olmalı.");
      return;
    }

    setSubmitting(true);
    try {
      const nextSession = mode === "create"
        ? await createRemoteHousehold(householdName.trim(), memberName.trim())
        : await joinRemoteHousehold(joinCode.trim().toUpperCase(), memberName.trim());

      saveLocalSession(nextSession);
      invalidateLatestHousehold();
      if (mode === "join") {
        router.replace(`/dashboard?household=${encodeURIComponent(nextSession.householdId)}`);
        return;
      }
      setCopyStatus(null);
      setSession(nextSession);
    } catch (submissionError) {
      const { message, field, signedOut } = describeSetupError(submissionError);
      if (field) showFieldError(field, message);
      else setError(message);
      if (signedOut) setAuthState("signed-out");
    } finally {
      setSubmitting(false);
    }
  }

  async function copyCode() {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.joinCode);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("manual");
      codeInput.current?.focus();
      codeInput.current?.select();
    }
  }

  function errorProps(field: SetupField, hint?: string) {
    return {
      id: `setup-${field}`,
      "aria-invalid": invalidField === field || undefined,
      "aria-describedby": [hint, invalidField === field ? "setup-error" : null].filter(Boolean).join(" ") || undefined,
    };
  }

  const linkingAccount = authState === "anonymous" || authState === "unlinked";
  const authError = error || (authFailed ? "Google girişi tamamlanmadı. Yeniden deneyebilirsin." : "");

  return (
    <main className="onboarding-shell">
      <header className="public-header onboarding-header">
        <BrandLink />
        <div className="header-tools">
          <SettingsLink />
          <Link className="header-back" href="/"><ArrowLeft aria-hidden="true" size={16} /> Ana sayfa</Link>
        </div>
      </header>

      <section className="onboarding-layout" aria-label="Ev hesabı kurulumu">
        <div className="onboarding-intro">
          <h1>Önce aynı evde buluşun.</h1>
          <p className="onboarding-lede">Ev arkadaşlarınla açık giderleri ve kişi paylarını tek yerde takip et.</p>
        </div>

        <section className="onboarding-panel" aria-label="Ev oluştur veya katıl">
          {!session ? (
            <>
              <div className="mode-switch" role="group" aria-label="Ev işlemi">
                <button aria-pressed={mode === "create"} className={mode === "create" ? "active" : ""} disabled={submitting || authBusy || authState === "checking"} onClick={() => switchMode("create")} type="button">Yeni ev oluştur</button>
                <button aria-pressed={mode === "join"} className={mode === "join" ? "active" : ""} disabled={submitting || authBusy || authState === "checking"} onClick={() => switchMode("join")} type="button">Ev koduyla katıl</button>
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
                  ) : (
                    <p className="google-sign-in__copy">{mode === "join" ? "Ev sahibinden aldığın kodu girişten sonra girebilirsin." : "Evinin adını girişten sonra belirleyip davet kodunu oluşturabilirsin."}</p>
                  )}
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
                          <label htmlFor="setup-code">Ev kodu</label>
                          <input {...errorProps("code", "setup-code-hint")} autoCapitalize="characters" autoComplete="off" maxLength={11} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="EV-7K4P2M9Q" required spellCheck={false} value={joinCode} />
                          <small id="setup-code-hint">Ev sahibinin paylaştığı EV-XXXXXXXX kodunu gir.</small>
                        </div>
                      )}
                      <div className="field-label">
                        <label htmlFor="setup-member">Görünen adın</label>
                        <input {...errorProps("member", "setup-member-hint")} autoComplete="name" onChange={(event) => setMemberName(event.target.value)} placeholder="Örn. Ece" required value={memberName} />
                        <small id="setup-member-hint">Ev arkadaşların harcama kayıtlarında bu adı görür.</small>
                      </div>

                      {error && <p className="form-error" id="setup-error" role="alert">{error}</p>}
                      <button className="primary-action form-submit" disabled={submitting} type="submit">
                        {submitting ? "Hazırlanıyor…" : mode === "create" ? "Ev kodumu oluştur" : "Eve katıl"}
                        <ArrowRight aria-hidden="true" size={17} />
                      </button>
                    </form>
                    <p className="form-footnote"><ArrowRight aria-hidden="true" size={14} /> Giriş tamamlandı. Ev hesabına geçip açık giderleri inceleyebilirsin.</p>
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="success-state">
              <span className="success-icon"><CheckCircle2 aria-hidden="true" size={24} /></span>
              <h2 ref={successTitle} tabIndex={-1}>{session.role === "owner" ? "Evin hazır." : "Eve katıldın."}</h2>
              <p className="success-copy">
                {session.role === "owner" ? "Bu kodu ev arkadaşlarınla paylaş:" : `${session.householdName} için oturumun hazır.`}
              </p>
              <div className="code-box">
                <input aria-label="Ev kodu" ref={codeInput} readOnly value={session.joinCode} />
                <button aria-label="Ev kodunu kopyala" onClick={copyCode} type="button">
                  {copyStatus === "copied" ? <Check aria-hidden="true" size={18} /> : <Clipboard aria-hidden="true" size={18} />}
                </button>
              </div>
              <p className="code-caption" role="status">{copyStatus === "copied" ? "Ev kodu kopyalandı." : copyStatus === "manual" ? "Kod seçildi. Cihazının kopyalama komutunu kullan." : ""}</p>
              <p className="code-caption">Bu evin açık harcamalarını ve bakiyelerini görmek için devam et.</p>
              <Link className="primary-action form-submit" href={`/dashboard?household=${encodeURIComponent(session.householdId)}`}>Ev hesabına dön <ArrowRight aria-hidden="true" size={17} /></Link>
              <button className="text-action" onClick={() => setSession(null)} type="button">Başka bir ev seç</button>
            </div>
          )}
        </section>
        <ul className="onboarding-points">
          <li><KeyRound aria-hidden="true" size={18} /><span><strong>Ev kodu</strong><small>Katılmak için ev sahibinin kodunu kullan.</small></span></li>
          <li><Users aria-hidden="true" size={18} /><span><strong>Kişi ve pay</strong><small>Gideri kimin ödediğini ve kimin ne kadar pay aldığını kaydet.</small></span></li>
        </ul>
      </section>
    </main>
  );
}
