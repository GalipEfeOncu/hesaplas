import type { Metadata } from "next";
import { Suspense } from "react";
import ShoppingClient from "./shopping-client";
import "../dashboard/dashboard.css";
import "./shopping.css";

export const metadata: Metadata = { title: "Alışveriş" };

export default function ShoppingPage() {
  return (
    <Suspense fallback={<main className="dashboard-shell"><p className="dashboard-loading" role="status">Alışveriş listesi açılıyor…</p></main>}>
      <ShoppingClient />
    </Suspense>
  );
}
