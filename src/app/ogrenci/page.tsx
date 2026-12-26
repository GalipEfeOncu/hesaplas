import { ArrowRight, House } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import SettingsLink from "@/features/appearance/settings-link";
import { BRAND_NAME, SHARE_IMAGE } from "@/lib/brand";
import { PersonTile } from "../_components/person";
import BrandLink from "../_components/brand-logo";
import "./student.css";

const title = "Öğrenci evi ve yurt odası için ortak hesap";
const description = "Kira, internet ve market kayıtları, kimin kime ödeyeceği, alışveriş listesi ve temizlik sırası bir arada. Örnek evi hesap açmadan dene.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/ogrenci" },
  openGraph: { type: "website", locale: "tr_TR", siteName: BRAND_NAME, url: "/ogrenci", title, description, images: [SHARE_IMAGE] },
  twitter: { card: "summary_large_image", title, description, images: [SHARE_IMAGE] },
};

// ₺26.400 in total, ₺8.800 each: Elif is owed ₺15.200, Kerem owes ₺8.200, Zeynep owes ₺7.000.
const sampleExpenses = [
  { description: "Kira", payer: "Elif", amount: "₺24.000" },
  { description: "İnternet", payer: "Kerem", amount: "₺600" },
  { description: "Market", payer: "Zeynep", amount: "₺1.800" },
];
const sampleMembers = ["Elif", "Kerem", "Zeynep"].map((name) => ({ id: name, name }));
const sampleTransfers = [
  { from: "Kerem", to: "Elif", amount: "₺8.200" },
  { from: "Zeynep", to: "Elif", amount: "₺7.000" },
];

const questions = [
  {
    question: "Kirayı her ay yeniden mi yazacağız?",
    answer: "Hayır. Kira ve internet gibi giderleri tutarı, ödeyeni ve paylarıyla bir kez tanımlayın. Günü gelince uygulama hatırlatır; biriniz onaylamadan hesaba eklenmez.",
  },
  {
    question: "O hafta evde yoktum, ben de mi ödeyeceğim?",
    answer: "Her harcamada yalnızca katılanları seçersiniz. Memlekete giden kişi o haftanın marketine girmez. Eşit bölmek istemezseniz payları tek tek yazarsınız.",
  },
  {
    question: "Sonuçta kim kime ödeyecek?",
    answer: "Açık harcamalardan kısa bir ödeme listesi çıkar. Hesabı ne zaman kapatacağınıza siz karar verirsiniz.",
  },
  {
    question: "Evde ne bitti?",
    answer: "Ortak alışveriş listesine yazın. Markete giden aldıklarını işaretler, tutarı girip harcamaya çevirir.",
  },
  {
    question: "Banyo sırası kimde?",
    answer: "Bir alan için kişileri sıraya koyun ve kaç günde bir temizleneceğini seçin. Sıranın kimde olduğu görünür; puan ve ceza yoktur.",
  },
  {
    question: "Yaz geldi, biri taşınıyor. Hesabı ne olacak?",
    answer: "Borcu ve alacağı sıfırlanınca evden ayrılır. Eski kayıtlar evde kalır, diğerleri kaldığı yerden devam eder.",
  },
];

function StudentActions() {
  return (
    <div className="landing-actions">
      <Link className="primary-action landing-primary" href="/deneme">
        Örnek evi dene <ArrowRight aria-hidden="true" size={18} />
      </Link>
      <Link className="secondary-action" href="/start?mode=create">
        <House aria-hidden="true" size={18} /> Ev oluştur
      </Link>
    </div>
  );
}

export default function StudentPage() {
  return (
    <main className="marketing-shell student-page">
      <a className="skip-link" href="#student-content">İçeriğe geç</a>
      <header className="public-header">
        <BrandLink />
        <div className="header-tools"><SettingsLink /></div>
      </header>

      <section className="landing-hero" id="student-content" tabIndex={-1} aria-labelledby="student-title">
        <div className="landing-copy">
          <h1 id="student-title">Öğrenci evinde hesap karışmasın.</h1>
          <p>Kirayı biri, interneti öbürü, marketi bir başkası ödüyor. Harcamaları birlikte kaydedin, kimin kime ne kadar ödeyeceğini görün.</p>
          <StudentActions />
          <p className="landing-account-note">Örnek ev için hesap gerekmez. Ev oluşturmak ve bir eve katılmak için Google hesabı gerekir.</p>
        </div>

        <section className="sample-panel" aria-labelledby="student-sample-title">
          <p className="sample-panel__tag">Örnek hesap</p>
          <h2 id="student-sample-title">Üç kayıt, iki ödeme</h2>
          <ul className="sample-expenses">
            {sampleExpenses.map((expense) => (
              <li key={expense.description}>
                <PersonTile members={sampleMembers} memberId={expense.payer} />
                <span>{expense.description}<small>{expense.payer} ödedi, 3 kişi</small></span>
                <strong>{expense.amount}</strong>
              </li>
            ))}
          </ul>
          <h3>Kim kime ödeyecek?</h3>
          <ul className="student-transfers transfer-columns">
            {sampleTransfers.map((transfer) => (
              <li key={transfer.from}>
                <span className="transfer-people">
                  <span><PersonTile members={sampleMembers} memberId={transfer.from} small />{transfer.from}</span>
                  <ArrowRight role="img" aria-label="ödeyecek" aria-hidden={false} size={18} />
                  <span><PersonTile members={sampleMembers} memberId={transfer.to} small />{transfer.to}</span>
                </span>
                <strong>{transfer.amount}</strong>
              </li>
            ))}
          </ul>
          <p className="student-sample-note">{BRAND_NAME} para göndermez. Ödemeyi kendiniz yapar, buraya kaydedersiniz.</p>
        </section>
      </section>

      <section className="student-section" aria-labelledby="student-questions-title">
        <h2 id="student-questions-title">Evde hep sorulanlar</h2>
        <dl className="student-questions">
          {questions.map(({ question, answer }) => <div key={question}><dt>{question}</dt><dd>{answer}</dd></div>)}
        </dl>
      </section>

      <div className="student-section student-pair">
        <section aria-labelledby="student-dorm-title">
          <h2 id="student-dorm-title">Yurt odasında</h2>
          <p>Kira ve fatura yoksa odaya birlikte aldıklarınızı kaydedin: damacana su, çay, kahve, temizlik malzemesi.</p>
          <p>Temizlikte hazır alanlarla sınırlı değilsiniz. Mini buzdolabı gibi odanıza özel bir alanı kendiniz eklersiniz.</p>
        </section>
        <section aria-labelledby="student-join-title">
          <h2 id="student-join-title">QR kodla katılın</h2>
          <ol className="process-list">
            <li><span className="process-step" aria-hidden="true">1</span><p>Biriniz evi oluşturur ve davetin QR kodunu telefonunda açar.</p></li>
            <li><span className="process-step" aria-hidden="true">2</span><p>Diğerleri kodu kamerayla okutur, Google ile girip katılır.</p></li>
          </ol>
          <p>Aynı kodla birden çok kişi katılabilir. Kod 7 gün geçerlidir.</p>
        </section>
      </div>

      <section className="student-section student-end" aria-labelledby="student-end-title">
        <h2 id="student-end-title">Karar vermeden önce örnek evde dolaş</h2>
        <StudentActions />
      </section>

      <footer className="public-footer">
        <BrandLink />
        <Link className="public-footer__link" href="/gizlilik">Gizlilik</Link>
      </footer>
    </main>
  );
}
