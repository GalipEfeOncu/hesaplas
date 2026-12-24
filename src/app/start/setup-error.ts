import { isSignedOutError } from "@/features/auth/client";
import { householdErrorMessage } from "@/features/household/errors";
import { InviteRejectedError } from "@/features/household/invite-service";

export type SetupField = "household" | "code" | "member";
type SetupError = { message: string; field?: SetupField; signedOut?: boolean };

export function describeSetupError(error: unknown): SetupError {
  if (isSignedOutError(error)) {
    return { message: "Oturumun sona ermiş. Devam etmek için yeniden giriş yap.", signedOut: true };
  }
  return {
    message: householdErrorMessage(error, "Ev işlemi tamamlanamadı. Yeniden dene."),
    ...(error instanceof InviteRejectedError && error.reason === "invalid" ? { field: "code" as const } : {}),
  };
}
