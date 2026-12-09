import { sealData } from 'iron-session';
import { describe, expect, it, vi } from 'vitest';
import {
  SESSION_COOKIE,
  getSession,
  requireAccessToken,
  sealSession,
  sessionCookieOptions,
  unsealSession,
  type Session,
} from './session';

const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined) }),
}));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

// env는 처음 읽을 때 검사하고 캐시하므로, 이 파일의 어느 테스트보다 먼저 넣는다.
vi.stubEnv('OIDC_ISSUER', 'https://idp.test/application/o/assistant/');
vi.stubEnv('OIDC_CLIENT_ID', 'assistant-chat');
vi.stubEnv('SESSION_SECRET', 'k'.repeat(32));
vi.stubEnv('APP_URL', 'http://localhost:3001');

const session: Session = { accessToken: 'access-token', refreshToken: 'refresh-token', expiresAt: 1_800_000_000 };

describe('session', () => {
  it('봉한 세션을 다시 연다', async () => {
    const sealed = await sealSession(session);
    expect(sealed).not.toContain('access-token');
    expect(await unsealSession(sealed)).toEqual(session);
  });

  it('다른 키로 봉한 값은 null', async () => {
    const sealed = await sealData(session, { password: 'x'.repeat(32), ttl: 60 });
    expect(await unsealSession(sealed)).toBeNull();
  });

  it('손상된 값은 null', async () => {
    const sealed = await sealSession(session);
    expect(await unsealSession(`${sealed.slice(0, -10)}AAAAAAAAAA`)).toBeNull();
    expect(await unsealSession('garbage')).toBeNull();
    expect(await unsealSession('')).toBeNull();
    expect(await unsealSession(undefined)).toBeNull();
  });

  it('같은 키로 봉했어도 세션 모양이 아니면 null', async () => {
    const sealed = await sealData({ state: 's', codeVerifier: 'v' }, { password: 'k'.repeat(32), ttl: 60 });
    expect(await unsealSession(sealed)).toBeNull();
  });

  it('1,600자 액세스 토큰과 200자 리프레시 토큰을 봉한 쿠키가 4,096바이트 미만', async () => {
    const sealed = await sealSession({ accessToken: 'a'.repeat(1600), refreshToken: 'r'.repeat(200), expiresAt: 1_800_000_000 });
    // 브라우저 한도는 이름과 값을 합한 길이다. 속성(Path, Max-Age 등)은 한도에 들지 않지만 여유를 보려고 같이 잰다.
    const nameValue = `${SESSION_COOKIE}=${sealed}`;
    const attributes = '; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax';
    expect(Buffer.byteLength(nameValue + attributes)).toBeLessThan(4096);
  });

  it('쿠키 옵션: HttpOnly, Lax, 경로 /, 30일, http 주소면 Secure 아님', () => {
    expect({ ...sessionCookieOptions }).toEqual({ httpOnly: true, sameSite: 'lax', secure: false, path: '/', maxAge: 30 * 24 * 60 * 60 });
  });

  it('getSession은 요청 쿠키의 세션을, 없으면 null', async () => {
    cookieJar.clear();
    expect(await getSession()).toBeNull();
    cookieJar.set(SESSION_COOKIE, await sealSession(session));
    expect(await getSession()).toEqual(session);
  });

  it('requireAccessToken은 세션이 없으면 /login으로 보낸다', async () => {
    cookieJar.clear();
    await expect(requireAccessToken()).rejects.toThrow('redirect:/login');
    cookieJar.set(SESSION_COOKIE, await sealSession(session));
    expect(await requireAccessToken()).toBe('access-token');
  });
});
