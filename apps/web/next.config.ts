import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Not the default (off): create-next-app 16.5 turns both on, and the next major makes them the only behaviour.
  // With Cache Components, data fetching is dynamic unless marked `use cache`, which is what reading apps/api
  // with `cache: 'no-store'` wants; a page that reads cookies or the API renders that part inside <Suspense>.
  cacheComponents: true,
  partialPrefetching: true,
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
