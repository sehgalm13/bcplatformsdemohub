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
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        // Nothing may be framed, except live charts...
        source: "/((?!embed/).*)",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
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
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/s/:token*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/q/:token*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default config;
