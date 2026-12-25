import type { Metadata } from "next";
import DemoAccount from "./demo-account";

export const metadata: Metadata = {
  title: "Örnek evi dene",
  description: "Hesap açmadan örnek bir evde harcama ekle, ödeme kaydet ve kimin kime ödeyeceğini gör. Yaptıkların yalnızca kendi tarayıcında kalır.",
  alternates: { canonical: "/deneme" },
};

export default function DemoPage() {
  return (
    <>
      <p className="demo-intro">Bu evdeki kişiler ve kayıtlar örnektir. İstediğini ekle, değiştir, sil; yaptıkların yalnızca bu tarayıcıda kalır.</p>
      <DemoAccount />
    </>
  );
}
