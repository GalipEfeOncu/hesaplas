import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAccountSnapshot, isSignedOutError } from "./client";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient }));

const user = {
  id: "user-1",
  aud: "authenticated",
  created_at: "2026-01-01",
  email: "ece@example.test",
  app_metadata: { providers: ["google"] },
  user_metadata: { full_name: " Ece " },
};

function useSupabase(fetch: () => Promise<Response>, signedIn = true) {
  const session = {
    access_token: "header.payload.signature",
    refresh_token: "refresh",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
  createClient.mockReturnValue(createSupabaseClient("https://project.supabase.co", "test-key", {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: "session",
      storage: { getItem: (key) => signedIn && key === "session" ? JSON.stringify(session) : null, setItem() {}, removeItem() {} },
    },
    global: { fetch },
  }));
}

describe("getAccountSnapshot", () => {
  beforeEach(() => createClient.mockReset());

  it("returns the verified account", async () => {
    useSupabase(async () => Response.json(user));
    expect(await getAccountSnapshot()).toMatchObject({ hasGoogleIdentity: true, displayName: "Ece" });
  });

  it("reports a visitor without a session as signed out, without any request", async () => {
    const fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    useSupabase(fetch, false);
    expect(await getAccountSnapshot()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [401, "bad_jwt"],
    [403, "session_not_found"],
    [403, "user_not_found"],
  ])("treats a rejected session (%i %s) as signed out", async (status, code) => {
    useSupabase(async () => Response.json({ code, message: "rejected" }, { status }));
    expect(await getAccountSnapshot()).toBeNull();
  });

  it("rejects when the connection drops, so the caller can offer a retry", async () => {
    useSupabase(async () => { throw new TypeError("Failed to fetch"); });
    const failure = await getAccountSnapshot().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(isSignedOutError(failure)).toBe(false);
  });

  it.each([429, 500, 503])("rejects on a temporary %i response", async (status) => {
    useSupabase(async () => Response.json({ code: "temporary", message: "Try later" }, { status }));
    await expect(getAccountSnapshot()).rejects.toThrow("Try later");
  });
});
