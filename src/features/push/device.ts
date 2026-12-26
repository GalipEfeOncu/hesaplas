import { callRpc } from "@/features/household/membership-service";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
/** Set while this browser should receive notifications, so a lost subscription can be renewed. */
const ENABLED_KEY = "hesaplas-push-enabled";
/** The time from which the app may ask again, or "never" once someone turned notifications off here. */
const ASK_AFTER_KEY = "hesaplas-push-ask-after";
const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

/** Without the server keys nothing about notifications is shown. */
export const pushConfigured = Boolean(PUBLIC_KEY) && isSupabaseConfigured();

export type PushStatus = "on" | "off" | "blocked" | "unsupported" | "ios-browser";

export type PushPreferences = { household_activity: boolean; waiting: boolean; reminders: boolean };

/** What stands in the way in this browser, before anything is asked. */
function pushObstacle(): "blocked" | "unsupported" | "ios-browser" | null {
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
    // iPadOS introduces itself as a Mac.
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    return ios && !window.matchMedia("(display-mode: standalone)").matches ? "ios-browser" : "unsupported";
  }
  return Notification.permission === "denied" ? "blocked" : null;
}

function readEnabled() {
  try { return window.localStorage.getItem(ENABLED_KEY) !== null; } catch { return false; }
}

function writeEnabled(enabled: boolean) {
  try {
    if (enabled) window.localStorage.setItem(ENABLED_KEY, "1");
    else window.localStorage.removeItem(ENABLED_KEY);
  } catch { /* Browser storage can be unavailable. */ }
}

/** What the app can suggest when it opens: turning notifications on, or first adding the app to the home screen. */
export type PushQuestion = "enable" | "ios-browser";

export function pushQuestion(): PushQuestion | null {
  if (!pushConfigured) return null;
  const obstacle = pushObstacle();
  if (obstacle === "blocked" || obstacle === "unsupported") return null;
  if (!obstacle && Notification.permission === "granted" && readEnabled()) return null;
  try {
    const askAfter = window.localStorage.getItem(ASK_AFTER_KEY);
    if (askAfter === "never" || Number(askAfter) > Date.now()) return null;
  } catch { return null; /* The answer could not be remembered, so it would come back on every visit. */ }
  return obstacle ?? "enable";
}

function writeAskAfter(value: string) {
  try { window.localStorage.setItem(ASK_AFTER_KEY, value); } catch { /* Browser storage can be unavailable. */ }
}

export const postponePushQuestion = () => writeAskAfter(String(Date.now() + ASK_AGAIN_MS));

async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return await registration?.pushManager?.getSubscription() ?? null;
}

function usesCurrentKey(subscription: PushSubscription) {
  const key = subscription.options.applicationServerKey;
  if (!key) return true;
  return btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") === PUBLIC_KEY;
}

async function subscribe() {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  let subscription = await pushManager.getSubscription();
  if (subscription && !usesCurrentKey(subscription)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY });
  const { endpoint, keys } = subscription.toJSON();
  await callRpc<void>("save_push_subscription", { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth });
  writeEnabled(true);
}

/** Call from a click: this is the only place that asks for the permission. */
export async function enablePush(): Promise<PushStatus> {
  const obstacle = pushObstacle();
  if (obstacle) return obstacle;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  try {
    await subscribe();
  } catch (error) {
    await forgetPushDevice();
    throw error;
  }
  return "on";
}

/** Saves the device again when the app opens, for whichever account is signed in. Never asks for the permission. */
export async function renewPush(): Promise<PushStatus> {
  const obstacle = pushObstacle();
  if (obstacle) return obstacle;
  if (!readEnabled() || Notification.permission !== "granted") return "off";
  await subscribe();
  return "on";
}

/** Needs the session, so call it before signing out. A failure is harmless, because forgetPushDevice ends the address too. */
export async function removePushFromAccount() {
  try {
    const subscription = await currentSubscription();
    if (subscription) await callRpc<void>("delete_push_subscription", { p_endpoint: subscription.endpoint });
  } catch { /* The push service reports the ended address and the server removes it then. */ }
}

export async function forgetPushDevice() {
  writeEnabled(false);
  try { await (await currentSubscription())?.unsubscribe(); } catch { /* Nothing is left to end. */ }
}

export async function disablePush() {
  writeAskAfter("never");
  await removePushFromAccount();
  await forgetPushDevice();
}

export async function readPushPreferences(): Promise<PushPreferences> {
  const { data, error } = await createClient().from("push_preferences").select("household_activity, waiting, reminders").maybeSingle();
  if (error) throw error;
  return data ?? { household_activity: true, waiting: true, reminders: true };
}

export async function savePushPreference(change: Partial<PushPreferences>) {
  // The database fills in the account.
  const { error } = await createClient().from("push_preferences").upsert(change, { onConflict: "user_id" });
  if (error) throw error;
}

export const sendPaymentReminder = (householdId: string, memberId: string) =>
  callRpc<boolean>("send_payment_reminder", { p_household_id: householdId, p_member_id: memberId });
