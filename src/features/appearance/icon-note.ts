import { isInstalled, isIos } from "../../lib/platform";

const SEEN_KEY = "hesaplas-icon-note-seen";
/** The logo changed on 8 December 2026. A phone keeps the icon it was installed with, and the app cannot see which one that is. */
const NEW_LOGO_FROM = Date.parse("2026-12-09T00:00:00+03:00");

export type IconNote = "ios" | "android";

/** Which steps to show someone who may still have the old icon, or null when there is nothing to say. */
export function iconNote(accountCreatedAt: string | null): IconNote | null {
  if (!accountCreatedAt || !(Date.parse(accountCreatedAt) < NEW_LOGO_FROM) || !isInstalled()) return null;
  const phone = isIos() ? "ios" : /Android/.test(navigator.userAgent) ? "android" : null;
  try {
    return window.localStorage.getItem(SEEN_KEY) ? null : phone;
  } catch { return null; /* The answer could not be remembered, so it would come back on every visit. */ }
}

export function dismissIconNote() {
  try { window.localStorage.setItem(SEEN_KEY, "1"); } catch { /* Browser storage can be unavailable. */ }
}
