"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="dashboard-shell">
      <div className="empty-dashboard" role="alert">
        <h1>Bir şeyler ters gitti.</h1>
        <p>Sayfa açılırken beklenmedik bir hata oluştu. Yeniden dene; sorun sürerse biraz sonra tekrar gel.</p>
        <button className="primary-action" onClick={() => retry()} type="button">Yeniden dene</button>
        <Link className="secondary-action" href="/">Ana sayfaya dön</Link>
      </div>
    </main>
  );
}
