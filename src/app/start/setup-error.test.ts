import { AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { describeSetupError } from "./setup-error";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/features/auth/client", () => import("../../features/auth/client"));
vi.mock("@/features/household/errors", () => import("../../features/household/errors"));

describe("describeSetupError", () => {
  it("ties a rejected household code to the code field", () => {
    expect(describeSetupError({ code: "P0001", message: "Invalid household code" })).toEqual({
      message: "Bu ev kodu geçerli değil. Kodu ev arkadaşından yeniden iste.",
      field: "code",
    });
  });

  it("asks for a new sign-in when the session ended", () => {
    expect(describeSetupError(new AuthSessionMissingError())).toMatchObject({ signedOut: true });
  });

  it("keeps the form open for connection and unknown failures", () => {
    const offline = describeSetupError(new AuthRetryableFetchError("Failed to fetch", 0));
    expect(offline.message).toContain("Bağlantı kurulamadı");
    expect(offline.signedOut).toBeUndefined();
    expect(describeSetupError({ code: "XX000", message: "internal relation 42" }))
      .toEqual({ message: "Ev işlemi tamamlanamadı. Yeniden dene." });
  });
});
