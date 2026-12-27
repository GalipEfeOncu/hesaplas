import { createClient } from "@/lib/supabase/client";
import { isAuthApiError, isAuthSessionMissingError, type User } from "@supabase/supabase-js";

export type AccountSnapshot = {
  isAnonymous: boolean;
  hasGoogleIdentity: boolean;
  createdAt: string | null;
  email: string | null;
  displayName: string;
};

/** True when Supabase rejected the session itself. Network, server and rate-limit failures can still recover. */
export function isSignedOutError(error: unknown) {
  if (isAuthSessionMissingError(error)) return true;
  return isAuthApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

/** Resolves to null when signed out and rejects when the saved session could not be checked. */
export async function getAccountSnapshot(): Promise<AccountSnapshot | null> {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (isSignedOutError(error)) return null;
    throw error;
  }
  return data.user ? toAccountSnapshot(data.user) : null;
}

export function toAccountSnapshot(user: User): AccountSnapshot {
  const metadata = user.user_metadata;
  const displayName = [metadata.full_name, metadata.name, metadata.preferred_username]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() ?? "";
  const providers = user.app_metadata.providers;

  return {
    isAnonymous: user.is_anonymous === true,
    hasGoogleIdentity: Array.isArray(providers) && providers.includes("google"),
    createdAt: user.created_at ?? null,
    email: user.email ?? null,
    displayName,
  };
}

export async function beginGoogleSignIn(nextPath: string, linkCurrentAccount = false) {
  const supabase = createClient();
  const callback = new URL("/auth/callback", window.location.origin);
  callback.searchParams.set("next", nextPath);

  if (linkCurrentAccount) {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) {
      throw new Error("Ev oturumun sona ermiş. Eski ev hesabını korumak için Google hesabını aynı oturum açıkken bağla.");
    }

    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: { redirectTo: callback.toString() },
    });
    if (error) throw error;
    return;
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString() },
  });
  if (error) throw error;
}
