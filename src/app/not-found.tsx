import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Sayfa bulunamadı" };

export default function NotFound() {
  return (
    <main className="dashboard-shell">
      <div className="empty-dashboard">
        <h1>Sayfa bulunamadı.</h1>
        <p>Bağlantı eski veya hatalı olabilir.</p>
        <Link className="primary-action" href="/">Ana sayfaya dön</Link>
      </div>
    </main>
  );
}
