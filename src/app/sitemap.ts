import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL }, { url: `${SITE_URL}/deneme` }, { url: `${SITE_URL}/ogrenci` }, { url: `${SITE_URL}/gizlilik` }];
}
