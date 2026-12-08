import { defineConfig } from 'drizzle-kit';

// Only this project's tables: src/database/domain.schema.ts is a copy of assistant-mcp's tables, which
// assistant-mcp creates and migrates, so it is left out and no migration here ever touches them.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/chat.schema.ts',
  out: './drizzle',
  // Not drizzle's default `drizzle.__drizzle_migrations`, where assistant-mcp records its migrations.
  // The same names as MIGRATIONS in src/database/chat.schema.ts, which migrate() is given.
  migrations: { table: '__migrations', schema: 'chat' },
  // No dbCredentials: drizzle-kit is used only to generate SQL from the schema, which needs no database.
  // Migrations are applied by src/migrate.ts (`db:migrate`), never by `drizzle-kit migrate` or `push`.
});
