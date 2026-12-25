"use client";

import { Download, Image as ImageIcon, Share2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { countCleanings } from "@/features/cleaning/data-service";
import { buildMonthCard, type MonthCard } from "@/features/household/month-card";
import { drawMonthCard } from "@/features/household/month-card-image";
import type { MonthSummary } from "@/features/household/month-summary";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";

type Props = {
  summary: MonthSummary;
  /** YYYY-MM */
  month: string;
  monthName: string;
  unfinished: boolean;
  householdName: string;
  sample: boolean;
  /** The household whose cleanings are counted; absent for data that lives only in this browser. */
  cleaningHouseholdId?: string;
};

export default function MonthCardAction(props: Props) {
  const [open, setOpen] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const rememberFocus = useReturnFocus(open, action);
  return <>
    <button className="text-action summary-card-action" ref={action} type="button" onClick={() => { rememberFocus(); setOpen(true); }}>
      <ImageIcon aria-hidden="true" size={18} /> Ay kartını paylaş
    </button>
    {/* Outside the summary panel, whose text styles would reach into the dialog. */}
    {open && createPortal(<MonthCardDialog {...props} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

function MonthCardDialog({ summary, month, monthName, unfinished, householdName, sample, cleaningHouseholdId, onClose }: Props & { onClose: () => void }) {
  const [showTotal, setShowTotal] = useState(false);
  const [showNames, setShowNames] = useState(false);
  const [cleanings, setCleanings] = useState<number | "failed" | undefined>(cleaningHouseholdId ? undefined : 0);
  const [image, setImage] = useState<{ card: MonthCard; file: File; url: string; description: string }>();
  const [failedCard, setFailedCard] = useState<MonthCard>();
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!cleaningHouseholdId) return;
    const controller = new AbortController();
    countCleanings(cleaningHouseholdId, month, controller.signal).then(setCleanings, () => {
      if (!controller.signal.aborted) setCleanings("failed");
    });
    return () => controller.abort();
  }, [cleaningHouseholdId, month]);

  const card = useMemo(() => cleanings === undefined ? undefined : buildMonthCard({
    summary, month: monthName, unfinished, sample, cleaningCount: cleanings === "failed" ? 0 : cleanings, householdName, showTotal, showNames,
  }), [cleanings, householdName, monthName, sample, showNames, showTotal, summary, unfinished]);

  useEffect(() => {
    if (!card) return;
    let current = true;
    drawMonthCard(card).then(({ blob, description }) => {
      if (!current) return;
      const file = new File([blob], `hesaplas-${month}.png`, { type: "image/png" });
      setImage({ card, file, url: URL.createObjectURL(file), description });
    }, () => { if (current) setFailedCard(card); });
    return () => { current = false; };
  }, [card, month]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  const failed = card !== undefined && failedCard === card;
  // An image of the previous choice must never be shared while the new one is being drawn.
  const ready = image !== undefined && image.card === card;
  const canShare = image !== undefined && Boolean(navigator.canShare?.({ files: [image.file] }));

  function download() {
    if (!image) return;
    const link = document.createElement("a");
    link.href = image.url;
    link.download = image.file.name;
    link.click();
    setNotice("Görsel indirildi.");
  }

  async function share() {
    if (!image || !ready) return;
    setNotice("");
    if (!canShare) return download();
    try {
      await navigator.share({ files: [image.file] });
    } catch (failure) {
      // The person closed the share sheet, or it is still open from the first tap.
      if (failure instanceof DOMException && (failure.name === "AbortError" || failure.name === "InvalidStateError")) return;
      download();
    }
  }

  return (
    <DashboardDialog className="payment-modal" labelledBy="month-card-title" onDismiss={onClose}>
      <header className="modal-header">
        <div><h2 id="month-card-title">{monthName} kartı</h2></div>
        <button className="icon-button" aria-label="Kartı kapat" onClick={onClose} data-dialog-focus type="button"><X aria-hidden="true" size={20} /></button>
      </header>
      <div className="payment-modal__body">
        <div className="month-card-preview" aria-busy={!ready && !failed}>
          {failed
            ? <p className="form-error" role="alert">Kart hazırlanamadı. Pencereyi kapatıp tekrar dene.</p>
            : image
              // The preview is the shared file itself, so an optimized copy would defeat its purpose.
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={image.url} alt={image.description} width={1080} height={1350} />
              : <p role="status">Kart hazırlanıyor…</p>}
        </div>
        {cleanings === "failed" && <p className="month-card-note">Temizlik sayısı alınamadığı için kartta yok.</p>}
        <label className="settings-switch-label month-card-switch"><span>Toplam tutarı göster</span>
          <input type="checkbox" role="switch" checked={showTotal} onChange={(event) => setShowTotal(event.target.checked)} /><span className="settings-switch" aria-hidden="true" /></label>
        <label className="settings-switch-label month-card-switch"><span>Ev adını ve kişileri göster</span>
          <input type="checkbox" role="switch" checked={showNames} onChange={(event) => setShowNames(event.target.checked)} /><span className="settings-switch" aria-hidden="true" /></label>
        <p className="month-card-note">Kart bu cihazda hazırlanır. Borç ve bakiye hiçbir zaman yer almaz.</p>
      </div>
      <footer className="expense-modal__footer">
        <p className="month-card-note" role="status">{notice}</p>
        <button className="primary-action form-submit" disabled={!ready || failed} onClick={() => void share()} type="button">
          {image && !canShare ? <><Download aria-hidden="true" size={18} /> Görseli indir</> : <><Share2 aria-hidden="true" size={18} /> Görseli paylaş</>}
        </button>
      </footer>
    </DashboardDialog>
  );
}
