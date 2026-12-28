# Telegram grup bildirimleri

Her ev isteğe bağlı olarak bir özel Telegram grubuna bağlanır. Yeni harcama, ödeme, temizlik, alışveriş ürünü, tekrarlayan gider ve üyeler, harcama düzenlemeleri, silinen kayıtlar ve dönem kapanışı gruba yazılır. Her sabah hatırlatma, pazar günü haftalık özet gelir; bot [komutlara](#komutlar) yanıt verir. Ödeme onayı açıksa ödeme, alan kişi onaylayınca yazılır. Bütün evler aynı botu kullanır; bir grup yalnızca bir eve bağlanabilir.

- [Ev sahibi için kurulum](#ev-sahibi-için-kurulum)
- [Üye için kullanım](#üye-için-kullanım)
- [Komutlar](#komutlar)
- [Hizmeti ilk kez açma](#hizmeti-ilk-kez-açma) (uygulama yöneticisi)
- [Nasıl çalışır](#nasıl-çalışır)
- [Kabul kontrolü](#kabul-kontrolü)
- [Sorun giderme](#sorun-giderme)

## Ev sahibi için kurulum

1. Telegram'da ev arkadaşlarınla **özel** bir grup aç veya var olanı kullan.
2. Hesaplaş'ta **Ayarlar → Telegram bildirimleri** bölümünden kurulumu başlat ve Telegram bağlantısını aç.
3. Grubu seç. Botu yönetici yap ve **Kullanıcı davet et** iznini aç. Bu adımı grupta yönetici ekleyebilen biri, kendi hesabıyla yapmalı; anonim yönetici modu çalışmaz.
4. Botun gruba yazdığı kodu on dakika içinde Hesaplaş'a gir.

**Start Bot** düğmesi grup seçimini açmazsa Hesaplaş'taki **Telegram Web ile bağla** bölümünü kullan: botu gruba yönetici olarak ekle, **Komutu kopyala** ile aldığın komutu gruba gönder.

Eski kayıtlar için toplu mesaj gönderilmez. Harcama mesajında kaydı giren kişi, tutar, açıklama, kategori ve paya dahil olanlar görünür; ödeyen farklıysa o da yazılır. Düzenleme mesajı yalnızca değişen alanları eski ve yeni haliyle gösterir. Silme mesajı silinen kaydı özetler. Düzenleme ve silme mesajları sessiz gelir. Peş peşe eklenen alışveriş ürünleri iki dakika toplanıp tek mesajda yazılır. Bot yönetici olduğu için grup mesajlarını alabilir, ancak kurulum komutu, aşağıdaki komutlar ve grup geçişi dışındakileri işlemez.

Uygulamadan bağlantıyı kaldırmak bütün ev için gönderimi durdurur. Grup ve eski mesajlar Telegram'da kalır. Evden ayrılan veya çıkarılan kişiyi Telegram grubundan ayrıca çıkar. Ev sahipliği devredilince etkin bağlantı yeni ev sahibine geçer, yarım kalmış kurulum silinir. Son üye ayrılınca bağlantı kaldırılır.

## Üye için kullanım

**Ayarlar → Telegram bildirimleri** altında davet oluştur, bağlantıyı aç ve Telegram'da **Katıl**'a dokun. Davet beş dakika ve tek kişi için geçerlidir. Bağlantıyı alan herkes kullanabileceği için paylaşma. Hesaplaş telefon numarası istemez.

Bildirimin altındaki düğme evin panosunu açar; görmek için yine evin üyesi olmak gerekir. Bildirimleri yalnızca kendi telefonunda susturmak için Telegram'daki grup ayarını kullan.

## Komutlar

Bağlı grupta herkes kullanabilir. Komutlar yalnızca bilgi gösterir.

| Komut | Yanıt |
| --- | --- |
| `/borc` | Kim kime ne kadar ödeyecek, onay bekleyen ödemeler |
| `/liste` | Alışveriş listesinde işaretlenmemiş ürünler |
| `/temizlik` | Her alanda sıradaki kişi ve tarihi |
| `/giderler` | Tekrarlayan giderler ve onay bekleyenler |
| `/ozet` | Borçlar, son 7 gün ve alınacaklar |
| `/help` | Komutların açıklaması |

## Hizmeti ilk kez açma

1. **Bot:** Telegram'da doğrulanmış **@BotFather** ile `/newbot` komutunu kullanarak bot oluştur. `/setjoingroups` ile gruplara eklenmesine izin ver. Verilen token bir sunucu parolasıdır. [Telegram bot kurulumu](https://core.telegram.org/bots/tutorial#obtain-your-bot-token)
2. **Veritabanı:** bekleyen bütün migration'ları sırayla uygula. Bu adım Cron ve webhook'tan önce bitmeli.
3. **Ortam değişkenleri:** Vercel'de şunları tanımla ve uygulamayı yeniden dağıt.

   | Değişken | Değer |
   | --- | --- |
   | `SUPABASE_SECRET_KEY` | Supabase sunucu anahtarı |
   | `TELEGRAM_BOT_USERNAME` | Botun kullanıcı adı |
   | `TELEGRAM_BOT_TOKEN` | BotFather token'ı |
   | `TELEGRAM_APP_URL` | Uygulamanın kalıcı HTTPS adresi |
   | `TELEGRAM_WEBHOOK_SECRET` | Rastgele değer |
   | `TELEGRAM_DISPATCH_SECRET` | Farklı bir rastgele değer |

   Rastgele değerlerin her biri için ayrı çalıştır: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
4. **Webhook:** aynı değerleri Git dışındaki `.env.local` dosyasına gir ve proje kökünde `node --env-file=.env.local scripts/register-telegram-webhook.mjs` çalıştır. Betik bot kimliğini, grup iznini ve kaydedilen adresi kontrol eder, komut listesini Telegram'a yazar. Komutlar değişince yeniden çalıştır. Bir bot aynı anda tek webhook kullanır; test ortamına ayrı bot aç. [Webhook kaydı](https://core.telegram.org/bots/api#setwebhook)
5. **Zamanlanmış gönderim:** Supabase'de **Cron**, **Vault** ve **pg_net** uzantılarını etkinleştir. Vault'a iki sır ekle: `telegram_dispatch_url` (uygulamanın tam `https://…/api/telegram/dispatch` adresi) ve `telegram_dispatch_secret` (Vercel'deki `TELEGRAM_DISPATCH_SECRET` ile aynı). Sonra SQL Editor'da görevi kaydet; aynı adla tekrar çalıştırmak görevi günceller. [Supabase zamanlanmış HTTP çağrıları](https://supabase.com/docs/guides/functions/schedule-functions)

```sql
select cron.schedule('telegram-group-delivery', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_dispatch_url'),
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_dispatch_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 55000
  );
$job$);
```

6. **Sabah mesajı:** SQL Editor'da bu görevi de kaydet. Cron saati UTC'dir; `30 8` İstanbul'da 11.30'dur.

```sql
select cron.schedule('telegram-daily', '30 8 * * *', 'select public.queue_daily_telegram()');
```

Bot token'ını yenilersen Vercel'i güncelle, yeniden dağıt ve webhook betiğini tekrar çalıştır. Hizmeti tamamen durdurmak için iki Cron görevini duraklat.

## Nasıl çalışır

- Ana kayıtla aynı veritabanı işleminde kuyruğa bir gönderim işi eklenir. Değeri değişmeyen kaydetme ve dönem kapanırken harcamaların arşivlenmesi ayrı mesaj üretmez. Bağlantı silinince bekleyen işler de silinir.
- Sabah mesajı alınacakları, o günkü temizlik sırasını ve o gün günü gelen giderleri yazar; hiçbiri yoksa gönderilmez. Pazar günkü mesaj borçları ve önceki yedi günü de ekler ve her zaman gönderilir. İçerik gönderim anında okunur. Aynı gün ikinci kez çalışan görev mesaj üretmez, o gün gönderilemeyen mesaj silinir.
- Kuyruğa iş eklenince pg_net gönderim adresini hemen çağırır. Cron dakikada bir kalan işleri ve tekrar denemelerini alır.
- Geçici hatada ilk bekleme beş saniyedir ve bir saate kadar artar. Telegram daha uzun isterse o süreye uyulur. Bot izni hatasında saatte bir yeniden denenir, bu yüzden izin düzelince gönderim kendiliğinden sürer.
- Kalıcı hata veya art arda 12 başarısız deneme ev sahibine uyarı olarak görünür.
- Başarılı işin kuyruk kaydı silinir. Sunucu mesajı gönderdikten hemen sonra kapanırsa aynı mesaj ikinci kez gelebilir. Bağlantı kaldırılırken yola çıkmış mesaj da gruba düşebilir.

## Kabul kontrolü

İki deneme evi ve iki ayrı özel grupla:

- Bir eve harcama ve ödeme kaydet, harcamayı düzenle, ikisini de sil, sonra bir dönem kapat. Bildirim yalnızca o evin grubuna gelmeli ve düğme doğru panoyu açmalı.
- Temizlik kaydet, listeye peş peşe iki ürün ekle; ürünler tek mesajda gelmeli. SQL Editor'da `select public.queue_daily_telegram()` komutunu iki kez çalıştır; ikincisi `0` dönmeli.
- Bütün komutları iki grupta da dene. Her grup yalnızca kendi evini görmeli.
- Üye hesabıyla davet al. Yönetim düğmeleri yalnızca ev sahibine görünmeli.
- Yanlış ve süresi dolmuş kodu, kurulumu iptal etmeyi ve bağlantı kaldırıldıktan sonra harcama eklemeyi dene.
- Bütün adımları telefonda da kontrol et.

## Sorun giderme

- **Kod gelmiyor:** botun yönetici olduğunu ve kullanıcı davet etme iznini kontrol et. Kendi yönetici kimliğini kullan. On dakika geçtiyse kurulumu yeniden başlat. Webhook adresi dışarıdan erişilebilir olmalı.
- **Davet açılmıyor:** yeni bağlantı oluştur ve botun davet iznini kontrol et.
- **Komut yanıtsız:** botun yönetici olduğunu kontrol et. Komutlar menüde görünmüyorsa webhook betiğini yeniden çalıştır.
- **Sabah mesajı gelmiyor:** Cron geçmişinde `telegram-daily` görevini kontrol et. Hatırlatacak bir şey yoksa hafta içi ve cumartesi mesaj gelmez.
- **Bildirim gelmiyor:** mesaj grup sohbetinde varsa telefonun bildirim ayarlarına bak. Yoksa Cron geçmişini ve `net._http_response` içindeki HTTP durumunu incele. 403 gönderim anahtarını, 503 kuyruk veya veritabanı bağlantısını gösterir.
