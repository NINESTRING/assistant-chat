import { PGlite } from '@electric-sql/pglite';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

/**
 * PostgreSQL in this process with the domain tables from `test/fixtures/domain-migrations`, so that tests
 * that boot the app need no database server. The result is cast to the node-postgres type the services
 * are written against, as the copied service specs do.
 */
export async function createDomainDb(): Promise<{ db: NodePgDatabase; close(): Promise<void> }> {
  const client = new PGlite();
  const db = drizzle({ client });
  await migrate(db, { migrationsFolder: `${import.meta.dirname}/../fixtures/domain-migrations` });
  return { db: db as unknown as NodePgDatabase, close: () => client.close() };
}
