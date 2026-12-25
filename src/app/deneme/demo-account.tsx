"use client";

import DashboardPage from "../dashboard/page";
import { useDemoHousehold } from "@/features/household/use-demo-household";

export default function DemoAccount() {
  return <DashboardPage demo={useDemoHousehold()} />;
}
