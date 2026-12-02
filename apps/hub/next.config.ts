import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@demo-hub/content"],
  serverExternalPackages: ["@duckdb/node-api", "@duckdb/node-bindings"],
  poweredByHeader: false,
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
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/a/:token*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default config;
