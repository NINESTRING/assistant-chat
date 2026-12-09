import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { JwtSigner } from '@nestjs/authentication';

export interface TestIssuer {
  issuer: string;
  jwksUrl: string;
  audience: string;
  /** 기본은 유효한 토큰. 덮어쓸 수 있다: sub(`null`이면 sub 없는 토큰), iss, aud, exp(초), typ. */
  token(overrides?: { sub?: string | null; iss?: string; aud?: string; exp?: number; typ?: string }): Promise<string>;
  /** 다른 키로 서명한 토큰. */
  forged(sub?: string): Promise<string>;
  /** 이미 닫혔으면 아무것도 하지 않는다. */
  close(): Promise<void>;
}

const KID = 'test-key';
const TTL_SECONDS = 15 * 60;

/** Serves the public half of an ES256 key as a JWKS on a random localhost port, and signs tokens with it. */
export async function startIssuer(): Promise<TestIssuer> {
  const signing = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  // Same `kid` as the real key, so the verifier picks the published key and the signature check is what fails.
  const forger = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwks = JSON.stringify({
    keys: [{ ...signing.publicKey.export({ format: 'jwk' }), kid: KID, alg: 'ES256', use: 'sig' }],
  });

  const server = createServer((req, res) => {
    if (req.url === '/jwks/') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(jwks);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const issuer = `http://127.0.0.1:${port}/`;
  const audience = 'assistant-chat';

  const sign = (key: KeyObject, o: Parameters<TestIssuer['token']>[0] = {}) =>
    new JwtSigner({
      key,
      kid: KID,
      issuer: o.iss ?? issuer,
      audience: o.aud ?? audience,
      type: o.typ ?? 'JWT',
      ttl: TTL_SECONDS * 1000,
      // JwtSigner sets `exp` to iat + ttl, so an `exp` override moves its clock instead.
      ...(o.exp !== undefined && { now: () => (o.exp! - TTL_SECONDS) * 1000 }),
    }).sign(o.sub === null ? {} : { sub: o.sub ?? 'user-1' });

  return {
    issuer,
    jwksUrl: `${issuer}jwks/`,
    audience,
    token: async (overrides) => sign(signing.privateKey, overrides),
    forged: async (sub) => sign(forger.privateKey, { sub }),
    // A spec that takes the issuer down closes it before its afterAll does.
    close: () =>
      server.listening
        ? new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
        : Promise.resolve(),
  };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
