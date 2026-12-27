import { beforeEach, describe, expect, it, vi } from "vitest";
import { dismissIconNote, iconNote } from "./icon-note";

const OLD = "2026-12-08T10:00:00Z";
const NEW = "2026-12-08T21:00:00Z";
const storage = new Map<string, string>();

function useDevice({ userAgent = "Android", installed = true, touch = 5, blocked = false } = {}) {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints: touch });
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: installed }),
    localStorage: {
      getItem: (key: string) => { if (blocked) throw new Error("blocked"); return storage.get(key) ?? null; },
      setItem: (key: string, value: string) => { if (blocked) throw new Error("blocked"); storage.set(key, value); },
    },
  });
}

beforeEach(() => { storage.clear(); useDevice(); });

describe("note about the old app icon", () => {
  it("shows the steps of the phone it is on", () => {
    expect(iconNote(OLD)).toBe("android");
    useDevice({ userAgent: "iPhone" });
    expect(iconNote(OLD)).toBe("ios");
    useDevice({ userAgent: "Macintosh" });
    expect(iconNote(OLD)).toBe("ios");
  });

  it("leaves out newer accounts, browser tabs, computers and sessions without an account", () => {
    expect(iconNote(NEW)).toBeNull();
    expect(iconNote(null)).toBeNull();
    useDevice({ installed: false });
    expect(iconNote(OLD)).toBeNull();
    useDevice({ userAgent: "Windows", touch: 0 });
    expect(iconNote(OLD)).toBeNull();
  });

  it("does not come back once closed, nor where that cannot be remembered", () => {
    dismissIconNote();
    expect(iconNote(OLD)).toBeNull();
    storage.clear();
    useDevice({ blocked: true });
    expect(iconNote(OLD)).toBeNull();
    expect(() => dismissIconNote()).not.toThrow();
  });
});
