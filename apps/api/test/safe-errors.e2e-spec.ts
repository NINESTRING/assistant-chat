import { inspect } from 'node:util';
import { Logger } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { workouts } from '../src/database/domain.schema.js';
import { DiaryService } from '../src/diary/diary.service.js';
import { bearer, startIssuer, type TestIssuer } from './support/issuer.js';
import { createDomainDb } from './support/pglite.js';

const MARKER = '로그에-남으면-안-되는-일기-표식';

/** What the loggers were handed, as ConsoleLogger prints it (it inspects errors, `cause` and its `detail` included). */
const printed = (logged: { mock: { calls: unknown[][] } }) => inspect(logged.mock.calls, { depth: 10 });

/**
 * A failed query on an HTTP route is logged by its kind and SQLSTATE only. Measured (drizzle-orm 1.0.0-rc.6): the
 * DrizzleQueryError's message holds the SQL with `$n` only, but its `cause` (the driver's error) holds the values,
 * in `detail` ("Failing row contains (…)") or in its message, and Nest's default handler logs the whole error.
 */
describe('처리하지 못한 오류의 로그 (e2e)', () => {
  let issuer: TestIssuer;
  let app: NestNodeApplication;
  let db: NodePgDatabase;
  let closeDb: () => Promise<void>;

  beforeAll(async () => {
    issuer = await startIssuer();
    process.env.OIDC_ISSUER = issuer.issuer;
    process.env.OIDC_JWKS_URL = issuer.jwksUrl;
    process.env.OIDC_AUDIENCE = issuer.audience;
    process.env.OIDC_TOKEN_TYPE = 'JWT';
    // ConfigModule reads the environment when app.module is imported, so only now.
    const { AppModule } = await import('../src/app.module.js');
    ({ db, close: closeDb } = await createDomainDb());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .compile();
    app = moduleRef.createNestApplication<NestNodeApplication>(new NodeAdapter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await issuer?.close();
    await closeDb?.();
  });

  it('실패한 쿼리의 값은 로그에 남지 않고, 응답은 500 Internal server error다', async () => {
    // A real failed query, as a copied service's would be: a CHECK violation of a row holding the marker.
    // (`search` returns drizzle's query, which the controller returns as it is: a thenable, as this insert is.)
    vi.spyOn(app.get(DiaryService), 'search').mockImplementationOnce(
      () =>
        db
          .insert(workouts)
          .values({ ownerId: 'o', doneOn: '2026-12-01', kind: 'running', distanceM: -5, durationS: 100, memo: MARKER, dedupeKey: 'k' }) as never,
    );
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const res = await app.inject({
        method: 'GET',
        url: `/diary?keywords=${encodeURIComponent(MARKER)}`,
        headers: bearer(await issuer.token({ sub: 'logs-owner' })),
      });

      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({ statusCode: 500, message: 'Internal server error' });
      expect(logged).toHaveBeenCalledTimes(1);
      const lines = printed(logged);
      expect(lines).not.toContain(MARKER);
      expect(lines).not.toContain(encodeURIComponent(MARKER));
      // What happened, where: the kind, the SQLSTATE, the method and the path without its query.
      expect(lines).toContain('DrizzleQueryError (23514)');
      expect(lines).toContain('GET /diary');
    } finally {
      logged.mockRestore();
    }
  });

  it('HttpException의 응답은 그대로다', async () => {
    const headers = bearer(await issuer.token({ sub: 'logs-owner' }));
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const bad = await app.inject({ method: 'GET', url: '/diary?limit=0', headers });
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toMatchObject({ error: 'Bad Request', statusCode: 400 });
      const missing = await app.inject({ method: 'GET', url: '/nowhere', headers });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ statusCode: 404, error: 'Not Found' });
      expect((await app.inject({ method: 'GET', url: '/diary' })).statusCode).toBe(401);
      // As before: an HttpException is an answer, not an error to log.
      expect(logged).not.toHaveBeenCalled();
    } finally {
      logged.mockRestore();
    }
  });
});
