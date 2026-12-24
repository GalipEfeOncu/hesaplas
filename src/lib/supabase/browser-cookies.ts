import { parseCookieHeader, serializeCookieHeader, stringFromBase64URL, type CookieMethodsBrowser } from "@supabase/ssr";
import { SUPABASE_COOKIE_OPTIONS } from "./cookie-options";

type StoredCookie = { name: string; value: string };

const BASE64_PREFIX = "base64-";

function isSession(value: string) {
  try {
    const session = JSON.parse(value.startsWith(BASE64_PREFIX)
      ? stringFromBase64URL(value.slice(BASE64_PREFIX.length))
      : value);
    return Boolean(session?.access_token && session.refresh_token && "expires_at" in session);
  } catch {
    return false;
  }
}

// Mirrors how @supabase/ssr reads a session: the unsuffixed cookie wins, otherwise
// chunks are joined from .0 up to the first gap. Returns only the cookies it would use.
function completeSession(sessionKey: string, cookies: StoredCookie[]): StoredCookie[] | null {
  const values = new Map(cookies.map(({ name, value }) => [name, value]));
  const parts: StoredCookie[] = [];
  const whole = values.get(sessionKey);
  if (whole) {
    parts.push({ name: sessionKey, value: whole });
  } else {
    for (let index = 0; ; index += 1) {
      const name = `${sessionKey}.${index}`;
      const value = values.get(name);
      if (!value) break;
      parts.push({ name, value });
    }
  }
  return isSession(parts.map(({ value }) => value).join("")) ? parts : null;
}

// Keep SSR cookies as the primary store. The backup lets a returning browser
// recover if its cookies were lost or damaged; Supabase still validates/refreshes it.
export function createPersistentBrowserCookies(url: string): CookieMethodsBrowser {
  const sessionKey = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  const backupKey = `ev-hesap-auth-v1:${sessionKey}`;
  const isSessionCookie = ({ name }: { name: string }) => name === sessionKey ||
    (name.startsWith(`${sessionKey}.`) && /^\d+$/.test(name.slice(sessionKey.length + 1)));

  function readBackup() {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(backupKey) ?? "null");
      if (!Array.isArray(saved) || !saved.every((cookie) =>
        typeof cookie?.name === "string" && typeof cookie.value === "string",
      )) return null;
      return completeSession(sessionKey, saved);
    } catch {
      return null;
    }
  }

  function writeBackup(session: StoredCookie[] | null) {
    try {
      if (session) window.localStorage.setItem(backupKey, JSON.stringify(session));
      else window.localStorage.removeItem(backupKey);
    } catch {
      // Cookie persistence continues when localStorage is unavailable.
    }
  }

  return {
    getAll() {
      const cookies = parseCookieHeader(document.cookie);
      const current = completeSession(sessionKey, cookies);
      if (current) {
        // Includes tokens refreshed by the server since the previous visit.
        writeBackup(current);
        return cookies;
      }

      const saved = readBackup();
      if (!saved) return cookies;

      // Leftover parts would be joined to the restored ones and corrupt them again.
      const restored = new Set(saved.map(({ name }) => name));
      for (const { name } of cookies.filter(isSessionCookie)) {
        if (!restored.has(name)) {
          document.cookie = serializeCookieHeader(name, "", { ...SUPABASE_COOKIE_OPTIONS, maxAge: 0 });
        }
      }
      for (const { name, value } of saved) {
        document.cookie = serializeCookieHeader(name, value, SUPABASE_COOKIE_OPTIONS);
      }
      return [...cookies.filter((cookie) => !isSessionCookie(cookie)), ...saved];
    },
    setAll(cookiesToSet) {
      // Supabase writes a session as a whole, so a change without any value is a sign-out.
      // Other auth cookies (PKCE verifiers) share this path and must leave the backup alone.
      // The backup goes first: another tab must not restore the previous session midway.
      const changes = cookiesToSet.filter(isSessionCookie);
      if (changes.length) {
        writeBackup(completeSession(sessionKey, changes.filter(({ options }) => options.maxAge !== 0)));
      }
      for (const { name, value, options } of cookiesToSet) {
        document.cookie = serializeCookieHeader(name, value, options);
      }
    },
  };
}
