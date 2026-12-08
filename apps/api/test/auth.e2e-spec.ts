import { getDrizzleToken } from '@nestjs/drizzle';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { createDomainDb } from './support/pglite.js';
import { bearer, startIssuer, type TestIssuer } from './support/issuer.js';

describe('Auth (e2e)', () => {
  let issuer: TestIssuer;
  let app: NestNodeApplication;
  let closeDb: () => Promise<void>;

  const get = (url: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers });

  beforeAll(async () => {
    issuer = await startIssuer();
    process.env.OIDC_ISSUER = issuer.issuer;
    process.env.OIDC_JWKS_URL = issuer.jwksUrl;
    process.env.OIDC_AUDIENCE = issuer.audience;
    // Authentik's access tokens carry `typ: JWT`, not RFC 9068's `at+jwt`.
    process.env.OIDC_TOKEN_TYPE = 'JWT';
    // ConfigModule reads the environment when app.module is imported, so only now.
    const { AppModule } = await import('../src/app.module.js');
    const { db, close } = await createDomainDb();
    closeDb = close;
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
});
