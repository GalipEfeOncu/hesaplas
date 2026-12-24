import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserClient, createChunks, parseCookieHeader, stringToBase64URL } from "@supabase/ssr";
import { createPersistentBrowserCookies } from "./browser-cookies";

const url = "https://project.supabase.co";
const sessionKey = "sb-project-auth-token";
const backupKey = `ev-hesap-auth-v1:${sessionKey}`;
let cookies: Map<string, string>;
let local: Map<string, string>;

beforeEach(() => {
  cookies = new Map();
  local = new Map();
  const document = {
    get cookie() { return Array.from(cookies, ([name, value]) => `${name}=${encodeURIComponent(value)}`).join("; "); },
    set cookie(header: string) {
      const { name, value } = parseCookieHeader(header.split(";")[0])[0];
      if (/Max-Age=0/i.test(header)) cookies.delete(name);
      else cookies.set(name, value);
    },
  };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", {
    document,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    localStorage: {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

type Session = ReturnType<typeof createSession>;

function createSession({ expiresAt = Math.floor(Date.now() / 1000) + 3600, refreshToken = "refresh-old", padding = 0 } = {}) {
  return {
    access_token: `eyJhbGciOiJIUzI1NiJ9.${stringToBase64URL(JSON.stringify({ exp: expiresAt, sub: "user-1" }))}.signature`,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    expires_in: 3600,
    token_type: "bearer",
    user: { id: "user-1", app_metadata: {}, user_metadata: { bio: "ş".repeat(padding) }, aud: "authenticated", created_at: "2026-01-01" },
  };
}

/** Encodes and splits a session exactly like @supabase/ssr does. */
function toCookies(session: Session) {
  return createChunks(sessionKey, `base64-${stringToBase64URL(JSON.stringify(session))}`);
}

function putCookies(session: Session) {
  const parts = toCookies(session);
  parts.forEach(({ name, value }) => cookies.set(name, value));
  return parts;
}

function seedSession(expiresAt?: number) {
  const session = createSession({ expiresAt });
  putCookies(session);
  createPersistentBrowserCookies(url).getAll!();
  return session;
}

/** Leaves a healthy three-part session in both the cookies and the backup. */
function seedChunkedSession(refreshToken = "refresh-old") {
  const session = createSession({ padding: 3000, refreshToken });
  const parts = putCookies(session);
  expect(parts).toHaveLength(3);
  createPersistentBrowserCookies(url).getAll!();
  return { session, parts };
}

function createClient(fetch = vi.fn(async () => Response.json({}))) {
  return createBrowserClient(url, "test-key", {
    isSingleton: false,
    cookies: createPersistentBrowserCookies(url),
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch },
  });
}

const cookieEntries = () => Array.from(cookies, ([name, value]) => ({ name, value }));
const savedBackup = () => JSON.parse(local.get(backupKey) ?? "null");

describe("persistent browser auth cookies", () => {
  it("restores all chunks after cookies disappear on a subsequent app launch", () => {
    const { parts } = seedChunkedSession();
    cookies.set(`${sessionKey}-code-verifier`, "private-pkce");
    createPersistentBrowserCookies(url).getAll!();
    cookies.clear();
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual(parts);
    expect(cookieEntries()).toEqual(parts);
    expect(local.get(backupKey)).not.toContain("private-pkce");
  });

  it("replaces the backup with server-refreshed cookies without mixing old chunks", () => {
    seedChunkedSession();
    cookies.clear();
    const fresh = putCookies(createSession({ refreshToken: "refresh-new" }));
    createPersistentBrowserCookies(url).getAll!();
    expect(savedBackup()).toEqual(fresh);
    cookies.clear();
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual(fresh);
  });

  it("never lets an older backup replace a newer readable session", async () => {
    const { parts: old } = seedChunkedSession();
    cookies.clear();
    const { parts: fresh } = seedChunkedSession("refresh-new");
    local.set(backupKey, JSON.stringify(old));
    expect((await createClient().auth.getSession()).data.session?.refresh_token).toBe("refresh-new");
    expect(cookieEntries()).toEqual(fresh);
    expect(savedBackup()).toEqual(fresh);
  });

  it.each([
    ["the first part is missing", () => cookies.delete(`${sessionKey}.0`)],
    ["a middle part is missing", () => cookies.delete(`${sessionKey}.1`)],
    ["the last part is missing", () => cookies.delete(`${sessionKey}.2`)],
    ["one part is empty", () => cookies.set(`${sessionKey}.1`, "")],
    ["one part belongs to another session", () => cookies.set(`${sessionKey}.1`, "a".repeat(3180))],
    ["a stale extra part is left behind", () => cookies.set(`${sessionKey}.3`, "c3RhbGU")],
    ["an unreadable unsuffixed cookie hides the parts", () => cookies.set(sessionKey, "base64-broken")],
  ])("recovers the session from the backup when %s", async (_, damage) => {
    const { session, parts } = seedChunkedSession();
    damage();
    const { data, error } = await createClient().auth.getSession();
    expect(error).toBeNull();
    expect(data.session?.refresh_token).toBe(session.refresh_token);
    expect(savedBackup()).toEqual(parts);
    expect(cookieEntries().sort((a, b) => a.name.localeCompare(b.name))).toEqual(parts);
  });

  it("does not back up damaged cookies when there is nothing to restore", () => {
    const [first] = toCookies(createSession({ padding: 3000 }));
    cookies.set(first.name, first.value);
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual([first]);
    expect(local.has(backupKey)).toBe(false);
  });

  it("keeps the backup when only a PKCE cookie changes", () => {
    const { parts } = seedChunkedSession();
    cookies.clear();
    createPersistentBrowserCookies(url).setAll!([
      { name: `${sessionKey}-code-verifier`, value: "private-pkce", options: { path: "/" } },
    ], {});
    expect(savedBackup()).toEqual(parts);
  });

  it("does not bring back a signed-out user, even when the cookies were damaged", async () => {
    seedChunkedSession();
    cookies.delete(`${sessionKey}.1`);
    await createClient().auth.signOut({ scope: "local" });
    expect(local.has(backupKey)).toBe(false);
    expect(cookies.size).toBe(0);
    expect((await createClient().auth.getSession()).data.session).toBeNull();
  });

  it("lets the real Supabase client validate a recovered session and clears it on sign-out", async () => {
    const session = seedSession();
    cookies.clear();
    const fetch = vi.fn(async () => Response.json(session.user));
    const client = createClient(fetch);
    expect((await client.auth.getUser()).data.user?.id).toBe("user-1");
    expect(fetch).toHaveBeenCalled();
    await client.auth.signOut({ scope: "local" });
    expect(local.has(backupKey)).toBe(false);
    cookies.clear();
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual([]);
  });

  it("refreshes an expired recovered session and stores the rotated tokens", async () => {
    const expired = seedSession(Math.floor(Date.now() / 1000) - 3600);
    cookies.clear();
    const fresh = { ...expired, refresh_token: "refresh-new", expires_in: 3600 };
    const fetch = vi.fn(async () => Response.json(fresh));
    const client = createClient(fetch);
    const { data, error } = await client.auth.getSession();
    expect(error).toBeNull();
    expect(data.session?.refresh_token).toBe("refresh-new");
    expect(fetch.mock.calls.length).toBeGreaterThan(0);
    expect(savedBackup()).toEqual(cookieEntries());
    await client.auth.signOut({ scope: "local" });
  });

  it("ignores malformed or foreign-project backups and tolerates blocked storage", () => {
    local.set(backupKey, JSON.stringify([{ name: "sb-other-auth-token", value: "foreign" }]));
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual([]);
    local.set(backupKey, JSON.stringify(toCookies(createSession({ padding: 3000 })).slice(0, 2)));
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual([]);
    local.set(backupKey, "invalid-json");
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual([]);
    window.localStorage.getItem = () => { throw new Error("blocked"); };
    expect(createPersistentBrowserCookies(url).getAll!()).toEqual([]);
  });

  it("discards a recovered session when Supabase rejects its refresh token", async () => {
    seedSession(Math.floor(Date.now() / 1000) - 3600);
    cookies.clear();
    const fetch = vi.fn(async () => Response.json(
      { code: "refresh_token_not_found", message: "Invalid Refresh Token" }, { status: 400 },
    ));
    const client = createClient(fetch);
    expect((await client.auth.getSession()).data.session).toBeNull();
    expect(local.has(backupKey)).toBe(false);
    expect(cookies.size).toBe(0);
  });
});
