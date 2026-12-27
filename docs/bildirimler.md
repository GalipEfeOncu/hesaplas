# Telefon bildirimleri

Her kişi bildirimleri kendi cihazında açar. Haberler Web Push ile gelir; ayrı bir uygulama veya Telegram gerekmez. Ayarlar girilmediğinde özellik görünmez, uygulamanın geri kalanı aynı çalışır.

- [Kullanım](#kullanım)
- [Hizmeti ilk kez açma](#hizmeti-ilk-kez-açma) (uygulama yöneticisi)
- [Nasıl çalışır](#nasıl-çalışır)
- [Kabul kontrolü](#kabul-kontrolü)
- [Sorun giderme](#sorun-giderme)

## Kullanım

**Ayarlar → Telefon bildirimleri** altında **Bildirimleri aç**'a dokun ve tarayıcının sorusuna izin ver. iPhone ve iPad'de önce Safari'den **Paylaş → Ana Ekrana Ekle** ile uygulamayı kur ve oradan aç (iOS 16.4 veya sonrası).

| Seçim | Ne gelir |
| --- | --- |
| Evdeki hareketler | Ödediğin veya payının olduğu yeni harcama, dönem kapanışı |
| Seni bekleyenler | Onayını bekleyen ödeme, sana yapılan ödeme, ödemenin onaylanması, günü gelen tekrarlayan gider, bugünkü temizlik sıran |
| Ödeme hatırlatmaları | Alacaklı bir ev arkadaşının **Kim kime ödeyecek?** listesinden gönderdiği hatırlatma |

Ana ekrandan açılan uygulamada bildirimler kapalıysa ev hesabı bir pencereyle açmayı önerir; tarayıcı sekmesinde önermez, orada ayarlardan açılır. Tarayıcının izin sorusu **Bildirimleri aç**’a dokununca gelir. **Şimdi değil** denirse yedi gün sonra yeniden sorar. Tarayıcıda engellenmişse veya kişi bu cihazda ayarlardan kapattıysa sormaz.

Bir cihaz açılınca üçü de açık başlar. Seçimler hesabın bütün evleri ve cihazları için geçerlidir. İşlemi yapan kişiye kendi işlemi bildirilmez. Bildirimde tutar, açıklama ve not yer almaz.

## Hizmeti ilk kez açma

1. **Veritabanı:** bekleyen migration'ları sırayla uygula.
2. **Anahtarlar:** proje kökünde `npx web-push generate-vapid-keys` çalıştır. Bu çift, bildirimin bu uygulamadan geldiğini kanıtlar. Sonradan değiştirirsen her cihaz uygulamayı bir kez açana kadar bildirim alamaz.
3. **Ortam değişkenleri:** Vercel'de dördünü de tanımla ve uygulamayı yeniden dağıt. Açık anahtar derleme sırasında koda girer; yalnızca kaydetmek yetmez.

   | Değişken | Değer |
   | --- | --- |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Açık anahtar |
   | `VAPID_PRIVATE_KEY` | Gizli anahtar |
   | `VAPID_SUBJECT` | `mailto:` ile başlayan iletişim adresi veya uygulamanın `https://` adresi |
   | `PUSH_DISPATCH_SECRET` | Rastgele değer; Telegram'dakinden farklı olsun |

   `SUPABASE_SECRET_KEY` de tanımlı olmalı. Rastgele değer için: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
4. **Vault:** Supabase'de **Cron**, **Vault** ve **pg_net** uzantılarını etkinleştir. Vault'a iki sır ekle: `push_dispatch_url` (uygulamanın tam `https://…/api/push/dispatch` adresi) ve `push_dispatch_secret` (`PUSH_DISPATCH_SECRET` ile aynı).
5. **Zamanlanmış görevler:** SQL Editor'da ikisini de kaydet. Aynı adla tekrar çalıştırmak görevi günceller. Cron saati UTC'dir; `0 6` İstanbul'da 09.00'dur.

```sql
select cron.schedule('push-delivery', '* * * * *', 'select public.wake_push_dispatch()');
select cron.schedule('push-daily', '0 6 * * *', 'select public.queue_daily_push()');
```

Hizmeti durdurmak için iki görevi duraklat ve Vault'taki `push_dispatch_url` sırrını sil. Özelliği arayüzden de kaldırmak için `NEXT_PUBLIC_VAPID_PUBLIC_KEY` değerini silip yeniden dağıt.

## Nasıl çalışır

- Kayıtla aynı veritabanı işleminde, alacak her cihaz için kuyruğa bir iş eklenir ve gönderim adresi hemen çağrılır. Kuyruktaki veya çağrıdaki bir hata harcama ya da ödeme kaydını bozmaz.
- `push-delivery` her dakika bekleyen iş varsa gönderimi yeniden başlatır; kuyruk boşsa hiçbir adresi çağırmaz. İlk bekleme beş saniyedir ve bir saate kadar artar.
- Gönderimden hemen önce üyelik ve seçimler yeniden kontrol edilir. Evden ayrılana, seçimi kapatana ve bir günden eski işlere gönderim yapılmaz.
- `push-daily`, o gün günü gelen tekrarlayan giderleri ve temizlik sırasını bildirir. Aynı gün ikinci kez çalışırsa bir şey göndermez. Gecikmiş işler için her gün yeniden bildirim gitmez.
- Hatırlatma aynı evdeki aynı kişiye, kim gönderirse göndersin, üç günde bir gider. Kişinin açık cihazı yoksa veya hatırlatmaları kapattıysa gönderen aynı cümleyi görür ve hak kullanılmaz.
- Cihaz tek hesaba bağlıdır. Çıkış yapmak kaydı siler; aynı cihazda başka biri giriş yaparsa cihaz ona geçer. Google, Apple, Mozilla veya Microsoft cihazın artık geçerli olmadığını bildirirse kayıt silinir. Kişi başına en çok on cihaz tutulur, en eski kullanılan çıkar.
- Uygulama açılınca abonelik yenilenir. Tarayıcı aboneliği kendiliğinden iptal ettiyse bildirimler, uygulama bir kez açılana kadar gelmez.
- Sunucu gönderimden hemen sonra kapanırsa aynı bildirim ikinci kez gelebilir; telefonda öncekinin yerine geçer.

## Kabul kontrolü

Android'de Chrome, iPhone'da ana ekrana eklenmiş uygulama; iki hesap, iki deneme evi:

- İki telefonda da bildirimleri aç. Bir hesapla, diğerinin payı olan bir harcama ekle. Bildirim yalnızca diğerine gelmeli; tutar ve açıklama görünmemeli.
- Bildirime uygulama kapalıyken ve başka bir ev açıkken dokun. Doğru evin doğru sayfası açılmalı.
- Ödeme onayını aç; ödeme kaydet ve onayla. İki taraf da kendi haberini almalı. Dönemi kapat.
- Hatırlatma gönder, sonra yeniden dene. İkincisi gitmemeli.
- **Ödeme hatırlatmaları**'nı kapat ve üç gün sınırı dolmamış başka bir kişiyle dene. Bildirim gelmemeli, gönderen tarafsız cümleyi görmeli.
- Diğer evde kayıt ekle; o evde olmayan hesaba bildirim gelmemeli.
- Çıkış yap ve yeni kayıt ekle. O telefona bildirim gelmemeli.
- SQL Editor'da `select public.queue_daily_push()` komutunu iki kez çalıştır. İkincisi `0` dönmeli.

## Sorun giderme

- **Bölüm görünmüyor:** `NEXT_PUBLIC_VAPID_PUBLIC_KEY` eksik veya eklendikten sonra yeniden dağıtılmadı.
- **iPhone'da açılmıyor:** uygulama ana ekrandan açılmalı. Olmuyorsa simgeyi silip yeniden ekle.
- **"Bildirimler engellenmiş":** izin telefonun veya tarayıcının ayarlarından açılır; uygulama yeniden soramaz.
- **Hiçbir bildirim gelmiyor:** telefonun sessiz ve pil tasarrufu ayarlarına bak. Sonra `select kind, attempts, available_at from public.push_outbox;` çalıştır. Liste boşsa cihaz kayıtlı değildir veya gönderim yapılmıştır. İşler bekliyorsa `net._http_response` içindeki HTTP durumuna bak: 403 `PUSH_DISPATCH_SECRET` ile Vault'taki değerin farklı olduğunu, 503 eksik veya hatalı VAPID ayarını ya da veritabanı bağlantısını gösterir.
- **İşlerin `attempts` değeri artıyor ama bildirim gelmiyor:** VAPID çifti birbirine ait olmayabilir. Düzelince bekleyen işler kendiliğinden gider.
- **Sabah bildirimi gelmiyor:** Cron geçmişinde `push-daily` görevini kontrol et.
