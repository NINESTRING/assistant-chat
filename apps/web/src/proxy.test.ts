import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxyWith } from './lib/auth-proxy';
import { RefreshRejectedError } from './lib/refresh';
import { SESSION_COOKIE, sealSession, unsealSession, type Session } from './lib/session-cookie';
import { config } from './proxy';

vi.stubEnv('OIDC_ISSUER', 'https://idp.test/application/o/assistant/');
vi.stubEnv('OIDC_CLIENT_ID', 'assistant-chat');
vi.stubEnv('SESSION_SECRET', 'k'.repeat(32));
vi.stubEnv('APP_URL', 'http://localhost:3001');

const NOW = Date.UTC(2026, 11, 9, 0, 0, 0);
const nowSeconds = NOW / 1000;

function request(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3001${path}`, { headers: cookie ? { cookie } : {} });
}

async function sessionCookie(session: Session): Promise<string> {
  return `${SESSION_COOKIE}=${await sealSession(session)}`;
}

function passedThrough(response: Response): boolean {
  return response.headers.get('x-middleware-next') === '1';
}

/** 응답의 Set-Cookie 중 세션 쿠키 한 줄 */
function sessionSetCookie(response: NextResponse): string | undefined {
  return response.headers.getSetCookie().find((line) => line.startsWith(`${SESSION_COOKIE}=`));
}

const refresherNotCalled = () => Promise.reject(new Error('갱신을 부르면 안 된다'));

describe('proxy', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('세션 없는 페이지 요청은 /login으로', async () => {
    const response = await proxyWith(refresherNotCalled)(request('/spending'));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://localhost:3001/login');
  });

  it('세션 없는 /api 요청은 401 JSON', async () => {
    const response = await proxyWith(refresherNotCalled)(request('/api/conversations'));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'unauthorized' });
  });

  it('깨진 세션 쿠키는 세션 없음과 같고 쿠키를 지운다', async () => {
    const response = await proxyWith(refresherNotCalled)(request('/', `${SESSION_COOKIE}=broken`));
    expect(response.status).toBe(302);
    expect(sessionSetCookie(response)).toMatch(/^ac_session=;.*Max-Age=0/);
  });

  it('만료 59초 전이면 갱신하고 응답과 넘기는 요청 양쪽에 새 쿠키', async () => {
    const old: Session = { accessToken: 'old-at', refreshToken: 'rt-59', expiresAt: nowSeconds + 59 };
    const renewed: Session = { accessToken: 'new-at', refreshToken: 'rt-59-next', expiresAt: nowSeconds + 300 };
    const refresher = vi.fn(() => Promise.resolve(renewed));

    const response = await proxyWith(refresher)(request('/api/conversations', `theme=dark; ${await sessionCookie(old)}`));

    expect(refresher).toHaveBeenCalledWith('rt-59');
    expect(passedThrough(response)).toBe(true);

    // 브라우저로 가는 Set-Cookie: 새 값, HttpOnly, Lax, 30일 전체(슬라이딩)
    const setCookie = sessionSetCookie(response)!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).toMatch(/Max-Age=2592000/);
    expect(setCookie).not.toMatch(/Secure/i); // APP_URL이 http
    const sealedForBrowser = setCookie.slice(`${SESSION_COOKIE}=`.length).split(';')[0];
    expect(await unsealSession(sealedForBrowser)).toEqual(renewed);

    // 이 요청이 페이지·경로로 넘기는 Cookie 헤더: 새 세션 값이고 다른 쿠키는 그대로
    expect(response.headers.get('x-middleware-override-headers')?.split(',')).toContain('cookie');
    const forwarded = new NextRequest('http://localhost:3001/', {
      headers: { cookie: response.headers.get('x-middleware-request-cookie')! },
    }).cookies;
    expect(forwarded.get('theme')?.value).toBe('dark');
    expect(await unsealSession(forwarded.get(SESSION_COOKIE)?.value)).toEqual(renewed);
  });

  it('61초 남았으면 건드리지 않는다', async () => {
    const session: Session = { accessToken: 'at', refreshToken: 'rt-61', expiresAt: nowSeconds + 61 };
    const refresher = vi.fn(refresherNotCalled);
    const response = await proxyWith(refresher)(request('/', await sessionCookie(session)));
    expect(refresher).not.toHaveBeenCalled();
    expect(passedThrough(response)).toBe(true);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get('x-middleware-override-headers')).toBeNull();
  });

  const rejected = () => Promise.reject(new RefreshRejectedError({ cause: new Error('invalid_grant') }));

  it('IdP가 갱신을 거절하면 쿠키를 지우고 /login으로', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const session: Session = { accessToken: 'at', refreshToken: 'rt-fail', expiresAt: nowSeconds - 10 };
    const response = await proxyWith(rejected)(request('/', await sessionCookie(session)));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://localhost:3001/login');
    expect(sessionSetCookie(response)).toMatch(/^ac_session=;.*Max-Age=0/);
  });

  it('IdP가 갱신을 거절한 /api 요청은 쿠키를 지우고 401', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const session: Session = { accessToken: 'at', refreshToken: 'rt-fail-api', expiresAt: nowSeconds };
    const response = await proxyWith(rejected)(request('/api/x', await sessionCookie(session)));
    expect(response.status).toBe(401);
    expect(sessionSetCookie(response)).toMatch(/^ac_session=;.*Max-Age=0/);
  });

  it('일시적 갱신 실패(연결, 5xx, 시간 초과)는 쿠키를 그대로 두고 지금 세션으로 넘긴다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [index, path] of ['/', '/api/conversations'].entries()) {
      const session: Session = { accessToken: 'at', refreshToken: `rt-transient-${index}`, expiresAt: nowSeconds + 30 };
      const refresher = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
      const response = await proxyWith(refresher)(request(path, await sessionCookie(session)));
      expect(refresher, path).toHaveBeenCalledTimes(1);
      expect(passedThrough(response), path).toBe(true);
      expect(response.headers.getSetCookie(), path).toEqual([]);
      expect(response.headers.get('x-middleware-override-headers'), path).toBeNull();
    }
    expect(log.mock.calls).toEqual([
      ['세션 갱신 실패', 'TypeError'],
      ['세션 갱신 실패', 'TypeError'],
    ]);
  });

  it('일시적 실패는 저장하지 않아 다음 요청이 다시 갱신한다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const session: Session = { accessToken: 'at', refreshToken: 'rt-retry', expiresAt: nowSeconds - 5 };
    const renewed: Session = { accessToken: 'new-at', refreshToken: 'rt-retry-next', expiresAt: nowSeconds + 300 };
    const refresher = vi.fn<(token: string) => Promise<Session>>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(renewed);
    const cookie = await sessionCookie(session);
    expect(passedThrough(await proxyWith(refresher)(request('/', cookie)))).toBe(true);
    const second = await proxyWith(refresher)(request('/', cookie));
    expect(refresher).toHaveBeenCalledTimes(2);
    expect(await unsealSession(sessionSetCookie(second)!.slice(`${SESSION_COOKIE}=`.length).split(';')[0])).toEqual(renewed);
  });

  it('갱신한 세션의 쿠키가 4,096바이트를 넘으면 두지 않고 로그아웃으로 본다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const old: Session = { accessToken: 'at', refreshToken: 'rt-big', expiresAt: nowSeconds + 10 };
    const big: Session = { accessToken: 'A'.repeat(2000), refreshToken: 'R'.repeat(1000), expiresAt: nowSeconds + 300 };
    const response = await proxyWith(() => Promise.resolve(big))(request('/', await sessionCookie(old)));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://localhost:3001/login');
    expect(sessionSetCookie(response)).toMatch(/^ac_session=;.*Max-Age=0/);
    expect(response.headers.get('x-middleware-request-cookie')).toBeNull();
    expect(error.mock.calls.map((call) => call[0])).toEqual(['세션 쿠키가 너무 큽니다']);
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/AAAA|RRRR/);
  });

  it('/login과 /auth/callback은 세션 없이 통과', async () => {
    for (const path of ['/login', '/login?error=1', '/auth/login', '/auth/callback?code=c&state=s', '/auth/logout']) {
      expect(passedThrough(await proxyWith(refresherNotCalled)(request(path))), path).toBe(true);
    }
  });

  it('/login, /auth/와 비슷하기만 한 경로는 통과하지 못한다', async () => {
    for (const path of ['/login-anything', '/loginx', '/login/x', '/auth', '/authx/callback', '/auth/../spending', '/auth/%2e%2e/spending']) {
      const response = await proxyWith(refresherNotCalled)(request(path));
      expect(response.status, path).toBe(302);
    }
    for (const path of ['/api/auth/callback', '/api/login', '/api']) {
      const response = await proxyWith(refresherNotCalled)(request(path));
      expect(response.status, path).toBe(401);
    }
  });
});

describe('proxy matcher', () => {
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it('페이지와 /api는 proxy를 거친다', () => {
    for (const url of ['/', '/spending', '/api/conversations', '/api/x.png', '/login', '/auth/callback']) {
      expect(matches(url), url).toBe(true);
    }
  });

  it('Next 정적 파일과 favicon만 건너뛴다', () => {
    for (const url of ['/_next/static/chunks/app.js', '/favicon.ico']) {
      expect(matches(url), url).toBe(false);
    }
    // next/image를 쓰지 않으므로 이미지 최적화 경로도 세션을 거친다.
    for (const url of ['/_next/staticx', '/favicon.ico.html', '/favicon.icox', '/_next/image?url=%2Fx.png', '/_next/image']) {
      expect(matches(url), url).toBe(true);
    }
  });
});
