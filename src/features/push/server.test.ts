import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurePush, sendPush } from "./server";

vi.mock("server-only", () => ({}));

const vapid = generateVAPIDKeys();
const message = { title: "Moda evi", body: "Ada dönemi kapattı. ğüşıöç", url: "/settle?household=1", tag: "period_closed:1" };
const post = vi.fn<typeof fetch>();

function createDevice() {
  const keys = createECDH("prime256v1");
  const auth = randomBytes(16);
  const publicKey = keys.generateKeys();
  return {
    keys, authSecret: auth, publicKey,
    device: { endpoint: "https://fcm.googleapis.com/fcm/send/device", p256dh: publicKey.toString("base64url"), auth: auth.toString("base64url") },
  };
}

/** What a browser does with the message, written from RFC 8291 and RFC 8188 instead of the sending library. */
function decrypt(body: Buffer, { keys, authSecret, publicKey }: ReturnType<typeof createDevice>) {
  const salt = body.subarray(0, 16);
  const senderKey = body.subarray(21, 21 + body[20]);
  const encrypted = body.subarray(21 + body[20]);
  const info = (name: string) => Buffer.from(`Content-Encoding: ${name}\0`);
  const secret = Buffer.from(hkdfSync("sha256", keys.computeSecret(senderKey), authSecret,
    Buffer.concat([Buffer.from("WebPush: info\0"), publicKey, senderKey]), 32));
  const key = Buffer.from(hkdfSync("sha256", secret, salt, info("aes128gcm"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", secret, salt, info("nonce"), 12));
  const decipher = createDecipheriv("aes-128-gcm", key, nonce);
  decipher.setAuthTag(encrypted.subarray(-16));
  const plain = Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString();
}

beforeEach(() => {
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", vapid.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
  vi.stubGlobal("fetch", post);
  post.mockReset().mockResolvedValue(new Response(null, { status: 201 }));
  configurePush();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("push delivery", () => {
  it("sends a message that only the subscribed device can read", async () => {
    const receiver = createDevice();
    expect(await sendPush(receiver.device, message)).toEqual({ outcome: "sent" });

    const [url, request] = post.mock.calls[0];
    const body = Buffer.from(request!.body as Uint8Array);
    expect(url).toBe(receiver.device.endpoint);
    expect(request!.redirect).toBe("manual");
    expect(new Headers(request!.headers).get("content-encoding")).toBe("aes128gcm");
    expect(body.includes("Moda")).toBe(false);
    expect(JSON.parse(decrypt(body, receiver))).toEqual(message);
    expect(() => decrypt(body, createDevice())).toThrow();
  });

  it("signs the request for that push service with the configured key", async () => {
    await sendPush(createDevice().device, message);
    const authorization = new Headers(post.mock.calls[0][1]!.headers).get("authorization")!;
    const [, token, sentKey] = /^vapid t=(.+), k=(.+)$/.exec(authorization)!;
    const [header, claims, signature] = token.split(".");
    expect(sentKey).toBe(vapid.publicKey);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "mailto:test@example.com" });
    const point = Buffer.from(vapid.publicKey, "base64url");
    const key = createPublicKey({ format: "jwk", key: {
      kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url"),
    } });
    expect(verify("sha256", Buffer.from(`${header}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it.each([
    [404, "device_gone"], [410, "device_gone"], [307, "rejected"], [400, "rejected"], [413, "rejected"],
    [403, "retry"], [429, "retry"], [500, "retry"], [503, "retry"],
  ])("answers status %i with %s", async (status, outcome) => {
    post.mockResolvedValue(new Response(null, { status, headers: { "retry-after": "90", location: "https://example.com" } }));
    const result = await sendPush(createDevice().device, message);
    expect(result).toEqual(outcome === "retry" ? { outcome, status, retryAfter: 90 } : { outcome });
  });

  it("tries again after a network failure", async () => {
    post.mockRejectedValue(new TypeError("fetch failed"));
    expect(await sendPush(createDevice().device, message)).toEqual({ outcome: "retry" });
  });

  it("contacts nobody for a foreign address or an unusable key", async () => {
    const { device } = createDevice();
    expect(await sendPush({ ...device, endpoint: "https://169.254.169.254/latest" }, message)).toEqual({ outcome: "device_gone" });
    expect(await sendPush({ ...device, p256dh: "B" + "a".repeat(86) }, message)).toEqual({ outcome: "rejected" });
    expect(post).not.toHaveBeenCalled();
  });

  it("stays off while a setting is missing", () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(configurePush()).toBe(false);
  });
});
