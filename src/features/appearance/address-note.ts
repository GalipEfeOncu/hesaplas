import { isIos } from "../../lib/platform";

const SEEN_KEY = "hesaplas-address-note-seen";
/** The app moved to a new address in the first days of 2027. Home screen icons added before that still open the old one. */
const NEW_ADDRESS_FROM = Date.parse("2027-01-04T00:00:00+03:00");

export type AddressNote = "ios" | "android";

/**
 * Which steps to show someone who may have installed the app from the old address, or null when there is nothing to say.
 * A redirected icon can open in a tab or still count as installed, so that is not checked.
 */
export function addressNote(accountCreatedAt: string | null): AddressNote | null {
  if (!accountCreatedAt || !(Date.parse(accountCreatedAt) < NEW_ADDRESS_FROM)) return null;
  const phone = isIos() ? "ios" : /Android/.test(navigator.userAgent) ? "android" : null;
  try {
    return window.localStorage.getItem(SEEN_KEY) ? null : phone;
  } catch { return null; /* The answer could not be remembered, so it would come back on every visit. */ }
}

export function dismissAddressNote() {
  try { window.localStorage.setItem(SEEN_KEY, "1"); } catch { /* Browser storage can be unavailable. */ }
}
