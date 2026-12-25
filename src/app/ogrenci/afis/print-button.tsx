"use client";

import { Printer } from "lucide-react";

export default function PrintButton() {
  return (
    <button className="primary-action" type="button" onClick={() => window.print()}>
      <Printer aria-hidden="true" size={18} /> Yazdır
    </button>
  );
}
