import type { Metadata } from "next";
import DemoSummary from "./demo-summary";
import "../../dashboard/dashboard.css";
import "../../summary/summary.css";

export const metadata: Metadata = { title: "Örnek aylık özet", robots: { index: false } };

export default function DemoSummaryPage() {
  return <DemoSummary />;
}
