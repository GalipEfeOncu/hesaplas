import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleHelp,
  ClipboardList,
  House,
  HousePlus,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import SettingsLink from "@/features/appearance/settings-link";
import RestoreAccount from "@/features/auth/restore-account";
import { BRAND_DESCRIPTION, BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";
import BrandLink from "./_components/brand-logo";

const sampleMembers = [
  { name: "Ece", amount: "+₺1.100", state: "alacaklı" },
  { name: "Mert", amount: "−₺25", state: "borçlu" },
  { name: "Deniz", amount: "−₺150", state: "borçlu" },
  { name: "Ayşe", amount: "−₺525", state: "borçlu" },
  { name: "Can", amount: "−₺400", state: "borçlu" },
];

const sampleExpenses = [
  { description: "Pazar alışverişi", payer: "Ece ödedi", participants: "3 kişi", amount: "₺900" },
  { description: "Su faturası", payer: "Mert ödedi", participants: "2 kişi", amount: "₺600" },
  { description: "Temizlik malzemesi", payer: "Deniz ödedi", participants: "3 kişi", amount: "₺300" },
];

function SampleMember({ member }: { member: (typeof sampleMembers)[number] }) {
  return (
    <li className="sample-person">
      <span className="sample-person__name">{member.name}</span>
      <span className="sample-person__state">{member.state}</span>
      <strong>{member.amount}</strong>
    </li>
  );
}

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
              <House aria-hidden="true" size={18} /> Ev oluştur <ArrowRight aria-hidden="true" size={18} />
            </Link>
            <Link className="secondary-action" href="/deneme">Örnek evi dene</Link>
            <Link className="text-link" href="/start?mode=join">
              Davet kodum var <ArrowUpRight aria-hidden="true" size={15} />
            </Link>
          </div>
          <p className="landing-account-note">Ev oluşturmak veya davet koduyla katılmak için Google hesabı gerekir. Örnek evi denemek için hesap gerekmez.</p>
        </div>

        <section className="sample-panel" aria-label="Örnek ev hesabı">
          <div className="sample-panel__header">
            <div>
              <h2>Bu evin açık giderleri</h2>
            </div>
            <span className="sample-panel__tag">Temsili görünüm</span>
          </div>
          <div className="sample-total">
            <span>Açık gider toplamı</span>
            <strong>₺3.250</strong>
          </div>
          <div className="sample-balances" aria-label="Örnek kişi bakiyeleri">
            <p className="sample-section-title">Kişi bakiyeleri</p>
            <ul>{sampleMembers.map((member) => <SampleMember key={member.name} member={member} />)}</ul>
          </div>
          <div className="sample-expenses">
            <div className="sample-expenses__heading">
              <h3>Son hareketler</h3>
            </div>
            {sampleExpenses.map((expense) => (
              <div className="sample-expense" key={expense.description}>
                <div>
                  <strong>{expense.description}</strong>
                  <span>{expense.payer} · {expense.participants}</span>
                </div>
                <b>{expense.amount}</b>
              </div>
            ))}
          </div>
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
            <ArrowRight aria-hidden="true" size={18} />
          </li>
          <li>
            <span className="process-step" aria-hidden="true">2</span>
            <div><h3>Gideri kaydet</h3><p>Tutarı, ödeyeni ve harcamaya katılanları ekle.</p></div>
            <ArrowRight aria-hidden="true" size={18} />
          </li>
          <li>
            <span className="process-step" aria-hidden="true">3</span>
            <div><h3>Bakiyeyi birlikte gör</h3><p>Açık giderlerden çıkan net bakiyeleri ve önerilen ödemeleri incele.</p></div>
            <Check aria-hidden="true" size={18} />
          </li>
        </ol>
      </section>

      <section className="calculation-note landing-cleaning" id="temizlik" aria-labelledby="landing-cleaning-title">
        <div className="calculation-note__icon"><Sparkles aria-hidden="true" size={20} /></div>
        <div>
          <h2 id="landing-cleaning-title">En son kim nereyi temizledi?</h2>
          <p>Tezgâh, ocak, masa ve tuvalet gibi hazır alanlardan seçin. Evinize özel bir alanı listeye ekleyin ve her temizlikte yeniden yazmadan seçin.</p>
        </div>
      </section>

      <section className="calculation-note" id="hesaplama" aria-labelledby="calculation-title">
        <div className="calculation-note__icon"><CircleHelp aria-hidden="true" size={20} /></div>
        <div>
          <h2 id="calculation-title">Kapanış kararı ev arkadaşlarında.</h2>
          <p>{BRAND_NAME} açık harcamalardan ödeme listesini çıkarır. Dönemi ne zaman kapatacağınıza siz karar verirsiniz; uygulama para transferi yapmaz.</p>
        </div>
        <ClipboardList aria-hidden="true" className="calculation-note__mark" size={28} />
      </section>

      <footer className="public-footer">
        <BrandLink href="#top" label={`${BRAND_NAME}, sayfa başına dön`} />
        <Link className="public-footer__link" href="/ogrenci">Öğrenci evleri</Link>
        <Link className="public-footer__link" href="/gizlilik">Gizlilik</Link>
        <Link href="/start">Başla <ArrowUpRight aria-hidden="true" size={15} /></Link>
      </footer>
    </main>
  );
}
