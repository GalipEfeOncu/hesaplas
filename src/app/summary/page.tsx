import type { Metadata } from "next";
import { Suspense } from "react";
import SummaryClient, { SummaryLoading } from "./summary-client";
import "../dashboard/dashboard.css";
import "./summary.css";

export const metadata: Metadata = { title: "Aylık özet" };

export default function SummaryPage() {
  return <Suspense fallback={<SummaryLoading />}><SummaryClient /></Suspense>;
}
