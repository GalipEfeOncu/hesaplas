import { Copy } from "lucide-react";
import { useState } from "react";
import { formatCurrency } from "@/features/household/calculations";
import { formatIban } from "@/features/household/iban";

/** Shown only to the person who owes, so they can pay in their own bank app. */
export function PaymentDetails({ recipient, iban, amountCents, reduced }: {
  recipient: string;
  iban?: string;
  amountCents: number;
  /** Pending payments already cover a part of the transfer. */
  reduced: boolean;
}) {
  const [notice, setNotice] = useState("");

  async function copy(text: string, copied: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(copied);
    } catch {
      setNotice("Kopyalama izni alınamadı. IBAN’ı seçip kopyalayabilirsin.");
    }
  }

  if (!iban) return <p className="transfer-details">{recipient} IBAN eklememiş. Ayarlar → Ev ve üyeler bölümünden ekleyebilir.</p>;
  return (
    <div className="transfer-details">
      <p><span>{recipient} · IBAN</span><strong translate="no">{formatIban(iban)}</strong></p>
      <div>
        <button className="text-action" type="button" onClick={() => void copy(iban, "IBAN kopyalandı.")}><Copy aria-hidden="true" size={15} /> IBAN’ı kopyala</button>
        {/* Bank apps expect a decimal comma, and some reject a thousands separator. */}
        <button className="text-action" type="button" onClick={() => void copy((amountCents / 100).toFixed(2).replace(".", ","), `${formatCurrency(amountCents)} kopyalandı.`)}><Copy aria-hidden="true" size={15} /> Tutarı kopyala</button>
      </div>
      {reduced && <p>Onay bekleyen ödemeler düşülünce kalan tutar: {formatCurrency(amountCents)}</p>}
      <p role="status">{notice}</p>
    </div>
  );
}
