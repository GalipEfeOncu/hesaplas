"use client";

import { useState } from "react";
import { SummaryView } from "../../summary/summary-client";
import { localDateInputValue } from "@/features/household/local-date";
import { useDemoHousehold } from "@/features/household/use-demo-household";

export default function DemoSummary() {
  const [month, setMonth] = useState(() => localDateInputValue().slice(0, 7));
  return <SummaryView household={useDemoHousehold(month)} month={month} onMonthChange={setMonth} />;
}
