import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@demo-hub/content"],
  serverExternalPackages: ["@duckdb/node-api", "@duckdb/node-bindings"],
  poweredByHeader: false,
  // Admins upload the HMA-EMA catalogue's export (.xlsx, a few hundred KB) to Site Intelligence.
  experimental: { serverActions: { bodySizeLimit: "20mb" } },
  // Built Slidev decks live under /decks/<id>/ and need the trailing slash kept.
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        // Internal tool: never indexed, never leaks URLs (account links are bearer tokens).
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // Nothing to other sites. Not "no-referrer": a form sent before the page's scripts are ready then says no origin, and Next refuses it.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Only over https from the first visit on, and no camera, microphone or place for any page.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // Nothing may be framed, except live charts...
        source: "/((?!embed/).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        ],
      },
      {
        // ...which only the hub's own slide decks (same origin) may frame.
        source: "/embed/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      {
        source: "/a/:token*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/s/:token*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/q/:token*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default config;
