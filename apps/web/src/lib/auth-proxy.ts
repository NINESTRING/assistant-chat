import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from './env';
import { refreshSession } from './refresh';
import { SESSION_COOKIE, sealSessionCookie, sessionCookieOptions, unsealSession, type Session } from './session-cookie';

/** 이 초 이하로 남으면 갱신한다. */
const REFRESH_WITHIN_SECONDS = 60;

/**
 * 세션 없이 열리는 경로. `/login`은 정확히 그 경로만, `/auth`는 경로 조각으로만 본다: `/login-anything`이나
 * `/authx`가 접두어 우연으로 빠지지 않게. `nextUrl.pathname`은 URL 파서가 `..`와 `%2e%2e`를 이미 정리한 값이다.
 */
export function isPublicPath(pathname: string): boolean {
  return pathname === '/login' || pathname.startsWith('/auth/');
}

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function unauthenticated(request: NextRequest, clearCookie: boolean): NextResponse {
  const response = isApiPath(request.nextUrl.pathname)
    ? NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    : NextResponse.redirect(new URL('/login', env.APP_URL), 302);
  if (clearCookie) response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  return response;
}

/**
 * proxy 본체. `refresher`는 리프레시 토큰으로 새 세션을 받아 오는 함수이고, 운영에서는 oidc.ts의 `refreshTokens`,
 * 테스트에서는 가짜다. (Next가 proxy의 두 번째 인자로 `NextFetchEvent`를 넘기므로 인자 대신 이렇게 주입한다.)
 */
export function proxyWith(refresher: (refreshToken: string) => Promise<Session>) {
  return async function proxy(request: NextRequest): Promise<NextResponse> {
    if (isPublicPath(request.nextUrl.pathname)) return NextResponse.next();

    const raw = request.cookies.get(SESSION_COOKIE)?.value;
    const session = await unsealSession(raw);
    if (!session) return unauthenticated(request, raw !== undefined);

    const remaining = session.expiresAt - Math.floor(Date.now() / 1000);
    if (remaining > REFRESH_WITHIN_SECONDS) return NextResponse.next();

    const outcome = await refreshSession(session, refresher);
    if (!outcome.ok) {
      // IdP가 거절했으면 로그아웃. 일시적 실패(연결, 시간 초과, 5xx)는 쿠키를 그대로 두고 지금 세션으로 넘긴다: 액세스
      // 토큰이 아직 살아 있으면 그대로 되고, 이미 만료됐으면 API의 401이 /login으로 보낸다. 다음 요청이 다시 갱신한다.
      return outcome.signedOut ? unauthenticated(request, true) : NextResponse.next();
    }
    const refreshed = outcome.session;

    // 새 토큰이 길어 쿠키가 브라우저 한도를 넘으면 두어도 버려진다: 로그아웃으로 본다(기록은 sealSessionCookie가 한다).
    const sealed = await sealSessionCookie(refreshed);
    if (sealed === null) return unauthenticated(request, true);
    // 이 요청 뒤의 Route Handler가 읽는 Cookie 헤더를 바꾼다. 바꾸지 않으면 `/api/*`는 이번 요청에 옛 액세스 토큰으로
    // API를 부른다(페이지는 Next가 proxy 응답의 Set-Cookie를 렌더의 cookies()에 합쳐 주어서 새 값을 본다).
    // `request.cookies.set`은 `request.headers`의 Cookie도 고치고, 그 헤더를 통째로 넘긴다.
    request.cookies.set(SESSION_COOKIE, sealed);
    const response = NextResponse.next({ request: { headers: request.headers } });
    // 브라우저 쪽: 갱신할 때마다 maxAge를 다시 30일로(슬라이딩).
    response.cookies.set(SESSION_COOKIE, sealed, sessionCookieOptions);
    return response;
  };
}
