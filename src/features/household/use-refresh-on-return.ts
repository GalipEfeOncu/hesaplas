import { useEffect } from "react";

/** Focus and visibility events within `minInterval` ms of the last refresh are skipped. The caller has just loaded its data. */
export function watchReturn(refresh: () => void, minInterval: number) {
  let refreshedAt = Date.now();
  const refreshNow = () => {
    refreshedAt = Date.now();
    refresh();
  };
  const refreshVisible = () => {
    if (document.visibilityState === "visible" && Date.now() - refreshedAt >= minInterval) refreshNow();
  };
  // Sent by public/sw.js when someone taps a notification about the page that is already open.
  const refreshChanged = ({ data }: MessageEvent) => {
    if (data === "household-changed") refreshNow();
  };
  window.addEventListener("focus", refreshVisible);
  window.addEventListener("online", refreshNow);
  document.addEventListener("visibilitychange", refreshVisible);
  navigator.serviceWorker?.addEventListener("message", refreshChanged);
  return () => {
    window.removeEventListener("focus", refreshVisible);
    window.removeEventListener("online", refreshNow);
    document.removeEventListener("visibilitychange", refreshVisible);
    navigator.serviceWorker?.removeEventListener("message", refreshChanged);
  };
}

/** Keeps data that is loaded on mount up to date. `refresh` must be stable. */
export function useRefreshOnReturn(refresh: () => void, minInterval: number) {
  useEffect(() => watchReturn(refresh, minInterval), [refresh, minInterval]);
}
