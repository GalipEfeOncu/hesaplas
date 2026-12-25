# Ek özellikler planı

**Durum:** Beklemede, uygulanmadı. Başlamadan önce ilgili maddenin açık kararları onaylanmalı.

Bu dosya tek plan dosyasıdır. Bir özellik tamamlanınca buradan silinir; kalıcı kuralı `PRODUCT.md` dosyasına taşınır. Büyüklükler birbirine görelidir, süre tahmini değildir.

## Önerilen sıra

| Sıra | İş | Büyüklük | Neden bu sırada |
| --- | --- | --- | --- |
| 3 | [Ay sonu kartı](#ay-sonu-kartı) | Küçük | Aylık özetin RPC'sini kullanır |
| 4 | [Öğrenci evleri](#öğrenci-evleri) | Küçük | Tanıtım için; deneme evi hazır |
| 5 | [Kendi alan adı](#kendi-alan-adı) | Orta | En son yapılacak |

Aynı sıradaki işler birlikte yürütülebilir.

## Hepsi için geçerli

- Kod ve veritabanı kuralları `CLAUDE.md` içindedir. Yazma işlemleri RPC'den geçer.
- `require_google_identity_for_write` tetikleyicisi oturumsuz yazmayı reddeder. Zamanlanmış bir görev bu yüzden kendi başına harcama ekleyemez.
- Denetim kaydı (`household_audit_log`) yalnızca listelenen tabloları izler. Yeni tablo için eklenip eklenmeyeceğine ayrıca karar verilir.
- Yeni kişisel veri; `/gizlilik` metnini, hesap silmeyi ve evden ayrılma akışını da günceller.

## Büyüme

### Ay sonu kartı

- **Neden:** evin grubunda paylaşılabilecek, uygulamayı da tanıtan bir görsel.
- **İlk sürüm:** kayıt sayısı, en çok harcanan kategori ve temizlik sayısı. **Borç, bakiye ve kimin kime ödeyeceği hiçbir zaman yer almaz.** Toplam tutar ve adlar varsayılan olarak kapalıdır. Kart cihazda üretilir, sunucuda saklanmaz.
- **Veri:** aylık özet RPC'si (`household_month_summary`); harcama sayısını ve kategorileri verir.
- **Riskler:** ev arkadaşının bilgisinin izinsiz paylaşılması.
- **Büyüklük:** küçük. **Bağımlılık:** yok.
- **Bitti:** paylaşmadan önce önizleme var; varsayılan kartta kişisel bilgi yok.

### Öğrenci evleri

- **Neden:** yeni evler en çok Eylül ve Şubat dönem başlarında kuruluyor. Bu bir varsayımdır; ölçümle sınanmalı.
- **İlk sürüm:** öğrenci evi ve yurt odası için bir tanıtım sayfası, yurt panolarına uygun QR'lı bir afiş.
- **Veri:** değişiklik yok.
- **Riskler:** kanıtsız kullanıcı sayısı veya yorum kullanmak (yapılmaz); hazır olmayan ürüne ilgi çekmek.
- **Büyüklük:** küçük. **Bağımlılık:** yok, `/deneme` hazır. Basılı afişteki QR kalıcı olacağı için afiş, alan adından sonra bastırılır.
- **Bitti:** dönem başında açılan evlerin iki oranı önceki evlerle karşılaştırılabiliyor.

### Kendi alan adı

- **Neden:** `ev-harcama-takip.vercel.app` ürün adıyla uyuşmuyor ve akılda kalmıyor.
- **İlk sürüm:** alan adını al, Vercel'e bağla, eski adresleri yönlendir.
- **Dokunulacak yerler:** Supabase Site URL ve dönüş adresleri, Google OAuth ayarı, `next.config.ts`, `TELEGRAM_APP_URL`, Vault'taki `telegram_dispatch_url` ve `push_dispatch_url`, webhook kaydı, README.
- **Riskler:** oturum ve cihaz tercihleri adrese bağlıdır; herkes yeniden giriş yapar, kurulu PWA eski adreste kalır. Yanlış sıra Google girişini bozar: Supabase, izin listesinde olmayan dönüş adresini Site URL'e yönlendirir ve oturum yeni adreste görünmez.
- **Büyüklük:** orta. **Bağımlılık:** alan adı satın alma kararı.
- **Bitti:** yeni adreste giriş ve Telegram çalışıyor; eski adres yönlendiriyor; mevcut kullanıcıya yeniden kurulum anlatılıyor.

## Kapsam dışı bırakılanlar

Şu kararlar geçerlidir; değişmesi için yeniden konuşulmalı:

- App Store ve Play Store uygulaması: PWA yeterli, tek kod tabanı kalır.
- Ay sonunda otomatik dönem kapatma: kapatma kararı eve aittir.
- Ortak verinin çevrimdışı yazılması: iki kişinin kayıtları çakışabilir.
- Uygulamadan para gönderme ve banka bağlantısı.
- Serbest renk düzenleyici: yalnızca hazır temalar var.
- Excel veya CSV olarak dışa aktarma.
- Harcamaya fiş fotoğrafı ekleme.

İlk sürümde gerek görülmeyen ve şu an planlanmayanlar: bütçe, çoklu para birimi, ağırlıklı paylar ("2 pay / 1 pay"; kişi başı tutar bu ihtiyacı karşılıyor), e-posta veya sihirli bağlantıyla giriş.
