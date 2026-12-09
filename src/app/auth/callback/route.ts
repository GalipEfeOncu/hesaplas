import { NextResponse } from "next/server";
import { createClient, hasSupabaseConfiguration } from "@/lib/supabase/server";
import { safeNextUrl } from "@/features/auth/safe-next-url";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const destination = safeNextUrl(requestUrl.searchParams.get("next"), requestUrl.origin);
  const failureDestination = new URL("/start?auth=failed", requestUrl.origin);
  const mode = destination.searchParams.get("mode");
  if (destination.pathname === "/start" && (mode === "create" || mode === "join")) {
    failureDestination.searchParams.set("mode", mode);
  }

  if (!hasSupabaseConfiguration() || !code) {
    return NextResponse.redirect(failureDestination);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(failureDestination);

  return NextResponse.redirect(destination);
}
