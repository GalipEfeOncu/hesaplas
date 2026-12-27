import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchReturn } from "./use-refresh-on-return";

let page: EventTarget & { visibilityState: string };
let serviceWorker: EventTarget;
let refresh: ReturnType<typeof vi.fn<() => void>>;
let stop: () => void;

function comeBack() {
  page.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
}

beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  serviceWorker = new EventTarget();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", page);
  vi.stubGlobal("navigator", { serviceWorker });
  refresh = vi.fn<() => void>();
  stop = watchReturn(refresh, 60_000);
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("refreshes once per return, and only after the interval", () => {
  comeBack();
  expect(refresh).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  comeBack();
  expect(refresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(59_999);
  comeBack();
  expect(refresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  comeBack();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("does not refresh when the page becomes hidden", () => {
  vi.advanceTimersByTime(60_000);
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(refresh).not.toHaveBeenCalled();
});

it("refreshes at once when the connection returns or the household changed", () => {
  window.dispatchEvent(new Event("online"));
  expect(refresh).toHaveBeenCalledTimes(1);
  serviceWorker.dispatchEvent(new MessageEvent("message", { data: "household-changed" }));
  expect(refresh).toHaveBeenCalledTimes(2);
  serviceWorker.dispatchEvent(new MessageEvent("message", { data: "other" }));
  comeBack();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("stops listening", () => {
  stop();
  vi.advanceTimersByTime(60_000);
  comeBack();
  window.dispatchEvent(new Event("online"));
  serviceWorker.dispatchEvent(new MessageEvent("message", { data: "household-changed" }));
  expect(refresh).not.toHaveBeenCalled();
});
