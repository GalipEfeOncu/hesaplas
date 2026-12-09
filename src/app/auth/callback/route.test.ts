import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const { exchangeCodeForSession } = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession } }),
  hasSupabaseConfiguration: () => true,
}));
vi.mock("@/features/auth/safe-next-url", () => import("../../../features/auth/safe-next-url"));

function callbackRequest(next: string, code?: string) {
  const url = new URL("https://hesaplas.test/auth/callback");
  url.searchParams.set("next", next);
  if (code) url.searchParams.set("code", code);
  return new Request(url);
}

describe("Google callback", () => {
  beforeEach(() => {
    exchangeCodeForSession.mockReset();
  });

  it("keeps join intent when Google returns without a code", async () => {
    const response = await GET(callbackRequest("/start?mode=join"));
    expect(response.headers.get("location")).toBe("https://hesaplas.test/start?auth=failed&mode=join");
  });

  it("keeps setup intent when the code exchange fails", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: new Error("Expired code") });

    const response = await GET(callbackRequest("/start?mode=create", "expired"));
    expect(response.headers.get("location")).toBe("https://hesaplas.test/start?auth=failed&mode=create");
  });

  it("ignores mode values from external redirect targets", async () => {
    const response = await GET(callbackRequest("//external.test/start?mode=join"));
    expect(response.headers.get("location")).toBe("https://hesaplas.test/start?auth=failed");
  });
});
