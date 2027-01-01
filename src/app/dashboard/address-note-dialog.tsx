import { dismissAddressNote, type AddressNote } from "@/features/appearance/address-note";
import { SITE_URL } from "@/lib/brand";
import DashboardDialog from "./dashboard-dialog";

/** An installed app stays tied to the address it came from, so only its owner can move it. */
export default function AddressNoteDialog({ note, onClose }: { note: AddressNote; onClose: () => void }) {
  function close() {
    dismissAddressNote();
    onClose();
  }

  const address = <strong>{new URL(SITE_URL).host}</strong>;

  return (
    <DashboardDialog className="delete-modal" labelledBy="address-note-title" describedBy="address-note-description" onDismiss={close}>
      <h2 id="address-note-title">Adresimiz değişti</h2>
      <div id="address-note-description">
        <p>Yeni adresimiz {address}. Hesaplaş’ı ana ekranına eski adresten eklediysen şöyle yenileyebilirsin:</p>
        <ol>
          <li>Hesaplaş’ı ana ekranından {note === "ios" ? "sil" : "kaldır"}.</li>
          <li>{note === "ios" ? "Safari’de" : "Tarayıcında"} yeni adresi aç.</li>
          <li>{note === "ios" ? <><strong>Paylaş → Ana Ekrana Ekle</strong>’yi seç.</> : <>Menüden <strong>Ana ekrana ekle</strong>’yi seç.</>}</li>
        </ol>
        <p>Kayıtların silinmez. Yeniden giriş yapman ve bildirimleri açman gerekebilir.</p>
      </div>
      <div className="delete-modal-actions delete-modal-actions--single"><button className="primary-action" data-dialog-focus onClick={close} type="button">Tamam</button></div>
    </DashboardDialog>
  );
}
