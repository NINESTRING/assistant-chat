/**
 * Applies this project's migrations in drizzle/ to DATABASE_URL, then exits (`pnpm --filter api db:migrate`,
 * or `node dist/migrate.js` before the server starts), so the runtime needs neither drizzle-kit nor its config.
 * Only the `chat` schema's tables: the domain tables in `public` are assistant-mcp's, which migrates them.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { z } from 'zod';
import { MIGRATIONS } from './database/chat.schema.js';

const url = z.url().parse(process.env.DATABASE_URL, { error: () => 'Set DATABASE_URL to the database to migrate' });
const db = drizzle(url);
try {
  // MIGRATIONS: chat.__migrations, not drizzle's default table, where assistant-mcp records its own.
  await migrate(db, { migrationsFolder: `${import.meta.dirname}/../drizzle`, ...MIGRATIONS });
  console.log('Migrations applied');
} finally {
  await db.$client.end();
}
