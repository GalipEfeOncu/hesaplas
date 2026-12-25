import { Calculator, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatCurrency, parseAmountToCents } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import type { Balance } from "@/features/household/types";
import AmountInput from "./amount-input";
import DashboardDialog from "./dashboard-dialog";
import { savedEarlier, savePayment, type Household, type OpenData, type SaveAttempt } from "./household-writes";
import { awaitsConfirmation, paymentChoices } from "./open-account";

export type PaymentIntent = { from: string; to: string };

/** Stays mounted while closed, so an unfinished payment is still there when the form is reopened. */
export default function PaymentForm({ open, household, data, balances, intent, onClose, onSaved }: {
  open: boolean;
  household: Household;
  data: OpenData;
  /** Without the amounts that pending payments already cover. */
  balances: Balance[];
  intent: PaymentIntent | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [requested, setRequested] = useState(intent);
  const [fromId, setFromId] = useState(intent?.from ?? "");
  const [toId, setToId] = useState(intent?.to ?? "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [formula, setFormula] = useState(false);
  const [error, setError] = useState("");
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState<SaveAttempt | null>(null);

  const choices = paymentChoices(balances, fromId, toId);
  const { debtors, creditors, maxCents } = choices;
  const canRecord = debtors.length > 0 && creditors.length > 0;
  const alreadySaved = savedEarlier(attempt, data.debtPayments);
  const pairUnavailable = Boolean(requested && (requested.from !== choices.fromId || requested.to !== choices.toId));
  const hasPending = data.debtPayments.some((payment) => payment.pending);
  const recipientName = data.members.find((member) => member.id === choices.toId)?.name;
  const confirmationNote = awaitsConfirmation(data.session, data.members, choices.toId) ? `${recipientName} onaylayınca bakiyeler değişir.` : "";
  const unavailable = alreadySaved || pairUnavailable || !canRecord;

  function clearErrors() {
    setError("");
    setAmountInvalid(false);
  }

  function clearDraft() {
    setAmount("");
    setNote("");
    setDate(null);
    setAttempt(null);
  }

  function close() {
    if (saving) return;
    if (alreadySaved) clearDraft();
    setRequested(null);
    clearErrors();
    onClose();
  }

  function amountError(message: string) {
    setAmountInvalid(true);
    setError(message);
    document.getElementById("payment-amount")?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setAmountInvalid(false);
    const amountCents = parseAmountToCents(amount);
    if (!amountCents) {
      amountError("Geçerli bir tutar gir.");
      return;
    }
    if (unavailable || maxCents <= 0) {
      setError("Bu açık hesapta kaydedilebilecek bir ödeme yok.");
      return;
    }
    if (amountCents > maxCents) {
      amountError(`Bu kişiler arasında en fazla ${formatCurrency(maxCents)} kaydedebilirsin.`);
      return;
    }

    setSaving(true);
    setError("");
    const input = {
      fromMemberId: choices.fromId, toMemberId: choices.toId, amountCents, paidAt: date ?? localDateInputValue(), note: note.trim(),
    };
    const result = await savePayment(household, data, input, attempt);
    setSaving(false);
    if (result.saved) {
      clearDraft();
      setRequested(null);
      onSaved(`Yapılan ödeme kaydedildi. ${confirmationNote}`.trim());
      return;
    }
    setAttempt(result.attempt);
    // The refreshed balances must not move this payment to other people.
    setRequested({ from: choices.fromId, to: choices.toId });
    setFromId(choices.fromId);
    setToId(choices.toId);
    setError(householdErrorMessage(result.error, "Ödeme kaydedilemedi."));
  }

  function personOption(balance: Balance, state: string) {
    const member = data.members.find((item) => item.id === balance.memberId);
    return <option key={balance.memberId} value={balance.memberId}>{member?.name}{member?.active === false ? " · ayrıldı" : ""} · {state}</option>;
  }

  if (!open) return null;

  return (
    <DashboardDialog className="payment-modal" labelledBy="payment-modal-title" onDismiss={close}>
      <header className="modal-header">
        <div><h2 id="payment-modal-title">Yapılan ödeme kaydet</h2><p>Kısmi ödemeyi açık bakiyeden düş.</p></div>
        <button className="icon-button" aria-label="Formu kapat" onClick={close} disabled={saving} data-dialog-focus={unavailable || undefined} type="button"><X aria-hidden="true" size={20} /></button>
      </header>
      <form className="payment-modal__body" id="payment-form" onSubmit={submit}>
        {alreadySaved ? (
          <div>
            <p className="debt-payment-empty" role="status">Bu ödeme önceki denemende kaydedilmiş. Değiştirmek istersen Hareketler listesinden silip yeniden kaydedebilirsin.</p>
            {canRecord && <button className="secondary-action" onClick={() => { clearDraft(); setRequested(null); clearErrors(); }} type="button">Yeni ödeme gir</button>}
          </div>
        ) : unavailable ? (
          <div>
            <p className="debt-payment-empty">{hasPending ? "Bu kişiler arasında kaydedilebilecek borç kalmadı. Onay bekleyen ödemeler de sayılır." : pairUnavailable ? "Bu kişilerin açık bakiyeleri değişti. Güncel hesap üzerinden ödeme kaydedebilirsin." : "Şu anda kaydedilecek açık bir ödeme eşleşmesi yok."}</p>
            {canRecord && <button className="secondary-action" onClick={() => { setRequested(null); clearErrors(); }} type="button">Güncel bakiyelerden seç</button>}
          </div>
        ) : (
          <>
            <div className="form-two-col">
              <label className="field-label">Kim ödedi?
                <select data-dialog-focus={!requested || undefined} onChange={(event) => { setRequested(null); setFromId(event.target.value); setToId(""); clearErrors(); }} value={choices.fromId}>
                  {debtors.map((balance) => personOption(balance, "borçlu"))}
                </select>
              </label>
              <label className="field-label">Kime ödedi?
                <select onChange={(event) => { setRequested(null); setToId(event.target.value); clearErrors(); }} value={choices.toId}>
                  {creditors.map((balance) => personOption(balance, "alacaklı"))}
                </select>
              </label>
            </div>
            <div className="form-two-col">
              <div className="field-label">
                <label htmlFor="payment-amount">Tutar</label>
                <AmountInput
                  id="payment-amount"
                  initialFocus={Boolean(requested)}
                  formula={formula}
                  aria-describedby={amountInvalid ? "payment-form-error" : "payment-limit"}
                  aria-invalid={amountInvalid || undefined}
                  onValueChange={(value) => { setAmount(value); clearErrors(); }}
                  placeholder="0,00"
                  required
                  value={amount}
                />
                {amountInvalid && <span className="form-error" id="payment-form-error" role="alert">{error}</span>}
              </div>
              <label className="field-label">Tarih
                <input name="payment-date" onChange={(event) => setDate(event.target.value)} required max="9999-12-31" type="date" value={date ?? localDateInputValue()} />
              </label>
            </div>
            <button className="text-action amount-formula-toggle" type="button" aria-pressed={formula} aria-controls="payment-amount" onClick={() => setFormula(!formula)}><Calculator size={16} aria-hidden="true" /> {formula ? "Tutar gir" : "Tutarı hesapla"}</button>
            {formula && <p className="debt-payment-hint">Örneğin 50+25 yaz. Alanı bıraktığında sonuç görünür.</p>}
            <label className="field-label">Not <span>(isteğe bağlı)</span>
              <input maxLength={160} onChange={(event) => setNote(event.target.value)} placeholder="Örn. Borcun bir kısmını ödedi" value={note} />
            </label>
            <p className="debt-payment-hint" id="payment-limit">Bu ödeme için en fazla {formatCurrency(maxCents)} kaydedebilirsin.{hasPending && " Onay bekleyen ödemeler de sayılır."}</p>
            {confirmationNote && <p className="debt-payment-hint">{confirmationNote}</p>}
            {error && !amountInvalid && <p className="form-error" role="alert">{error}</p>}
          </>
        )}
      </form>
      {!unavailable && <footer className="expense-modal__footer">
        <button className="primary-action form-submit" disabled={saving || maxCents <= 0} aria-busy={saving} form="payment-form" type="submit">{saving ? "Kaydediliyor…" : "Ödemeyi kaydet"}</button>
      </footer>}
    </DashboardDialog>
  );
}
