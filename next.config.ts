import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // FB-048 · never serve a cached page: every screen depends on the entity cookie
  experimental: { serverActions: { bodySizeLimit: "10mb" }, staleTimes: { dynamic: 0, static: 0 } },
  // headless Chromium for the PDF export (DOC-13): kept out of the bundle, its binary shipped with the route
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // 09/12 · Committees moved to Management, Safety promotion to Communication & promotion: old links (Teams cards, mails) still land
  async redirects() { return [{ source: "/safe/comm/:path*", destination: "/dash/comm/:path*", permanent: false }, { source: "/safe/comm", destination: "/dash/comm", permanent: false },
    { source: "/safe/promo/:path*", destination: "/comm/promo/:path*", permanent: false }, { source: "/safe/promo", destination: "/comm/promo", permanent: false },
    { source: "/dash/due", destination: "/home/due", permanent: false },
    { source: "/is/risks", destination: "/safe/isrisk", permanent: false }, { source: "/is/inc", destination: "/safe/isinc", permanent: false },
    { source: "/docs/mine", destination: "/docs/lib?mine=1", permanent: false }]; },
  outputFileTracingIncludes: { "/api/docs/pdf/[id]": ["./node_modules/@sparticuz/chromium/bin/**"], "/api/risk/pdf/[id]": ["./node_modules/@sparticuz/chromium/bin/**"], "/set/core": ["./supabase/migrations/**"] },
};
export default nextConfig;
