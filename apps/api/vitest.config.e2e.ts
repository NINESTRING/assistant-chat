import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Nest's decorators with their metadata, in the specs too: tsconfig.json, which turns them on for `src`, excludes
  // the specs and doesn't cover `test/`, so a spec's own controller or provider wouldn't parse.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    // The specs call describe/it/expect without importing them.
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    // Not the default (true): the spec files share one test database (TEST_DATABASE_URL) and each empties it
    // when its app starts, so two files at once would delete each other's rows. Here, not only in the package
    // script, so that `vitest` run directly can't interleave them either.
    fileParallelism: false,
    // The tests build the app in a process of their own and share nothing, so they get a fixed environment.
    // AI_MODEL=fake: no API key is needed (the schema refuses it in production).
    env: {
      DATABASE_URL: 'postgres://u:p@localhost:5432/d',
      OIDC_ISSUER: 'https://idp.test/o/app/',
      OIDC_JWKS_URL: 'https://idp.test/o/app/jwks/',
      OIDC_AUDIENCE: 'assistant-chat',
      AI_MODEL: 'fake',
    },
  },
});
