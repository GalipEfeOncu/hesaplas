import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?:ev-harcama-takip|evhesap)\\.vercel\\.app" }],
        // Earlier addresses. Redirect before rendering or starting OAuth, so
        // that PKCE and sessions stay on one origin.
        destination: "https://hesaplas-app.vercel.app/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
