# Ek özellikler planı

**Durum:** Beklemede, uygulanmadı. Başlamadan önce ilgili maddenin açık kararları onaylanmalı.

Bu dosya tek plan dosyasıdır. Bir özellik tamamlanınca buradan silinir; kalıcı kuralı `PRODUCT.md` dosyasına taşınır. Büyüklükler birbirine görelidir, süre tahmini değildir.

## Önerilen sıra

| Sıra | İş | Büyüklük | Neden bu sırada |
| --- | --- | --- | --- |
| 1 | [Ölçüm](#ölçüm) | Küçük | Sonraki işlerin işe yarayıp yaramadığını gösterir |
| 2 | [Kendi alan adı](#kendi-alan-adı) kararı | Orta | Bağlantılar yayıldıktan ve kullanıcı arttıktan sonra taşımak zorlaşır |
| 3 | [Davet bağlantısı](#1-davet-bağlantısı-qr-ve-whatsapp) | Orta | Uygulama ikinci üye gelmeden işe yaramaz |
| 4 | [IBAN kopyalama](#4-iban-ve-ödeme-onayı) | Küçük | Hesaptan ödemeye geçişi kısaltır |
| 5 | [Aylık özet, arama, dışa aktarma](#7-aylık-özet-arama-ve-excel) | Orta | Var olan veriyi kullanır, yeni kayıt türü gerekmez |
| 6 | [Tekrarlayan giderler](#2-tekrarlayan-giderler) | Orta | Her ay aynı kaydı girme işini kaldırır |
| 7 | [Ödeme onayı](#4-iban-ve-ödeme-onayı) | Orta | Bakiye kuralını değiştirir; dikkatli yapılmalı |
| 8 | [Bildirim ve hatırlatma](#3-telefon-bildirimi-ve-borç-hatırlatması) | Büyük | 6 ve 7'nin olaylarını da taşır |
| 9 | [Temizlik sırası](#5-temizlik-sırası) | Orta | Bildirim olmadan değeri düşük |
| 10 | [Alışveriş listesi](#6-alışveriş-listesi) | Orta | Bağımsız; istek gelirse öne alınabilir |
| 11 | [Fiş fotoğrafı](#8-fiş-fotoğrafı) | Büyük | Dosya saklama, maliyet ve gizlilik yükü en yüksek iş |

[Deneme evi](#girişsiz-deneme-evi), [öğrenci evleri](#öğrenci-evleri) duyurusundan önce hazır olmalı. [Ay sonu kartı](#ay-sonu-kartı) aylık özete bağlıdır.

## Hepsi için geçerli

- Kod ve veritabanı kuralları `CLAUDE.md` içindedir. Yazma işlemleri RPC'den geçer.
- `require_google_identity_for_write` tetikleyicisi oturumsuz yazmayı reddeder. Zamanlanmış bir görev bu yüzden kendi başına harcama ekleyemez.
- Denetim kaydı (`household_audit_log`) yalnızca listelenen tabloları izler. Yeni tablo için eklenip eklenmeyeceğine ayrıca karar verilir.
- Yeni kişisel veri; `/gizlilik` metnini, hesap silmeyi ve evden ayrılma akışını da günceller.

## Özellikler

### 1. Davet bağlantısı, QR ve WhatsApp

- **Neden:** şu an kod elle taşınıyor. İkinci üye gelmeden ev bir işe yaramıyor.
- **İlk sürüm:** "Davet et" düğmesi `/start?mode=join#kod=EV-…` bağlantısını telefonun paylaşım menüsüyle, WhatsApp'la veya QR ile verir. Açan kişinin kod alanı dolu gelir. Kod, Google girişi sırasında tarayıcıda saklanır.
- **Veri:** ilk sürümde yeni tablo yok; `join_household` kullanılır. `join_household` için hesap başına deneme sınırı eklenir. Yanlış kodda hata fırlatmak deneme kaydını da geri alacağı için sonuç hata yerine değer olarak döner.
- **Riskler:** kod 8 onaltılık karakterdir, süresizdir ve şu an deneme sınırı yoktur. Kod adreste `#` sonrasında kalmalı; sorgu parametresi sunucu ve analiz kayıtlarına düşer. Veritabanında yalnız özeti durduğu için kodu bilmeyen cihaz paylaşamaz: ev sahibi yeniler ve eski bağlantı ölür. WhatsApp içi tarayıcıda Google girişi denenmeli.
- **Sonraki sürüm:** `household_invites` tablosu (kod özeti, son tarih, kullanım sınırı, iptal). Böylece her üye, evin kodunu bozmadan bağlantı üretir.
- **Bağımlılık:** alan adı kararı.
- **Bitti:** yeni bir kullanıcı bağlantıya dokunup Google ile girdikten sonra kod yazmadan eve katılıyor; yenilenen kodun bağlantısı anlaşılır hata veriyor; sınır SQL testiyle doğrulanıyor.

### 2. Tekrarlayan giderler

- **Neden:** kira, internet ve aidat her ay yeniden yazılıyor ve unutuluyor.
- **İlk sürüm:** aylık şablon (ayın günü, tutar, kategori, ödeyen, paylar). Günü gelince panoda "Kira zamanı" kartı çıkar; bir üye tutarı kontrol edip onaylar. Kendiliğinden harcama oluşmaz.
- **Veri:** `recurring_expenses`, `recurring_expense_participants` ve `(şablon, dönem)` çifti tekil olan `recurring_expense_occurrences`. `confirm_recurring_expense` RPC'si harcamayı mevcut `create_expense_with_shares_atomic` ile ekler ve dönemi işaretler.
- **Riskler:** iki üyenin aynı anda onaylaması; 31'i olmayan aylar (son güne alınır); saat dilimi (`Europe/Istanbul`); evden ayrılan üyenin şablonda kalması (şablon duraklatılır).
- **Bağımlılık:** yok. Bildirim gelirse hatırlatma telefona da gider.
- **Bitti:** aynı dönem iki kez onaylanınca tek harcama oluşuyor; atlanan dönem hesaba girmiyor; üye ayrılınca şablon hatalı pay üretmiyor.

### 3. Telefon bildirimi ve borç hatırlatması

- **Neden:** Telegram kullanmayan evler yeni kaydı görmüyor. Borç istemek de rahatsız edici.
- **İlk sürüm:** kişi başı açılan Web Push: yeni harcama, bana yapılan ödeme, dönem kapanışı. Alacaklı, kendisine borcu olan kişiye tek dokunuşla nazik bir hatırlatma gönderir.
- **Veri:** `push_subscriptions` (kullanıcı, uç nokta, anahtarlar) ve `payment_reminders` (gönderen, alan, zaman). `telegram_outbox` gruba bağlı olduğu için ayrı `push_outbox` gerekir; kilit ve tekrar deneme düzeni aynı kalır. `public/sw.js` dosyasına `push` ve `notificationclick`, sunucuya VAPID anahtarları ve bir gönderim kütüphanesi eklenir.
- **Kurallar:** hatırlatma yalnızca açık borç varken gönderilir; sunucu aynı kişiye sıklığı sınırlar. Metin sabit ve yumuşaktır, kilit ekranında tutar göstermez. Alan kişi hatırlatmaları kapatabilir.
- **Riskler:** iPhone'da yalnız ana ekrana eklenmiş uygulamada çalışır; izin reddedilirse yeniden sorulamaz (izin ilk açılışta değil, kullanıcı açınca istenir); geçersiz abonelikler temizlenmeli; Telegram ile çift bildirim olabilir.
- **Bağımlılık:** Cron ve pg_net kurulumu ([telegram.md](../telegram.md)).
- **Bitti:** Android'de ve ana ekrana eklenmiş iPhone'da bildirim geliyor; başka evin üyesine gitmiyor; çıkış ve hesap silme aboneliği kaldırıyor; sıklık sınırı SQL testinden geçiyor.

### 4. IBAN ve ödeme onayı

İki ayrı iş olarak yapılır.

**IBAN kopyalama (küçük)**

- **Neden:** "Kim kime ödeyecek?" ekranından bankaya geçerken IBAN sohbette aranıyor.
- **İlk sürüm:** üye isterse IBAN'ını ekler. Ona borcu olan kişi ödeme satırından IBAN'ı ve tutarı kopyalar. Uygulama para göndermez.
- **Veri:** `member_payment_details` (üye, IBAN). `members` tablosuna sütun eklenmez, çünkü o tablo denetim kaydına yazılır. IBAN denetim kaydına ve Telegram'a girmez. Biçim ve kontrol basamağı doğrulanır.
- **Riskler:** kişisel veri; yanlış IBAN; ayrılan üyenin bilgisinin kalması.
- **Bitti:** yalnızca aynı evin etkin üyeleri görüyor; evden ayrılınca ve hesap silinince kayıt siliniyor.

**"Ödedim / aldım" onayı (orta)**

- **Neden:** şu an herhangi bir üye ödeme kaydedebiliyor ve bakiye hemen değişiyor. Alan kişinin haberi olmayabiliyor.
- **İlk sürüm:** ödeyen "Ödedim" der, alan "Aldım" ile onaylar veya reddeder. Bakiye yalnızca onayla değişir. Alan kişinin girdiği ödeme doğrudan onaylı sayılır.
- **Veri:** `debt_payments` tablosuna `status` ve `confirmed_at`; eski kayıtlar onaylı kabul edilir. Onay ve ret için iki RPC. `record_debt_payment_atomic`, `close_settlement_atomic` ve `calculations.ts` yalnızca onaylı ödemeyi sayar; bekleyenler tutar sınırına dahil edilir.
- **Açık kararlar:** üçüncü bir üyenin girdiği ödeme onay ister mi? Bekleyen ödeme varken dönem kapanır mı? Öneri: evet, onay ister; hayır, önce sonuçlanmalı.
- **Riskler:** onaylamayan üye dönemi kilitler (ev sahibine çözüm yolu gerekir); bakiye mantığı iki yerde değişir.
- **Bağımlılık:** bildirim olmadan bekleyen onaylar panoda gösterilir.
- **Bitti:** bekleyen ödeme hiçbir bakiyeyi değiştirmiyor; TypeScript ve SQL aynı örneklerde aynı sonucu veriyor.

### 5. Temizlik sırası

- **Neden:** geçmiş kimin temizlediğini gösteriyor, sıranın kimde olduğunu göstermiyor.
- **Not:** görev atama ve nöbet sırası temizlik özelliğinin ilk tasarımında bilerek dışarıda bırakıldı. Bu madde o kararı değiştirir.
- **İlk sürüm:** isteğe bağlı olarak bir alan için kişi sırası ve sıklık. Temizlik ekranı "Sıra Ece'de" der. Kayıt girilince sıra ilerler. Başkası yaparsa kabul edilir. Ceza veya puan yoktur.
- **Veri:** `cleaning_rotas` (ev, alan, gün aralığı, etkin) ve `cleaning_rota_members` (üye, sıra). `cleaning_logs` temizleyeni yalnızca ad olarak tuttuğu için boş bırakılabilir `cleaner_member_id` gerekir; `record_cleaning` bunu doldurur ve sırayı aynı işlemde ilerletir.
- **Riskler:** tatil, yer değiştirme ve ayrılan üye; silinen temizlik kaydının sırayı geri alıp almayacağı.
- **Bağımlılık:** hatırlatma için bildirim.
- **Bitti:** sıra atlama, başkasının yapması ve üye ayrılması sırayı bozmuyor; sıra kurmayan evde ekran değişmiyor.

### 6. Alışveriş listesi

- **Neden:** alınacaklar sohbette kayboluyor. Alışverişi yapan sonra harcamayı ayrıca giriyor.
- **İlk sürüm:** evin tek ortak listesi: ekle, işaretle, sil. "Harcamaya çevir", işaretli ürünleri açıklamaya yazıp kategorisi Market olan harcama formunu açar. Tutar fişten elle girilir; ürün fiyatı tutulmaz.
- **Veri:** `shopping_items` (ev, ad, ekleyen, işaretleyen, zaman, `expense_id`; harcama silinince boşalır). Ekleme, işaretleme ve silme RPC'leri. Kaydedilen harcamaya ürünler ayrı bir RPC ile bağlanır.
- **Riskler:** iki kişinin aynı ürünü alması (ilk sürümde ekran öne gelince yenilenir, canlı eşitleme yok); açıklamanın 160 karakter sınırı; markette çevrimdışı kalma.
- **Bağımlılık:** yok.
- **Bitti:** iki telefonda işaretleme çakışmıyor; vazgeçilen harcama ürünleri listede bırakıyor; başka evin listesi görünmüyor.

### 7. Aylık özet, arama ve Excel

- **Neden:** "Bu ay ne kadar harcadık, neye gitti?" sorusunun cevabı yok. Eski kaydı bulmak için kaydırmak gerekiyor.
- **İlk sürüm:** ay seçerek toplam, önceki aya göre fark, kategori çubukları, kişi başına **ödediği** ve **payına düşen**. Hareketlerde açıklama araması ile kişi ve kategori süzgeci. Seçilen dönemi indirme.
- **Veri:** okuma RPC'si `household_month_summary`; toplamlar her seferinde harcamalardan hesaplanır, ayrıca saklanmaz. Ay, `expense_date` değerine göredir; dönem kapatma özeti değiştirmez. Doğrudan ödemeler harcama sayılmaz.
- **Dışa aktarma:** Türkçe Excel'in açabildiği noktalı virgüllü, UTF-8 BOM'lu CSV. Ek kütüphane gerekmez. `=`, `+`, `-`, `@` ile başlayan metinler formül olarak çalışmayacak biçimde yazılır.
- **Riskler:** "ödediği" ile "payı"nın karışması; Türkçe `İ/ı` araması; uzun geçmişte yavaşlık.
- **Bağımlılık:** yok.
- **Bitti:** özet, aynı ayın harcama listesinin toplamına kuruşu kuruşuna eşit; grafik renk olmadan da okunuyor; dosya Türkçe Excel'de doğru açılıyor.

### 8. Fiş fotoğrafı

- **Neden:** tutar tartışmasında kanıt olur, sonra veri girişini kısaltabilir.
- **İlk sürüm:** harcamaya bir fotoğraf eklenir. Cihazda küçültülür ve konum bilgisi silinir. Evin üyeleri görür.
- **Veri:** özel bir Supabase Storage alanı, ev kimliğine göre erişim kuralı ve `expense_receipts` (harcama, dosya yolu, yükleyen). Görüntüleme kısa süreli imzalı bağlantıyla yapılır.
- **Riskler:** depolama maliyeti; fişteki kart ve kişi bilgileri. Harcama, ev veya hesap silinince dosya SQL ile silinmez; sunucuda ayrı bir temizlik işi gerekir.
- **Sonraki sürüm:** tutar, tarih ve işletme adını otomatik doldurma. Görsel dış bir servise gideceği için ayrı onay, maliyet sınırı ve `/gizlilik` güncellemesi ister. Sonuç her zaman kullanıcının onayına sunulur.
- **Bağımlılık:** otomatik doldurma, fotoğraf sürümünün gerçekten kullanılmasına bağlıdır.
- **Bitti:** başka evden biri dosyaya erişemiyor; silinen harcamanın dosyası da siliniyor; yükleme hatası harcama kaydını engellemiyor.

## Büyüme

### Ölçüm

- **Neden:** kullanımın gerçek mi yoksa tek kişilik deneme mi olduğunu bilmek.
- **İlk sürüm:** admin panelinde iki oran: ikinci üyesi olan evler ve ilk yedi günde en az üç harcama giren evler. Oluşturulma ayına göre gruplanır.
- **Veri:** yalnızca `service_role` için bir okuma RPC'si; `households`, `members` ve `expenses` yeterlidir. Yeni takip kodu eklenmez.
- **Riskler:** silinen harcama ve ayrılan üye oranı düşürür; `joined_at` yeniden katılınca değişir. İlk haftası dolmamış evler hesaba katılmaz. Yazarın deneme evleri ayrılmalı.
- **Büyüklük:** küçük. **Bağımlılık:** yok.
- **Bitti:** panel kişi veya harcama ayrıntısı göstermeden iki oranı ve paydalarını veriyor.

### Girişsiz deneme evi

- **Neden:** ziyaretçi, Google hesabını bağlamadan ürünü denemek istiyor.
- **İlk sürüm:** `/deneme` adresinde örnek üyeler ve harcamalarla çalışan ev. "Örnek veri" etiketi hep görünür. Veri tarayıcıda kalır ve sıfırlanabilir. Çıkışta "Kendi evini oluştur" vardır.
- **Veri:** veritabanı değişmez. Yerel örnek veri modu şu an yalnız Supabase ayarı yokken açılır (`use-household-data.ts`); canlı sitede sayfa bazında seçilebilir olmalı.
- **Riskler:** örnek verinin gerçek hesapla karışması; iki veri yolunun ayrışması.
- **Büyüklük:** orta. **Bağımlılık:** yok.
- **Bitti:** deneme sırasında Supabase'e ev verisi yazılmıyor; girişli kullanıcının evi etkilenmiyor.

### Ay sonu kartı

- **Neden:** evin grubunda paylaşılabilecek, uygulamayı da tanıtan bir görsel.
- **İlk sürüm:** kayıt sayısı, en çok harcanan kategori ve temizlik sayısı. **Borç, bakiye ve kimin kime ödeyeceği hiçbir zaman yer almaz.** Toplam tutar ve adlar varsayılan olarak kapalıdır. Kart cihazda üretilir, sunucuda saklanmaz.
- **Veri:** aylık özet RPC'si.
- **Riskler:** ev arkadaşının bilgisinin izinsiz paylaşılması.
- **Büyüklük:** küçük. **Bağımlılık:** 7. madde.
- **Bitti:** paylaşmadan önce önizleme var; varsayılan kartta kişisel bilgi yok.

### Öğrenci evleri

- **Neden:** yeni evler en çok Eylül ve Şubat dönem başlarında kuruluyor. Bu bir varsayımdır; ölçümle sınanmalı.
- **İlk sürüm:** öğrenci evi ve yurt odası için bir tanıtım sayfası, yurt panolarına uygun QR'lı bir afiş.
- **Veri:** değişiklik yok.
- **Riskler:** kanıtsız kullanıcı sayısı veya yorum kullanmak (yapılmaz); hazır olmayan ürüne ilgi çekmek.
- **Büyüklük:** küçük. **Bağımlılık:** ölçüm, davet bağlantısı, deneme evi, alan adı.
- **Bitti:** dönem başında açılan evlerin iki oranı önceki evlerle karşılaştırılabiliyor.

### Kendi alan adı

- **Neden:** `ev-harcama-takip.vercel.app` ürün adıyla uyuşmuyor ve akılda kalmıyor.
- **İlk sürüm:** alan adını al, Vercel'e bağla, eski adresleri yönlendir.
- **Dokunulacak yerler:** Supabase Site URL ve dönüş adresleri, Google OAuth ayarı, `next.config.ts`, `TELEGRAM_APP_URL`, Vault'taki `telegram_dispatch_url`, webhook kaydı, README.
- **Riskler:** oturum ve cihaz tercihleri adrese bağlıdır; herkes yeniden giriş yapar, kurulu PWA eski adreste kalır. Yanlış sıra Google girişini bozar ([geçmiş ölçüm](../reports/2026-10-02-mobile-auth-analysis.md)).
- **Büyüklük:** orta. **Bağımlılık:** alan adı satın alma kararı.
- **Bitti:** yeni adreste giriş ve Telegram çalışıyor; eski adres yönlendiriyor; mevcut kullanıcıya yeniden kurulum anlatılıyor.

## Kapsam dışı bırakılanlar

Şu kararlar geçerlidir; değişmesi için yeniden konuşulmalı:

- App Store ve Play Store uygulaması: PWA yeterli, tek kod tabanı kalır.
- Ay sonunda otomatik dönem kapatma: kapatma kararı eve aittir.
- Ortak verinin çevrimdışı yazılması: iki kişinin kayıtları çakışabilir.
- Uygulamadan para gönderme ve banka bağlantısı.
- Serbest renk düzenleyici: yalnızca hazır temalar var.

İlk sürümde gerek görülmeyen ve şu an planlanmayanlar: bütçe, çoklu para birimi, ağırlıklı paylar ("2 pay / 1 pay"; kişi başı tutar bu ihtiyacı karşılıyor), e-posta veya sihirli bağlantıyla giriş.
