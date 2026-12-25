import type { Metadata } from "next";
import DemoSettlement from "./demo-settlement";

export const metadata: Metadata = { title: "Örnek dönem hesabı", robots: { index: false } };

export default function DemoSettlementPage() {
  return <DemoSettlement />;
}
