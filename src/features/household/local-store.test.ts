import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetLocalSession, preferredHouseholdId, readLocalSession, saveLocalSession, type LocalSession,
} from "./local-store";

const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";

function sessionFor(householdId: string): LocalSession {
  return { householdId, householdName: "Ev", memberId: "member", memberName: "Ece", role: "member" };
}

describe("stored household selection", () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => { items.set(key, value); },
      removeItem: (key: string) => { items.delete(key); },
    } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("reopens the household last used in this browser", () => {
    saveLocalSession(sessionFor(FIRST));
    expect(preferredHouseholdId(null, readLocalSession())).toBe(FIRST);
  });

  it("opens the household just joined, by link and on the next visit", () => {
    saveLocalSession(sessionFor(FIRST));
    expect(preferredHouseholdId(SECOND, readLocalSession())).toBe(SECOND);
    saveLocalSession(sessionFor(SECOND));
    expect(preferredHouseholdId(null, readLocalSession())).toBe(SECOND);
  });

  it("still opens a session saved with the former permanent code", () => {
    window.localStorage.setItem("ev-hesap-session", JSON.stringify({ ...sessionFor(FIRST), joinCode: "EV-7K4P2M9Q" }));
    expect(readLocalSession()).toMatchObject(sessionFor(FIRST));
    expect(preferredHouseholdId(null, readLocalSession())).toBe(FIRST);
  });

  it("falls back to the newest membership without a usable selection", () => {
    expect(preferredHouseholdId(null, readLocalSession())).toBeNull();
    expect(preferredHouseholdId(null, sessionFor("sample-home"))).toBeNull();
    window.localStorage.setItem("ev-hesap-session", "{}");
    expect(preferredHouseholdId(null, readLocalSession())).toBeNull();
  });

  it("forgets only the household that was left", () => {
    saveLocalSession(sessionFor(SECOND));
    forgetLocalSession(FIRST);
    expect(readLocalSession()?.householdId).toBe(SECOND);
    forgetLocalSession(SECOND);
    expect(readLocalSession()).toBeNull();
  });
});
