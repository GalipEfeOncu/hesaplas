import { formatCurrency } from "@/features/household/calculations";
import type { HouseholdAuditEntry } from "@/features/household/data-service";

const ACTIONS = {
  insert: "eklendi",
  update: "düzenlendi",
  delete: "silindi",
};

const ENTITIES: Record<string, string> = {
  households: "Ev",
  members: "Üyelik",
  expenses: "Harcama",
  expense_participants: "Harcama payı",
  debt_payments: "Borç ödemesi",
  cleaning_logs: "Temizlik kaydı",
  settlement_runs: "Hesaplaşma dönemi",
  settlements: "Hesaplaşma transferi",
  telegram_groups: "Telegram bağlantısı",
};

const FIELDS: Record<string, string> = {
  name: "Ad",
  description: "Açıklama",
  area_name: "Alan",
  cleaner_member_id: "Temizleyen",
  // Records from before members were linked only have a name.
  cleaner_name: "Temizleyen",
  cleaned_on: "Temizlik tarihi",
  recorded_by_member_id: "Kaydeden",
  recorded_by_name: "Kaydeden",
  payment_confirmation: "Ödeme onayı",
  status: "Onay",
  amount_cents: "Tutar",
  share_cents: "Pay",
  category: "Kategori",
  expense_date: "Harcama tarihi",
  paid_at: "Ödeme tarihi",
  payer_member_id: "Ödeyen",
  from_member_id: "Gönderen",
  to_member_id: "Alıcı",
  member_id: "Üye",
  participants: "Harcama payları",
  role: "Rol",
  active: "Üyelik",
  settlement_run_id: "Hesaplaşma dönemi",
  created_at: "Oluşturulma zamanı",
  joined_at: "Katılım zamanı",
  join_code_created_at: "Davet kodunun oluşturulma zamanı",
  join_code_changed: "Davet kodu",
  title: "Telegram grubu",
  expires_at: "Kurulumun geçerlilik süresi",
  telegram_group_selected: "Grup seçimi",
  telegram_group_changed: "Telegram grubu",
};

const TIMESTAMP = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "medium" });
const CALENDAR_DATE = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "UTC" });
const CALENDAR_FIELDS = new Set(["expense_date", "paid_at", "cleaned_on"]);

export const formatTimestamp = (value: string) => TIMESTAMP.format(new Date(value));

/** Most households never use payment confirmation, so its starting values stay out of their history. */
function isDefault(entry: HouseholdAuditEntry, field: string, value: unknown) {
  return entry.action !== "update"
    && ((field === "payment_confirmation" && value === false) || (field === "status" && value === "confirmed"));
}

/** Fields without a label are internal, mostly raw IDs, and stay hidden. */
export function auditFields(entry: HouseholdAuditEntry) {
  const values = { ...entry.before_values, ...entry.after_values };
  return Object.keys(FIELDS).filter((field) => field in values && !isDefault(entry, field, values[field])
    && (entry.action === "update" || (values[field] !== null && values[field] !== "")));
}

export function fieldLabel(entry: HouseholdAuditEntry, field: string) {
  return entry.entity === "telegram_groups" && field === "active" ? "Durum" : FIELDS[field];
}

export function displayText(field: string, value: unknown, entry: HouseholdAuditEntry) {
  if (field === "settlement_run_id") return value ? "Kapatıldı" : "Açık";
  if (value === null || value === undefined || value === "") return "—";
  if (field === "amount_cents" || field === "share_cents") return formatCurrency(Number(value));
  if (CALENDAR_FIELDS.has(field)) return CALENDAR_DATE.format(new Date(String(value)));
  if (field.endsWith("_at")) return formatTimestamp(String(value));
  if (field === "role") return value === "owner" ? "Ev sahibi" : "Ev üyesi";
  if (field === "join_code_changed") return "Yenilendi";
  if (field === "telegram_group_changed") return "Değişti";
  if (field === "telegram_group_selected") return value ? "Seçildi" : "Seçilmedi";
  if (field === "payment_confirmation") return value ? "Açık" : "Kapalı";
  if (field === "status") return value === "pending" ? "Bekliyor" : "Onaylandı";
  if (field === "active") return value ? "Aktif" : entry.entity === "members" ? "Sona erdi" : "Pasif";
  if (field === "member_id" || field.endsWith("_member_id")) return entry.member_names[String(value)] ?? "Bilinmeyen üye";
  return String(value);
}

export function entryTitle(entry: HouseholdAuditEntry) {
  const { action, entity, before_values: before, after_values: after } = entry;
  if (entity === "households" && action === "update") {
    if (after?.name !== undefined) return "Ev adı değiştirildi";
    if (after?.join_code_changed) return "Davet kodu yenilendi";
    if (after?.owner_user_id) return "Ev sahipliği devredildi";
    if (after?.payment_confirmation !== undefined) return after.payment_confirmation ? "Ödeme onayı açıldı" : "Ödeme onayı kapatıldı";
  }
  if (entity === "debt_payments") {
    if (action === "update" && after?.status === "confirmed") return "Ödeme onaylandı";
    if (action === "delete" && before?.status === "pending") return "Onay bekleyen ödeme kaldırıldı";
  }
  if (entity === "members") {
    if (action === "insert") return "Eve yeni üye katıldı";
    if (after?.active === false) return "Üyelik sona erdi";
    if (after?.active === true) return "Üye eve yeniden katıldı";
    if (after?.role === "owner") return "Yeni ev sahibi oldu";
    if (after?.role === "member") return "Ev sahipliğini devretti";
    if (action === "update" && after && "user_id" in after && after.user_id === null) return "Üyenin hesabı silindi";
    if (after?.name !== undefined) return "Üye adı değiştirildi";
  }
  if (entity === "settlement_runs" && action === "insert") return "Hesaplaşma dönemi kapatıldı";
  if (entity === "expense_participants" && Array.isArray(after?.participants)) {
    return action === "insert" ? "Harcama payları eklendi" : "Harcama payı güncellendi";
  }
  if (entity === "telegram_groups") {
    if (action === "insert") return "Telegram kurulumu başlatıldı";
    if (action === "delete") return before?.active ? "Telegram bağlantısı kaldırıldı" : "Telegram kurulumu kaldırıldı";
    if (after?.active) return "Telegram bağlantısı onaylandı";
    if (after?.telegram_group_selected) return "Telegram grubu seçildi";
  }
  return `${ENTITIES[entity] ?? "Kayıt"} ${ACTIONS[action]}`;
}

export function entryLabel(entry: HouseholdAuditEntry) {
  if (entry.entity_label) return entry.entity_label;
  const area = (entry.after_values ?? entry.before_values)?.area_name;
  return typeof area === "string" ? area : null;
}
