import type { Metadata } from "next";
import Link from "next/link";
import { qrPath } from "@/features/household/invite-qr";
import { BRAND_NAME, SITE_URL } from "@/lib/brand";
import { BrandLogo } from "../../_components/brand-logo";
import PrintButton from "./print-button";
import "./poster.css";

export const metadata: Metadata = {
  title: "Öğrenci evleri afişi",
  robots: { index: false },
};

const POSTER_LINK = `${SITE_URL}/ogrenci`;

export default function PosterPage() {
  const qr = qrPath(POSTER_LINK);

  return (
    <main className="poster-page">
      {/* Rendered here, not in the stylesheet: stylesheets stay loaded after leaving the page, and this must not change how other pages print. */}
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      <div className="poster-tools">
        <h1>Yurt panosu için afiş</h1>
        <p role="note"><strong>Bastırmadan önce:</strong> afişi, sitenin kalıcı alan adı alındıktan sonra bastır. Basılı QR kod sonradan değiştirilemez.</p>
        <p>Tek sayfa A4, siyah beyaz yazıcıya uygun.</p>
        <div className="landing-actions">
          <PrintButton />
          <Link className="secondary-action" href="/ogrenci">Öğrenci evleri sayfası</Link>
        </div>
      </div>

      <div className="poster-frame">
        <article className="poster-sheet" aria-label="Afiş önizlemesi">
          <div role="img" aria-label={BRAND_NAME}><BrandLogo /></div>
          <h2>Kim kime<br /> ne ödeyecek?</h2>
          <p className="poster-lead">Evin ve yurt odasının ortak harcamaları, alışveriş listesi ve temizlik sırası tek yerde.</p>
          <div className="poster-code">
            {/* Fixed colors in every theme: scanners expect dark modules on a light background. */}
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={`${POSTER_LINK} adresinin QR kodu`} shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.path} fill="#000" /></svg>
            <div>
              <p>Kameranı koda tut.</p>
              <p>Örnek evi hesap açmadan dene.</p>
            </div>
          </div>
          <p className="poster-address" translate="no">{POSTER_LINK.replace(/^https?:\/\//, "")}</p>
          <p className="poster-terms">Ev oluşturmak için Google hesabı gerekir. Uygulama para göndermez.</p>
        </article>
      </div>
    </main>
  );
}
