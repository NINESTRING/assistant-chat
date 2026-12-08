import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import { getDrizzleToken } from '@nestjs/drizzle';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { conversations, messages, MIGRATIONS } from '../../src/database/chat.schema.js';
import { diaryEntries, merchantCategories, schedules, transactions, workouts } from '../../src/database/domain.schema.js';
import { assertTestDatabase } from '../../src/database/local-only.js';
import { bearer, startIssuer, type TestIssuer } from './issuer.js';

export const DOMAIN_MIGRATIONS = `${import.meta.dirname}/../fixtures/domain-migrations`;
export const CHAT_MIGRATIONS = `${import.meta.dirname}/../../drizzle`;

/** Every table the tests write to, emptied before each app starts. */
const TABLES = [transactions, merchantCategories, diaryEntries, workouts, schedules, conversations, messages];

/**
 * One issuer for every app of a spec file. ConfigModule validates and keeps the environment when app.module is
 * first imported, and ES modules are evaluated once per file, so every later app of the file still trusts the
 * first app's issuer (OIDC_ISSUER, OIDC_JWKS_URL): a second issuer, on another port, would never be asked.
 * Closed after the file's last test, by the hook below.
 */
let sharedIssuer: Promise<TestIssuer> | undefined;

// Registered when a spec imports this module, at the top level of that file: runs after all of its tests.
afterAll(async () => {
  const issuer = sharedIssuer;
  sharedIssuer = undefined;
  await (await issuer)?.close();
});

function testIssuer(): Promise<TestIssuer> {
  sharedIssuer ??= startIssuer().catch((error: unknown) => {
    sharedIssuer = undefined;
    throw error;
  });
  return sharedIssuer;
}

export interface TestApp {
  app: NestNodeApplication;
  baseUrl: string;
  db: NodePgDatabase;
  model: FakeModel;
  issuer: TestIssuer;
  /** The Authorization header of that owner. */
  as(sub: string): Promise<Record<string, string>>;
  close(): Promise<void>;
}

/**
 * TEST_DATABASE_URL의 DB에 도메인 픽스처와 chat 마이그레이션을 적용하고, 모든 테이블을 비운 뒤 앱을 띄운다.
 *
 * A real PostgreSQL behind a pool, and a real server on a random port: the chat tests race two messages, read
 * answers chunk by chunk and hang up mid-answer. Refuses a TEST_DATABASE_URL that isn't on this machine or
 * whose database isn't named `…_test`, since it empties every table: a production database forwarded to
 * localhost is on this machine too. The specs that call it skip themselves when TEST_DATABASE_URL isn't set.
 */
export async function startTestApp(): Promise<TestApp> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('startTestApp(): TEST_DATABASE_URL이 없습니다.');
  }
  assertTestDatabase(url);

  const pool = new Pool({ connectionString: url, max: 10 });
  const db = drizzle({ client: pool });
  const issuer = await testIssuer();
  const closePool = () => (pool.ended || pool.ending ? Promise.resolve() : pool.end());
  try {
    // The domain tables as assistant-mcp creates them (drizzle's default log table), then this project's.
    await migrate(db, { migrationsFolder: DOMAIN_MIGRATIONS });
    await migrate(db, { migrationsFolder: CHAT_MIGRATIONS, ...MIGRATIONS });
    await db.execute(sql`TRUNCATE ${sql.join(TABLES, sql`, `)} RESTART IDENTITY CASCADE`);

    process.env.OIDC_ISSUER = issuer.issuer;
    process.env.OIDC_JWKS_URL = issuer.jwksUrl;
    process.env.OIDC_AUDIENCE = issuer.audience;
    process.env.OIDC_TOKEN_TYPE = 'JWT';
    // ConfigModule reads the environment when app.module is imported, so only now.
    const { AppModule } = await import('../../src/app.module.js');

    const model = new FakeModel();
    const moduleRef = await overrideModels(Test.createTestingModule({ imports: [AppModule] }), { default: model })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .compile();
    const app = moduleRef.createNestApplication<NestNodeApplication>(new NodeAdapter());
    await app.listen(0);
    const baseUrl = await app.getUrl();

    return {
      app,
      baseUrl,
      db,
      model,
      issuer,
      as: async (sub) => bearer(await issuer.token({ sub })),
      close: async () => {
        await app.close();
        // The Drizzle module may already have ended it on shutdown.
        await closePool();
        // The issuer stays up for the file's next app (see sharedIssuer).
      },
    };
  } catch (error) {
    await closePool();
    throw error;
  }
}
