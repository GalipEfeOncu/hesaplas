# Admin paneli

Panel `/admin` adresindedir. Bağlı Supabase projesindeki kullanıcıları, evleri ve üyelikleri listeler; toplam kullanıcı, ev, aktif üyelik ve harcama sayılarını gösterir. Tarayıcıdaki yerel örnek veriler panelde görünmez.

Yönetici şunları yapabilir:

- **Önizle:** evin aktif ve pasif üyelerini, rollerini ve e-postalarını görür.
- **Ev adını değiştirir.**
- **Evi siler:** ev adını yeniden yazarak onaylar.
- **Kullanıcı hesabını siler:** hesap hiçbir eve bağlı olmamalıdır. E-postayı, e-posta yoksa hesap kimliğini yazarak onaylar.

Panelden üyelik düzenlenemez. Üyeler bunu uygulamadaki **Ayarlar → Ev ve üyeler** bölümünden yapar.

## Kullanım oranları

“Evler gerçekten kullanılıyor mu?” bölümü, evleri kurulduğu aya göre (İstanbul saati) gruplar ve iki oran verir. `admin_usage_metrics` RPC'si yalnızca aylık sayı döndürür; ev, kişi veya harcama ayrıntısı içermez.

- **İkinci üyesi olan:** eve sahibinden başka en az bir kişi katılmışsa sayılır. Sonradan ayrılması veya hesabını silmesi sonucu değiştirmez.
- **İlk 7 günde en az 3 harcama giren:** harcamanın tarihi değil, kaydedildiği an esas alınır. Sonradan silinen harcama işlem geçmişinden sayılır; işlem geçmişi eklenmeden önce silinenler bilinmez.
- **Paydaya girmeyenler:** ilk yedi günü dolmayan evler, silinmiş evler ve sahibi `ADMIN_EMAILS` listesindeki bir hesap olan evler. Son kural deneme evlerini ayırmak içindir; yöneticinin gerçek evi de sayılmaz.

## Kurulum

1. `.env.example` içindeki `NEXT_PUBLIC_SUPABASE_URL` ve `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` değerlerini tanımla.
2. Sunucu ortamına şu iki değişkeni ekle. Yerelde `.env.local`, yayında Vercel ortam değişkenleri kullanılır.

```env
ADMIN_EMAILS=admin-google-hesabi@example.com
SUPABASE_SECRET_KEY=<Supabase Dashboard > Project Settings > API Keys içindeki secret key>
```

3. Panelin bağlandığı Supabase projesine bütün migration'ları sırayla uygula. Dosyanın repoda olması veritabanına uygulandığı anlamına gelmez.

- Birden fazla yönetici e-postasını virgülle ayır. E-posta, Google kimliği bağlı Supabase hesabınınkiyle aynı olmalıdır.
- `SUPABASE_SECRET_KEY` bütün erişim kurallarını aşar. Yalnızca sunucuda tut; adı `NEXT_PUBLIC_` ile başlayan bir değişkene yazma. Eski projelerde `SUPABASE_SERVICE_ROLE_KEY` de çalışır.

## Erişim ve silme kuralları

- Sayfa ve her işlem, oturumu sunucuda yeniden doğrular. Oturumu olmayan ana sayfaya döner; Google kimliği veya `ADMIN_EMAILS` izni olmayan 404 görür.
- Ev adı değiştirme ve silme RPC'lerini yalnızca `service_role` çalıştırabilir. RPC, işlemi yapan yöneticinin Google kimliğini ayrıca kontrol eder.
- Ev silme kalıcıdır. Üyelikler, harcamalar, ödemeler, dönemler, temizlik kayıtları ve Telegram bağlantısı da silinir. **İşlem geçmişi veritabanında saklanır.** Kullanıcı hesapları silinmez.
- Şu hesaplar silinemez: kendi hesabın, izin listesindeki başka bir yönetici, bir evin sahibi veya aktif ya da pasif üyesi. Bu kuralı veritabanı da uygular.
- Kullanıcı, bütün evlerinden ayrıldıktan sonra hesabını **Ayarlar** içinden kendisi silebilir. `prepare_account_deletion` önce üyelik adını, bağlı temizlik kayıtlarını ve işlem geçmişini “Ayrılan üye” yapar; para kayıtları evde kalır. Panel bu adımı çalıştırmaz, bu yüzden pasif üyeliği olan hesabı silemez.

## Sorun giderme

- **404:** `ADMIN_EMAILS` boş veya e-posta eşleşmiyor.
- **Veri yüklenmiyor:** sunucu anahtarı eksik.
- **Yalnızca kullanım oranları gelmiyor:** `20261225100000_admin_usage_metrics.sql` uygulanmamış olabilir.
- **İşlem hata veriyor:** gerekli migration uygulanmamış olabilir.
