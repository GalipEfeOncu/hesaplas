import type { Metadata } from "next";
import type { Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource-variable/mada";
import "./globals.css";
import "@/features/appearance/appearance.css";
import PwaRegistration from "./_components/pwa-registration";
import FocusMode from "./_components/focus-mode";
import { PreferencesProvider } from "@/features/appearance/preferences-provider";
import { getPreferencesBootstrapScript } from "@/features/appearance/preferences";

export const metadata: Metadata = {
  title: "Ev Hesap — Ortak harcamalar ve temizlik",
  description:
    "Ev veya yurt arkadaşlarınızla ortak giderleri ve kimin nereyi ne zaman temizlediğini takip edin.",
  icons: {
    icon: "/icon.svg",
    apple: "/apple-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Ev Hesap",
    statusBarStyle: "default",
  },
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
        <PreferencesProvider><FocusMode /><PwaRegistration />{children}</PreferencesProvider>
        <Analytics />
      </body>
    </html>
  );
}
