import { useRef, useState } from "react";
import { Bell } from "lucide-react";
import { householdErrorMessage } from "@/features/household/errors";
import { sendPaymentReminder } from "@/features/push/device";

/** Shown only to the person who is owed. The server limits how often anyone can be reminded. */
export function PaymentReminder({ householdId, memberId, memberName }: { householdId: string; memberId: string; memberName: string }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState("");
  const status = useRef<HTMLParagraphElement>(null);

  async function send() {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const delivered = await sendPaymentReminder(householdId, memberId);
      setSent(delivered);
      setNotice(delivered
        ? "Nazik bir hatırlatma gönderildi. Bildirimde adın ve tutar yer almaz."
        : "Hatırlatma iletilemedi; bu kişiye şu anda uygulamadan bildirim gönderilemiyor.");
      if (delivered) status.current?.focus();
    } catch (failure) {
      setNotice(householdErrorMessage(failure, "Hatırlatma gönderilemedi. Tekrar dene."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="transfer-reminder">
      {!sent && <button className="text-action" type="button" aria-disabled={busy} aria-label={`${memberName} kişisine ödemeyi hatırlat`} onClick={() => void send()}><Bell aria-hidden="true" size={15} /> {busy ? "Gönderiliyor…" : "Hatırlat"}</button>}
      <p role="status" ref={status} tabIndex={-1}>{notice}</p>
    </div>
  );
}
