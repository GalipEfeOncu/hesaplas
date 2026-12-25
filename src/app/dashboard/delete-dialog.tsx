import { Trash2 } from "lucide-react";
import { useState } from "react";
import { formatCurrency } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import DashboardDialog from "./dashboard-dialog";
import { deleteRecord, type Household, type OpenData, type OpenRecord } from "./household-writes";

const copy = {
  expense: { title: "Harcamayı sil", settled: "Kapanmış dönemdeki harcamalar silinemez.", failed: "Harcama silinemedi." },
  payment: { title: "Ödemeyi sil", settled: "Kapanmış dönemdeki ödemeler silinemez.", failed: "Ödeme silinemedi." },
  rejection: { title: "Kaydı kaldır", settled: "Bu ödeme artık onay beklemiyor.", failed: "Ödeme kaydı kaldırılamadı." },
};

export default function DeleteDialog({ household, data, target, memberNames, onClose, onDeleted }: {
  household: Household;
  data: OpenData;
  target: OpenRecord;
  memberNames: Record<string, string>;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const text = copy[target.kind];
  // The recipient can answer while this dialog is open.
  const pending = target.kind !== "expense" && (data.debtPayments.find((payment) => payment.id === target.record.id) ?? target.record).pending;

  function close() {
    if (!deleting) onClose();
  }

  async function confirmDelete() {
    if (deleting) return;
    const records = target.kind === "expense" ? data.expenses : data.debtPayments;
    if (records.find((record) => record.id === target.record.id)?.settlementRunId) {
      setError(text.settled);
      return;
    }

    setDeleting(true);
    setError("");
    try {
      await deleteRecord(household, data, target);
      onDeleted();
    } catch (deleteFailure) {
      setError(householdErrorMessage(deleteFailure, text.failed));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <DashboardDialog className="delete-modal" alert labelledBy="delete-modal-title" describedBy="delete-modal-description" onDismiss={close}>
      <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
      <h2 id="delete-modal-title">{text.title}?</h2>
      <p id="delete-modal-description">
        {target.kind === "expense"
          ? <><strong>“{target.record.description}”</strong> kaydı</>
          : <><strong>{memberNames[target.record.fromMemberId] ?? "Bilinmeyen"} → {memberNames[target.record.toMemberId] ?? "Bilinmeyen"}, {formatCurrency(target.record.amountCents)}</strong> ödeme kaydı</>}
        {" "}ev hesabından kaldırılacak. {pending ? "Onay beklediği için bakiyeler değişmez." : "Bu kayda bağlı açık bakiyeler yeniden hesaplanır."}
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="delete-modal-actions">
        <button className="secondary-action" disabled={deleting} onClick={close} data-dialog-focus type="button">Vazgeç</button>
        <button className="delete-confirm-action" disabled={deleting} onClick={() => void confirmDelete()} type="button">
          {deleting ? "Siliniyor…" : text.title}
        </button>
      </div>
    </DashboardDialog>
  );
}
