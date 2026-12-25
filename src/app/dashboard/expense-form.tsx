import { Calculator, Check, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { formatAmountInput, formatCurrency, parseAmountToCents, splitAmount } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import AmountInput from "./amount-input";
import DashboardDialog from "./dashboard-dialog";
import { customExpenseShares, expenseMemberOptions, type ExpenseDraft } from "./expense-draft";
import { istanbulToday } from "./new-expense";
import { saveExpense, type Household, type OpenData, type SaveResult } from "./household-writes";
import type { ExpenseInput } from "@/features/household/data-service";

export default function ExpenseForm({ household, data, expenseId, initialDraft, freshDraft, kept, title, submitLabel, schedule, canRepeat = false, save, onClose, onRestart, onSaved }: {
  household: Household;
  data: OpenData;
  expenseId: string | null;
  initialDraft: ExpenseDraft;
  /** What the form starts with when nothing was set aside. */
  freshDraft: ExpenseDraft;
  /** The initial draft was set aside earlier. */
  kept: boolean;
  title?: string;
  submitLabel?: string;
  /** Takes the place of the date. */
  schedule?: ReactNode;
  /** Offers to repeat the expense every month. `save` has to handle it. */
  canRepeat?: boolean;
  /** Replaces saving an ordinary expense. */
  save?: (input: ExpenseInput, draft: ExpenseDraft) => Promise<SaveResult>;
  /** Null when there is nothing to keep. */
  onClose: (draft: ExpenseDraft | null) => void;
  onRestart: () => void;
  onSaved: (repeats: boolean) => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [expenseFormula, setExpenseFormula] = useState(false);
  const [shareFormula, setShareFormula] = useState(false);
  const [formError, setFormError] = useState("");
  const [errorField, setErrorField] = useState("");
  const [saving, setSaving] = useState(false);

  const { amount, category, date, description, manualShares, splitMode } = draft;
  const savedExpense = data.expenses.find((expense) => expense.id === expenseId);
  const options = expenseMemberOptions(data.members, savedExpense);
  // A draft can outlive the membership of someone it names.
  const payerId = options.payers.some((member) => member.id === draft.payer) ? draft.payer : data.session.memberId;
  const participantIds = draft.participants.filter((id) => options.participants.some((member) => member.id === id));
  const amountCents = parseAmountToCents(amount);
  const custom = splitMode === "custom" ? customExpenseShares(amountCents, participantIds, manualShares, savedExpense) : null;
  const shareError = custom?.error ?? "";
  // The reminder of a later date in this month would add the same expense again.
  const inFuture = date > istanbulToday();
  const repeat = canRepeat && draft.repeat && !inFuture;
  const day = Number(date.slice(8));

  function update(changes: Partial<ExpenseDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  function close() {
    if (!saving) onClose(JSON.stringify(draft) === JSON.stringify(freshDraft) ? null : draft);
  }

  function fieldError(field: string, message: string) {
    setErrorField(field);
    setFormError(message);
    document.getElementById(field)?.focus();
  }

  function toggleParticipant(memberId: string) {
    setDraft((current) => {
      if (!current.participants.includes(memberId)) return { ...current, participants: [...current.participants, memberId] };
      const nextShares = { ...current.manualShares };
      delete nextShares[memberId];
      return { ...current, participants: current.participants.filter((id) => id !== memberId), manualShares: nextShares };
    });
    setFormError("");
  }

  function changeSplitMode(nextMode: ExpenseDraft["splitMode"]) {
    update({ splitMode: nextMode });
    setFormError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setErrorField("");
    if (savedExpense?.settlementRunId) {
      setFormError("Kapanmış dönemdeki harcamalar düzenlenemez.");
      return;
    }

    if (!amountCents) {
      fieldError("expense-amount", "Geçerli bir toplam tutar gir.");
      return;
    }
    if (description.trim().length < 2 || description.trim().length > 160) {
      fieldError("expense-description", "2 ile 160 karakter arasında bir açıklama gir.");
      return;
    }
    if (!payerId || participantIds.length === 0) {
      setFormError("Ödeyen kişiyi ve en az bir katılımcıyı seç.");
      document.getElementById("expense-people")?.focus();
      return;
    }
    const shares = custom ? custom.shares : splitAmount(amountCents, participantIds);
    if (!shares) return;

    setSaving(true);
    const participantShares = [...shares].map(([memberId, shareCents]) => ({ memberId, amountCents: shareCents }));
    const input = { payerId, amountCents, description: description.trim(), category, expenseDate: date, participantIds, participantShares };
    const result = save ? await save(input, { ...draft, repeat }) : await saveExpense(household, data, expenseId, input, draft.attempt);
    setSaving(false);
    if (result.saved) {
      onSaved(repeat);
      return;
    }
    update({ attempt: result.attempt });
    setFormError(householdErrorMessage(result.error, "Harcama kaydedilemedi."));
  }

  return (
    <DashboardDialog className="expense-modal" labelledBy="expense-modal-title" onDismiss={close}>
      <header className="modal-header">
        <div><h2 id="expense-modal-title">{title ?? (expenseId ? "Harcamayı düzenle" : "Harcama ekle")}</h2></div>
        <button className="icon-button" aria-label="Taslağı sakla ve formu kapat" disabled={saving} onClick={close} type="button"><X aria-hidden="true" size={20} /></button>
      </header>

      <form id="expense-form" className="expense-modal__body" onSubmit={submit}>
        {kept && (
          <p className="expense-kept-draft">
            Kaydetmediğin bilgiler duruyor.
            <button className="text-action" disabled={saving} onClick={onRestart} type="button">Baştan başla</button>
          </p>
        )}
        <div className="expense-form-group">
          <div className="expense-amount-heading">
            <label htmlFor="expense-amount">Toplam tutar (TL)</label>
            <button className="text-action amount-formula-toggle" type="button" aria-pressed={expenseFormula} aria-controls="expense-amount" onClick={() => setExpenseFormula(!expenseFormula)}><Calculator size={16} aria-hidden="true" /> {expenseFormula ? "Tutar gir" : "Hesapla"}</button>
          </div>
          <div className="field-label">
            <AmountInput
              id="expense-amount"
              initialFocus
              formula={expenseFormula}
              aria-invalid={errorField === "expense-amount" || undefined}
              aria-describedby={errorField === "expense-amount" ? "expense-form-error" : expenseFormula ? "expense-formula-hint" : undefined}
              onValueChange={(value) => {
                update({ amount: value });
                setFormError("");
                setErrorField("");
              }}
              placeholder="0,00"
              required
              value={amount}
            />
            {errorField === "expense-amount" && <span className="form-error" id="expense-form-error" role="alert">{formError}</span>}
            {expenseFormula && <p className="debt-payment-hint" id="expense-formula-hint">Örneğin 150+27 yaz. Alanı bıraktığında sonuç görünür.</p>}
          </div>
          <div className="field-label">
            <label htmlFor="expense-description">Açıklama</label>
            <input id="expense-description" name="description" aria-invalid={errorField === "expense-description" || undefined} aria-describedby={errorField === "expense-description" ? "expense-form-error" : undefined} onChange={(event) => { update({ description: event.target.value }); if (errorField === "expense-description") { setErrorField(""); setFormError(""); } }} placeholder="Örn. Market alışverişi" required maxLength={160} value={description} />
            {errorField === "expense-description" && <span className="form-error" id="expense-form-error" role="alert">{formError}</span>}
          </div>
          <div className="form-two-col">
            <label className="field-label">Kategori
              <select onChange={(event) => update({ category: event.target.value })} value={category}><option>Genel</option><option>Market</option><option>Fatura</option><option>Ev</option><option>Ulaşım</option><option>Dışarıda yemek</option></select>
            </label>
            {!schedule && <label className="field-label">Tarih
              <input onChange={(event) => update({ date: event.target.value })} required max="9999-12-31" type="date" value={date} />
            </label>}
          </div>
          {schedule}
        </div>

        <div className="expense-form-group">
          <label className="field-label">Toplamı kim {schedule ? "öder" : "ödedi"}?
            <select id="expense-people" onChange={(event) => update({ payer: event.target.value })} value={payerId}>{options.payers.map((member) => <option key={member.id} value={member.id}>{member.name}{member.active ? "" : " · ayrıldı"}</option>)}</select>
          </label>
          <fieldset className="participants-field">
            <legend>Harcamaya kimler katılıyor?</legend>
            <div className="participant-chips">
              {options.participants.map((member) => (
                <label className="participant-chip" key={member.id}>
                  <input checked={participantIds.includes(member.id)} onChange={() => toggleParticipant(member.id)} type="checkbox" />
                  <Check className="segment-check" size={15} aria-hidden="true" />
                  <span>{member.name}{member.active ? "" : " · ayrıldı"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="share-mode-fieldset">
            <legend>Paylaşım şekli</legend>
            <div className="share-mode-switch" role="group" aria-label="Harcama paylaşım şekli">
              <button aria-pressed={splitMode === "equal"} onClick={() => changeSplitMode("equal")} type="button">{splitMode === "equal" && <Check className="segment-check" size={14} aria-hidden="true" />}Eşit paylaş</button>
              <button aria-pressed={splitMode === "custom"} onClick={() => changeSplitMode("custom")} type="button">{splitMode === "custom" && <Check className="segment-check" size={14} aria-hidden="true" />}Kişi başı tutar</button>
            </div>
          </fieldset>
          {custom && (
            <section className="share-amount-section" aria-labelledby="share-amount-title">
              <div className="expense-amount-heading">
                <h3 id="share-amount-title">Kişi payları</h3>
                <button className="text-action amount-formula-toggle" aria-pressed={shareFormula} onClick={() => setShareFormula(!shareFormula)} type="button"><Calculator size={16} aria-hidden="true" /> {shareFormula ? "Tutar gir" : "Payları hesapla"}</button>
              </div>
              {shareFormula && <p className="share-amount-hint">Örneğin 50+25 yaz. Alanı bıraktığında sonuç görünür.</p>}
              {participantIds.length === 0 ? (
                <p className="share-amount-hint">Önce harcamaya katılacak kişileri seç.</p>
              ) : (
                <div className="share-amount-list">
                  {options.participants.filter((member) => participantIds.includes(member.id)).map((member) => {
                    const isManual = Object.hasOwn(manualShares, member.id);
                    const shareCents = custom.shares?.get(member.id);
                    return (
                      <label className="share-amount-row" key={member.id}>
                        <span>{member.name}<small>{isManual ? "Sabit pay" : custom.saved ? "Kayıtlı pay" : "Otomatik pay"}</small></span>
                        <span className="share-input-wrap">
                          <AmountInput
                            allowZero
                            formula={shareFormula}
                            name={`share-${member.id}`}
                            aria-label={`${member.name} payı`}
                            onValueChange={(value) => {
                              setDraft((current) => ({ ...current, manualShares: { ...current.manualShares, [member.id]: value } }));
                              setFormError("");
                            }}
                            value={isManual ? manualShares[member.id] : shareCents === undefined ? "" : formatAmountInput(shareCents)}
                          />
                          <span aria-hidden="true">₺</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
              {participantIds.length > 0 && (
                <>
                  {amountCents && (
                    <dl className="share-totals">
                      <div><dt>Harcama toplamı</dt><dd>{formatCurrency(amountCents)}</dd></div>
                      {custom.automaticCents !== null && <div><dt>Otomatik dağıtılan</dt><dd>{formatCurrency(custom.automaticCents)}</dd></div>}
                    </dl>
                  )}
                  <p className="share-amount-hint">
                    {amountCents
                      ? "Elle girdiğin paylar sabit kalır. Kalan tutar diğer katılımcılara eşit dağılır."
                      : "Payları hesaplamak için toplam tutarı gir."}
                  </p>
                </>
              )}
              <div aria-live="polite">
                {shareError && <p className="form-error">{shareError}</p>}
              </div>
            </section>
          )}
          {canRepeat && (
            <div className="expense-repeat">
              <label className="settings-switch-label">
                <span>Her ay tekrarla</span>
                <input aria-describedby="expense-repeat-hint" checked={repeat} disabled={inFuture} onChange={(event) => {
                  const hint = event.target.closest(".expense-repeat");
                  update({ repeat: event.target.checked });
                  window.requestAnimationFrame(() => hint?.scrollIntoView({ block: "nearest" }));
                }} role="switch" type="checkbox" />
                <span className="settings-switch" aria-hidden="true" />
              </label>
              <p className="share-amount-hint" id="expense-repeat-hint">
                {inFuture ? "İleri tarihli harcama tekrarlanamaz."
                  : repeat && day ? `Bu harcama şimdi eklenir. Sonra her ayın ${day}. günü hatırlatılır, onaylamadan eklenmez.${day > 28 ? " Kısa aylarda ayın son günü sayılır." : ""}`
                  : "Kira, internet veya aidat gibi giderler için."}
              </p>
            </div>
          )}
        </div>
      </form>

      <footer className="expense-modal__footer">
        {formError && !errorField && <p className="form-error" id="expense-form-error" role="alert">{formError}</p>}
        <button className="primary-action" disabled={saving || Boolean(shareError)} form="expense-form" type="submit" aria-busy={saving}>
          {saving ? "Kaydediliyor…" : submitLabel ?? (expenseId ? "Değişiklikleri kaydet" : "Harcamayı kaydet")}
        </button>
      </footer>
    </DashboardDialog>
  );
}
