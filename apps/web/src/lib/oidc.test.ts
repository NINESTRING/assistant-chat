import * as client from 'openid-client';
import { describe, expect, it, vi } from 'vitest';
import { SCOPE, refreshTokens, startLogin, toSession } from './oidc';
import { RefreshRejectedError } from './refresh';

vi.stubEnv('OIDC_ISSUER', 'https://idp.test/application/o/assistant/');
vi.stubEnv('OIDC_CLIENT_ID', 'assistant-chat');
vi.stubEnv('SESSION_SECRET', 'k'.repeat(32));
vi.stubEnv('APP_URL', 'http://localhost:3001');

type TokenFetch = (url: string, init: client.CustomFetchOptions) => Promise<Response>;

/** discovery 없이 메모리에서 만든 설정. 토큰 엔드포인트는 `fetch`가 대신 답한다(네트워크로 나가지 않는다). */
function configuration(fetch?: TokenFetch): client.Configuration {
  const config = new client.Configuration(
    {
      issuer: 'https://idp.test/application/o/assistant/',
      authorization_endpoint: 'https://idp.test/application/o/authorize/',
      token_endpoint: 'https://idp.test/application/o/token/',
    },
    'assistant-chat',
    undefined,
    client.None(),
  );
  config[client.customFetch] = fetch ?? (() => Promise.reject(new Error('네트워크로 나가면 안 된다')));
  return config;
}

describe('startLogin', () => {
  it('PKCE(S256), state, offline_access 스코프, APP_URL 기준 redirect_uri로 인가 주소를 만든다', async () => {
    const { url, state, codeVerifier } = await startLogin(configuration());
    expect(`${url.origin}${url.pathname}`).toBe('https://idp.test/application/o/authorize/');
    const params = url.searchParams;
    expect(params.get('response_type')).toBe('code');
    expect(params.get('client_id')).toBe('assistant-chat');
    expect(params.get('scope')).toBe('openid offline_access');
    expect(SCOPE).toBe('openid offline_access');
    expect(params.get('redirect_uri')).toBe('http://localhost:3001/auth/callback');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('code_challenge')).toBe(await client.calculatePKCECodeChallenge(codeVerifier));
    expect(params.get('code_challenge')).not.toBe(codeVerifier);
    expect(params.get('state')).toBe(state);
    expect(state.length).toBeGreaterThan(20);
    // 검증값(code_verifier)은 주소에 실리지 않는다.
    expect(url.href).not.toContain(codeVerifier);
  });

  it('부를 때마다 다른 state와 검증값', async () => {
    const config = configuration();
    const [a, b] = await Promise.all([startLogin(config), startLogin(config)]);
    expect(a.state).not.toBe(b.state);
    expect(a.codeVerifier).not.toBe(b.codeVerifier);
  });
});

describe('refreshTokens', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('토큰 엔드포인트의 새 토큰으로 세션을 만든다', async () => {
    const fetch = vi.fn<TokenFetch>(async () =>
      json(200, { access_token: 'new-at', refresh_token: 'new-rt', token_type: 'Bearer', expires_in: 300 }),
    );
    const session = await refreshTokens('old-rt', configuration(fetch));
    expect(session).toMatchObject({ accessToken: 'new-at', refreshToken: 'new-rt' });
    expect(String(fetch.mock.calls[0][0])).toBe('https://idp.test/application/o/token/');
    const body = new URLSearchParams(String(fetch.mock.calls[0][1].body));
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('old-rt');
  });

  it('OAuth 오류 응답(400 invalid_grant, 401 invalid_client)은 RefreshRejectedError', async () => {
    for (const [status, error] of [
      [400, 'invalid_grant'],
      [401, 'invalid_client'],
    ] as const) {
      const failure = await refreshTokens('old-rt', configuration(async () => json(status, { error }))).catch((e: unknown) => e);
      expect(failure, error).toBeInstanceOf(RefreshRejectedError);
      expect((failure as RefreshRejectedError).cause).toBeInstanceOf(client.ResponseBodyError);
    }
  });

  it('5xx, 연결 실패, 시간 초과는 RefreshRejectedError가 아니다(일시적)', async () => {
    const cases: [string, () => Promise<Response>][] = [
      ['503', async () => new Response('busy', { status: 503 })],
      ['500 JSON', async () => json(500, { error: 'server_error' })],
      ['연결 실패', () => Promise.reject(new TypeError('fetch failed'))],
      ['시간 초과', () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))],
    ];
    for (const [label, fetch] of cases) {
      const failure = await refreshTokens('old-rt', configuration(fetch)).catch((e: unknown) => e);
      expect(failure, label).toBeInstanceOf(Error);
      expect(failure, label).not.toBeInstanceOf(RefreshRejectedError);
    }
  });
});

describe('toSession', () => {
  const now = 1_800_000_000;

  it('expires_in을 유닉스 초 만료 시각으로 바꾼다', () => {
    expect(toSession({ access_token: 'at', refresh_token: 'rt', expires_in: 300 }, undefined, now)).toEqual({
      accessToken: 'at',
      refreshToken: 'rt',
      expiresAt: now + 300,
    });
  });

  it('갱신 응답에 새 리프레시 토큰이 없으면 이전 것을 유지한다', () => {
    expect(toSession({ access_token: 'at2', expires_in: 300 }, 'old-rt', now).refreshToken).toBe('old-rt');
  });

  it('새 리프레시 토큰이 있으면 그것을 쓴다', () => {
    expect(toSession({ access_token: 'at2', refresh_token: 'new-rt', expires_in: 300 }, 'old-rt', now).refreshToken).toBe('new-rt');
  });

  it('리프레시 토큰을 하나도 얻지 못하면 토큰 없이 고정 문구로 실패한다', () => {
    expect(() => toSession({ access_token: 'secret-at', expires_in: 300 }, undefined, now)).toThrow(
      new Error('토큰 응답에 refresh_token이 없습니다'),
    );
  });

  it('expires_in이 없으면 토큰 없이 고정 문구로 실패한다', () => {
    expect(() => toSession({ access_token: 'secret-at', refresh_token: 'rt' }, undefined, now)).toThrow(
      new Error('토큰 응답에 expires_in이 없습니다'),
    );
  });
});
