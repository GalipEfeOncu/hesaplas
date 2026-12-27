import { useState } from "react";
import { householdErrorMessage } from "@/features/household/errors";
import { enablePush, postponePushQuestion } from "@/features/push/device";
import DashboardDialog from "./dashboard-dialog";

/** Comes before the browser's own question: iPhone and Firefox show that one only after a tap, and a refusal there is final. */
export default function PushQuestionDialog({ onClose }: { onClose: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function close(message = "") {
    if (busy) return;
    postponePushQuestion();
    onClose(message);
  }

  async function turnOn() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const status = await enablePush();
      if (status !== "on") postponePushQuestion();
      onClose(status === "on" ? "Bildirimler bu cihazda açıldı." : "Bildirimler kapalı kaldı. Ayarlar → Telefon bildirimleri’nden açabilirsin.");
    } catch (failure) {
      setError(householdErrorMessage(failure, "Bildirimler açılamadı. Tekrar dene."));
      setBusy(false);
    }
  }

  return (
    <DashboardDialog className="delete-modal" labelledBy="push-question-title" describedBy="push-question-description" onDismiss={close}>
      <h2 id="push-question-title">Bildirimleri açalım mı?</h2>
      <p id="push-question-description">
        Payının olduğu harcamaları, sana yapılan ödemeleri ve temizlik sıranı kaçırmazsın. Bildirimde tutar ve açıklama görünmez.
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="delete-modal-actions">
        <button className="secondary-action" disabled={busy} onClick={() => close()} type="button">Şimdi değil</button>
        <button className="primary-action" aria-disabled={busy} data-dialog-focus onClick={() => void turnOn()} type="button">{busy ? "Açılıyor…" : "Bildirimleri aç"}</button>
      </div>
    </DashboardDialog>
  );
}
