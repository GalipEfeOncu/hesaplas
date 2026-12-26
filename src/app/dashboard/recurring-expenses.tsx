import { Plus, Repeat, Trash2, X } from "lucide-react";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { formatCurrency } from "@/features/household/calculations";
import type { ExpenseInput } from "@/features/household/data-service";
import { householdErrorMessage } from "@/features/household/errors";
import { localDateInputValue } from "@/features/household/local-date";
import type { useHouseholdData } from "@/features/household/use-household-data";
import {
  confirmRecurringExpense, deleteRecurringExpense, saveRecurringExpense, skipRecurringExpense,
  type DueRecurringExpense, type RecurringExpense, type RecurringExpenses as Recurring,
} from "@/features/recurring/data-service";
import DashboardDialog, { useReturnFocus } from "./dashboard-dialog";
import { newExpenseDraft, type ExpenseDraft } from "./expense-draft";
import ExpenseForm from "./expense-form";
import { createExpenseOnce, type OpenData, type SaveResult } from "./household-writes";
import { draftFromTemplate, fixedShareIds, formerMembers, inputFromTemplate } from "./recurring-draft";
import "./recurring-expenses.css";

type Household = Pick<ReturnType<typeof useHouseholdData>, "remote" | "refreshAfterWrite" | "updateOpen" | "refreshRecurring">;
type TemplateForm = { id: string; day: number; draft: ExpenseDraft };
type OpenDialog =
  | { kind: "list" }
  | { kind: "confirm"; due: DueRecurringExpense; draft: ExpenseDraft; fresh: ExpenseDraft; kept: boolean }
  | { kind: "edit"; template: RecurringExpense | null; form: TemplateForm; fresh: TemplateForm; kept: boolean; fromList: boolean }
  | { kind: "remove"; template: RecurringExpense };

const shortDate = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" });
const monthName = new Intl.DateTimeFormat("tr-TR", { month: "long" });
const nameList = new Intl.ListFormat("tr-TR");
const days = Array.from({ length: 31 }, (_, index) => index + 1);
const localDate = (value: string) => new Date(`${value}T12:00:00`);

const none: Recurring = { templates: [], due: [] };
/** Takes the focus when the control that had it is gone. */
const feedTitle: RefObject<HTMLElement | null> = { get current() { return document.getElementById("activity-title"); } };

/** Shows what waits for an answer above the activity feed. The feed gets the button that opens the list, once there is one. */
export default function RecurringExpenses({ household, data, memberNames, recurring, onStatus, children }: {
  household: Household;
  data: OpenData;
  memberNames: Record<string, string>;
  /** Undefined while it loads and where it is not available. */
  recurring: Recurring | undefined;
  onStatus: (message: string) => void;
  children: (entry: ReactNode) => ReactNode;
}) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listStatus, setListStatus] = useState("");
  const expenseDrafts = useRef(new Map<string, ExpenseDraft>());
  const templateForms = useRef(new Map<string | null, TemplateForm>());
  const rememberFocus = useReturnFocus(Boolean(dialog), feedTitle);

  const { householdId, memberId } = data.session;
  const { templates, due } = recurring ?? none;
  const stopped = templates.filter((template) => template.status === "member_left");
  const today = localDateInputValue();
  const payerLabel = (template: RecurringExpense) =>
    template.payerId === memberId ? "Sen ödersin" : `${memberNames[template.payerId] ?? "Bilinmeyen"} öder`;
  const dueKey = (item: DueRecurringExpense) => `${item.template.id}:${item.period}`;

  function show(next: OpenDialog) {
    if (!dialog) {
      rememberFocus();
      onStatus("");
    }
    setError("");
    setListStatus("");
    setDialog(next);
  }

  function closeList() {
    setError("");
    setDialog(null);
  }

  function openForm(template: RecurringExpense | null) {
    const kept = templateForms.current.get(template?.id ?? null);
    const fresh = template
      ? { id: template.id, day: template.dayOfMonth, draft: draftFromTemplate(template, data.members, today) }
      : { id: crypto.randomUUID(), day: Number(today.slice(8)), draft: newExpenseDraft(data.members, memberId) };
    show({ kind: "edit", template, form: kept ?? fresh, fresh, kept: Boolean(kept), fromList: dialog?.kind === "list" });
  }

  function openConfirm(due: DueRecurringExpense) {
    const kept = expenseDrafts.current.get(dueKey(due));
    const fresh = draftFromTemplate(due.template, data.members, due.dueOn);
    show({ kind: "confirm", due, draft: kept ?? fresh, fresh, kept: Boolean(kept) });
  }

  function closeConfirm(due: DueRecurringExpense, draft: ExpenseDraft | null) {
    if (draft) expenseDrafts.current.set(dueKey(due), draft);
    else expenseDrafts.current.delete(dueKey(due));
    setDialog(null);
  }

  function closeForm(draft: ExpenseDraft | null) {
    if (dialog?.kind !== "edit") return;
    const key = dialog.template?.id ?? null;
    if (draft) templateForms.current.set(key, { ...dialog.form, draft });
    else templateForms.current.delete(key);
    setDialog(dialog.fromList ? { kind: "list" } : null);
  }

  /** The lists are refreshed before a dialog closes, also after a failure: a housemate may have been faster. */
  async function run(action: () => Promise<void>, failure: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setListStatus("");
    try {
      await action();
      return true;
    } catch (cause) {
      setError(householdErrorMessage(cause, failure));
      return false;
    } finally {
      await household.refreshRecurring();
      setBusy(false);
    }
  }

  async function skip(item: DueRecurringExpense) {
    onStatus("");
    if (await run(() => skipRecurringExpense(householdId, item), "Bu ay atlanamadı. Tekrar dene.")) {
      expenseDrafts.current.delete(dueKey(item));
      onStatus(`${item.template.description} için ${monthName.format(localDate(item.period))} atlandı. Gerekirse harcamayı elle ekleyebilirsin.`);
      feedTitle.current?.focus({ preventScroll: true });
    }
  }

  async function setActive(template: RecurringExpense, active: boolean) {
    const saved = await run(async () => saveRecurringExpense(householdId, template.id, inputFromTemplate(template, data.members, active)),
      "Değişiklik kaydedilemedi. Tekrar dene.");
    if (saved) setListStatus(active ? `${template.description} devam ediyor.` : `${template.description} duraklatıldı.`);
  }

  async function remove(template: RecurringExpense) {
    if (!await run(() => deleteRecurringExpense(householdId, template.id), "Tekrarlayan gider silinemedi. Tekrar dene.")) return;
    templateForms.current.delete(template.id);
    setListStatus(`${template.description} silindi.`);
    setDialog({ kind: "list" });
  }

  async function confirm(item: DueRecurringExpense, input: ExpenseInput, draft: ExpenseDraft) {
    const result = await createExpenseOnce(data.session, input, draft.attempt,
      (_, expenseId, content) => confirmRecurringExpense(householdId, item, expenseId, content));
    household.refreshAfterWrite();
    await household.refreshRecurring();
    return result;
  }

  async function saveTemplate(template: RecurringExpense | null, { id, day }: TemplateForm, input: ExpenseInput, draft: ExpenseDraft): Promise<SaveResult> {
    try {
      await saveRecurringExpense(householdId, id, {
        ...input, dayOfMonth: day, fixedMemberIds: fixedShareIds(draft), active: template?.status !== "paused",
      });
      return { saved: true };
    } catch (cause) {
      return { saved: false, error: cause, attempt: null };
    } finally {
      await household.refreshRecurring();
    }
  }

  function formSchedule({ template, form }: Extract<OpenDialog, { kind: "edit" }>) {
    const former = template ? formerMembers(template, data.members) : [];
    const payerLeft = template && !data.members.some((member) => member.active && member.id === template.payerId);
    return (
      <>
        {former.length > 0 && (
          <p className="recurring-form-note">
            {nameList.format(former)} evden ayrıldı.{payerLeft && " Ödeyen olarak sen seçildin."} Ödeyeni ve paylaşanları kontrol et.
          </p>
        )}
        <label className="field-label">Ayın kaçında?
          <select value={form.day} onChange={(event) => {
            const day = Number(event.target.value);
            setDialog((current) => current?.kind === "edit" ? { ...current, form: { ...current.form, day } } : current);
          }}>
            {days.map((day) => <option key={day} value={day}>{day}</option>)}
          </select>
        </label>
        <p className="form-hint">
          {form.day > 28 && "Kısa aylarda ayın son günü sayılır. "}Günü gelince burada hatırlatılır. Sen veya bir ev arkadaşın onaylamadan harcama eklenmez.
        </p>
      </>
    );
  }

  return (
    <>
      {error && !dialog && <p className="inline-error" role="alert">{error}</p>}
      {(due.length > 0 || stopped.length > 0) && (
        <section className="recurring-due" aria-label="Günü gelen giderler">
          <ul>
            {due.map((item) => {
              const { template, period, dueOn } = item;
              const month = monthName.format(localDate(period));
              const skipLabel = period.slice(0, 7) === today.slice(0, 7) ? "Bu ay atla" : `${month} ayını atla`;
              return (
                <li key={dueKey(item)}>
                  <div>
                    <h2>{template.description} zamanı</h2>
                    <p><time dateTime={dueOn}>{shortDate.format(localDate(dueOn))}</time> · <strong>{formatCurrency(template.amountCents)}</strong> · {payerLabel(template)}</p>
                  </div>
                  <div className="recurring-actions">
                    <button className="secondary-action" aria-label={`${template.description}, ${month}: Kontrol et ve ekle`} type="button"
                      onClick={() => openConfirm(item)}>
                      Kontrol et ve ekle
                    </button>
                    <button className="text-action" aria-disabled={busy} type="button" onClick={() => void skip(item)}
                      aria-label={`${template.description}: ${skipLabel}`}>
                      {skipLabel}
                    </button>
                  </div>
                </li>
              );
            })}
            {stopped.map((template) => (
              <li key={template.id}>
                <div>
                  <h2>{template.description} duraklatıldı</h2>
                  <p>{stoppedText(formerMembers(template, data.members))}</p>
                </div>
                <div className="recurring-actions">
                  <button className="secondary-action" aria-label={`${template.description}: Düzenle`} onClick={() => openForm(template)} type="button">Düzenle</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {children(templates.length > 0 && (
        <button className="icon-button" aria-label="Tekrarlayan giderler" onClick={() => show({ kind: "list" })} title="Tekrarlayan giderler" type="button">
          <Repeat aria-hidden="true" size={20} />
        </button>
      ))}

      {dialog?.kind === "list" && (
        <DashboardDialog className="payment-modal" labelledBy="recurring-title" onDismiss={closeList}>
          <header className="modal-header">
            <h2 id="recurring-title">Tekrarlayan giderler</h2>
            <button className="icon-button" aria-label="Kapat" onClick={closeList} type="button"><X aria-hidden="true" size={20} /></button>
          </header>
          <div className="payment-modal__body recurring-list">
            {error && <p className="inline-error" role="alert">{error}</p>}
            <p className="visually-hidden" role="status">{listStatus}</p>
            {templates.length === 0
              ? <p>Kira, internet veya aidat gibi her ay ödenenleri ekle. Günü gelince hatırlatılır.</p>
              : <ul>
                {templates.map((template) => {
                  const former = formerMembers(template, data.members);
                  return (
                    <li key={template.id}>
                      <h3>{template.description}</h3>
                      <p><strong>{formatCurrency(template.amountCents)}</strong> · Her ayın {template.dayOfMonth}. günü · {payerLabel(template)} · {template.participants.length} kişi</p>
                      {template.status === "member_left" || former.length > 0
                        ? <p className="recurring-state">Duraklatıldı. {stoppedText(former, template.status === "paused")}</p>
                        : template.status === "paused" && <p className="recurring-state">Duraklatıldı</p>}
                      <div className="recurring-actions">
                        <button className="secondary-action" aria-label={`${template.description}: Düzenle`} disabled={busy} onClick={() => openForm(template)} type="button">Düzenle</button>
                        {template.status !== "member_left" && former.length === 0 && (
                          <button className="secondary-action" aria-disabled={busy} type="button"
                            aria-label={`${template.description}: ${template.status === "paused" ? "Devam ettir" : "Duraklat"}`}
                            onClick={() => void setActive(template, template.status === "paused")}>
                            {template.status === "paused" ? "Devam ettir" : "Duraklat"}
                          </button>
                        )}
                        <button className="text-action" aria-label={`${template.description}: Sil`} disabled={busy} onClick={() => show({ kind: "remove", template })} type="button">Sil</button>
                      </div>
                    </li>
                  );
                })}
              </ul>}
            <button className="primary-action" disabled={busy} onClick={() => openForm(null)} type="button"><Plus aria-hidden="true" size={18} /> Tekrarlayan gider ekle</button>
          </div>
        </DashboardDialog>
      )}

      {dialog?.kind === "edit" && (
        <ExpenseForm
          key={dialog.kept ? "kept" : "fresh"}
          household={household}
          data={data}
          expenseId={null}
          initialDraft={dialog.form.draft}
          freshDraft={dialog.fresh.draft}
          kept={dialog.kept}
          title={dialog.template ? "Tekrarlayan gideri düzenle" : "Tekrarlayan gider ekle"}
          submitLabel="Kaydet"
          schedule={formSchedule(dialog)}
          save={(input, draft) => saveTemplate(dialog.template, dialog.form, input, draft)}
          onClose={(draft) => closeForm(draft ?? (dialog.form.day === dialog.fresh.day ? null : dialog.fresh.draft))}
          onRestart={() => setDialog({ ...dialog, form: dialog.fresh, kept: false })}
          onSaved={() => {
            if (dialog.fromList) setListStatus("Tekrarlayan gider kaydedildi.");
            else onStatus("Tekrarlayan gider kaydedildi.");
            closeForm(null);
          }}
        />
      )}

      {dialog?.kind === "confirm" && (
        <ExpenseForm
          key={dialog.kept ? "kept" : "fresh"}
          household={household}
          data={data}
          expenseId={null}
          initialDraft={dialog.draft}
          freshDraft={dialog.fresh}
          kept={dialog.kept}
          title={`${monthName.format(localDate(dialog.due.period))} kaydını kontrol et`}
          submitLabel="Onayla ve ekle"
          save={(input, draft) => confirm(dialog.due, input, draft)}
          onClose={(draft) => closeConfirm(dialog.due, draft)}
          onRestart={() => setDialog({ ...dialog, draft: dialog.fresh, kept: false })}
          onSaved={() => { onStatus("Harcama eklendi."); closeConfirm(dialog.due, null); }}
        />
      )}

      {dialog?.kind === "remove" && (
        <DashboardDialog className="delete-modal" alert labelledBy="recurring-remove-title" describedBy="recurring-remove-description"
          onDismiss={() => { if (!busy) show({ kind: "list" }); }}>
          <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
          <h2 id="recurring-remove-title">Tekrarlayan gideri sil?</h2>
          <p id="recurring-remove-description"><strong>“{dialog.template.description}”</strong> artık hatırlatılmaz. Daha önce eklenen harcamalar silinmez.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="delete-modal-actions">
            <button className="secondary-action" data-dialog-focus disabled={busy} onClick={() => show({ kind: "list" })} type="button">Vazgeç</button>
            <button className="delete-confirm-action" disabled={busy} onClick={() => void remove(dialog.template)} type="button">{busy ? "Siliniyor…" : "Gideri sil"}</button>
          </div>
        </DashboardDialog>
      )}
    </>
  );
}

/** A template that someone paused by hand stays paused after it is edited. */
function stoppedText(former: string[], pausedByHand = false) {
  return former.length > 0
    ? `${nameList.format(former)} evden ayrıldı. ${pausedByHand ? "Önce yerine geçecek kişiyi seç, sonra devam ettir." : "Yerine geçecek kişiyi seçince devam eder."}`
    : "Kişileri kontrol edip kaydedince devam eder.";
}
