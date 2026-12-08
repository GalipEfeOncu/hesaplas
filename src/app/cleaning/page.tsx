import type { Metadata } from "next";
import { Suspense } from "react";
import CleaningClient from "./cleaning-client";
import "../dashboard/dashboard.css";
import "./cleaning.css";

export const metadata: Metadata = { title: "Temizlik | Ev Hesap" };

export default function CleaningPage() {
  return (
    <Suspense fallback={<main className="dashboard-shell"><p className="dashboard-loading" role="status">Temizlik kayıtları açılıyor…</p></main>}>
      <CleaningClient />
    </Suspense>
  );
}
