import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Not the default (false): the code imports through tsconfig's `@/*` alias, as Next resolves it.
    tsconfigPaths: true,
    alias: {
      // `server-only` throws on import outside a React Server Components bundle, which includes Vitest. Pointing it
      // at the package's own empty module lets server-only modules (env, session, the API client) be unit-tested;
      // Next still enforces the marker in the real build.
      'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)),
    },
  },
  test: {
    // `.test.tsx` too, for component tests that pick jsdom per file with `// @vitest-environment jsdom`.
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
