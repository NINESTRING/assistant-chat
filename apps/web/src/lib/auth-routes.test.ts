import { sealData } from 'iron-session';
import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOGIN_COOKIE, handleCallback, handleLogin, handleLogout, type AuthDeps } from './auth-routes';
import { SESSION_COOKIE, sealSession, unsealSession, type Session } from './session-cookie';

vi.stubEnv('OIDC_ISSUER', 'https://idp.test/application/o/assistant/');
vi.stubEnv('OIDC_CLIENT_ID', 'assistant-chat');
vi.stubEnv('SESSION_SECRET', 'k'.repeat(32));
vi.stubEnv('APP_URL', 'http://localhost:3001');

const session: Session = { accessToken: 'at-secret', refreshToken: 'rt-secret', expiresAt: 1_800_000_000 };

/** 네트워크로 나가는 함수는 모두 가짜. 부르면 안 되는 것은 부르면 실패한다. */
function deps(overrides: Partial<AuthDeps> = {}): AuthDeps {
  return {
    startLogin: vi.fn(() =>
      Promise.resolve({ url: new URL('https://idp.test/authorize?state=st-1'), state: 'st-1', codeVerifier: 'cv-1' }),
    ),
    exchangeCode: vi.fn(() => Promise.resolve(session)),
    revokeRefreshToken: vi.fn(() => Promise.resolve()),
    defer: vi.fn((task: () => Promise<void>) => void task()),
    ...overrides,
  };
}

function setCookie(response: NextResponse, name: string): string | undefined {
  return response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));
}

function cookieValue(line: string | undefined): string | undefined {
  return line?.split(';')[0].split('=').slice(1).join('=');
}

async function loginCookie(state = 'st-1', codeVerifier = 'cv-1'): Promise<string> {
  return `${LOGIN_COOKIE}=${await sealData({ state, codeVerifier }, { password: 'k'.repeat(32), ttl: 600 })}`;
}

function callbackRequest(query: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3001/auth/callback${query}`, { headers: cookie ? { cookie } : {} });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /auth/login', () => {
  it('state와 PKCE를 10분짜리 암호화 쿠키에 두고 IdP로 302', async () => {
    const response = await handleLogin(new NextRequest('http://localhost:3001/auth/login'), deps());
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://idp.test/authorize?state=st-1');
    const line = setCookie(response, LOGIN_COOKIE)!;
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/SameSite=lax/i);
    expect(line).toMatch(/Max-Age=600/);
    expect(line).toMatch(/Path=\/auth/);
    expect(line).not.toContain('cv-1');
  });

  it('돌아갈 주소를 받지 않는다(열린 리다이렉트 아님)', async () => {
    const d = deps();
    await handleLogin(new NextRequest('http://localhost:3001/auth/login?returnTo=https://evil.test&next=//evil.test'), d);
    expect(d.startLogin).toHaveBeenCalledWith();
  });

  it('discovery 실패는 /login?error=1, 로그에는 고정 문구와 오류 이름만', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await handleLogin(
      new NextRequest('http://localhost:3001/auth/login'),
      deps({ startLogin: () => Promise.reject(new TypeError('fetch failed https://idp.test')) }),
    );
    expect(response.headers.get('location')).toBe('http://localhost:3001/login?error=1');
    expect(error.mock.calls).toEqual([['로그인 시작 실패', 'TypeError']]);
  });
});

describe('GET /auth/callback', () => {
  it('코드를 교환해 세션 쿠키를 두고 /로 302, 로그인 쿠키는 지운다', async () => {
    const d = deps();
    const response = await handleCallback(callbackRequest('?code=c-1&state=st-1', await loginCookie()), d);
    expect(d.exchangeCode).toHaveBeenCalledWith('?code=c-1&state=st-1', { state: 'st-1', codeVerifier: 'cv-1' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://localhost:3001/');
    const sessionLine = setCookie(response, SESSION_COOKIE)!;
    expect(sessionLine).toMatch(/HttpOnly/i);
    expect(sessionLine).toMatch(/Max-Age=2592000/);
    expect(await unsealSession(cookieValue(sessionLine))).toEqual(session);
    const loginLine = setCookie(response, LOGIN_COOKIE);
    expect(loginLine).toMatch(/^ac_login=;.*Max-Age=0/);
    expect(loginLine).toMatch(/Path=\/auth(;|$)/);
  });

  it('state가 다르면 교환하지 않고 /login?error=1, 로그인 쿠키는 지운다', async () => {
    const d = deps();
    const response = await handleCallback(callbackRequest('?code=c-1&state=other', await loginCookie()), d);
    expect(d.exchangeCode).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('http://localhost:3001/login?error=1');
    expect(setCookie(response, SESSION_COOKIE)).toBeUndefined();
    expect(setCookie(response, LOGIN_COOKIE)).toMatch(/Max-Age=0/);
  });

  it('로그인 쿠키가 없거나 깨졌으면 /login?error=1', async () => {
    for (const cookie of [undefined, `${LOGIN_COOKIE}=broken`]) {
      const d = deps();
      const response = await handleCallback(callbackRequest('?code=c-1&state=st-1', cookie), d);
      expect(d.exchangeCode).not.toHaveBeenCalled();
      expect(response.headers.get('location')).toBe('http://localhost:3001/login?error=1');
      expect(setCookie(response, LOGIN_COOKIE)).toMatch(/Max-Age=0/);
    }
  });

  it('IdP가 error로 돌려보내면 교환하지 않는다', async () => {
    const d = deps();
    const response = await handleCallback(callbackRequest('?error=access_denied&state=st-1', await loginCookie()), d);
    expect(d.exchangeCode).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('http://localhost:3001/login?error=1');
  });

  it('토큰 엔드포인트 오류는 화면과 로그에 본문을 남기지 않는다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    class ResponseBodyError extends Error {
      name = 'ResponseBodyError';
      code = 'OAUTH_RESPONSE_BODY_ERROR';
    }
    const response = await handleCallback(
      callbackRequest('?code=c-1&state=st-1', await loginCookie()),
      deps({ exchangeCode: () => Promise.reject(new ResponseBodyError('{"error":"invalid_grant","access_token":"leak"}')) }),
    );
    expect(response.headers.get('location')).toBe('http://localhost:3001/login?error=1');
    expect(await response.text()).not.toContain('leak');
    expect(error.mock.calls).toEqual([['로그인 콜백 실패', 'ResponseBodyError OAUTH_RESPONSE_BODY_ERROR']]);
    expect(setCookie(response, LOGIN_COOKIE)).toMatch(/Max-Age=0/);
  });
});

describe('GET /auth/callback: 쿠키 크기', () => {
  const sized = (total: number): Session => ({
    accessToken: 'A'.repeat(total - 1000),
    refreshToken: 'R'.repeat(1000),
    expiresAt: 1_800_000_000,
  });

  it('토큰 합계 2,700자는 세션 쿠키를 두고 /로', async () => {
    const response = await handleCallback(
      callbackRequest('?code=c-1&state=st-1', await loginCookie()),
      deps({ exchangeCode: () => Promise.resolve(sized(2700)) }),
    );
    expect(response.headers.get('location')).toBe('http://localhost:3001/');
    expect(await unsealSession(cookieValue(setCookie(response, SESSION_COOKIE)))).toEqual(sized(2700));
  });

  it('토큰 합계 3,000자는 쿠키를 두지 않고 /login?error=cookie, 로그에 토큰이 없다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await handleCallback(
      callbackRequest('?code=c-1&state=st-1', await loginCookie()),
      deps({ exchangeCode: () => Promise.resolve(sized(3000)) }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://localhost:3001/login?error=cookie');
    expect(setCookie(response, SESSION_COOKIE)).toBeUndefined();
    expect(setCookie(response, LOGIN_COOKIE)).toMatch(/Max-Age=0/);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toBe('세션 쿠키가 너무 큽니다');
    expect(typeof error.mock.calls[0][1]).toBe('number');
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/AAAA|RRRR/);
  });
});

describe('POST /auth/logout', () => {
  async function logoutRequest(headers: Record<string, string>): Promise<NextRequest> {
    return new NextRequest('http://localhost:3001/auth/logout', {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${await sealSession(session)}`, ...headers },
    });
  }

  it('같은 출처면 리프레시 토큰 폐기를 시도하고 쿠키를 지운 뒤 /login으로 303', async () => {
    const d = deps();
    const response = await handleLogout(await logoutRequest({ origin: 'http://localhost:3001' }), d);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('http://localhost:3001/login');
    expect(setCookie(response, SESSION_COOKIE)).toMatch(/^ac_session=;.*Max-Age=0/);
    expect(d.revokeRefreshToken).toHaveBeenCalledWith('rt-secret');
  });

  it('Origin이 없거나 다르면 403이고 아무것도 하지 않는다', async () => {
    for (const origin of [undefined, 'https://evil.test', 'http://localhost:3001.evil.test', 'http://localhost:3002', 'null']) {
      const d = deps();
      const response = await handleLogout(await logoutRequest(origin ? { origin } : {}), d);
      expect(response.status, String(origin)).toBe(403);
      expect(setCookie(response, SESSION_COOKIE)).toBeUndefined();
      expect(d.revokeRefreshToken).not.toHaveBeenCalled();
    }
  });

  it('폐기가 실패해도 로그아웃한다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let task: (() => Promise<void>) | undefined;
    const d = deps({
      revokeRefreshToken: () => Promise.reject(new Error('rt-secret rejected')),
      defer: (t) => (task = t),
    });
    const response = await handleLogout(await logoutRequest({ origin: 'http://localhost:3001' }), d);
    expect(response.status).toBe(303);
    expect(setCookie(response, SESSION_COOKIE)).toMatch(/Max-Age=0/);
    await task!();
    expect(error.mock.calls).toEqual([['리프레시 토큰 폐기 실패', 'Error']]);
  });

  it('세션이 없어도 쿠키를 지우고 /login으로', async () => {
    const d = deps();
    const response = await handleLogout(
      new NextRequest('http://localhost:3001/auth/logout', { method: 'POST', headers: { origin: 'http://localhost:3001' } }),
      d,
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toMatch(/\/login$/);
    expect(setCookie(response, SESSION_COOKIE)).toMatch(/^ac_session=;.*Max-Age=0/);
    expect(d.defer).not.toHaveBeenCalled();
  });
});
