import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The specs call describe/it/expect without importing them.
    globals: true,
    include: ['src/**/*.spec.ts'],
  },
});
