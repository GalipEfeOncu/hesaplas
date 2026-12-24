const STORAGE_KEY = "hesaplas-invite-code";
const INVITE_CODE = /^EV-[A-Z0-9]{8}$/;

export function parseInviteCode(value: string) {
  const code = value.trim().toUpperCase();
  return INVITE_CODE.test(code) ? code : null;
}

/** Browsers never send the part after `#`, so the code stays out of server and analytics logs. */
export function inviteLink(code: string) {
  return `${window.location.origin}/start?mode=join#kod=${code}`;
}

export function forgetInviteCode() {
  try { window.sessionStorage.removeItem(STORAGE_KEY); } catch { /* Browser storage can be unavailable. */ }
}

/** Moves a code from the address bar into this tab's storage, where it survives the Google sign-in. */
export function receiveInviteCode() {
  const { hash, search } = window.location;
  const received = new URLSearchParams(hash.slice(1)).get("kod");
  try {
    if (received !== null) {
      window.history.replaceState(null, "", "/start?mode=join");
      const code = parseInviteCode(received);
      if (code) window.sessionStorage.setItem(STORAGE_KEY, code);
      else forgetInviteCode();
      return code;
    }
    if (new URLSearchParams(search).get("mode") === "join") return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return received === null ? null : parseInviteCode(received);
  }
  forgetInviteCode();
  return null;
}
