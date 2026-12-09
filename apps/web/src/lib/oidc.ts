import 'server-only';
import * as client from 'openid-client';
import { env } from './env';
import { RefreshRejectedError } from './refresh';
import type { Session } from './session-cookie';

// openid-client 6을 얇게 감싼다. Authentik의 공개 클라이언트(시크릿 없음)라서 PKCE(S256)와 state로 보호하고,
// 토큰 엔드포인트에는 client_id만 보낸다(`None()`). 이 파일의 함수만 네트워크로 나가며, 테스트는 이 함수들을
// 가짜로 바꿔 끼운다. `config` 인자는 테스트가 discovery 없이 메모리에서 만든 설정을 넘기는 자리다.

export const SCOPE = 'openid offline_access';

let configuration: Promise<client.Configuration> | undefined;

/** discovery 결과는 프로세스에 한 번 캐시한다. 실패하면 캐시를 비워 다음 요청이 다시 시도한다. */
function getConfiguration(): Promise<client.Configuration> {
  configuration ??= client.discovery(new URL(env.OIDC_ISSUER), env.OIDC_CLIENT_ID, undefined, client.None()).catch(
    (error: unknown) => {
      configuration = undefined;
      throw error;
    },
  );
  return configuration;
}

export function redirectUri(): string {
  return new URL('/auth/callback', env.APP_URL).href;
}

export interface LoginStart {
  url: URL;
  state: string;
  codeVerifier: string;
}

export async function startLogin(config?: client.Configuration): Promise<LoginStart> {
  config ??= await getConfiguration();
  const codeVerifier = client.randomPKCECodeVerifier();
  // Authentik이 PKCE를 지원해도 state를 늘 함께 쓴다: 콜백에서 이 브라우저가 시작한 로그인인지 확인한다.
  const state = client.randomState();
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri(),
    scope: SCOPE,
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
    state,
  });
  return { url, state, codeVerifier };
}

interface TokenFields {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

/** 토큰 응답을 세션으로. 새 리프레시 토큰이 없으면 `previousRefreshToken`을 유지한다. 오류 문구에 토큰을 넣지 않는다. */
export function toSession(tokens: TokenFields, previousRefreshToken: string | undefined, nowSeconds: number): Session {
  const refreshToken = tokens.refresh_token ?? previousRefreshToken;
  if (!refreshToken) throw new Error('토큰 응답에 refresh_token이 없습니다');
  if (typeof tokens.expires_in !== 'number') throw new Error('토큰 응답에 expires_in이 없습니다');
  return { accessToken: tokens.access_token, refreshToken, expiresAt: nowSeconds + tokens.expires_in };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/**
 * 콜백 주소의 code를 토큰으로 바꾼다. `callbackSearch`는 콜백 요청의 쿼리(`?code=...&state=...`)다.
 * redirect_uri는 요청이 들어온 내부 주소가 아니라 `APP_URL` 기준으로 맞춘다(리버스 프록시 뒤에서도 등록한 주소와 같게).
 */
export async function exchangeCode(callbackSearch: string, checks: { state: string; codeVerifier: string }): Promise<Session> {
  const config = await getConfiguration();
  const currentUrl = new URL(`${redirectUri()}${callbackSearch}`);
  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: checks.codeVerifier,
    expectedState: checks.state,
  });
  return toSession(tokens, undefined, nowSeconds());
}

/**
 * 토큰 엔드포인트가 OAuth 오류로 답했다: 4xx의 `{"error": ...}` 본문(`ResponseBodyError`, oauth4webapi가 400~499에서만
 * 만든다)이나 4xx의 `WWW-Authenticate` 도전(`WWWAuthenticateChallengeError`). 5xx(`ClientError`
 * `OAUTH_RESPONSE_IS_NOT_CONFORM`), 연결 실패(`TypeError`), 시간 초과(`TimeoutError`)는 여기에 들지 않는다.
 */
function isOAuthRejection(error: unknown): boolean {
  if (error instanceof client.ResponseBodyError) return true;
  return error instanceof client.WWWAuthenticateChallengeError && error.status >= 400 && error.status < 500;
}

/** proxy의 기본 `refresher`. IdP가 거절하면 `RefreshRejectedError`(로그아웃), 그 밖의 실패는 원래 오류(일시적). */
export async function refreshTokens(refreshToken: string, config?: client.Configuration): Promise<Session> {
  config ??= await getConfiguration();
  let tokens: Awaited<ReturnType<typeof client.refreshTokenGrant>>;
  try {
    tokens = await client.refreshTokenGrant(config, refreshToken);
  } catch (error) {
    throw isOAuthRejection(error) ? new RefreshRejectedError({ cause: error }) : error;
  }
  return toSession(tokens, refreshToken, nowSeconds());
}

export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  const config = await getConfiguration();
  await client.tokenRevocation(config, refreshToken, { token_type_hint: 'refresh_token' });
}
