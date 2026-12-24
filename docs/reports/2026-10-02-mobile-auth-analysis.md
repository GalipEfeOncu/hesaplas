# Mobil oturum kaybı incelemesi

2 Ekim 2026, sürüm `011ba0b`. Bu belge o günkü bulguları kaydeder; dosya ve davranışlar o sürüme aittir.

**Durum (24 Aralık 2026): kapandı.** Proje sahibine göre telefonda oturum kaybı artık yaşanmıyor. Bulgu 1 aynı gün, 2 ve 3 Aralık 2026’da koddan giderildi.

**Şikâyet:** Samsung A16, A35, S25 FE ve Xiaomi'de, Chrome ve Brave'de, hem tarayıcıda hem PWA'da uygulama yeniden açılınca tanıtım sayfası geliyor. Cihazdan bağımsız olduğu için ortak akış incelendi.

**Sonuç:** Bir canlı adres hatası ve iki kod kusuru bulundu. Hiçbirinin telefondaki kaybın nedeni olduğu kanıtlanmadı; telefonda ölçüm yapılmadı.

## Bulgular

### 1. Kısa adres, Google dönüşünde korunmuyor (canlıda ölçüldü)

Google'a giriş yapılmadan, kontrollü iptalle OAuth dönüş adresi ölçüldü:

| İstenen dönüş | Gerçekleşen dönüş |
| --- | --- |
| `https://evhesap.vercel.app/auth/callback` | `https://ev-harcama-takip.vercel.app` (yol ve `next` kayboldu) |
| `https://ev-harcama-takip.vercel.app/auth/callback` | Aynı adres ve yol |

Supabase, izin listesinde olmayan dönüşü Site URL'e yönlendirir. Çerez, localStorage ve PKCE doğrulayıcısı adrese bağlıdır. Kısa adreste başlayan bir PWA, eski adreste açılan oturumu göremez.

Aynı gün `6861875` ile kısa adres, sayfa açılmadan eski adrese yönlendirildi (`next.config.ts`). Bunun telefondaki şikâyete etkisi ölçülmedi.

### 2. Bozuk çerez sağlam yedeği eziyor (SDK ile yeniden üretildi)

`src/lib/supabase/browser-cookies.ts` içindeki `getAll`, oturum çerezlerinin tam olup olmadığına bakmadan yedeği güncelliyor. Üç parçalı yapay oturumla:

| Durum | Yedek | `getSession` |
| --- | --- | --- |
| Bütün çerezler silindi | Sağlam | Oturum geri geldi |
| Yalnız orta parça silindi | 3 parçadan 2'ye düştü | `session: null, error: null`, ağ isteği yok |
| Yalnız `.1` parçası kaldı | 1 parçaya düştü | Oturum yok |
| Çerez yok, localStorage engelli | Okunamadı | Oturum yok |

Telefonda çerezlerin kısmen kaybolduğu gözlenmedi.

### 3. Doğrulama hatası girişsiz ekran gibi görünüyor (koddan doğrulandı)

`src/features/auth/restore-account.tsx` hatayı sessizce yutuyor ve yeniden denemiyor. `src/app/page.tsx` de `getUser()` hatasına bakmıyor. Geçici bir ağ hatası, kullanıcıya oturumu kapanmış gibi görünüyor.

## Elenenler

- **Çerez süresi:** SDK `Max-Age=34560000` (400 gün), `Path=/`, `HttpOnly=false`, `SameSite=lax` yazıyor. Süreyi artırmak çözüm değil.
- **Farklı veritabanı:** iki adres de aynı Supabase projesini kullanıyor.
- **Sayfa kapanınca çıkış:** kodda böyle bir çağrı yok. Service worker çerez veya localStorage silmiyor; ana sayfa yanıtlarında `Clear-Site-Data` yok.
- **Ayrı risk:** çıkış düğmesi varsayılan kapsamı kullanıyor. Bir cihazda çıkış yapmak diğerlerindeki oturumu da kapatabilir.

O günkü 27 test bu sorunu yakalayamazdı: çerezler bir JavaScript Map'inde taklit ediliyordu; gerçek tarayıcı, OAuth dönüşü ve telefon kapanışı denenmiyordu.

## Kesin teşhis için gereken ölçüm

Aynı telefonda kapatmadan önce ve ilk açılışta, **token veya çerez değeri kaydetmeden**: tam adres ve normal/gizli mod; oturum çerezlerinin adı, parça sayısı ve bütünlüğü; yedeğin varlığı ve bütünlüğü; doğrulamanın HTTP durumu ve hata kodu. Supabase panelinden oturum süresi sınırları da okunmalı.

| Görülen | Anlamı |
| --- | --- |
| Çerez ve yedek birlikte yok | Tarayıcı depolaması, profil veya farklı adres |
| Yedek sağlam, çerez bozuk | Bulgu 2 |
| Oturum sağlam, doğrulama ağ hatası | Bulgu 3 |
| `refresh_token_not_found` veya `refresh_token_already_used` | Token yenileme veya oturum sınırı |
| Açılış adresi değişmiş | Bulgu 1 |

## Kaynaklar

- [Supabase oturumları](https://supabase.com/docs/guides/auth/sessions) · [SSR ve çıkış kapsamı](https://supabase.com/docs/guides/auth/server-side/advanced-guide) · [dönüş adresleri](https://supabase.com/docs/guides/auth/redirect-urls)
- [Supabase Auth: `GetReferrer`](https://github.com/supabase/auth/blob/master/internal/utilities/request.go) · [OAuth dönüşü](https://github.com/supabase/auth/blob/master/internal/api/external.go)
- [MDN localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
