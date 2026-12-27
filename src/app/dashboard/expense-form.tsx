import { Calculator, Check, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { parseAmountToCents, splitAmount } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import DateField from "../_components/date-field";
import { personClass } from "../_components/person";
import AmountInput from "./amount-input";
import DashboardDialog from "./dashboard-dialog";
import { customExpenseShares, expenseMemberOptions, type ExpenseDraft } from "./expense-draft";
import { istanbulToday } from "./new-expense";
import ParticipantSplit from "./participant-split";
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
  const [formula, setFormula] = useState(false);
  const [formError, setFormError] = useState("");
  const [errorField, setErrorField] = useState("");
  const [saving, setSaving] = useState(false);
  const payerRow = useRef<HTMLDivElement>(null);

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

  // The names can be wider than the screen, and the payer may be the last one.
  useEffect(() => {
    const row = payerRow.current;
    const chosen = row?.querySelector("input:checked")?.parentElement;
    if (row && chosen) row.scrollLeft = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
  }, []);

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
    const result = save ? await save(input, { ...draft, repeat }) : await saveExpense(household, data, expenseId, input, draft.attempt, draft.seenUpdatedAt);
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
        <div className="expense-amount">
          <span aria-hidden="true">₺</span>
          <label className="visually-hidden" htmlFor="expense-amount">Toplam tutar (TL)</label>
          <AmountInput
            id="expense-amount"
            initialFocus
            formula={formula}
            aria-invalid={errorField === "expense-amount" || undefined}
            aria-describedby={errorField === "expense-amount" ? "expense-form-error" : formula ? "expense-formula-hint" : undefined}
            onValueChange={(value) => {
              update({ amount: value });
              setFormError("");
              setErrorField("");
            }}
            placeholder="0,00"
            required
            value={amount}
          />
          <button className="icon-button" type="button" aria-label="Hesaplayarak gir" aria-pressed={formula} title="Hesaplayarak gir" onClick={() => {
            setFormula(!formula);
            document.getElementById("expense-amount")?.focus();
          }}><Calculator aria-hidden="true" size={22} /></button>
        </div>
        {errorField === "expense-amount" && <p className="form-error" id="expense-form-error" role="alert">{formError}</p>}
        {formula && <p className="form-hint" id="expense-formula-hint">Tutarlara işlem yazabilirsin, örneğin 320+45,50. Alandan çıkınca sonuç görünür.</p>}

        <div className="expense-details">
          <div className="field-label">
            <label htmlFor="expense-description">Açıklama</label>
            <input id="expense-description" name="description" aria-invalid={errorField === "expense-description" || undefined} aria-describedby={errorField === "expense-description" ? "expense-form-error" : undefined} onChange={(event) => { update({ description: event.target.value }); if (errorField === "expense-description") { setErrorField(""); setFormError(""); } }} placeholder="Örn. Market alışverişi" required maxLength={160} value={description} />
            {errorField === "expense-description" && <span className="form-error" id="expense-form-error" role="alert">{formError}</span>}
          </div>
          <div className={schedule ? undefined : "form-two-col"}>
            <label className="field-label">Kategori
              <select onChange={(event) => update({ category: event.target.value })} value={category}><option>Genel</option><option>Market</option><option>Fatura</option><option>Ev</option><option>Ulaşım</option><option>Dışarıda yemek</option></select>
            </label>
            {!schedule && <label className="field-label">Tarih
              <DateField onChange={(event) => update({ date: event.target.value })} required max="9999-12-31" value={date} />
            </label>}
          </div>
          {schedule}
        </div>

        <fieldset className="expense-group" id="expense-people" tabIndex={-1}>
          <legend>Kim {schedule ? "öder" : "ödedi"}?</legend>
          <div className="payer-row" ref={payerRow}>
            {options.payers.map((member) => (
              <label className={personClass(data.members, member.id)} key={member.id}>
                <input checked={payerId === member.id} name="payer" onChange={() => update({ payer: member.id })} type="radio" value={member.id} />
                {payerId === member.id && <Check aria-hidden="true" size={18} strokeWidth={2.25} />}
                {member.name}{!member.active && " (ayrıldı)"}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="expense-group">
          <legend className="visually-hidden">Kimler paylaşıyor?</legend>
          <div className="split-heading">
            <span aria-hidden="true">Kimler paylaşıyor?</span>
            <div className="choice-row" role="group" aria-label="Paylaşım şekli">
              <button aria-pressed={splitMode === "equal"} onClick={() => changeSplitMode("equal")} type="button">Eşit</button>
              <button aria-pressed={splitMode === "custom"} onClick={() => changeSplitMode("custom")} type="button">Kişi başı tutar</button>
            </div>
          </div>
          <ParticipantSplit
            members={data.members}
            options={options.participants}
            participantIds={participantIds}
            shares={custom ? custom.shares : amountCents && participantIds.length > 0 ? splitAmount(amountCents, participantIds) : null}
            custom={custom && { manualShares, saved: custom.saved }}
            formula={formula}
            onToggle={toggleParticipant}
            onShareChange={(memberId, value) => {
              setDraft((current) => ({ ...current, manualShares: { ...current.manualShares, [memberId]: value } }));
              setFormError("");
            }}
          />
          <div aria-live="polite">{shareError && <p className="form-error">{shareError}</p>}</div>
        </fieldset>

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
            <p className="form-hint" id="expense-repeat-hint">
              {inFuture ? "İleri tarihli harcama tekrarlanamaz."
                : repeat && day ? `Bu harcama şimdi eklenir. Sonra her ayın ${day}. günü hatırlatılır, onaylamadan eklenmez.${day > 28 ? " Kısa aylarda ayın son günü sayılır." : ""}`
                : "Kira, internet veya aidat gibi giderler için."}
            </p>
          </div>
        )}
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
