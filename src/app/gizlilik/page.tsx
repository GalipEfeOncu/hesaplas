import type { Metadata } from "next";
import Link from "next/link";
import SettingsLink from "@/features/appearance/settings-link";
import { BRAND_NAME } from "@/lib/brand";
import BrandLink from "../_components/brand-logo";
import "./privacy.css";

// While the contact is empty, the page says it will be added.
const DATA_CONTROLLER = { name: "Galip Efe Öncü", contact: "g.efeoncu@gmail.com" };
const UPDATED_ON = { value: "2026-12-25", label: "25 Aralık 2026" };

export const metadata: Metadata = {
  title: "Gizlilik ve kişisel veriler",
  description: `${BRAND_NAME} hangi bilgileri neden tutar, kimlerle paylaşır ve nasıl silebilirsin.`,
};

export default function PrivacyPage() {
  const { name, contact } = DATA_CONTROLLER;

  return (
    <main className="marketing-shell">
      <a className="skip-link" href="#privacy-content">İçeriğe geç</a>
      <header className="public-header">
        <BrandLink />
        <div className="header-tools"><SettingsLink /></div>
      </header>

      <article className="privacy-content" id="privacy-content" tabIndex={-1}>
        <header>
          <h1>Gizlilik ve kişisel veriler</h1>
          <p>Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında {BRAND_NAME} uygulamasında hangi bilgilerinin neden işlendiğini anlatır.</p>
          <p className="privacy-updated">Son güncelleme: <time dateTime={UPDATED_ON.value}>{UPDATED_ON.label}</time></p>
        </header>

        <section aria-labelledby="privacy-controller">
          <h2 id="privacy-controller">Veri sorumlusu</h2>
          <p>
            {name ? `Veri sorumlusu ${name}.` : `Veri sorumlusu, ${BRAND_NAME} uygulamasını işleten kişidir.`}{" "}
            {contact ? <>Kişisel verilerinle ilgili başvurularını <strong>{contact}</strong> üzerinden iletebilirsin.</> : "Başvuru bilgileri bu bölüme eklenecek."}
          </p>
        </section>

        <section aria-labelledby="privacy-data">
          <h2 id="privacy-data">Hangi bilgiler tutulur?</h2>
          <dl>
            <div>
              <dt>Hesap</dt>
              <dd>Google ile girişte Google’dan gelen adın, e-posta adresin ve temel profil bilgilerin, hesap kimliğin ve son giriş zamanın. Google şifren {BRAND_NAME} ile paylaşılmaz.</dd>
              <dd>Kullanıcı adın: ilk başta hesap adından üretilir, istediğinde değiştirebilirsin. Ev arkadaşların seni bu adla davet eder.</dd>
            </div>
            <div>
              <dt>Davetler</dt>
              <dd>Davet kodları; kullanıcı adıyla gönderilen davetlerde gönderen, davet edilen, gönderme ve son geçerlilik zamanı ve davetin reddedilip reddedilmediği. Tahmin denemelerini sınırlamak için yanlış girilen davet kodu ve kullanıcı adı denemelerinin zamanı.</dd>
            </div>
            <div>
              <dt>Ev ve üyelik</dt>
              <dd>Evin adı, evde kullandığın ad, ev sahibi veya üye olduğun, üyeliğinin durumu ve katılma zamanın.</dd>
            </div>
            <div>
              <dt>Harcama ve ödemeler</dt>
              <dd>Tutar, tarih, açıklama, kategori, ödeyen kişi, kişi payları, üyeler arasındaki ödemeler ve onaylandıkları zaman, kapatılan dönemler ve kaydı giren hesap. Tekrarlayan gider eklenirse ayın günü, tutar, ödeyen, paylaşanlar ve hangi ayların onaylandığı veya atlandığı. Uygulama para aktarmaz; kart bilgisi veya banka şifresi istemez.</dd>
            </div>
            <div>
              <dt>IBAN</dt>
              <dd>Yalnızca sen eklersen tutulur. Sana borcu olan ev arkadaşın ödeme yaparken kopyalayabilsin diye o evin üyelerine gösterilir. İşlem geçmişine ve Telegram’a yazılmaz.</dd>
            </div>
            <div>
              <dt>Temizlik</dt>
              <dd>Temizlenen alan, temizleyen kişi, tarih, kaydı giren kişi ve eve özel eklenen alan adları. Temizlik sırası kurulursa sıradaki kişiler, sıklık ve sıradaki tarih. Evden ayrılan kişi sıradan çıkar.</dd>
            </div>
            <div>
              <dt>Alışveriş listesi</dt>
              <dd>Ürün adları, ürünü ekleyen ve işaretleyen üye, bunların zamanı ve ürünün hangi harcamaya bağlandığı.</dd>
            </div>
            <div>
              <dt>İşlem geçmişi</dt>
              <dd>Ev, üye, harcama, ödeme ve Telegram bağlantısı kayıtlarında kimin neyi ne zaman eklediği, değiştirdiği veya sildiği; değişen bilgilerin önceki ve sonraki hâli.</dd>
            </div>
            <div>
              <dt>Görünüm tercihi</dt>
              <dd>Seçtiğin tema, yazı tipi, yazı boyutu, yoğunluk, hareket ayarı ve favori temaların.</dd>
            </div>
            <div>
              <dt>Telefon bildirimi</dt>
              <dd>Yalnızca bir cihazda açarsan tutulur: cihazının bildirim adresi ve şifreleme anahtarları, son yenilenme zamanı, hangi bildirimleri istediğin, gönderilmeyi bekleyen bildirimler ve sana en son ne zaman ödeme hatırlatması gönderildiği. Hatırlatmayı kimin gönderdiği bildirimle birlikte silinir.</dd>
            </div>
            <div>
              <dt>Telegram</dt>
              <dd>Ev sahibi bir grup bağlarsa grubun kimliği, adı ve gönderilmeyi bekleyen bildirimler.</dd>
            </div>
            <div>
              <dt>Ziyaret ölçümü</dt>
              <dd>Vercel Analytics ile açılan sayfaların adresi, geldiğin sayfa, yaklaşık ülke bilgisi, tarayıcı, işletim sistemi ve cihaz türü. Ev sayfalarının adresinde evin teknik kimliği bulunabilir.</dd>
            </div>
          </dl>
          <p>Açıklama ve ad alanlarına yazdıklarını evdeki herkes görür. Buralara sağlık bilgisi veya kimlik numarası gibi hassas bilgiler yazma.</p>
        </section>

        <section aria-labelledby="privacy-purpose">
          <h2 id="privacy-purpose">Neden ve nasıl işlenir?</h2>
          <p>Bilgiler; sen ve ev arkadaşların uygulamayı kullandıkça, Google ile girişte ve sayfa ziyaretlerinde elektronik ortamda toplanır.</p>
          <ul>
            <li><strong>Hizmeti sunmak için:</strong> hesabını açmak, evdeki kayıtları göstermek, bakiyeleri hesaplamak, tercihlerini uygulamak ve istenirse telefon veya Telegram bildirimi göndermek. Hukuki sebep, seninle kurulan kullanım ilişkisinin yürütülmesidir (KVKK md. 5/2-c).</li>
            <li><strong>Güven ve iyileştirme için:</strong> ortak kayıtlardaki değişiklikleri izlenebilir tutmak, hizmeti korumak ve hangi sayfaların kullanıldığını ölçmek. Hukuki sebep, temel haklarına zarar vermeyen meşru menfaattir (KVKK md. 5/2-f).</li>
          </ul>
        </section>

        <section aria-labelledby="privacy-sharing">
          <h2 id="privacy-sharing">Kimler görür, kimlere aktarılır?</h2>
          <ul>
            <li><strong>Ev üyeleri</strong> evdeki adları, harcamaları, ödemeleri, eklenen IBAN’ları, alışveriş listesini, temizlik kayıtlarını ve işlem geçmişini görür. Başka evlerin üyeleri göremez.</li>
            <li><strong>Davet ettiğin kişi</strong> evin adını, evdeki adını, kullanıcı adını, evdeki kişi sayısını ve davetin son tarihini görür. Evin kayıtlarını ancak katılınca görür.</li>
            <li><strong>Seni davet eden evin sahibi</strong> yazdığı kullanıcı adının var olduğunu ve daveti reddedip reddetmediğini görür. Katılırsan ev üyeleri evde kullandığın adı görür. Kullanıcı adları hiçbir yerde listelenmez ve aranamaz; seni davet etmek isteyen, adını tam yazmalıdır.</li>
            <li><strong>Uygulama yöneticisi</strong> hizmeti yönetmek için hesapların adını, e-postasını, son giriş zamanını ve ev üyeliklerini görebilir.</li>
            <li><strong>Supabase</strong> oturum açma ve veritabanı hizmetini sağlar. Hesap ve ev kayıtları burada tutulur.</li>
            <li><strong>Vercel</strong> uygulamayı yayınlar ve ziyaret ölçümünü yapar.</li>
            <li><strong>Google</strong> hesabınla giriş yapmanı sağlar.</li>
            <li><strong>Google, Apple, Mozilla veya Microsoft</strong> telefon bildirimini açarsan, tarayıcına göre bildirimi cihazına ulaştırır. İçerik şifreli gider; yalnızca cihazın okuyabilir. Bildirimde evin adı ve işlemi yapan kişinin evdeki adı bulunabilir; tutar, açıklama ve not bulunmaz.</li>
            <li><strong>Telegram</strong> yalnızca ev sahibi bir grup bağlarsa kullanılır. Eklenen, düzenlenen ve silinen harcamalarda işlemi yapan ve ödeyen kişi, tutar, açıklama, kategori ve paylar gruba gönderilir. Yeni ve silinen ödemelerde taraflar, tutar ve not; temizlik kayıtlarında temizleyen kişi, alan ve sıradaki kişi; alışveriş listesine eklenen ürünlerde ürün ve ekleyen kişi yer alır. Eve katılan kişinin adı, yeni tekrarlayan giderler ve dönem kapanışında kalan ödemeler de yazılır. Sabah hatırlatması, haftalık özet ve bot komutlarının yanıtları evdeki borçları, alınacakları, temizlik sırasını ve giderleri gösterir. Bot gruptaki diğer sohbet mesajlarını kaydetmez.</li>
          </ul>
          <p>Bu hizmetler, bağlantı sırasında IP adresi gibi teknik kayıtları da işleyebilir. Harcama ve temizlik kayıtların reklam amacıyla kullanılmaz.</p>
        </section>

        <section aria-labelledby="privacy-browser">
          <h2 id="privacy-browser">Tarayıcında tutulanlar</h2>
          <ul>
            <li><strong>Oturum çerezleri</strong> girişinin açık kalmasını sağlar. Çerezler silinirse oturumunu geri açabilmek için bir kopyası tarayıcının yerel depolamasında tutulur. Çıkış yaptığında ikisi de silinir.</li>
            <li><strong>Yerel depolama</strong> son açtığın evin bilgisini, görünüm tercihlerini ve bu cihazda bildirimleri açtığını hatırlar. Örnek evi denersen oradaki değişikliklerin de yalnızca burada durur.</li>
            <li><strong>Çevrimdışı önbellek</strong> yalnızca logo, simgeler ve bağlantı yok sayfasını saklar.</li>
          </ul>
          <p>Reklam çerezi kullanılmaz. Bu verileri tarayıcı ayarlarından silebilirsin; silersen yeniden giriş yapman gerekir.</p>
        </section>

        <section aria-labelledby="privacy-deletion">
          <h2 id="privacy-deletion">Saklama ve hesap silme</h2>
          <p>Hesap ve ev kayıtları, sen veya evdeki yetkili kişiler silene kadar saklanır. Silinen bir harcamanın izi evin işlem geçmişinde kalır. Gönderilen Telegram mesajları grupta kalır. IBAN’ını istediğin zaman kaldırabilirsin; evden ayrılınca veya çıkarılınca o evdeki kaydı silinir.</p>
          <p>Bildirimi kapatınca veya çıkış yapınca o cihazın kaydı silinir. Gönderilen bildirim kuyruktan hemen, gönderilemeyen yaklaşık bir gün sonra silinir. Hesabın silinince cihaz kayıtların ve bildirim tercihlerin de silinir.</p>
          <p>Bir davet en çok 7 gün geçerlidir; süresi dolan davetler sonraki davet işlemlerinde silinir. Yanlış deneme kayıtları 1 saat sonra geçersiz olur ve sonraki denemede silinir. Hesabın silinince kullanıcı adın, sana gelen ve kullanıcı adıyla gönderdiğin davetler de silinir.</p>
          <ol>
            <li>Açık borç ve alacağını kapat. Ev sahibiysen ve evde başka üye varsa ev sahipliğini devret.</li>
            <li>Üyesi olduğun bütün evlerden ayrıl.</li>
            <li><strong>Ayarlar → Hesap</strong> bölümünden hesabını sil.</li>
          </ol>
          <p>Hesabın silinince ortak kayıtlar ev arkadaşlarının hesabı bozulmasın diye evde kalır. Üye listesinde, para kayıtlarında ve işlem geçmişinde adın yerine “Ayrılan üye” yazar. Hesap silme özelliğinden önce girilmiş temizlik kayıtlarındaki ad ile açıklama ve notlara elle yazılmış adlar değişmez.</p>
        </section>

        <section aria-labelledby="privacy-rights">
          <h2 id="privacy-rights">Hakların</h2>
          <p>KVKK’nın 11. maddesine göre şunları isteyebilirsin:</p>
          <ul>
            <li>Verilerinin işlenip işlenmediğini, neden işlendiğini ve amacına uygun kullanılıp kullanılmadığını öğrenmek.</li>
            <li>Verilerinin yurt içinde veya yurt dışında kimlere aktarıldığını bilmek.</li>
            <li>Eksik veya yanlış verilerin düzeltilmesini, şartları oluştuğunda silinmesini ve bu işlemlerin aktarılan kişilere bildirilmesini istemek.</li>
            <li>Yalnızca otomatik analizle aleyhine çıkan bir sonuca itiraz etmek ve kanuna aykırı işleme yüzünden uğradığın zararın giderilmesini istemek.</li>
          </ul>
          <p>{contact ? "Başvurunu yukarıdaki iletişim adresine gönderebilirsin." : "Başvuru adresi, veri sorumlusu bölümünde yayımlanacak."}</p>
        </section>
      </article>

      <footer className="public-footer">
        <BrandLink />
        <Link href="/">Ana sayfa</Link>
      </footer>
    </main>
  );
}
