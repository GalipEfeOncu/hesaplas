# Testler

## Her değişiklikte

```bash
npm test
npm run lint
npm run build
```

GitHub Actions bu komutları, ekran akışlarını ve aşağıdaki SQL testlerini her push ve pull request'te çalıştırır.

Tek dosya: `npx vitest run src/features/household/calculations.test.ts`

## Ekran akışları

```bash
npm run test:e2e
```

Playwright, telefon boyutunda ve örnek veriyle çalışır. Kendi geliştirme sunucusunu 3210 portunda, Supabase ayarları boş olarak açar; `.env.local` içindeki veritabanına bağlanmaz. Windows'ta kurulu Edge kullanılır. Diğer sistemlerde önce `npx playwright install chromium` çalıştır.

## Veritabanı

`supabase/tests/` altındaki her dosya erişim kurallarını ve veritabanı işlemlerini dener, sonunda `ROLLBACK` ile kendini geri alır. Kimlikler JWT claim'leriyle temsil edilir. Yeni dosyayı `.github/workflows/quality.yml` içine de ekle; CI dosyaları tek tek çağırır.

Yerelde Docker, Supabase CLI ve `psql` gerekir:

```bash
supabase start
supabase db reset --local
for test in supabase/tests/*.sql; do
  PGPASSWORD=postgres psql -X -v ON_ERROR_STOP=1 \
    -h 127.0.0.1 -p 54322 -U postgres -d postgres -f "$test" || break
done
```

`supabase db reset --local` yerel veritabanını siler. Yalnızca atılabilir bir yerel örnekte çalıştır; uzaktaki projeye bağlama.

## Elle kontrol

Arayüz değişikliğinde örnek veriyle bak:

- Telefon: 320 × 568, 360 × 800, 390 × 844, 430 × 932. Tablet: 768 × 1024. Masaüstü: 1024 × 768, 1280 × 800, 1440 × 900.
- Açık ve koyu tema; beş üye, uzun ad, büyük tutar, uzun açıklama.
- Yatay taşma yok; sabit alt çubuk içeriği örtmüyor; form klavye açıkken kullanılabiliyor.
- Klavyeyle bütün işlemler yapılıyor, odak halkası görünüyor, pencere kapanınca odak yerine dönüyor. %200 yakınlaştırmada içerik kaybolmuyor.

## Otomatik testlerin kapsamadıkları

Bunları ayrı bir test ortamında, gerçek kullanıcı verisi olmadan dene:

- Google ile giriş ve geri dönüş, tarayıcı veya PWA kapanıp açıldıktan sonra oturum.
- Davet linkini WhatsApp içi tarayıcıda açınca Google girişi; davet QR kodunu başka bir telefonun kamerasıyla açma.
- PWA kurulumu ve çevrimdışı sayfası.
- Görünüm tercihlerinin gerçek hesapla cihazlar arasında eşitlenmesi.
- Telefon bildiriminin Android'e ve ana ekrana eklenmiş iPhone'a ulaşması ([kabul kontrolü](./bildirimler.md#kabul-kontrolü)). Şifreleme, service worker ve kuyruk otomatik testlerde denenir; gerçek bildirim servisine istek gitmez.
- Telegram gönderimi ([kabul kontrolü](./telegram.md#kabul-kontrolü)).
- Canlı veritabanında hangi migration'ların uygulandığı.
