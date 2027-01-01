import { beforeEach, describe, expect, it, vi } from "vitest";
import { addressNote, dismissAddressNote } from "./address-note";

const OLD = "2027-01-03T20:00:00Z";
const NEW = "2027-01-03T21:00:00Z";
const storage = new Map<string, string>();

function useDevice({ userAgent = "Android", touch = 5, blocked = false } = {}) {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints: touch });
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => { if (blocked) throw new Error("blocked"); return storage.get(key) ?? null; },
      setItem: (key: string, value: string) => { if (blocked) throw new Error("blocked"); storage.set(key, value); },
    },
  });
}

beforeEach(() => { storage.clear(); useDevice(); });

describe("note about the new address", () => {
  it("shows the steps of the phone it is on", () => {
    expect(addressNote(OLD)).toBe("android");
    useDevice({ userAgent: "iPhone" });
    expect(addressNote(OLD)).toBe("ios");
    useDevice({ userAgent: "Macintosh" });
    expect(addressNote(OLD)).toBe("ios");
  });

  it("leaves out newer accounts, computers and sessions without an account", () => {
    expect(addressNote(NEW)).toBeNull();
    expect(addressNote(null)).toBeNull();
    useDevice({ userAgent: "Windows", touch: 0 });
    expect(addressNote(OLD)).toBeNull();
  });

  it("does not come back once closed, nor where that cannot be remembered", () => {
    dismissAddressNote();
    expect(addressNote(OLD)).toBeNull();
    storage.clear();
    useDevice({ blocked: true });
    expect(addressNote(OLD)).toBeNull();
    expect(() => dismissAddressNote()).not.toThrow();
  });
});
