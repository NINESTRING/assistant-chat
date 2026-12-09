// 세션 쿠키를 봉하고 여는 순수 함수. `next/headers`도 `server-only`도 불러오지 않는다: proxy는
// `request.cookies`로 읽고, Next 밖의 스크립트(Playwright 준비 단계)도 `sealSession`으로 쿠키를 만들 수 있어야 한다.
// 앱 코드는 `server-only`가 붙은 ./session에서 같은 이름으로 불러온다.
import { sealData, unsealData } from 'iron-session';
import { z } from 'zod';
import { env } from './env-core';

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** 액세스 토큰 만료 시각, 유닉스 초(UTC) */
  expiresAt: number;
}

export const SESSION_COOKIE = 'ac_session';

const THIRTY_DAYS = 30 * 24 * 60 * 60;

const sessionSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresAt: z.number().int(),
});

/**
 * 봉한 값 자체의 수명도 쿠키와 같은 30일이다(iron-session 기본 14일과 다름). 갱신할 때마다 다시 봉하므로
 * 30일 동안 한 번도 쓰지 않은 세션만 끝난다.
 */
export async function sealSession(session: Session): Promise<string> {
  const { accessToken, refreshToken, expiresAt } = session;
  return sealData({ accessToken, refreshToken, expiresAt }, { password: env.SESSION_SECRET, ttl: THIRTY_DAYS });
}

/** 없거나, 다른 키로 봉했거나, 손상됐거나, 세션 모양이 아니면 null. 어느 경우든 값은 기록하지 않는다. */
export async function unsealSession(value: string | undefined): Promise<Session | null> {
  if (!value) return null;
  // iron-session 9는 열지 못하면 던지지 않고 빈 객체를 준다. 모양 검사가 그 경우까지 걸러낸다.
  const data = await unsealData<unknown>(value, { password: env.SESSION_SECRET, ttl: THIRTY_DAYS });
  const parsed = sessionSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** `APP_URL`이 https일 때만 Secure. 로컬 개발(http://localhost)에서는 Secure 쿠키를 브라우저가 받지 않는다. */
export function isSecureAppUrl(): boolean {
  return new URL(env.APP_URL).protocol === 'https:';
}

export const sessionCookieOptions: { httpOnly: true; sameSite: 'lax'; secure: boolean; path: '/'; maxAge: number } = {
  httpOnly: true,
  sameSite: 'lax',
  // getter인 이유: import 시점에 env를 읽으면 환경변수 없이 `next build`를 할 수 없다.
  get secure() {
    return isSecureAppUrl();
  },
  path: '/',
  maxAge: THIRTY_DAYS,
};
