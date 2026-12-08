import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";

export function BrandLogo() {
  return (
    <svg className="brand-logo" viewBox="0 0 302 64" aria-hidden="true" focusable="false">
      <use href="/hesaplas-wordmark.svg#hesaplas-artwork" />
    </svg>
  );
}

export default function BrandLink({ href = "/", label = `${BRAND_NAME} ana sayfa`, prefetch }: {
  href?: string;
  label?: string;
  prefetch?: boolean;
}) {
  return <Link className="brand-link" href={href} aria-label={label} prefetch={prefetch}><BrandLogo /></Link>;
}
