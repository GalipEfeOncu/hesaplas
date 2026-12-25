import { Check, Clock } from "lucide-react";
import { useState } from "react";
import { formatCurrency } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import type { DebtPayment } from "@/features/household/types";
import { confirmPayment, type Household, type OpenData } from "./household-writes";

const paymentDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });

export default function PendingPayments({ canAnswer, household, data, payments, memberNames, onConfirmed, onReject }: {
  canAnswer: boolean;
  household: Household;
  data: OpenData;
  payments: DebtPayment[];
  memberNames: Record<string, string>;
  onConfirmed: () => void;
  onReject: (payment: DebtPayment) => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (payments.length === 0 && !error) return null;

  const selfId = data.session.memberId;
  const mine = payments.filter((payment) => payment.toMemberId === selfId);
  const others = payments.filter((payment) => payment.toMemberId !== selfId);

  async function confirm(payment: DebtPayment) {
    if (confirming) return;
    setConfirming(payment.id);
    setError("");
    try {
      await confirmPayment(household, data, payment.id);
      onConfirmed();
    } catch (failure) {
      setError(householdErrorMessage(failure, "Ödeme onaylanamadı. Tekrar dene."));
    } finally {
      setConfirming(null);
    }
  }

  return (
    <section className="pending-payments" aria-labelledby="pending-payments-title">
      <h2 id="pending-payments-title">Onay bekleyen ödemeler</h2>
      <p>Bakiyeler, parayı alan kişi onaylayınca değişir.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <ul>
        {[...mine, ...others].map((payment) => {
          const from = memberNames[payment.fromMemberId] ?? "Bilinmeyen";
          const to = memberNames[payment.toMemberId] ?? "Bilinmeyen";
          const received = payment.toMemberId === selfId;
          const summary = `${from}, ${formatCurrency(payment.amountCents)}`;
          return (
            <li key={payment.id}>
              <div className="pending-payment-copy">
                <strong>{received ? `${from} sana ${formatCurrency(payment.amountCents)} ödedi mi?` : `${from} → ${to} · ${formatCurrency(payment.amountCents)}`}</strong>
                <p>{paymentDate.format(new Date(`${payment.paidAt}T12:00:00`))}{payment.note && ` · ${payment.note}`}</p>
              </div>
              {received && canAnswer ? (
                <div className="pending-payment-answer">
                  <button className="primary-action" aria-label={`Aldım: ${summary}`} disabled={confirming !== null} onClick={() => void confirm(payment)} type="button"><Check aria-hidden="true" size={17} /> {confirming === payment.id ? "Onaylanıyor…" : "Aldım"}</button>
                  <button className="secondary-action" aria-label={`Almadım: ${summary}`} disabled={confirming !== null} onClick={() => onReject(payment)} type="button">Almadım</button>
                </div>
              ) : <span className="activity-status is-pending"><Clock aria-hidden="true" size={14} /> Onay bekliyor</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
