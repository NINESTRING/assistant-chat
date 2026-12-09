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
