/** iPadOS introduces itself as a Mac. */
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Opened from its icon instead of a browser tab. */
export const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches;
