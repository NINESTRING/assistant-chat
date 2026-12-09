import 'server-only';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, unsealSession, type Session } from './session-cookie';

export {
  SESSION_COOKIE,
  SESSION_COOKIE_LIMIT,
  sealSession,
  sealSessionCookie,
  sessionCookieBytes,
  sessionCookieOptions,
  unsealSession,
  type Session,
} from './session-cookie';

/**
 * Server Component, Server Function, Route Handler에서 지금 요청의 세션을 읽기만 한다. 갱신은 proxy가 이미 했고,
 * 갱신한 쿠키는 proxy가 넘긴 요청에 들어 있다.
 */
export async function getSession(): Promise<Session | null> {
  // 동적 import: 이 파일을 불러오는 것만으로 next/headers가 따라오지 않게 한다.
  const { cookies } = await import('next/headers');
  const store = await cookies();
  return unsealSession(store.get(SESSION_COOKIE)?.value);
}

/** 세션이 없으면 `/login`으로 보낸다. 토큰은 서버에서 API를 부를 때만 쓰고 props로 넘기지 않는다. */
export async function requireAccessToken(): Promise<string> {
  const session = await getSession();
  if (!session) redirect('/login');
  return session.accessToken;
}
