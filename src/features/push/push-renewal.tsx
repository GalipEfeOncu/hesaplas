"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { forgetPushDevice, pushConfigured, renewPush } from "./device";

/** Keeps this device's subscription with the account that is signed in. */
export function PushRenewal() {
  useEffect(() => {
    if (!pushConfigured) return;
    let renewedFor: string | null = null;
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        renewedFor = null;
        void forgetPushDevice();
      } else if (session && session.user.id !== renewedFor) {
        renewedFor = session.user.id;
        // Supabase holds its session lock during this callback, and the renewal needs the session.
        window.setTimeout(() => void renewPush().catch(() => undefined), 0);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  return null;
}
