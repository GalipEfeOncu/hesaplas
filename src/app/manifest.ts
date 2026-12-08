import type { MetadataRoute } from "next";
import { BRAND_DESCRIPTION, BRAND_NAME } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: BRAND_NAME,
    description: BRAND_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#F6F5F2",
    theme_color: "#F6F5F2",
    lang: "tr",
    icons: [
      { src: "/icon-192.png?v=hesaplas", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png?v=hesaplas", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable.png?v=hesaplas", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
