export const USERNAME_RULES = "Kullanıcı adı 3 ile 20 karakter arasında olmalı; yalnız a-z harfleri, rakam ve alt çizgi içerebilir.";
export const IBAN_RULES = "IBAN geçerli değil. TR ile başlamalı ve ardından 24 rakam gelmeli; rakamları yeniden kontrol et.";

const DATABASE_MESSAGES: ReadonlyArray<readonly [fragment: string, message: string]> = [
  ["household membership and Google account", "Bu evde etkin bir üyeliğin ve bağlı bir Google hesabın olmalı."],
  ["Google account", "Bu işlem için Google hesabıyla giriş yapmalısın."],
  ["Authentication is required", "Oturumun sona ermiş. Yeniden giriş yapmalısın."],
  // Every signed-in account may call these functions, so this is a request without a session.
  ["permission denied for function", "Oturumun sona ermiş. Yeniden giriş yapmalısın."],
  ["Auth session missing", "Oturumun sona ermiş. Yeniden giriş yapmalısın."],
  ["Open balance must be zero", "Önce açık borç ve alacak kapanmalı. Bakiye sıfır olunca yeniden dene."],
  ["Owner must transfer ownership", "Evden ayrılmadan önce ev sahipliğini başka bir üyeye devretmelisin."],
  ["Leave all households", "Hesabını silmeden önce bütün evlerden ayrılmalısın."],
  ["Only the household owner", "Bu işlemi yalnızca ev sahibi yapabilir."],
  ["Too many active invites", "En çok 10 davet açık kalabilir. Aynı türden birini iptal et veya süresinin dolmasını bekle. Adla davette bütün evlerin ve reddedilenler birlikte sayılır."],
  ["Invite not found", "Bu davet artık geçerli değil. Sayfayı yenile."],
  ["Username is not valid", USERNAME_RULES],
  ["IBAN is not valid", IBAN_RULES],
  ["Member not found", "Bu üye artık evde değil. Sayfayı yenile."],
  ["Name must have", "Ad 2 ile 80 karakter arasında olmalı."],
  ["Open expense not found", "Harcama bulunamadı veya dönem kapatıldığı için silinemez."],
  ["Date is out of range", "Tarih geçerli değil. Yılı kontrol et."],
  ["The expense has changed", "Bu harcama sen düzenlerken değişti, kaydın yapılmadı. Formu kapatıp harcamayı yeniden aç, sonra “Baştan başla”ya dokun."],
  ["The open account has changed", "Açık hesap sen bakarken değişti, dönem kapatılmadı. Güncel bakiyeyi gözden geçirip yeniden dene."],
  ["The cleaning rota has changed", "Bu sıra sen düzenlerken değişti, kaydın yapılmadı. Formu kapatıp yeniden aç."],
  ["Expense not found", "Harcama bulunamadı. Sayfayı yenile."],
  ["settled expense cannot be changed", "Kapanmış dönemdeki harcamalar değiştirilemez veya silinemez."],
  ["Payment not found", "Ödeme bulunamadı veya dönem kapatıldığı için silinemez."],
  ["Cleaning record not found", "Temizlik kaydı bulunamadı."],
  ["Cleaning rota not found", "Bu temizlik sırası artık yok veya duraklatılmış. Sayfayı yenile."],
  ["Shopping item not found", "Bu ürün artık listede değil."],
  ["Shopping item name must have", "Ürün adı 1 ile 80 karakter arasında olmalı."],
  ["Shopping list is full", "Listede en çok 100 ürün durabilir. Önce alınanları listeden çıkar."],
  ["already has a cleaning rota", "Bu alan için zaten bir temizlik sırası var."],
  ["rota needs a member", "Sıraya en az bir kişi ekle."],
  ["Pending payment not found", "Bu ödeme artık onay beklemiyor. Sayfayı yenile."],
  ["Only the recipient can answer", "Bu ödemeyi yalnızca parayı alan kişi onaylayabilir."],
  ["Pending payments must be answered", "Onay bekleyen bir ödeme var. Önce onaylanmalı veya silinmeli."],
  ["Pending payments already cover", "Onay bekleyen ödemelerle birlikte açık borcu aşıyor. Önce onların onaylanmasını bekle veya tutarı azalt."],
  ["Member has a pending payment", "Onay bekleyen bir ödemesi olan kişi evden ayrılamaz veya çıkarılamaz. Önce ödeme onaylanmalı veya silinmeli."],
  ["A reminder needs an open debt", "Hatırlatacak açık bir ödeme kalmamış. Sayfayı yenile."],
  ["A reminder was sent recently", "Bu kişiye son üç gün içinde zaten bir hatırlatma gönderildi."],
  ["Push endpoint is not supported", "Bu tarayıcının bildirim hizmeti desteklenmiyor. Başka bir tarayıcıyla dene."],
  ["Payment exceeds the open debt", "Tutar açık borçtan fazla olamaz. Güncel borcu kontrol et."],
  ["does not currently owe money", "Seçilen kişinin şu anda borcu yok."],
  ["is not currently owed money", "Seçilen kişinin şu anda alacağı yok."],
  ["Recurring period was confirmed", "Bu ayın kaydı zaten eklendi. Hareketlerde görebilirsin."],
  ["Recurring period was skipped", "Bu ay zaten atlandı. Gerekirse harcamayı elle ekleyebilirsin."],
  ["Recurring period is not due", "Bu gider şu anda onay beklemiyor. Duraklatılmış veya değişmiş olabilir."],
  ["Recurring expense not found", "Bu tekrarlayan gider artık yok. Sayfayı yenile."],
  ["must be an active member of this household", "Seçilen kişilerden biri artık evde değil. Sayfayı yenileyip yeniden seç."],
  ["ousehold membership", "Bu evde etkin bir üyeliğin yok."],
];

/** Supabase returns plain error objects, so `instanceof Error` alone hides the actual cause. */
export function householdErrorMessage(error: unknown, fallback: string) {
  const message = error && typeof error === "object" && "message" in error ? String(error.message) : "";
  const known = DATABASE_MESSAGES.find(([fragment]) => message.includes(fragment));
  if (known) return known[1];
  if (/fetch|network|load failed/i.test(message)) return "Bağlantı kurulamadı. İnternetini kontrol edip yeniden dene.";
  // Errors the app raises itself are written in Turkish. Database and auth errors carry a code.
  return error instanceof Error && !("code" in error) && message ? message : fallback;
}
