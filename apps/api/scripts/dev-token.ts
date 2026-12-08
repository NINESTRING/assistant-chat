// Signs in to the identity provider in the browser (authorization code + PKCE) and saves the access
// token to apps/api/.dev-token, for calling the API by hand:
//   curl -H "Authorization: Bearer $(cat apps/api/.dev-token)" localhost:3000/me
// The token is never printed: only its `sub` and when it expires.
//
// Reads OIDC_ISSUER and OIDC_CLIENT_ID (or OIDC_AUDIENCE) from apps/api/.env or the environment.
// Run with `pnpm --filter api dev:token`. Node runs this file as is (type stripping): erasable syntax only.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

// Registered as a redirect URI of the application at the identity provider.
const REDIRECT_URI = 'http://localhost:8787/callback';
const PORT = 8787;
const TIMEOUT_MS = 5 * 60_000;
const apiDir = join(import.meta.dirname, '..');
const envFile = join(apiDir, '.env');
const tokenFile = join(apiDir, '.dev-token');

function fail(message: string): never {
  console.error(`dev:token: ${message}`);
  process.exit(1);
}

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
const issuer = process.env.OIDC_ISSUER;
const clientId = process.env.OIDC_CLIENT_ID || process.env.OIDC_AUDIENCE;
const missing = [!issuer && 'OIDC_ISSUER', !clientId && 'OIDC_CLIENT_ID (또는 OIDC_AUDIENCE)'].filter(Boolean);
if (!issuer || !clientId) {
  fail(`${missing.join(', ')}이(가) 없습니다. ${envFile}에 채우세요 (apps/api/.env.example 참고).`);
}

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
}

const discoveryUrl = `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`;
const discoveryRes = await fetch(discoveryUrl).catch((error: Error) => fail(`${discoveryUrl}: ${error.message}`));
if (!discoveryRes.ok) {
  fail(`${discoveryUrl}: HTTP ${discoveryRes.status}`);
}
const discovery = (await discoveryRes.json()) as Discovery;
if (discovery.issuer !== issuer) {
  fail(`OIDC_ISSUER(${issuer})가 발급자가 알리는 issuer(${discovery.issuer})와 다릅니다.`);
}

const verifier = randomBytes(32).toString('base64url');
const state = randomBytes(16).toString('base64url');
const authorizeUrl = new URL(discovery.authorization_endpoint);
authorizeUrl.search = new URLSearchParams({
  response_type: 'code',
  client_id: clientId,
  redirect_uri: REDIRECT_URI,
  scope: 'openid',
  state,
  code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  code_challenge_method: 'S256',
}).toString();

/** Waits for the browser to come back to REDIRECT_URI, and returns the authorization code. */
function receiveCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', REDIRECT_URI);
      if (url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      const done = (status: number, text: string, result: () => void) => {
        res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(text);
        clearTimeout(timer);
        server.close();
        result();
      };
      const error = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      if (error) {
        done(400, '로그인 실패. 터미널을 보세요.', () => reject(new Error(`발급자가 거절했습니다: ${error}`)));
      } else if (url.searchParams.get('state') !== state || !code) {
        done(400, '잘못된 응답. 터미널을 보세요.', () => reject(new Error('state가 맞지 않거나 code가 없습니다.')));
      } else {
        done(200, '로그인했습니다. 이 창을 닫아도 됩니다.', () => resolve(code));
      }
    });
    const timer = setTimeout(() => {
      server.close();
      reject(new Error('5분 안에 로그인하지 않았습니다.'));
    }, TIMEOUT_MS);
    server.on('error', reject);
    server.listen(PORT, 'localhost');
  });
}

const codePromise = receiveCode();
console.log(`브라우저에서 이 주소를 열어 로그인하세요:\n${authorizeUrl}`);
const code = await codePromise.catch((error: Error) => fail(error.message));

const tokenRes = await fetch(discovery.token_endpoint, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  }),
}).catch((error: Error) => fail(`${discovery.token_endpoint}: ${error.message}`));
const body = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string };
if (!tokenRes.ok || !body.access_token) {
  // Only the error code: never the response body, which could hold a token.
  fail(`토큰 교환 실패: HTTP ${tokenRes.status} ${body.error ?? ''}`.trim());
}

// Not verified here, only read for display and to refuse a token the API would refuse: the API verifies the token
// on every request.
let claims: { sub?: string; exp?: number } = {};
try {
  claims = JSON.parse(Buffer.from(body.access_token.split('.')[1] ?? '', 'base64url').toString());
} catch {
  // A SyntaxError quotes its input: say nothing of the token beyond that it is not a JWT.
  fail('발급받은 토큰이 JWT가 아니라 sub를 읽지 못했습니다. 저장하지 않았습니다.');
}
if (typeof claims?.sub !== 'string' || claims.sub === '') {
  // The API takes the owner from `sub` and answers 401 without it.
  fail('발급받은 토큰에 sub가 없습니다. 저장하지 않았습니다. provider의 Subject mode를 확인하세요.');
}

// A new file each time, created with 0600 and refused if it is there (`wx`): a token never sits, even for a moment,
// in a file an earlier run or something else left with looser permissions.
await rm(tokenFile, { force: true });
await writeFile(tokenFile, body.access_token, { mode: 0o600, flag: 'wx' });

const expires = claims.exp ? new Date(claims.exp * 1000) : undefined;
console.log(`저장했습니다: ${tokenFile}`);
console.log(`sub: ${claims.sub}`);
console.log(
  `만료: ${expires ? `${expires.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (Asia/Seoul), ${expires.toISOString()}` : '알 수 없음'}`,
);
