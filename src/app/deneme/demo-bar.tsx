"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { resetDemo } from "@/features/household/demo-store";

export default function DemoBar() {
  const [resets, setResets] = useState(0);
  return (
    <aside className="demo-bar" aria-label="Örnek ev">
      <div>
        <strong>Örnek veri</strong>
        <button className="text-action" onClick={() => { resetDemo(); setResets(resets + 1); }} type="button"><RotateCcw aria-hidden="true" size={16} /> Sıfırla</button>
        <Link className="secondary-action" href="/start?mode=create">Kendi evini oluştur <ArrowRight aria-hidden="true" size={16} /></Link>
      </div>
      <p className="visually-hidden" role="status">{resets > 0 && <span key={resets}>Örnek veri sıfırlandı.</span>}</p>
    </aside>
  );
}
