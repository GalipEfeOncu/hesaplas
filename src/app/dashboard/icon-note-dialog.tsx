import { dismissIconNote, type IconNote } from "@/features/appearance/icon-note";
import { SITE_URL } from "@/lib/brand";
import DashboardDialog from "./dashboard-dialog";

/** The phone keeps the icon it was installed with, so only its owner can replace it. */
export default function IconNoteDialog({ note, onClose }: { note: IconNote; onClose: () => void }) {
  function close() {
    dismissIconNote();
    onClose();
  }

  const address = <strong>{new URL(SITE_URL).host}</strong>;

  return (
    <DashboardDialog className="delete-modal" labelledBy="icon-note-title" describedBy="icon-note-description" onDismiss={close}>
      <h2 id="icon-note-title">Logomuz değişti</h2>
      <div id="icon-note-description">
        <p>Ana ekranındaki Hesaplaş simgesi turuncuysa bir şey yapman gerekmez. Hâlâ koyu renkliyse şöyle yenileyebilirsin:</p>
        <ol>
          <li>Hesaplaş’ı ana ekranından {note === "ios" ? "sil" : "kaldır"}.</li>
          <li>{note === "ios" ? "Safari’de" : "Tarayıcında"} {address} adresini aç.</li>
          <li>{note === "ios" ? <><strong>Paylaş → Ana Ekrana Ekle</strong>’yi seç.</> : <>Menüden <strong>Ana ekrana ekle</strong>’yi seç.</>}</li>
        </ol>
        <p>Kayıtların silinmez. Yeniden giriş yapman ve bildirimleri açman gerekebilir.</p>
      </div>
      <div className="delete-modal-actions delete-modal-actions--single"><button className="primary-action" data-dialog-focus onClick={close} type="button">Tamam</button></div>
    </DashboardDialog>
  );
}
