import { ArrowRight, ArrowUpRight, HousePlus } from "lucide-react";
import Link from "next/link";
import SettingsLink from "@/features/appearance/settings-link";
import RestoreAccount from "@/features/auth/restore-account";
import { BRAND_DESCRIPTION, BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";
import BrandLink from "./_components/brand-logo";
import { PersonTile } from "./_components/person";
import { CleaningIcon, SummaryIcon } from "./_components/section-icons";

const sampleMembers = ["Ece", "Mert", "Deniz", "Ayşe", "Can"].map((name) => ({ id: name, name }));

/** Ece looks at her own household: the big number is hers, the rest are the others. */
const sampleBalances = [
  { name: "Mert", state: "borçlu", amount: "−₺25" },
  { name: "Deniz", state: "borçlu", amount: "−₺150" },
  { name: "Ayşe", state: "borçlu", amount: "−₺525" },
  { name: "Can", state: "borçlu", amount: "−₺400" },
];

const sampleExpenses = [
  { description: "Pazar alışverişi", payer: "Ece", people: 3, amount: "₺900" },
  { description: "Su faturası", payer: "Mert", people: 2, amount: "₺600" },
  { description: "Temizlik malzemesi", payer: "Deniz", people: 3, amount: "₺300" },
];

export default function HomePage() {
  return (
    <main className="marketing-shell" id="top">
      <RestoreAccount />
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      <header className="public-header">
        <BrandLink />
        <nav className="public-nav" aria-label="Sayfa bölümleri">
          <a href="#nasil-calisir">Nasıl çalışır?</a>
          <a href="#temizlik">Temizlik</a>
          <a href="#hesaplama">Hesaplama</a>
        </nav>
        <div className="header-tools">
          <SettingsLink />
          <Link aria-label="Ev oluştur" className="header-action" href="/start?mode=create">
            Ev oluştur <HousePlus aria-hidden="true" size={16} />
          </Link>
        </div>
      </header>

      <section className="landing-hero" id="main-content" aria-labelledby="landing-title">
        <div className="landing-copy">
          <h1 id="landing-title">{BRAND_TAGLINE}</h1>
          <p>{BRAND_DESCRIPTION}</p>
          <div className="landing-actions">
            <Link className="primary-action landing-primary" href="/start?mode=create">
              Ev oluştur <ArrowRight aria-hidden="true" size={18} />
            </Link>
            <Link className="secondary-action" href="/deneme">Örnek evi dene</Link>
            <Link className="text-link" href="/start?mode=join">
              Davet kodum var <ArrowUpRight aria-hidden="true" size={15} />
            </Link>
          </div>
          <p className="landing-account-note">Ev oluşturmak veya davet koduyla katılmak için Google hesabı gerekir. Örnek evi denemek için hesap gerekmez.</p>
        </div>

        <section className="sample-panel" aria-label="Örnek ev hesabı">
          <p className="sample-panel__tag">Örnek ev, Ece’nin ekranı</p>
          <strong className="sample-total">+₺1.100</strong>
          <p className="sample-total__state">Alacaklısın</p>
          <h2>Evdeki bakiyeler</h2>
          <ul className="sample-balances">
            {sampleBalances.map((balance) => (
              <li key={balance.name}><span>{balance.name}</span><small>{balance.state}</small><strong>{balance.amount}</strong></li>
            ))}
          </ul>
          <h2>Hareketler</h2>
          <ul className="sample-expenses">
            {sampleExpenses.map((expense) => (
              <li key={expense.description}>
                <PersonTile members={sampleMembers} memberId={expense.payer} />
                <span>{expense.description}<small>{expense.payer} ödedi, {expense.people} kişi</small></span>
                <strong>{expense.amount}</strong>
              </li>
            ))}
          </ul>
        </section>
      </section>

      <section className="how-section" id="nasil-calisir" aria-labelledby="how-title">
        <div className="section-intro">
          <h2 id="how-title">Harcama ortaksa, kayıt da ortak.</h2>
          <p>Açık hesapta gider, ödeyen kişi ve katılımcı payları birlikte izlenir.</p>
        </div>
        <ol className="process-list">
          <li>
            <span className="process-step" aria-hidden="true">1</span>
            <div><h3>Ev arkadaşlarını davet et</h3><p>Bir ev oluştur, davet linkini gönder.</p></div>
          </li>
          <li>
            <span className="process-step" aria-hidden="true">2</span>
            <div><h3>Gideri kaydet</h3><p>Tutarı, ödeyeni ve harcamaya katılanları ekle.</p></div>
          </li>
          <li>
            <span className="process-step" aria-hidden="true">3</span>
            <div><h3>Bakiyeyi birlikte gör</h3><p>Açık giderlerden çıkan net bakiyeleri ve önerilen ödemeleri incele.</p></div>
          </li>
        </ol>
      </section>

      <div className="landing-notes">
      <section className="landing-note" id="temizlik" aria-labelledby="landing-cleaning-title">
        <CleaningIcon />
        <div>
          <h2 id="landing-cleaning-title">En son kim nereyi temizledi?</h2>
          <p>Tezgâh, ocak, masa ve tuvalet gibi hazır alanlardan seçin. Evinize özel bir alanı listeye ekleyin ve her temizlikte yeniden yazmadan seçin.</p>
        </div>
      </section>

      <section className="landing-note" id="hesaplama" aria-labelledby="calculation-title">
        <SummaryIcon />
        <div>
          <h2 id="calculation-title">Kapanış kararı ev arkadaşlarında.</h2>
          <p>{BRAND_NAME} açık harcamalardan ödeme listesini çıkarır. Dönemi ne zaman kapatacağınıza siz karar verirsiniz; uygulama para transferi yapmaz.</p>
        </div>
      </section>
      </div>

      <footer className="public-footer">
        <BrandLink href="#top" label={`${BRAND_NAME}, sayfa başına dön`} />
        <Link className="public-footer__link" href="/ogrenci">Öğrenci evleri</Link>
        <Link className="public-footer__link" href="/gizlilik">Gizlilik</Link>
        <Link href="/start">Başla <ArrowUpRight aria-hidden="true" size={15} /></Link>
      </footer>
    </main>
  );
}
