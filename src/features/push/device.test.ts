import { beforeEach, describe, expect, it, vi } from "vitest";

const { callRpc } = vi.hoisted(() => ({ callRpc: vi.fn() }));
vi.mock("@/features/household/membership-service", () => ({ callRpc }));
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true }));

const PUBLIC_KEY = "BKey_-ab";
const FLAG = "hesaplas-push-enabled";
const bytes = (key: string) => Uint8Array.from(Buffer.from(key, "base64url")).buffer;

let subscription: ReturnType<typeof createSubscription> | null;
const storage = new Map<string, string>();
const requestPermission = vi.fn();
const subscribe = vi.fn();

function createSubscription(name: string, key = PUBLIC_KEY) {
  return {
    endpoint: `https://fcm.googleapis.com/${name}`,
    options: { applicationServerKey: bytes(key) },
    toJSON: () => ({ endpoint: `https://fcm.googleapis.com/${name}`, keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => { subscription = null; return true; }),
  };
}

function useBrowser({ permission = "default", userAgent = "Android", push = true, installed = false } = {}) {
  const registration = { pushManager: { getSubscription: async () => subscription, subscribe } };
  vi.stubGlobal("navigator", {
    userAgent, maxTouchPoints: 5,
    serviceWorker: { register: vi.fn(async () => registration), getRegistration: async () => registration, ready: Promise.resolve(registration) },
  });
  vi.stubGlobal("window", {
    ...(push && { PushManager: class {}, Notification: class {} }),
    matchMedia: () => ({ matches: installed }),
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
  vi.stubGlobal("Notification", { permission, requestPermission });
}

vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", PUBLIC_KEY);
const { disablePush, enablePush, forgetPushDevice, postponePushQuestion, renewPush, shouldSuggestPush } = await import("./device");
const saved = (name: string) => ["save_push_subscription", { p_endpoint: `https://fcm.googleapis.com/${name}`, p_p256dh: "p", p_auth: "a" }];

beforeEach(() => {
  vi.clearAllMocks();
  storage.clear();
  subscription = null;
  callRpc.mockResolvedValue(null);
  requestPermission.mockResolvedValue("granted");
  subscribe.mockImplementation(async () => subscription = createSubscription("new"));
  useBrowser();
});

describe("push on this device", () => {
  it("asks for the permission and saves the device", async () => {
    expect(await enablePush()).toBe("on");
    expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY });
    expect(callRpc.mock.calls).toEqual([saved("new")]);
    expect(storage.has(FLAG)).toBe(true);
  });

  it.each([["denied", "blocked"], ["default", "off"]])("stays off when the answer is %s", async (answer, status) => {
    requestPermission.mockResolvedValue(answer);
    expect(await enablePush()).toBe(status);
    expect(callRpc).not.toHaveBeenCalled();
  });

  it("leaves nothing behind when the device could not be saved", async () => {
    callRpc.mockRejectedValue(new Error("offline"));
    await expect(enablePush()).rejects.toThrow("offline");
    expect(subscription).toBeNull();
    expect(storage.has(FLAG)).toBe(false);
  });

  it("explains what is missing without asking", async () => {
    useBrowser({ push: false });
    expect(await enablePush()).toBe("unsupported");
    useBrowser({ push: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
    expect(await enablePush()).toBe("ios-browser");
    useBrowser({ permission: "denied" });
    expect(await enablePush()).toBe("blocked");
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("renews only a device that was turned on, and never asks", async () => {
    useBrowser({ permission: "granted" });
    subscription = createSubscription("old");
    expect(await renewPush()).toBe("off");
    expect(callRpc).not.toHaveBeenCalled();
    storage.set(FLAG, "1");
    expect(await renewPush()).toBe("on");
    expect(callRpc.mock.calls).toEqual([saved("old")]);
    subscription = null;
    expect(await renewPush()).toBe("on");
    expect(callRpc.mock.lastCall).toEqual(saved("new"));
    useBrowser({ permission: "default" });
    expect(await renewPush()).toBe("off");
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("replaces a subscription made with an older server key", async () => {
    useBrowser({ permission: "granted" });
    storage.set(FLAG, "1");
    const old = subscription = createSubscription("old", "BOldKey_");
    expect(await renewPush()).toBe("on");
    expect(old.unsubscribe).toHaveBeenCalledOnce();
    expect(callRpc.mock.calls).toEqual([saved("new")]);
  });

  it("removes the device from the account and from the browser", async () => {
    storage.set(FLAG, "1");
    subscription = createSubscription("old");
    await disablePush();
    expect(callRpc.mock.calls).toEqual([["delete_push_subscription", { p_endpoint: "https://fcm.googleapis.com/old" }]]);
    expect(subscription).toBeNull();
    expect(storage.has(FLAG)).toBe(false);
  });

  it("suggests notifications only in the installed app, where they are off and can be turned on", () => {
    expect(shouldSuggestPush()).toBe(false);
    useBrowser({ push: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
    expect(shouldSuggestPush()).toBe(false);
    useBrowser({ installed: true });
    expect(shouldSuggestPush()).toBe(true);
    useBrowser({ installed: true, permission: "denied" });
    expect(shouldSuggestPush()).toBe(false);
    useBrowser({ installed: true, push: false });
    expect(shouldSuggestPush()).toBe(false);
    useBrowser({ installed: true, permission: "granted" });
    expect(shouldSuggestPush()).toBe(true);
    storage.set(FLAG, "1");
    expect(shouldSuggestPush()).toBe(false);
  });

  it("waits a week after \"not now\" and stays quiet once turned off here", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T10:00:00Z") });
    useBrowser({ installed: true });
    try {
      postponePushQuestion();
      expect(shouldSuggestPush()).toBe(false);
      vi.setSystemTime(new Date("2027-01-02T10:00:01Z"));
      expect(shouldSuggestPush()).toBe(true);
      await disablePush();
      vi.setSystemTime(new Date("2028-01-01T10:00:00Z"));
      expect(shouldSuggestPush()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends the subscription even when the server cannot be reached", async () => {
    subscription = createSubscription("old");
    callRpc.mockRejectedValue(new Error("offline"));
    await disablePush();
    expect(subscription).toBeNull();
    await forgetPushDevice();
  });
});
