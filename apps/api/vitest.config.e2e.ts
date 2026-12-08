import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The specs call describe/it/expect without importing them.
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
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
