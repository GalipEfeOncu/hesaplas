import { isSignedOutError } from "@/features/auth/client";
import { householdErrorMessage } from "@/features/household/errors";

export type SetupField = "household" | "code" | "member";
type SetupError = { message: string; field?: SetupField; signedOut?: boolean };

export function describeSetupError(error: unknown): SetupError {
  if (isSignedOutError(error)) {
    return { message: "Oturumun sona ermiş. Devam etmek için yeniden giriş yap.", signedOut: true };
  }
  const invalidCode = error && typeof error === "object" && "message" in error
    && String(error.message).includes("Invalid household code");
  return {
    message: householdErrorMessage(error, "Ev işlemi tamamlanamadı. Yeniden dene."),
    ...(invalidCode ? { field: "code" as const } : {}),
  };
}
