"use client";

import { useState } from "react";
import { householdErrorMessage } from "@/features/household/errors";
import { readLocalDebtPayments, saveLocalSession, type LocalSession } from "@/features/household/local-store";
import { setPaymentConfirmation } from "@/features/household/membership-service";
import type { useHouseholdData } from "@/features/household/use-household-data";

export function PaymentConfirmationSetting({ household, session, canManage, heading: DetailHeading }: {
  household: ReturnType<typeof useHouseholdData>;
  session: LocalSession;
  /** False for sample data and for accounts without Google, which the server would reject. */
  canManage: boolean;
  heading: "h2" | "h3";
}) {
  // The sample session is read once per page, so the saved choice is kept here as well.
  const [localChoice, setLocalChoice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const enabled = localChoice ?? session.paymentConfirmation ?? false;
  const editable = session.role === "owner" && (canManage || !household.remote);

  async function change(next: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (household.remote) {
        await setPaymentConfirmation(session.householdId, next);
        household.updateSession({ ...session, paymentConfirmation: next });
      } else {
        if (!next && readLocalDebtPayments(session).some((payment) => payment.pending)) throw new Error("Pending payments must be answered first");
        saveLocalSession({ ...session, paymentConfirmation: next });
        setLocalChoice(next);
      }
    } catch (failure) {
      setError(householdErrorMessage(failure, "Ayar kaydedilemedi. Tekrar dene."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-block" aria-labelledby="payment-confirmation-heading">
      <div className="settings-control-row">
        <div>
          <DetailHeading id="payment-confirmation-heading">Ödeme onayı</DetailHeading>
          <p>Açıkken başkasının girdiği bir ödeme, parayı alan kişi “Aldım” deyince bakiyelere yansır. Kapalıyken ödemeler hemen sayılır.{!editable && ` Şu an ${enabled ? "açık" : "kapalı"}; yalnızca ev sahibi değiştirebilir.`}</p>
        </div>
        {editable && <label className="settings-switch-label"><span className="visually-hidden">Ödeme onayı</span><input type="checkbox" role="switch" checked={enabled} aria-disabled={busy} onChange={(event) => void change(event.target.checked)} /><span className="settings-switch" aria-hidden="true" /></label>}
      </div>
      {error && <div className="settings-error" role="alert">{error}</div>}
    </section>
  );
}
