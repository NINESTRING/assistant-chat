import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `cacheComponents` and `partialPrefetching` are left at Next's default (off), though create-next-app 16.5 turns
  // them on: every page reads the session cookie and per-user API data with `cache: 'no-store'`, so nothing is
  // cached or prerendered, and a <Suspense> boundary around every cookie or API read would add structure for no
  // gain. Revisit at the next Next major, which makes them the only behaviour.

  // Not the default (on): `next dev` would write an apps/web/AGENTS.md beside the repo's own AGENTS.md, which
  // already sends agents to node_modules/next/dist/docs. The upgrade reminders it adds go with it.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Not set by default: every page shows personal data. Sibling subdomains of the real host are same-site, so the
  // `SameSite=Lax` session cookie rides along when one of them frames this app — framing is refused outright
  // (X-Frame-Options for old browsers, CSP `frame-ancestors` for current ones; only that CSP directive, nothing else).
  // nosniff stops a JSON or text response being run as script; `same-origin` keeps page URLs (months, search terms)
  // out of the Referer sent to other sites.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  // Tailwind through Turbopack's loader instead of PostCSS, as create-next-app 16.5 sets it up.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
