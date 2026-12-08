// Sets up a database on this machine for running the API: the domain tables from assistant-mcp's migrations
// (test/fixtures/domain-migrations, recorded in drizzle's default table as assistant-mcp does), then this
// project's chat migrations (recorded in chat.__migrations). Running it again applies only what is new.
//
// Refuses any DATABASE_URL whose host isn't localhost, 127.0.0.1 or [::1]: never the production database.
//
// Reads DATABASE_URL from apps/api/.env or the environment. Run with `pnpm --filter api db:setup-local`.
// Node runs this file as is (type stripping): erasable syntax only, and imports name the `.ts` file.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { MIGRATIONS } from '../src/database/chat.schema.ts';
import { assertLocalDatabase } from '../src/database/local-only.ts';

const apiDir = join(import.meta.dirname, '..');
const envFile = join(apiDir, '.env');

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error(`db:setup-local: DATABASE_URL이 없습니다. ${envFile}에 채우세요 (apps/api/.env.example 참고).`);
  process.exit(1);
}
try {
  assertLocalDatabase(url);
} catch (error) {
  // The message names the host only, never the URL with its password.
  console.error(`db:setup-local: ${(error as Error).message}`);
  process.exit(1);
}

const db = drizzle(url);
try {
  await migrate(db, { migrationsFolder: join(apiDir, 'test/fixtures/domain-migrations') });
  console.log('도메인 테이블 적용 (test/fixtures/domain-migrations)');
  await migrate(db, { migrationsFolder: join(apiDir, 'drizzle'), ...MIGRATIONS });
  console.log(`chat 마이그레이션 적용 (${MIGRATIONS.migrationsSchema}.${MIGRATIONS.migrationsTable})`);
} finally {
  await db.$client.end();
}
