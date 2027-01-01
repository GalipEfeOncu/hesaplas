@AGENTS.md

# Hesaplaş

Ev arkadaşlarının ortak harcama ve temizlik kayıtlarını tuttuğu, telefon öncelikli web uygulaması (PWA). Next.js 16, React 19, Tailwind 4, Supabase, Vercel.

## Komutlar

- `npm run dev`: geliştirme sunucusu.
- `npm test`, `npm run lint`, `npm run build`: iş bitmeden üçü de geçmeli.
- `npm run test:e2e`: ekran akışları. Örnek veriyle çalışır, veritabanına bağlanmaz.
- SQL testleri `supabase/tests/` altında; CI'da çalışır (`docs/testing.md`).

## Kod düzeni

- `src/app/`: sayfalar ve API yolları.
- `src/features/`: iş mantığı; birim testi dosyanın yanında durur.
- `src/features/household/use-household-data.ts`: oturum, üyelik ve hesap verisinin tek giriş noktası.
- `src/proxy.ts`: oturum yenileme (Next.js 16'da middleware'in yerini alır).
- `supabase/migrations/`: şema, erişim kuralları ve veritabanı işlemleri (RPC).

## Kurallar

- **Canlı veri:** `.env.local` canlı Supabase'e bağlanabilir. Denemeyi örnek veriyle yap; canlıya migration uygulamadan önce sor.
- **Para:** her yerde tam sayı kuruş (`amountCents`, `amount_cents`).
- **Bakiye:** mantık hem `calculations.ts` hem SQL içinde. Birini değiştirirsen diğerini de kontrol et.
- **Özel paylar:** toplam sabit kalır, elle değiştirilen paylar korunur, kalan otomatik paylara dağılır.
- **Migration:** uygulanmış dosyayı değiştirme, yenisini ekle. Yeni tabloda RLS (satır bazlı erişim kuralı) aç, yetkileri açıkça ver.
- **SQL testi:** her veritabanı değişikliğine test yaz ve `.github/workflows/quality.yml` dosyasına ekle.
- **SQL önerileri:** `supabase-postgres-best-practices` skill'i genel tavsiyedir; bu dosyayla çelişirse bu dosya geçerli (para `numeric` değil, kuruş). RLS kurallarında çağrılan fonksiyonlardan `authenticated` yetkisini kaldırma, sorgular hata verir.
- **Gizli anahtarlar:** `SUPABASE_SECRET_KEY` ve `TELEGRAM_*` yalnızca sunucuda kullanılır.
- **Hatalar:** kullanıcıya `householdErrorMessage` ile Türkçe mesaj göster; Supabase hataları `Error` nesnesi değildir.
- **Arayüz:** metinler Türkçe. Tasarımda `PRODUCT.md`, `DESIGN.md` ve `impeccable` skill'ini, erişilebilirlik kontrolünde `web-design-guidelines` skill'ini kullan. Tasarım ekran görüntülerini istenmedikçe paylaşma.

## GitHub'ı güncel tutma

- **Her değişiklikte:** kullanıcının fark edeceği değişikliği aynı commit'te `CHANGELOG.md` içindeki `## [Unreleased]` başlığına (yoksa en üste aç) İngilizce yaz. README'deki özellik, kurulum veya bağlantı eskidiyse onu da düzelt.
- **Depo sayfası:** ürünün kapsamı veya adresi değişirse GitHub'daki açıklama, konu etiketleri ve site bağlantısını da güncelle.

### Sürüm numarası (X.Y.Z)

Push sürüm demek değildir; site her push'ta güncellenir, sürüm biriken değişikliklerin adıdır. `Unreleased` altında ne biriktiğine bak, en büyük değişikliğe göre tek sürüm çıkar:

| Değişiklik | Sürüm |
| --- | --- |
| Belge, test, CI, kod düzeni | Yok; CHANGELOG'a da yazılmaz |
| Küçük metin veya görünüm değişikliği, geçici bilgi notu | Tek başına yok; `Unreleased` altında bekler |
| Yalnızca hata düzeltmeleri | Z artar (1.2.0 → 1.2.1). Para hesabı, giriş, veri kaybı veya güvenlik hatasında hemen, diğerlerinde birkaçı birikince |
| Kullanıcının yeni bir iş yapabilmesi, ekranların belirgin yenilenmesi veya yardımcı bir özelliğin kalkması (favori temalar gibi) | Y artar, Z sıfırlanır (1.2.1 → 1.3.0) |
| Mevcut kullanıcının bir şey yapmasını gerektiren (adres değişince herkesin yeniden giriş yapması gibi) ya da kayıtlarını veya ana bir işi (harcama, ödeme, temizlik takibi gibi) elinden alan değişiklik. Kendi kopyasını çalıştırana migration dışında zorunlu kurulum adımı çıkması da buna girer | X artar, diğerleri sıfırlanır (1.3.0 → 2.0.0) |

- **Ne zaman:** tablo sürüm gerektiriyorsa push ettiğini söylerken numarayı ve nedenini söyleyerek öner. Gerektirmiyorsa sürümden söz etme.
- **Nasıl:** `Unreleased` başlığını sürüm ve tarihe çevir, dosyanın sonundaki bağlantıyı ekle, `npm version X.Y.Z --no-git-tag-version` çalıştır. Push sonrası CI geçince `vX.Y.Z` etiketiyle GitHub Release aç; notu CHANGELOG'daki bölümdür.
- **Yayınlanmış sürüm:** etiketini taşıma, numarasını yeniden kullanma. Hata çıkarsa yeni sürüm çıkar.
