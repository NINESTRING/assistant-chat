import { Logger } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { createDomainDb } from './support/pglite.js';
import { bearer, startIssuer, type TestIssuer } from './support/issuer.js';

describe('Auth (e2e)', () => {
  let issuer: TestIssuer;
  let app: NestNodeApplication;
  const apps: { app: NestNodeApplication; closeDb: () => Promise<void> }[] = [];

  const get = (url: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers });

  /** A new app, with its own verifier: it has fetched no keys yet. */
  async function createApp(): Promise<NestNodeApplication> {
    // ConfigModule reads the environment when app.module is imported, so only after beforeAll set it.
    const { AppModule } = await import('../src/app.module.js');
    const { db, close } = await createDomainDb();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .compile();
    const created = moduleRef.createNestApplication<NestNodeApplication>(new NodeAdapter());
    apps.push({ app: created, closeDb: close });
    await created.init();
    return created;
  }

  beforeAll(async () => {
    issuer = await startIssuer();
    process.env.OIDC_ISSUER = issuer.issuer;
    process.env.OIDC_JWKS_URL = issuer.jwksUrl;
    process.env.OIDC_AUDIENCE = issuer.audience;
    // Authentik's access tokens carry `typ: JWT`, not RFC 9068's `at+jwt`.
    process.env.OIDC_TOKEN_TYPE = 'JWT';
    app = await createApp();
  });

  afterAll(async () => {
    for (const { app: created, closeDb } of apps) {
      await created.close();
      await closeDb();
    }
    await issuer?.close();
  });

  it('토큰이 없으면 401', async () => {
    expect((await get('/me')).statusCode).toBe(401);
  });

  it('유효한 토큰이면 sub가 주인이다', async () => {
    const res = await get('/me', bearer(await issuer.token({ sub: 'user-abc' })));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: 'user-abc' });
  });

  it.each([
    ['다른 키로 서명', () => issuer.forged()],
    ['만료', () => issuer.token({ exp: Math.floor(Date.now() / 1000) - 120 })],
    ['다른 발급자', () => issuer.token({ iss: 'https://other.test/' })],
    ['다른 대상', () => issuer.token({ aud: 'assistant-mcp' })],
    ['다른 typ', () => issuer.token({ typ: 'at+jwt' })],
    // Signed by the issuer and otherwise valid, but naming no owner.
    ['sub 없는', () => issuer.token({ sub: null })],
  ])('%s 토큰은 401', async (_name, make) => {
    expect((await get('/me', bearer(await make()))).statusCode).toBe(401);
  });

  it('Bearer가 아닌 Authorization은 401', async () => {
    expect((await get('/me', { authorization: 'Basic x' })).statusCode).toBe(401);
  });

  it('시계가 30초 어긋난 만료는 받아 준다', async () => {
    const res = await get('/me', bearer(await issuer.token({ exp: Math.floor(Date.now() / 1000) - 10 })));
    expect(res.statusCode).toBe(200);
  });

  it('/health/live는 토큰 없이 200', async () => {
    expect((await get('/health/live')).statusCode).toBe(200);
  });

  // Last: they close the issuer.
  describe('발급자가 죽으면', () => {
    beforeAll(async () => {
      // The app above has fetched the keys by now.
      expect((await get('/me', bearer(await issuer.token()))).statusCode).toBe(200);
      await issuer.close();
    });

    it('키를 받은 뒤 발급자가 죽어도 200', async () => {
      expect((await get('/me', bearer(await issuer.token()))).statusCode).toBe(200);
    });

    it('서명 키 주소에 닿지 못하면 503', async () => {
      const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        const fresh = await createApp();
        const res = await fresh.inject({ method: 'GET', url: '/me', headers: bearer(await issuer.token()) });
        expect(res.statusCode).toBe(503);
        expect(res.json()).toEqual({ statusCode: 503, message: 'Service Unavailable' });
        // Logged, but neither the key set's address nor the token.
        const lines = logged.mock.calls.map((call) => call.map(String).join(' ')).join('\n');
        expect(lines).toContain('signing keys unavailable');
        expect(lines).not.toContain(issuer.issuer.replace(/\/$/, ''));
        expect(lines).not.toContain('Bearer');
      } finally {
        logged.mockRestore();
      }
    });
  });
});
