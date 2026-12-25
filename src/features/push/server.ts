import "server-only";
import { generateRequestDetails, setVapidDetails } from "web-push";
import { isPushEndpoint } from "./endpoint";
import type { PushMessage } from "./message";

export type PushDevice = { endpoint: string; p256dh: string; auth: string };

/** `device_gone` removes the device, `rejected` drops only this message, `retry` tries it again later. */
export type PushResult = { outcome: "sent" | "device_gone" | "rejected" } | { outcome: "retry"; status?: number; retryAfter?: number };

const ONE_DAY = 24 * 60 * 60;

/** Returns false without complete VAPID settings and throws if one of them is malformed. */
export function configurePush() {
  const { VAPID_SUBJECT: subject, NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (!subject || !publicKey || !privateKey) return false;
  setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export async function sendPush({ endpoint, p256dh, auth }: PushDevice, message: PushMessage): Promise<PushResult> {
  if (!isPushEndpoint(endpoint)) return { outcome: "device_gone" };

  let request: ReturnType<typeof generateRequestDetails>;
  try {
    request = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { TTL: ONE_DAY });
  } catch {
    return { outcome: "rejected" };
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) headers.set(name, String(value));
  headers.delete("Content-Length"); // fetch sets it

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST", headers, body: new Uint8Array(request.body!),
      // A redirect could lead anywhere. Its status is rejected below.
      redirect: "manual", signal: AbortSignal.timeout(10_000), cache: "no-store",
    });
  } catch {
    return { outcome: "retry" };
  }
  const { status } = response;
  if (response.ok) return { outcome: "sent" };
  if (status === 404 || status === 410) return { outcome: "device_gone" };
  // 401 and 403 mean that the VAPID settings need repair, so the message waits for that.
  if (status >= 500 || [401, 403, 408, 429].includes(status)) {
    return { outcome: "retry", status, retryAfter: Number(response.headers.get("retry-after")) || 0 };
  }
  return { outcome: "rejected" };
}
