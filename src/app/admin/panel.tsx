"use client";

import Link from "next/link";
import { BrandLogo } from "../_components/brand-logo";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  House,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition, type MouseEvent } from "react";
import DashboardDialog, { useReturnFocus } from "../dashboard/dashboard-dialog";
import { deleteHousehold, deleteUser, updateHouseholdName, type AdminActionResult } from "./actions";
import type { AdminDashboardData, AdminHousehold } from "@/features/admin/server";

type AdminPanelProps = {
  data: AdminDashboardData | null;
  setupIncomplete: boolean;
  error: string | null;
};

type EditingHousehold = { id: string; name: string };
/** `confirmText` is what the admin has to type before the delete button works. */
type DeleteTarget = { kind: "household" | "account"; id: string; name: string; confirmText: string };

function formatDate(value: string | null) {
  if (!value) return "Henüz giriş yok";
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" }).format(new Date(value));
}

function formatMonth(value: string) {
  return new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}

function UsageRatio({ count, total }: { count: number; total: number }) {
  const percent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 0 }).format(count / total);
  return <><strong>{percent}</strong> <span>{count} / {total} ev</span></>;
}

function UsageSection({ usage }: { usage: AdminDashboardData["usage"] }) {
  return (
    <section className="admin-usage" aria-labelledby="admin-usage-title">
      <h2 id="admin-usage-title">Evler gerçekten kullanılıyor mu?</h2>
      {usage === null ? (
        <p className="admin-feedback is-error" role="alert">Kullanım oranları alınamadı. Gerekli migration uygulanmamış olabilir.</p>
      ) : usage.length === 0 ? (
        <p className="admin-usage-note">Henüz ilk yedi günü dolan ev yok.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Kurulduğu ay</th>
              <th scope="col">İkinci üyesi olan</th>
              <th scope="col">İlk 7 günde en az 3 harcama giren</th>
            </tr>
          </thead>
          <tbody>
            {usage.map((row) => (
              <tr key={row.month}>
                <th scope="row">{formatMonth(row.month)}</th>
                <td><UsageRatio count={row.secondMemberCount} total={row.householdCount} /></td>
                <td><UsageRatio count={row.threeExpenseCount} total={row.householdCount} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="admin-usage-note">Yönetici hesaplarının sahibi olduğu evler ve ilk yedi günü dolmayan evler sayılmaz. Sonradan ayrılan üye ve silinen harcama sayılır.</p>
    </section>
  );
}

function HouseholdNames({ households }: { households: AdminDashboardData["accounts"][number]["households"] }) {
  if (households.length === 0) return <span className="admin-muted">Bir eve bağlı değil</span>;

  return (
    <ul className="admin-household-chips" aria-label="Üye olduğu evler">
      {households.map((household) => (
        <li key={household.id} className={household.active ? "" : "is-inactive"}>
          <House size={14} aria-hidden="true" />
          <span>{household.name}</span>
          {household.role === "owner" ? (
            <span className="admin-chip-status">sahibi</span>
          ) : !household.active ? (
            <span className="admin-chip-status">pasif</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function HouseholdRow({
  household,
  editing,
  previewOpen,
  busy,
  onPreview,
  onEdit,
  onCancelEdit,
  onSave,
  onDelete,
}: {
  household: AdminHousehold;
  editing: boolean;
  previewOpen: boolean;
  busy: boolean;
  onPreview: (householdId: string) => void;
  onEdit: (household: AdminHousehold) => void;
  onCancelEdit: () => void;
  onSave: (householdId: string, name: string) => void;
  onDelete: (household: AdminHousehold) => void;
}) {
  const [name, setName] = useState(household.name);
  const activeMembers = household.members.filter((member) => member.active).length;

  return (
    <article aria-label={household.name} className="admin-house-row">
      <div className="admin-house-primary">
        <div className="admin-house-mark" aria-hidden="true"><House size={19} /></div>
        <div className="admin-house-copy">
          {editing ? (
            <form
              className="admin-inline-edit"
              onSubmit={(event) => {
                event.preventDefault();
                onSave(household.id, name);
              }}
            >
              <label className="visually-hidden" htmlFor={`house-name-${household.id}`}>Ev adı</label>
              <input
                id={`house-name-${household.id}`}
                autoFocus
                maxLength={80}
                minLength={2}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <button type="submit" className="admin-icon-action" aria-label="Ev adını kaydet" disabled={busy || name.trim().length < 2}>
                <Check size={17} aria-hidden="true" />
              </button>
              <button type="button" className="admin-icon-action" aria-label="Düzenlemeyi iptal et" onClick={onCancelEdit} disabled={busy}>
                <X size={17} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <>
              <h3>{household.name}</h3>
              <p>{activeMembers} aktif üye · {household.members.length} toplam üyelik</p>
            </>
          )}
        </div>
      </div>
      <div className="admin-house-owner">
        <span className="admin-mobile-label">Ev sahibi</span>
        <strong>{household.ownerName}</strong>
        <span>{household.ownerEmail ?? "E-posta yok"}</span>
      </div>
      <div className="admin-house-created">
        <span className="admin-mobile-label">Oluşturulma</span>
        <time dateTime={household.createdAt}>{formatDate(household.createdAt)}</time>
      </div>
      <div className="admin-house-actions" role="group" aria-label={`${household.name} evi işlemleri`}>
        <button
          type="button"
          className="admin-row-action"
          aria-expanded={previewOpen}
          aria-controls={`admin-house-preview-${household.id}`}
          onClick={() => onPreview(household.id)}
        >
          <ChevronDown size={16} className={previewOpen ? "is-open" : ""} aria-hidden="true" />
          <span>{previewOpen ? "Önizlemeyi kapat" : "Önizle"}</span>
        </button>
        {!editing && (
          <button type="button" className="admin-row-action" onClick={() => onEdit(household)}>
            <Pencil size={16} aria-hidden="true" /> <span>Adı düzenle</span>
          </button>
        )}
        <button
          type="button"
          className="admin-row-action admin-row-action--danger"
          onClick={() => onDelete(household)}
          disabled={busy}
        >
          <Trash2 size={16} aria-hidden="true" /> <span>Evi sil</span>
        </button>
      </div>
      <section className="admin-house-preview" id={`admin-house-preview-${household.id}`} aria-label={`${household.name} evinin üyeleri`} hidden={!previewOpen}>
        <div className="admin-preview-heading">
          <strong>Evdeki kişiler</strong>
          <span>{activeMembers} aktif · {household.members.length} toplam üyelik</span>
        </div>
        {household.members.length > 0 ? (
          <ul className="admin-preview-members">
            {household.members.map((member) => (
              <li key={member.id}>
                <div>
                  <strong>{member.name}</strong>
                  <span>{member.email ?? "E-posta yok"}</span>
                </div>
                <span className="admin-member-role">{member.role === "owner" ? "Ev sahibi" : "Üye"}</span>
                <span className={member.active ? "admin-member-state" : "admin-member-state is-inactive"}>
                  {member.active ? "Aktif" : "Pasif"}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="admin-preview-empty">Bu evde kayıtlı üye yok.</p>}
      </section>
    </article>
  );
}

export default function AdminPanel({ data, setupIncomplete, error }: AdminPanelProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"households" | "users">("households");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<EditingHousehold | null>(null);
  const [previewingHouseholdId, setPreviewingHouseholdId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const [feedback, setFeedback] = useState<AdminActionResult | null>(null);
  const [isPending, startTransition] = useTransition();
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const rememberFocus = useReturnFocus(deleting !== null, activeTabRef);

  if (setupIncomplete || !data) {
    return (
      <main className="admin-shell">
        <AdminHeader email="" />
        <section className="admin-setup-note" aria-labelledby="admin-setup-title">
          <ShieldCheck size={23} aria-hidden="true" />
          <h1 id="admin-setup-title">{error ? "Veritabanı bağlantısı kurulamadı" : "Yönetim ayarları tamamlanmalı"}</h1>
          {error ? (
            <p>{error}</p>
          ) : (
            <p>Veritabanı görünümü için sunucuda <code>SUPABASE_SECRET_KEY</code> tanımlanmalı. Admin Google e-postası da <code>ADMIN_EMAILS</code> listesine eklenmeli.</p>
          )}
          <Link href="/dashboard" className="admin-back-link"><ArrowLeft size={17} aria-hidden="true" /> Uygulamaya dön</Link>
        </section>
      </main>
    );
  }

  const normalizedQuery = query.trim().toLocaleLowerCase("tr-TR");
  const visibleHouseholds = data.households.filter((household) =>
    [household.name, household.ownerName, household.ownerEmail ?? ""]
      .join(" ")
      .toLocaleLowerCase("tr-TR")
      .includes(normalizedQuery),
  );
  const visibleAccounts = data.accounts.filter((account) =>
    [account.name, account.email ?? "", ...account.households.map((household) => household.name)]
      .join(" ")
      .toLocaleLowerCase("tr-TR")
      .includes(normalizedQuery),
  );

  function handleEdit(householdId: string, name: string) {
    if (isPending) return;
    const formData = new FormData();
    formData.set("householdId", householdId);
    formData.set("name", name.trim());
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await updateHouseholdName(formData);
        setFeedback(result);
        if (result.ok) setEditing(null);
      } catch {
        setFeedback({ ok: false, message: "Ev adı güncellenemedi. Bağlantıyı kontrol edip tekrar deneyin." });
      } finally {
        router.refresh();
      }
    });
  }

  function openDelete(target: DeleteTarget) {
    rememberFocus();
    setFeedback(null);
    setDeleting(target);
  }

  function handleDelete(confirmation: string) {
    if (!deleting || isPending) return;
    const isHousehold = deleting.kind === "household";
    const formData = new FormData();
    formData.set(isHousehold ? "householdId" : "userId", deleting.id);
    formData.set("confirmation", confirmation);
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await (isHousehold ? deleteHousehold : deleteUser)(formData);
        setFeedback(result);
        if (result.ok) setDeleting(null);
      } catch {
        setFeedback({ ok: false, message: `${isHousehold ? "Ev" : "Kullanıcı"} silinemedi. Bağlantıyı kontrol edip tekrar deneyin.` });
      } finally {
        router.refresh();
      }
    });
  }

  return (
    <main className="admin-shell">
      <AdminHeader email={data.adminEmail} />

      <section className="admin-heading">
        <div>
          <h1>Veri yönetimi</h1>
          <p>Kullanıcı hesaplarını, evleri ve üyelikleri buradan yönetin.</p>
        </div>
        <div className="admin-database-status"><span aria-hidden="true" /> Supabase bağlantısı etkin</div>
      </section>

      <section className="admin-summary" aria-label="Veritabanı özeti">
        <span><strong>{data.accounts.length}</strong> kayıtlı kullanıcı</span>
        <span><strong>{data.households.length}</strong> ev</span>
        <span><strong>{data.activeMemberships}</strong> aktif üyelik</span>
        <span><strong>{data.expenseCount}</strong> harcama</span>
      </section>

      <UsageSection usage={data.usage} />

      <section className="admin-workspace" aria-label="Yönetim kayıtları">
        <div className="admin-toolbar">
          <div className="admin-tabs" role="group" aria-label="Kayıt türü">
            <button
              type="button"
              ref={activeTab === "households" ? activeTabRef : undefined}
              aria-pressed={activeTab === "households"}
              onClick={() => setActiveTab("households")}
            >
              Evler <span>{data.households.length}</span>
            </button>
            <button
              type="button"
              ref={activeTab === "users" ? activeTabRef : undefined}
              aria-pressed={activeTab === "users"}
              onClick={() => setActiveTab("users")}
            >
              Kullanıcılar <span>{data.accounts.length}</span>
            </button>
          </div>
          <div className="admin-search">
            <Search size={18} aria-hidden="true" />
            <label className="visually-hidden" htmlFor="admin-record-search">{activeTab === "households" ? "Evlerde ara" : "Kullanıcılarda ara"}</label>
            <input
              id="admin-record-search"
              type="search"
              placeholder={activeTab === "households" ? "Ev, ev sahibi ara" : "Ad, e-posta veya ev ara"}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && <button type="button" aria-label="Aramayı temizle" onClick={() => setQuery("")}><X size={16} /></button>}
          </div>
        </div>

        {feedback && !deleting && <p className={`admin-feedback ${feedback.ok ? "is-success" : "is-error"}`} role={feedback.ok ? "status" : "alert"}>{feedback.message}</p>}
        {error && <p className="admin-feedback is-error" role="alert">{error}</p>}

        {activeTab === "households" ? (
          <div className="admin-record-list">
            {visibleHouseholds.length > 0 ? visibleHouseholds.map((household) => (
              <HouseholdRow
                key={`${household.id}-${editing?.id === household.id ? "editing" : "viewing"}`}
                household={household}
                editing={editing?.id === household.id}
                previewOpen={previewingHouseholdId === household.id}
                busy={isPending}
                onPreview={(id) => setPreviewingHouseholdId((current) => current === id ? null : id)}
                onEdit={(item) => { setFeedback(null); setEditing({ id: item.id, name: item.name }); }}
                onCancelEdit={() => setEditing(null)}
                onSave={handleEdit}
                onDelete={(item) => { setEditing(null); openDelete({ kind: "household", id: item.id, name: item.name, confirmText: item.name }); }}
              />
            )) : <EmptyState label={query ? "Aramayla eşleşen ev yok." : "Henüz ev oluşturulmamış."} />}
          </div>
        ) : (
          <div className="admin-user-list">
            <p className="admin-list-note">Yalnızca hiçbir eve bağlı olmayan ve ev sahibi olmayan hesaplar silinebilir.</p>
            {visibleAccounts.length > 0 ? visibleAccounts.map((account) => (
              <article aria-label={account.name} className="admin-user-row" key={account.id}>
                <div className="admin-user-primary">
                  <div className="admin-user-mark" aria-hidden="true">{account.name.trim().slice(0, 1).toLocaleUpperCase("tr-TR")}</div>
                  <div className="admin-user-copy">
                    <div className="admin-user-name"><h3>{account.name}</h3><span>{account.providerLabel}</span></div>
                    <p>{account.email ?? "E-posta hesabı yok"}</p>
                  </div>
                </div>
                <div className="admin-user-homes"><span className="admin-mobile-label">Üye olduğu evler</span><HouseholdNames households={account.households} /></div>
                <div className="admin-user-seen">
                  <span className="admin-mobile-label">Son giriş</span>
                  {account.lastSignInAt
                    ? <time dateTime={account.lastSignInAt}>{formatDate(account.lastSignInAt)}</time>
                    : <span>Henüz giriş yok</span>}
                </div>
                <div className="admin-user-actions">
                  {account.id === data.adminUserId ? (
                    <span className="admin-user-protected">Bu oturum</span>
                  ) : account.households.length > 0 || data.households.some((household) => household.ownerUserId === account.id) ? (
                    <span className="admin-user-protected">Eve bağlı</span>
                  ) : (
                    <button type="button" className="admin-row-action admin-row-action--danger" disabled={isPending} onClick={() => openDelete({ kind: "account", id: account.id, name: account.name, confirmText: account.email ?? account.id })}>
                      <Trash2 size={16} aria-hidden="true" /> Hesabı sil
                    </button>
                  )}
                </div>
              </article>
            )) : <EmptyState label={query ? "Aramayla eşleşen kullanıcı yok." : "Henüz kullanıcı hesabı yok."} />}
          </div>
        )}
      </section>

      <footer className="admin-footer">
        <span><ShieldCheck size={16} aria-hidden="true" /> Yalnızca izin listesindeki Google hesabı bu sayfayı açabilir.</span>
        <Link href="/dashboard">Uygulamaya dön <ChevronRight size={16} aria-hidden="true" /></Link>
      </footer>

      {deleting && (
        <DeleteDialog
          target={deleting}
          pending={isPending}
          error={feedback && !feedback.ok ? feedback.message : null}
          onDismiss={() => { if (!isPending) setDeleting(null); }}
          onConfirm={handleDelete}
        />
      )}
    </main>
  );
}

function DeleteDialog({ target, pending, error, onDismiss, onConfirm }: {
  target: DeleteTarget;
  pending: boolean;
  error: string | null;
  onDismiss: () => void;
  onConfirm: (confirmation: string) => void;
}) {
  const [confirmation, setConfirmation] = useState("");
  const typed = confirmation.trim();
  const confirmed = typed === target.confirmText;
  const isHousehold = target.kind === "household";
  const confirmLabel = isHousehold ? "ev adını" : target.confirmText === target.id ? "hesap kimliğini" : "e-posta adresini";

  // Browsers close a modal on a repeated Escape even when its cancel event is prevented, so stop the key itself while deleting.
  useEffect(() => {
    if (!pending) return;
    function blockEscape(event: KeyboardEvent) {
      if (event.key === "Escape") event.preventDefault();
    }
    document.addEventListener("keydown", blockEscape);
    return () => document.removeEventListener("keydown", blockEscape);
  }, [pending]);

  // A press on the backdrop targets the dialog itself, and so does one on its padding or scrollbar.
  function dismissFromBackdrop(event: MouseEvent) {
    if (!(event.target instanceof HTMLDialogElement)) return;
    const box = event.target.getBoundingClientRect();
    if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) return;
    // Otherwise the press takes focus away from the control it was just returned to.
    event.preventDefault();
    onDismiss();
  }

  return (
    <div onMouseDown={dismissFromBackdrop}>
      <DashboardDialog className="admin-delete-dialog" labelledBy="admin-delete-title" describedBy="admin-delete-description" onDismiss={onDismiss}>
        <div className="admin-delete-mark"><Trash2 size={21} aria-hidden="true" /></div>
        <h2 id="admin-delete-title">{isHousehold ? "Bu evi kalıcı olarak sil?" : "Bu kullanıcıyı kalıcı olarak sil?"}</h2>
        <p id="admin-delete-description">
          <strong>{target.name}</strong>{" "}
          {isHousehold
            ? "evi, üyelikleri, harcamaları ve ödeme kayıtlarıyla birlikte silinecek. İşlem geçmişi veritabanında saklanacak. Ev silme işlemi geri alınamaz."
            : "hesabı silinecek. Bu kişi artık bu hesapla giriş yapamayacak. İşlem geri alınamaz."}
        </p>
        <label htmlFor="admin-delete-confirm">Onaylamak için {confirmLabel} yazın</label>
        <p className="admin-confirm-target" id="admin-delete-target">{target.confirmText}</p>
        <input
          id="admin-delete-confirm"
          aria-describedby="admin-delete-target"
          autoComplete="off"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && confirmed) onConfirm(typed); }}
        />
        {error && <p className="admin-dialog-error" role="alert">{error}</p>}
        <div className="admin-dialog-actions">
          <button type="button" className="admin-secondary-button" data-dialog-focus onClick={onDismiss} disabled={pending}>Vazgeç</button>
          <button type="button" className="admin-delete-button" onClick={() => onConfirm(typed)} disabled={pending || !confirmed}>
            <Trash2 size={17} aria-hidden="true" /> {pending ? "Siliniyor…" : isHousehold ? "Evi ve kayıtları sil" : "Kullanıcıyı sil"}
          </button>
        </div>
      </DashboardDialog>
    </div>
  );
}

function AdminHeader({ email }: { email: string }) {
  return (
    <header className="admin-topbar">
      <Link href="/dashboard" className="admin-brand" aria-label="Hesaplaş, panoya dön">
        <BrandLogo />
        <span className="admin-brand-divider" aria-hidden="true" />
        <span className="admin-brand-label">Yönetim</span>
      </Link>
      <div className="admin-header-actions">
        {email && <span className="admin-identity"><ShieldCheck size={16} aria-hidden="true" /> {email}</span>}
        <Link href="/dashboard" className="admin-back-link"><ArrowLeft size={16} aria-hidden="true" /><span>Uygulamaya dön</span></Link>
      </div>
    </header>
  );
}

function EmptyState({ label }: { label: string }) {
  return <div className="admin-empty-state"><Users size={20} aria-hidden="true" /><p>{label}</p></div>;
}
