import type { Metadata } from "next";
import type { Viewport } from "next";
import { BRAND_DESCRIPTION, BRAND_NAME, BRAND_TAGLINE, SITE_URL } from "@/lib/brand";
import "@fontsource-variable/mada";
import "./globals.css";
import "@/features/appearance/appearance.css";
import PageAnalytics from "./_components/page-analytics";
import PwaRegistration from "./_components/pwa-registration";
import { PreferencesProvider } from "@/features/appearance/preferences-provider";
import { getPreferencesBootstrapScript } from "@/features/appearance/preferences";
import { PushRenewal } from "@/features/push/push-renewal";

const brandTitle = `${BRAND_NAME} — ${BRAND_TAGLINE}`;
const shareImage = { url: "/hesaplas-paylasim.png", width: 1200, height: 630, alt: brandTitle };

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: brandTitle, template: `%s | ${BRAND_NAME}` },
  description: BRAND_DESCRIPTION,
  applicationName: BRAND_NAME,
  icons: { icon: "/icon.svg?v=hesaplas", apple: "/apple-icon.png?v=hesaplas" },
  appleWebApp: {
    capable: true,
    title: BRAND_NAME,
    statusBarStyle: "default",
  },
  openGraph: { type: "website", locale: "tr_TR", siteName: BRAND_NAME, title: brandTitle, description: BRAND_DESCRIPTION, images: [shareImage] },
  twitter: { card: "summary_large_image", title: brandTitle, description: BRAND_DESCRIPTION, images: [shareImage] },
};

export const viewport: Viewport = {
  themeColor: "#F6F5F2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" data-theme="light" data-theme-choice="system" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: getPreferencesBootstrapScript() }} />
      </head>
      <body>
        <PreferencesProvider><PwaRegistration /><PushRenewal />{children}</PreferencesProvider>
        <PageAnalytics />
      </body>
    </html>
  );
}
