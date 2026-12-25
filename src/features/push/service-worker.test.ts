import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://hesaplas.test";
type Handler = (event: Record<string, unknown>) => void;
type FakeWindow = { url: string; focus: () => Promise<void>; navigate: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> };

let handlers: Record<string, Handler>;
let windows: FakeWindow[];
const showNotification = vi.fn(async () => undefined);
const openWindow = vi.fn(async () => undefined);
const focused = vi.fn();

async function dispatch(type: string, event: Record<string, unknown>) {
  let work: unknown;
  handlers[type]({ ...event, waitUntil: (promise: unknown) => { work = promise; } });
  await work;
}
const push = (json: () => unknown) => dispatch("push", { data: { json } });
const tap = (url?: string) => dispatch("notificationclick", { notification: { close() {}, data: { url } } });
const openPage = (path: string, navigate = async () => undefined) => {
  windows.push({ url: ORIGIN + path, focus: async () => focused(path), navigate: vi.fn(navigate), postMessage: vi.fn() });
  return windows.at(-1)!;
};

beforeEach(() => {
  vi.clearAllMocks();
  handlers = {};
  windows = [];
  const self = {
    addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; },
    location: new URL(ORIGIN),
    registration: { showNotification },
    clients: { matchAll: async () => windows, openWindow },
  };
  new Function("self", readFileSync("public/sw.js", "utf8"))(self);
});

describe("push in the service worker", () => {
  it("shows the message", async () => {
    await push(() => ({ title: "Moda evi", body: "Temizlik sırası sende.", url: "/cleaning?household=1", tag: "cleaning_turn:1" }));
    expect(showNotification).toHaveBeenCalledWith("Moda evi", expect.objectContaining({
      body: "Temizlik sırası sende.", tag: "cleaning_turn:1", renotify: true, data: { url: "/cleaning?household=1" },
    }));
  });

  it("shows something even if the message cannot be read", async () => {
    await push(() => { throw new SyntaxError(); });
    expect(showNotification).toHaveBeenCalledWith("Hesaplaş", expect.not.objectContaining({ renotify: true }));
  });

  it("opens a window when there is none", async () => {
    await tap("/settle?household=1");
    expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/settle?household=1`);
  });

  it("prefers the window that already shows the page and lets it read the news", async () => {
    const other = openPage("/dashboard?household=2");
    const same = openPage("/settle?household=1");
    await tap("/settle?household=1");
    expect(focused.mock.calls).toEqual([["/settle?household=1"]]);
    expect(same.postMessage).toHaveBeenCalledExactlyOnceWith("household-changed");
    expect(other.postMessage).not.toHaveBeenCalled();
    expect([other.navigate, same.navigate, openWindow].some((call) => call.mock.calls.length)).toBe(false);
  });

  it("reuses another window of the app", async () => {
    const open = openPage("/dashboard?household=2");
    await tap("/settle?household=1");
    expect(focused).toHaveBeenCalledOnce();
    expect(open.navigate).toHaveBeenCalledWith(`${ORIGIN}/settle?household=1`);
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("opens a window when the open one cannot be moved", async () => {
    openPage("/start", async () => { throw new TypeError(); });
    await tap("/settle?household=1");
    expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/settle?household=1`);
  });

  it.each(["https://example.com/", "//example.com/a", "javascript:alert(1)", undefined])("never leaves the app for %s", async (url) => {
    await tap(url);
    expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/dashboard`);
  });
});
