---
version: 1
slug: "src-app-cleaning-page-tsx"
primary_target: "src/app/cleaning/page.tsx"
related_targets: ["src/app/page.tsx", "src/app/dashboard/page.tsx"]
---

# Temizlik kaydı

## Kapsam

Ev veya yurt arkadaşları için ortak temizlik geçmişi. Pano, Ev hesabı ve Temizlik arasında geçiş sağlar. Halka açık ana sayfa her iki özelliği de tanıtır.

## Direction contract

**THESIS**  Ev arkadaşları neyin, kim tarafından, hangi tarihte temizlendiğini tek bakışta görür.

**OWN-WORLD**  Mevcut Hesaplaş tipografisi, tema renkleri, yüzeyler ve form kontrolleri kullanılır.

**STORY**  Alanı listeden seç veya adını yaz. Yazılan alan tek seferlik kullanılabilir veya evin ortak listesine eklenebilir. Temizleyen kişi varsayılan olarak oturumdaki üyedir. Tarih bugünden başlar ve değiştirilebilir.

**FIRST VIEWPORT**  Temizlik başlığının altında masaüstünde form ve tarih sıralı geçmiş yan yana durur. Telefonda sıra ve son kayıtlar görünür ve “Kayıt ekle” formu açar. Form kapatılıp yeniden açıldığında taslak korunur.

**FORM**  Mevcut sitenin bir uzantısı. Hazır alanlar mutfak, banyo ve ortak alan gruplarına ayrılır. Eve özel seçimler aynı listede yer alır. Kayıtlar ev üyeliğiyle korunur ve onayla silinir. Kaydı giren kişi temizleyenden farklıysa “Kaydeden” olarak görünür. Temizlik sırası isteğe bağlıdır: sıra yokken geçmişin üstünde yalnız sessiz bir “Temizlik sırası kur” düğmesi durur; sıra varken aynı yerde alan, sıradaki kişi kendi rengiyle ve tarih görünür. Ad ek almasın diye “Sırada: Ece” yazılır. Tarihi geçen temizlik “Zamanı geldi” diye belirtilir; gecikme günü, ceza veya puan gösterilmez. Kişiye görev atama kapsam dışıdır.

**FINISH**  Masaüstü ve telefon görünümünü, klavye erişimini, tek seferlik ve kalıcı alan akışlarını ve evler arası veri yalıtımını doğrula.
