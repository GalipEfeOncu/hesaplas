"use client";

import { ReceiptText, Trash2, WifiOff } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { householdErrorMessage } from "@/features/household/errors";
import type { LocalSession } from "@/features/household/local-store";
import type { Member } from "@/features/household/types";
import { useHouseholdData } from "@/features/household/use-household-data";
import type { ShoppingItem } from "@/features/shopping/data-service";
import { clearShoppingExpense, startShoppingExpense } from "@/features/shopping/shopping-expense";
import { useShoppingList } from "@/features/shopping/use-shopping-list";
import HouseholdNavigation from "../_components/household-navigation";
import { ShoppingIcon } from "../_components/section-icons";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";

export default function ShoppingClient() {
  const household = useHouseholdData(useSearchParams().get("household"), { members: true });
  const { session, members } = household;

  if (household.remote && (household.membershipLoading || household.membersLoading)) {
    return <main className="dashboard-shell"><p className="dashboard-loading" role="status">Alışveriş listesi açılıyor…</p></main>;
  }

  if ((household.membershipError && !session) || (household.membersError && !members)) {
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <h1>Ev bilgileri açılamadı.</h1>
          <p>Bağlantını ve bu eve üyeliğini kontrol et.</p>
          <button className="primary-action" onClick={household.retry} type="button">Tekrar dene</button>
          <Link className="secondary-action" href="/dashboard">Ev hesabına dön</Link>
        </div>
      </main>
    );
  }

  if (!household.remote || !session || !members) {
    return (
      <main className="dashboard-shell">
        <div className="empty-dashboard">
          <span className="empty-dashboard-icon"><ShoppingIcon /></span>
          <h1>Alışveriş listesi</h1>
          {household.remote ? (
            <>
              <p>Ortak listeyi kullanmak için Google ile giriş yap ve bir eve katıl veya ev oluştur.</p>
              <Link className="primary-action" href="/start">Ev hesabına git</Link>
            </>
          ) : (
            <>
              <p>Ortak alışveriş listesi için Supabase bağlantısı gerekiyor.</p>
              <Link className="primary-action" href="/dashboard">Ev hesabına dön</Link>
            </>
          )}
        </div>
      </main>
    );
  }

  return <ShoppingWorkspace
    key={`${household.scope}:${session.householdId}`}
    session={session}
    members={members}
    canWrite={Boolean(household.account?.hasGoogleIdentity)}
  />;
}

function subscribeOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

function ShoppingWorkspace({ session, members, canWrite }: { session: LocalSession; members: Member[]; canWrite: boolean }) {
  const { householdId, householdName, memberId } = session;
  const router = useRouter();
  const list = useShoppingList(householdId, memberId);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const [removing, setRemoving] = useState<ShoppingItem[] | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const captureTrigger = useReturnFocus(Boolean(removing), heading);
  const memberNames = new Map(members.map((member) => [member.id, member.name]));
  const { items } = list;
  const checkedItems = items?.filter((item) => item.checked) ?? [];

  // Coming back here gives up an expense that was never opened.
  useEffect(() => clearShoppingExpense(), []);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = name.trim().replace(/\s+/g, " ");
    nameInput.current?.focus();
    if (!text) return;
    setName("");
    setStatus("");
    if (await list.add(text)) setStatus(`“${text}” eklendi.`);
    else setName((current) => current || text);
  }

  function remove(item: ShoppingItem) {
    setStatus("");
    heading.current?.focus({ preventScroll: true });
    void list.remove(item);
  }

  function convert() {
    startShoppingExpense(householdId, checkedItems);
    router.push(`/dashboard?household=${encodeURIComponent(householdId)}`);
  }

  return (
    <main className="dashboard-shell shopping-shell">
      <a className="skip-link" href="#shopping-main">İçeriğe geç</a>
      <HouseholdNavigation current="shopping" householdId={householdId} householdName={householdName} memberCount={members.filter((member) => member.active).length} />

      <div id="shopping-main" className="shopping-main" tabIndex={-1}>
        <h1 className="page-title" ref={heading} tabIndex={-1}>Alışveriş listesi</h1>

        <div>
          {canWrite ? (
            <form className="shopping-add" onSubmit={(event) => void add(event)}>
              <label htmlFor="shopping-name">Alınacak ürün</label>
              <input ref={nameInput} id="shopping-name" type="text" autoComplete="off" maxLength={80} placeholder="Örn. süt" value={name} onChange={(event) => setName(event.target.value)} />
              <button className="secondary-action" type="submit">Ekle</button>
            </form>
          ) : (
            <p className="shopping-note">Listeyi değiştirmek için Google hesabını bağla. <Link href={`/dashboard?household=${encodeURIComponent(householdId)}`}>Ev hesabına dön</Link></p>
          )}

          {!online && <p className="shopping-offline" role="status"><WifiOff size={18} aria-hidden="true" /> Bağlantı yok. Şimdi yapacağın değişiklikler kaydedilmez.</p>}
          {list.writeError && <p className="inline-error" role="alert">{list.writeError}</p>}
          {list.loadError && online && <div className="inline-error shopping-load-error">
            <span role="alert">{items ? "Liste güncellenemedi, eski hâlini görüyorsun." : list.loadError}</span>
            <button className="secondary-action" type="button" onClick={list.refresh}>Tekrar dene</button>
          </div>}
        </div>

        <div>
          <p className="visually-hidden" role="status">{status}</p>

          {!items && !list.loadError && <p className="shopping-note" role="status">Liste yükleniyor…</p>}
          {items?.length === 0 && <div className="shopping-empty">
            <ShoppingIcon />
            <p>Liste boş. Eksik olanı yazınca evdeki herkes görür.</p>
          </div>}

          {items && items.length > 0 && <ul className="shopping-list" aria-label="Alınacaklar">
            {items.map((item) => {
              const person = memberNames.get((item.checked ? item.checkedBy : item.addedBy) ?? "");
              const busy = list.isAdding(item);
              return (
                <li key={item.id} className={item.checked ? "is-checked" : undefined}>
                  <label>
                    <input type="checkbox" checked={item.checked} disabled={!canWrite || busy} onChange={(event) => { setStatus(""); void list.setChecked(item, event.target.checked); }} />
                    <span>
                      <span className="shopping-name">{item.name}</span>
                      <small>{busy ? "Ekleniyor…" : person && `${person} ${item.checked ? "aldı" : "ekledi"}`}</small>
                    </span>
                  </label>
                  {canWrite && <button className="icon-button" type="button" disabled={busy} aria-label={`${item.name} ürününü sil`} onClick={() => remove(item)}><Trash2 size={18} aria-hidden="true" /></button>}
                </li>
              );
            })}
          </ul>}

          {canWrite && checkedItems.length > 0 && <div className="shopping-actions" role="group" aria-label="İşaretli ürünler">
            <p>{checkedItems.length} ürün işaretli</p>
            <button className="secondary-action" type="button" aria-label="İşaretlileri listeden çıkar" onClick={() => { captureTrigger(); setRemoving(checkedItems); }}>Çıkar</button>
            <button className="primary-action" type="button" onClick={convert}><ReceiptText size={18} aria-hidden="true" /> Harcamaya çevir</button>
          </div>}
        </div>
      </div>

      {removing && <RemoveCheckedDialog
        count={removing.length}
        onRemove={async () => {
          await list.removeChecked(removing);
          setStatus("İşaretli ürünler listeden çıkarıldı.");
          setRemoving(null);
        }}
        onDismiss={() => setRemoving(null)}
      />}
    </main>
  );
}

function RemoveCheckedDialog({ count, onRemove, onDismiss }: { count: number; onRemove: () => Promise<void>; onDismiss: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onRemove();
    } catch (failure) {
      setError(householdErrorMessage(failure, "Ürünler çıkarılamadı. Tekrar dene."));
      setBusy(false);
    }
  }

  return (
    <DashboardDialog className="delete-modal" alert labelledBy="remove-checked-title" describedBy="remove-checked-description" onDismiss={() => { if (!busy) onDismiss(); }}>
      <div className="delete-modal-mark" aria-hidden="true"><Trash2 size={21} /></div>
      <h2 id="remove-checked-title">İşaretli ürünler çıkarılsın mı?</h2>
      <p id="remove-checked-description">{count} ürün listeden silinir. Harcama kaydı oluşmaz.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="delete-modal-actions">
        <button className="secondary-action" disabled={busy} onClick={onDismiss} data-dialog-focus type="button">Vazgeç</button>
        <button className="delete-confirm-action" disabled={busy} onClick={() => void confirm()} type="button">{busy ? "Çıkarılıyor…" : "Listeden çıkar"}</button>
      </div>
    </DashboardDialog>
  );
}
