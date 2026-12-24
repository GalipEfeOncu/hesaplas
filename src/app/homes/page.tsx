import type { Metadata } from "next";
import HomesClient from "./homes-client";
import "../dashboard/dashboard.css";
import "./homes.css";

export const metadata: Metadata = { title: "Evlerim" };

export default function HomesPage() {
  return <HomesClient />;
}
