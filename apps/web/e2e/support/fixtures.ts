import { test as base, expect, type BrowserContext } from '@playwright/test';
import { SESSION_COOKIE, sealSession, type Session } from '../../src/lib/session-cookie';
import { APP_URL } from './stack-config';

// 테스트 공통: 세션 쿠키 넣기, 콘솔 오류 감시, 준비 프로세스(global-setup)에 부탁하기.

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name}이 없습니다: global-setup이 돌지 않았습니다.`);
  return value;
}

/** 준비 프로세스의 제어 서버에 POST. */
export async function control<T = unknown>(path: string): Promise<T> {
  const response = await fetch(`${required('E2E_CONTROL_URL')}${path}`, { method: 'POST' });
  if (!response.ok) throw new Error(`제어 요청 ${path} 실패: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

/** 봉한 세션을 브라우저에 넣는다. 서버가 주는 쿠키와 같은 속성(HttpOnly, SameSite=Lax, http라서 Secure 아님). */
export async function addSessionCookie(context: BrowserContext, session: Session): Promise<string> {
  const value = await sealSession(session);
  await context.addCookies([
    { name: SESSION_COOKIE, value, url: APP_URL, httpOnly: true, sameSite: 'Lax', secure: false },
  ]);
  return value;
}

/** 스위트 동안 유효한 세션: 만료가 멀어 proxy가 갱신하지 않는다. */
export function validSession(): Session {
  return {
    accessToken: required('E2E_ACCESS_TOKEN'),
    // 갱신하지 않으므로 쓰이지 않는다. 쓰이면 발급자가 모르는 값이라 실패한다.
    refreshToken: 'unused-refresh-token',
    expiresAt: Math.floor(Date.now() / 1000) + 60 * 60,
  };
}

interface Options {
  /** 'valid'면 테스트 전에 유효한 세션 쿠키를 넣는다. 'none'이면 쿠키 없이 시작한다. */
  session: 'valid' | 'none';
}

export const test = base.extend<Options & { consoleGuard: void }>({
  session: ['valid', { option: true }],
  context: async ({ context, session }, use) => {
    if (session === 'valid') await addSessionCookie(context, validSession());
    await use(context);
  },
  // 모든 테스트에 붙는다: 브라우저 콘솔의 error와 잡히지 않은 페이지 오류(하이드레이션 불일치 포함)가 있으면 실패한다.
  consoleGuard: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console.error: ${message.text()} (${message.location().url})`);
      });
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
      await use();
      expect(errors, '브라우저 콘솔 오류').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
