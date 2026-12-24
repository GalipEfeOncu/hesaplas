import { AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { InviteRejectedError } from "../../features/household/invite-service";
import { describeSetupError } from "./setup-error";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/features/auth/client", () => import("../../features/auth/client"));
vi.mock("@/features/household/errors", () => import("../../features/household/errors"));
vi.mock("@/features/household/invite-service", () => import("../../features/household/invite-service"));
vi.mock("@/lib/supabase/pagination", () => import("../../lib/supabase/pagination"));

describe("describeSetupError", () => {
  it("ties a rejected invite code to the code field", () => {
    expect(describeSetupError(new InviteRejectedError("invalid"))).toEqual({
      message: "Bu davet kodu geçerli değil veya süresi dolmuş. Ev sahibinden yeni bir davet iste.",
      field: "code",
    });
  });

  it("does not blame the code when there were too many attempts", () => {
    const limited = describeSetupError(new InviteRejectedError("limited"));
    expect(limited.message).toContain("Bir saat sonra");
    expect(limited.field).toBeUndefined();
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
