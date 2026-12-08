import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client, Pool } from 'pg';
import { MIGRATIONS } from '../src/database/chat.schema.js';
import { assertTestDatabase } from '../src/database/local-only.js';
import { CHAT_MIGRATIONS, DOMAIN_MIGRATIONS } from './support/app.js';

const url = process.env.TEST_DATABASE_URL;

/**
 * The chat migrations run against a database that assistant-mcp has already migrated, so they must leave its
 * tables and its migration log as they are. Each run gets a database of its own, created empty and dropped
 * afterwards, on the server of TEST_DATABASE_URL (which must be on this machine, and name a `…_test` database:
 * the admin connection that creates and drops the throwaway one goes there).
 */
describe.skipIf(!url)('Migrations (e2e)', () => {
  const name = `assistant_migrations_${randomBytes(4).toString('hex')}`;
  let admin: Client;
  let pool: Pool;
  let db: NodePgDatabase;

  const rows = async <T>(text: string) => (await pool.query(text)).rows as T[];
  const publicColumns = () =>
    rows(`
      SELECT table_name, column_name, data_type, is_nullable, column_default
      FROM information_schema.columns WHERE table_schema = 'public'
      ORDER BY table_name, column_name`);
  const publicIndexes = () =>
    rows(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`);
  const count = async (table: string) => Number((await rows<{ n: string }>(`SELECT count(*) AS n FROM ${table}`))[0].n);
  const schemas = async () =>
    (
      await rows<{ name: string }>(
        `SELECT nspname AS name FROM pg_namespace
         WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema' ORDER BY nspname`,
      )
    ).map((s) => s.name);
  const chatMigrationCount = () => count(`"${MIGRATIONS.migrationsSchema}"."${MIGRATIONS.migrationsTable}"`);

  beforeAll(async () => {
    const target = new URL(url!);
    target.pathname = `/${name}`;
    // Both connections: the admin one, and the one that migrates the throwaway database.
    assertTestDatabase(url!);
    assertTestDatabase(target.toString());
    admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    pool = new Pool({ connectionString: target.toString() });
    db = drizzle({ client: pool });
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${name}"`);
    await admin?.end();
  });

  it('chat 마이그레이션은 도메인 테이블을 건드리지 않는다', async () => {
    // Arrange: assistant-mcp's tables, with its log in drizzle's default table, and a row of its data.
    await migrate(db, { migrationsFolder: DOMAIN_MIGRATIONS });
    await db.execute(sql`
      INSERT INTO transactions (owner_id, spent_on, merchant, merchant_key, amount, category, dedupe_key)
      VALUES ('owner-1', '2026-12-01', '스타벅스', '스타벅스', 5600, '카페', 'k1')`);
    const columnsBefore = await publicColumns();
    const indexesBefore = await publicIndexes();
    const transactionsBefore = await rows('SELECT * FROM transactions ORDER BY id');
    const domainLogBefore = await count('drizzle.__drizzle_migrations');
    expect(domainLogBefore).toBeGreaterThan(0);
    expect(transactionsBefore).toHaveLength(1);
    // The migration has no CREATE SCHEMA (chat.schema.ts declares it `.existing()`): the migrator makes it.
    const schemasBefore = await schemas();
    expect(schemasBefore).not.toContain('chat');

    await migrate(db, { migrationsFolder: CHAT_MIGRATIONS, ...MIGRATIONS });

    expect(await publicColumns()).toEqual(columnsBefore);
    expect(await publicIndexes()).toEqual(indexesBefore);
    expect(await rows('SELECT * FROM transactions ORDER BY id')).toEqual(transactionsBefore);
    const chatTables = await rows<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'chat' ORDER BY table_name`,
    );
    expect(chatTables.map((t) => t.table_name)).toEqual(['__migrations', 'conversations', 'messages']);
    // Only `chat` is new: nothing of this project lands in another schema.
    expect(await schemas()).toEqual([...schemasBefore, 'chat'].sort());
    expect(await count('drizzle.__drizzle_migrations')).toBe(domainLogBefore);
    expect(await chatMigrationCount()).toBeGreaterThan(0);
  });

  it('두 번 적용해도 아무것도 하지 않는다', async () => {
    const before = await chatMigrationCount();
    const columnsBefore = await publicColumns();

    await expect(migrate(db, { migrationsFolder: CHAT_MIGRATIONS, ...MIGRATIONS })).resolves.not.toThrow();

    expect(await chatMigrationCount()).toBe(before);
    expect(await publicColumns()).toEqual(columnsBefore);
  });
});
