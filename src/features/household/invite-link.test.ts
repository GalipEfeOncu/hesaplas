import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetInviteCode, inviteLink, parseInviteCode, receiveInviteCode } from "./invite-link";

const CODE = "EV-7K4P2M9Q";
const location = { origin: "https://hesaplas.test", pathname: "/start", search: "", hash: "" };

function open(address: string) {
  const { pathname, search, hash } = new URL(address, location.origin);
  Object.assign(location, { pathname, search, hash });
}

const address = () => location.pathname + location.search + location.hash;

describe("invite links", () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal("window", {
      location,
      history: { replaceState: (_state: unknown, _unused: string, url: string) => open(url) },
      sessionStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => { items.set(key, value); },
        removeItem: (key: string) => { items.delete(key); },
      },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("keeps the code out of the part sent to servers", () => {
    const link = new URL(inviteLink(CODE));
    expect(link.search).toBe("?mode=join");
    expect(link.hash).toBe(`#kod=${CODE}`);
  });

  it("removes the code from the address and keeps it through the Google sign-in", () => {
    open(inviteLink(CODE));
    expect(receiveInviteCode()).toBe(CODE);
    expect(address()).toBe("/start?mode=join");

    open("/start?auth=failed&mode=join");
    expect(receiveInviteCode()).toBe(CODE);
  });

  it("opens the join form even when the link lost its mode", () => {
    open(`/start#kod=${CODE.toLowerCase()}`);
    expect(receiveInviteCode()).toBe(CODE);
    expect(address()).toBe("/start?mode=join");
  });

  it("forgets the code after joining or when creating a household", () => {
    open(inviteLink(CODE));
    receiveInviteCode();
    forgetInviteCode();
    expect(receiveInviteCode()).toBeNull();

    open(inviteLink(CODE));
    receiveInviteCode();
    open("/start?mode=create");
    expect(receiveInviteCode()).toBeNull();
    open("/start?mode=join");
    expect(receiveInviteCode()).toBeNull();
  });

  it("replaces an earlier code and drops a damaged one", () => {
    open(inviteLink(CODE));
    receiveInviteCode();
    open("/start?mode=join#kod=EV-123");
    expect(receiveInviteCode()).toBeNull();
    expect(address()).toBe("/start?mode=join");
    expect(receiveInviteCode()).toBeNull();
  });

  it("still reads the link when the browser blocks storage", () => {
    vi.stubGlobal("window", { ...window, get sessionStorage() { throw new Error("blocked"); } });
    open(inviteLink(CODE));
    expect(receiveInviteCode()).toBe(CODE);
    expect(address()).toBe("/start?mode=join");
    expect(receiveInviteCode()).toBeNull();
  });

  it("accepts typed codes regardless of case and spaces", () => {
    expect(parseInviteCode(" ev-7k4p2m9q ")).toBe(CODE);
    expect(parseInviteCode("7K4P2M9Q")).toBeNull();
  });
});
