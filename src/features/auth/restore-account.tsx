"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getAccountSnapshot } from "./client";
import { isSupabaseConfigured } from "@/lib/supabase/client";

// Visitors without a saved session resolve almost at once, so they never see the notice.
const SLOW_CHECK_MS = 1200;

export default function RestoreAccount() {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "slow" | "failed">("idle");

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const slowCheck = window.setTimeout(() => setStatus("slow"), SLOW_CHECK_MS);
    void getAccountSnapshot().then((account) => {
      if (!active) return;
      if (account) router.replace("/dashboard");
      else setStatus("idle");
    }).catch(() => {
      if (active) setStatus("failed");
    }).finally(() => window.clearTimeout(slowCheck));
    return () => {
      active = false;
      window.clearTimeout(slowCheck);
    };
  }, [router]);

  useEffect(() => {
    if (status !== "failed") return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [status]);

  if (status === "idle") return null;

  return (
    <div className="px-[clamp(20px,5vw,64px)]">
      <div className="account-upgrade">
        {status === "slow" ? <p role="status">Hesabın kontrol ediliyor…</p> : (
          <>
            <p role="alert">Hesabın kontrol edilemedi. Oturumun kayıtlı, bağlantını kontrol edip yeniden dene.</p>
            <button className="secondary-action" onClick={retry} type="button">Yeniden dene</button>
          </>
        )}
      </div>
    </div>
  );
}

function retry() {
  // Supabase repeats a failed refresh result for a minute, so only a fresh page really tries again.
  window.location.reload();
}
