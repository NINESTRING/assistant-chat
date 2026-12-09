import { generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto';
import { createServer as createHttpServer, type IncomingMessage, type RequestListener } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { JwtSigner } from '@nestjs/authentication';

export interface TestIssuer {
  issuer: string;
  jwksUrl: string;
  audience: string;
  /**
   * 기본은 유효한 토큰. 덮어쓸 수 있다: sub(`null`이면 sub 없는 토큰), iss, aud, exp(초), typ, ttl(초, 지금부터의 수명).
   * `exp`는 서명 시계를 옮기므로 `iat`도 같이 움직인다: 유효한 긴 토큰은 `ttl`로 만든다.
   */
  token(overrides?: { sub?: string | null; iss?: string; aud?: string; exp?: number; typ?: string; ttl?: number }): Promise<string>;
  /** 다른 키로 서명한 토큰. */
  forged(sub?: string): Promise<string>;
  /**
   * 토큰 엔드포인트가 한 번 받아 줄 리프레시 토큰. `grant_type=refresh_token`으로 쓰면 그 sub의 새 액세스 토큰(기본 수명)과
   * 새 리프레시 토큰을 주고, 쓴 것은 버린다(회전).
   */
  refreshToken(sub: string): string;
  /** 토큰 엔드포인트가 받아 준 갱신 횟수. */
  refreshes(): number;
  /** 이미 닫혔으면 아무것도 하지 않는다. */
  close(): Promise<void>;
}

export interface IssuerOptions {
  /**
   * 주면 https로 연다. 웹 앱의 OIDC 클라이언트(openid-client)는 http 발급자를 거부하므로, 웹의 갱신 경로를 띄워서 확인하는
   * 테스트(apps/web/e2e)가 자체 서명 인증서를 넘긴다. API의 e2e는 http 그대로 쓴다.
   */
  tls?: { key: string; cert: string };
}

const KID = 'test-key';
const TTL_SECONDS = 15 * 60;

function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => (body += chunk));
    req.on('end', () => resolve(new URLSearchParams(body)));
    req.on('error', reject);
  });
}

/**
 * Serves the public half of an ES256 key as a JWKS on a random localhost port, and signs tokens with it. Also a
 * minimal OIDC discovery document and a token endpoint that only answers `grant_type=refresh_token`, for the web app's
 * session refresh; there is no authorization endpoint (logging in is not simulated).
 */
export async function startIssuer(options: IssuerOptions = {}): Promise<TestIssuer> {
  const signing = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  // Same `kid` as the real key, so the verifier picks the published key and the signature check is what fails.
  const forger = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwks = JSON.stringify({
    keys: [{ ...signing.publicKey.export({ format: 'jwk' }), kid: KID, alg: 'ES256', use: 'sig' }],
  });
  /** refresh token -> sub */
  const refreshTokens = new Map<string, string>();
  let refreshCount = 0;
  let issuer = '';
  const audience = 'assistant-chat';

  const sign = (key: KeyObject, o: Parameters<TestIssuer['token']>[0] = {}) => {
    const ttl = o.ttl ?? TTL_SECONDS;
    return new JwtSigner({
      key,
      kid: KID,
      issuer: o.iss ?? issuer,
      audience: o.aud ?? audience,
      type: o.typ ?? 'JWT',
      ttl: ttl * 1000,
      // JwtSigner sets `exp` to iat + ttl, so an `exp` override moves its clock instead.
      ...(o.exp !== undefined && { now: () => (o.exp! - ttl) * 1000 }),
    }).sign(o.sub === null ? {} : { sub: o.sub ?? 'user-1' });
  };

  const newRefreshToken = (sub: string) => {
    const value = randomBytes(24).toString('base64url');
    refreshTokens.set(value, sub);
    return value;
  };

  const json = (res: Parameters<RequestListener>[1], status: number, body: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));

  const handler: RequestListener = (req, res) => {
    if (req.method === 'GET' && req.url === '/jwks/') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(jwks);
    } else if (req.method === 'GET' && req.url === '/.well-known/openid-configuration') {
      json(res, 200, {
        issuer,
        jwks_uri: `${issuer}jwks/`,
        token_endpoint: `${issuer}token`,
        grant_types_supported: ['refresh_token'],
        token_endpoint_auth_methods_supported: ['none'],
      });
    } else if (req.method === 'POST' && req.url === '/token') {
      void readForm(req).then(async (form) => {
        const presented = form.get('refresh_token') ?? '';
        const sub = refreshTokens.get(presented);
        if (form.get('grant_type') !== 'refresh_token' || form.get('client_id') !== audience || sub === undefined) {
          json(res, 400, { error: 'invalid_grant' });
          return;
        }
        refreshTokens.delete(presented);
        refreshCount += 1;
        json(res, 200, {
          access_token: await sign(signing.privateKey, { sub }),
          token_type: 'Bearer',
          expires_in: TTL_SECONDS,
          refresh_token: newRefreshToken(sub),
        });
      }, () => json(res, 400, { error: 'invalid_request' }));
    } else {
      res.writeHead(404).end();
    }
  };

  const server = options.tls ? createHttpsServer(options.tls, handler) : createHttpServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  issuer = `${options.tls ? 'https' : 'http'}://127.0.0.1:${port}/`;

  return {
    issuer,
    jwksUrl: `${issuer}jwks/`,
    audience,
    token: async (overrides) => sign(signing.privateKey, overrides),
    forged: async (sub) => sign(forger.privateKey, { sub }),
    refreshToken: newRefreshToken,
    refreshes: () => refreshCount,
    // A spec that takes the issuer down closes it before its afterAll does.
    close: () =>
      server.listening
        ? new Promise<void>((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
            // Keep-alive connections from a client (the web app's fetch) would hold close() open.
            server.closeAllConnections();
          })
        : Promise.resolve(),
  };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
