"use client";

import SettlePage from "../../settle/page";
import { useDemoHousehold } from "@/features/household/use-demo-household";

export default function DemoSettlement() {
  return <SettlePage demo={useDemoHousehold()} />;
}
