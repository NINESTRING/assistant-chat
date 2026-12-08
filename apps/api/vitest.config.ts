import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Nest's decorators with their metadata, in the specs too: tsconfig.json, which turns them on for `src`, excludes
  // the specs and doesn't cover `test/`, so a spec's own controller or provider wouldn't parse.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    // The specs call describe/it/expect without importing them.
    globals: true,
    include: ['src/**/*.spec.ts'],
  },
});
